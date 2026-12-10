#!/usr/bin/env node
/**
 * Zero-dependency cross-platform Place Story renderer (macOS + Linux Cloudtop).
 * Uses ONLY Node built-ins (v18/20/22+), system Google Chrome (--headless=new),
 * ffmpeg on $PATH, and Python3 stdlib audio generator. Zero npm/pip install!
 */
import http from 'node:http';
import fs from 'node:fs';
import path from 'node:path';
import os from 'node:os';
import net from 'node:net';
import crypto from 'node:crypto';
import { spawn, spawnSync } from 'node:child_process';
import { fileURLToPath } from 'node:url';

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const SKILL_DIR = path.resolve(__dirname, '..');

function parseArgs(argv) {
  const out = { res: 1440, aspect: '1:1', qaFrames: [], qaOnly: false, railStyle: 2, theme: 421, placard: 10, signGlow: 1, debug: 0 };
  for (let i = 2; i < argv.length; i++) {
    const k = argv[i];
    if (k === '--story') out.story = path.resolve(argv[++i]);
    else if (k === '--assets') out.assets = path.resolve(argv[++i]);
    else if (k === '--out') out.out = path.resolve(argv[++i]);
    else if (k === '--res') out.res = parseInt(argv[++i], 10);
    else if (k === '--aspect') out.aspect = argv[++i];
    else if (k === '--rail-style') out.railStyle = parseInt(argv[++i], 10);
    else if (k === '--theme') out.theme = parseInt(argv[++i], 10);
    else if (k === '--placard') out.placard = parseInt(argv[++i], 10);
    else if (k === '--sign-glow') out.signGlow = parseInt(argv[++i], 10);
    else if (k === '--debug') out.debug = parseInt(argv[++i], 10);
    else if (k === '--qa-dir') out.qaDir = path.resolve(argv[++i]);
    else if (k === '--qa-frames') out.qaFrames = argv[++i].split(',').map(s => parseInt(s.trim(), 10)).filter(Number.isFinite);
    else if (k === '--qa-only') out.qaOnly = true;
    else if (k === '--thumb') out.thumb = true;
  }
  const even = n => Math.round(n / 2) * 2;
  const r = out.res;
  const dims = {
    '1:1':  [even(r), even(r)],
    '16:9': [even(r * 16 / 9), even(r)],
    '4:3':  [even(r * 4 / 3), even(r)],
    '9:16': [even(r), even(r * 16 / 9)],
  };
  [out.w, out.h] = dims[out.aspect] || dims['1:1'];
  if (!out.story || !out.assets || (!out.out && !out.qaOnly)) {
    console.error('Usage: node render.mjs --story story.json --assets assets_dir --out output.mp4 [--res 1440] [--aspect 1:1|16:9|4:3|9:16] [--qa-dir dir] [--qa-frames 0,150] [--qa-only]');
    process.exit(1);
  }
  return out;
}

function findChrome() {
  const candidates = [
    process.env.CHROME_BIN,
    '/Applications/Google Chrome.app/Contents/MacOS/Google Chrome',
    '/usr/bin/google-chrome',
    '/usr/bin/google-chrome-stable',
    '/usr/bin/chromium',
    '/usr/bin/chromium-browser',
  ].filter(Boolean);
  for (const c of candidates) {
    if (fs.existsSync(c)) return c;
  }
  for (const bin of ['google-chrome', 'google-chrome-stable', 'chromium', 'chromium-browser']) {
    const r = spawnSync('which', [bin], { encoding: 'utf8' });
    if (r.status === 0 && r.stdout.trim()) return r.stdout.trim();
  }
  throw new Error('Could not find Google Chrome or Chromium. Set CHROME_BIN or install google-chrome.');
}

// Minimal zero-dependency RFC6455 WebSocket client for Chrome DevTools Protocol (CDP)
class RawCDP {
  constructor(wsUrl) {
    this.url = new URL(wsUrl);
    this.id = 0;
    this.pending = new Map();
    this.buf = Buffer.alloc(0);
  }
  connect() {
    return new Promise((resolve, reject) => {
      const key = crypto.randomBytes(16).toString('base64');
      const sock = net.createConnection({ host: this.url.hostname, port: Number(this.url.port) }, () => {
        const req = [
          `GET ${this.url.pathname}${this.url.search} HTTP/1.1`,
          `Host: ${this.url.host}`,
          'Upgrade: websocket',
          'Connection: Upgrade',
          `Sec-WebSocket-Key: ${key}`,
          'Sec-WebSocket-Version: 13',
          '\r\n'
        ].join('\r\n');
        sock.write(req);
      });
      this.sock = sock;
      let upgraded = false;
      sock.on('error', reject);
      sock.on('data', chunk => {
        this.buf = Buffer.concat([this.buf, chunk]);
        if (!upgraded) {
          const idx = this.buf.indexOf('\r\n\r\n');
          if (idx === -1) return;
          upgraded = true;
          this.buf = this.buf.subarray(idx + 4);
          resolve();
        }
        this._drainFrames();
      });
    });
  }
  _drainFrames() {
    while (this.buf.length >= 2) {
      const b0 = this.buf[0], b1 = this.buf[1];
      const op = b0 & 0x0f;
      let len = b1 & 0x7f, off = 2;
      if (len === 126) { if (this.buf.length < 4) return; len = this.buf.readUInt16BE(2); off = 4; }
      else if (len === 127) { if (this.buf.length < 10) return; len = Number(this.buf.readBigUInt64BE(2)); off = 10; }
      if (this.buf.length < off + len) return;
      const payload = this.buf.subarray(off, off + len);
      this.buf = this.buf.subarray(off + len);
      if (op === 0x1) {
        const msg = JSON.parse(payload.toString('utf8'));
        if (msg.id && this.pending.has(msg.id)) {
          const { res, rej } = this.pending.get(msg.id);
          this.pending.delete(msg.id);
          if (msg.error) rej(new Error(msg.error.message || JSON.stringify(msg.error)));
          else res(msg.result);
        }
      } else if (op === 0x9) {
        this._sendFrame(0xA, payload);
      }
    }
  }
  _sendFrame(op, payloadBuf) {
    const mask = crypto.randomBytes(4);
    const len = payloadBuf.length;
    let hdr;
    if (len < 126) { hdr = Buffer.alloc(6); hdr[0] = 0x80 | op; hdr[1] = 0x80 | len; mask.copy(hdr, 2); }
    else if (len < 65536) { hdr = Buffer.alloc(8); hdr[0] = 0x80 | op; hdr[1] = 0x80 | 126; hdr.writeUInt16BE(len, 2); mask.copy(hdr, 4); }
    else { hdr = Buffer.alloc(14); hdr[0] = 0x80 | op; hdr[1] = 0x80 | 127; hdr.writeBigUInt64BE(BigInt(len), 2); mask.copy(hdr, 10); }
    const masked = Buffer.allocUnsafe(len);
    for (let i = 0; i < len; i++) masked[i] = payloadBuf[i] ^ mask[i & 3];
    this.sock.write(Buffer.concat([hdr, masked]));
  }
  send(method, params = {}) {
    const id = ++this.id;
    return new Promise((res, rej) => {
      this.pending.set(id, { res, rej });
      this._sendFrame(0x1, Buffer.from(JSON.stringify({ id, method, params }), 'utf8'));
    });
  }
  close() { try { this.sock.end(); } catch {} }
}

function startStaticServer(storyPath, assetsDir) {
  const mime = { '.html': 'text/html', '.js': 'application/javascript', '.json': 'application/json', '.png': 'image/png', '.webp': 'image/webp', '.jpg': 'image/jpeg', '.ttf': 'font/ttf', '.woff2': 'font/woff2' };
  const server = http.createServer((req, res) => {
    const u = new URL(req.url, 'http://127.0.0.1');
    let filePath = null;
    if (u.pathname === '/' || u.pathname === '/index.html') filePath = path.join(SKILL_DIR, 'resources', 'viewer.html');
    else if (u.pathname === '/story.json') filePath = storyPath;
    else if (u.pathname.startsWith('/vendor/')) filePath = path.join(SKILL_DIR, 'resources', u.pathname);
    else if (u.pathname.startsWith('/assets/')) filePath = path.join(assetsDir, u.pathname.slice('/assets/'.length));
    if (!filePath || !fs.existsSync(filePath)) { res.writeHead(404); res.end('Not found'); return; }
    res.writeHead(200, { 'Content-Type': mime[path.extname(filePath)] || 'application/octet-stream' });
    fs.createReadStream(filePath).pipe(res);
  });
  return new Promise(resolve => server.listen(0, '127.0.0.1', () => resolve({ server, port: server.address().port })));
}

async function main() {
  const args = parseArgs(process.argv);
  const chromeBin = findChrome();
  const tmpDir = fs.mkdtempSync(path.join(os.tmpdir(), 'place-story-'));
  const chromeProfile = path.join(tmpDir, 'chrome-profile');
  fs.mkdirSync(chromeProfile, { recursive: true });
  if (args.qaDir) fs.mkdirSync(args.qaDir, { recursive: true });
  if (args.out) fs.mkdirSync(path.dirname(args.out), { recursive: true });

  const { server, port } = await startStaticServer(args.story, args.assets);
  const pageUrl = `http://127.0.0.1:${port}/?res=${args.res}&w=${args.w}&h=${args.h}&railStyle=${args.railStyle}&theme=${args.theme}&placard=${args.placard}&signGlow=${args.signGlow}&debug=${args.debug}${args.thumb ? '&thumb=1' : ''}`;

  const chromeArgs = [
    '--headless=new',
    '--no-sandbox',
    '--disable-dev-shm-usage',
    '--disable-gpu-sandbox',
    '--enable-webgl',
    '--ignore-gpu-blocklist',
    '--remote-debugging-port=0',
    `--user-data-dir=${chromeProfile}`,
    `--window-size=${args.w},${args.h}`,
    'about:blank'
  ];
  const chrome = spawn(chromeBin, chromeArgs, { stdio: ['ignore', 'ignore', 'pipe'] });

  let wsEndpoint = null;
  await new Promise((resolve, reject) => {
    const timer = setTimeout(() => reject(new Error('Chrome DevTools startup timeout')), 15000);
    chrome.stderr.on('data', d => {
      const m = d.toString('utf8').match(/DevTools listening on (ws:\/\/[^\s]+)/);
      if (m && !wsEndpoint) { wsEndpoint = m[1]; clearTimeout(timer); resolve(); }
    });
    chrome.on('exit', code => { if (!wsEndpoint) { clearTimeout(timer); reject(new Error(`Chrome exited (${code})`)); } });
  });

  // Get first page target WebSocket URL
  const cdpPort = new URL(wsEndpoint).port;
  const targets = await new Promise((resolve, reject) => {
    http.get(`http://127.0.0.1:${cdpPort}/json/list`, res => {
      let body = ''; res.on('data', c => body += c); res.on('end', () => resolve(JSON.parse(body)));
    }).on('error', reject);
  });
  const pageTarget = targets.find(t => t.type === 'page') || targets[0];
  const cdp = new RawCDP(pageTarget.webSocketDebuggerUrl);
  await cdp.connect();

  const evalJS = async (expression, awaitPromise = false) => {
    const r = await cdp.send('Runtime.evaluate', { expression, returnByValue: true, awaitPromise });
    if (r.exceptionDetails) throw new Error(r.exceptionDetails.text || JSON.stringify(r.exceptionDetails));
    return r.result?.value;
  };

  try {
    await cdp.send('Page.enable');
    await cdp.send('Emulation.setDeviceMetricsOverride', { width: args.w, height: args.h, deviceScaleFactor: 1, mobile: false });
    await cdp.send('Page.navigate', { url: pageUrl });

    // Wait for viewer ready
    for (let i = 0; i < 150; i++) {
      const st = await evalJS('({ ready: Boolean(window.__PLACE_STORY__ && window.__PLACE_STORY__.ready), err: window.__PLACE_STORY_ERROR__ || null })');
      if (st?.err) throw new Error('Viewer init error: ' + st.err);
      if (st?.ready) break;
      await new Promise(r => setTimeout(r, 150));
    }

    const totalFrames = await evalJS('window.__PLACE_STORY__.getTotalFrames()');
    const sfxCues = await evalJS('window.__PLACE_STORY__.getSfxCues()');
    const cuesPath = path.join(tmpDir, 'sfx_cues.json');
    fs.writeFileSync(cuesPath, JSON.stringify(sfxCues, null, 2));

    const qaSet = new Set(args.qaFrames);

    if (args.qaOnly) {
      const framesToCapture = args.qaFrames.length ? args.qaFrames : [0, Math.floor(totalFrames / 2), totalFrames - 1];
      for (const f of framesToCapture) {
        await evalJS(`window.__PLACE_STORY__.renderFrame(${f})`);
        const dataUrl = await evalJS('window.__PLACE_STORY__.getCanvasDataUrl()');
        const pngBuf = Buffer.from(dataUrl.split(',')[1], 'base64');
        const outP = path.join(args.qaDir || tmpDir, `frame_${String(f).padStart(4, '0')}.png`);
        fs.writeFileSync(outP, pngBuf);
        console.log(`QA: ${outP}`);
      }
      return;
    }

    // Stream frames directly into ffmpeg on $PATH
    const rawVid = path.join(tmpDir, 'video_silent.mp4');
    const ff = spawn('ffmpeg', [
      '-y', '-f', 'image2pipe', '-vcodec', 'mjpeg', '-framerate', '30', '-i', '-',
      '-c:v', 'libx264', '-preset', 'medium', '-crf', '19', '-maxrate', '12M', '-bufsize', '24M',
      '-pix_fmt', 'yuv420p', '-movflags', '+faststart', rawVid
    ], { stdio: ['pipe', 'ignore', 'pipe'] });

    let ffErr = '';
    ff.stderr.on('data', d => { ffErr += d.toString('utf8'); });

    const t0 = Date.now();
    for (let f = 0; f < totalFrames; f++) {
      const b64 = await evalJS(`(window.__PLACE_STORY__.renderFrame(${f}), window.__PLACE_STORY__.getJpegBase64())`);
      const buf = Buffer.from(b64, 'base64');
      if (!ff.stdin.write(buf)) await new Promise(r => ff.stdin.once('drain', r));

      if (qaSet.has(f) && args.qaDir) {
        const pngUrl = await evalJS('window.__PLACE_STORY__.getCanvasDataUrl()');
        fs.writeFileSync(path.join(args.qaDir, `frame_${String(f).padStart(4, '0')}.png`), Buffer.from(pngUrl.split(',')[1], 'base64'));
      }
      if (f % 150 === 0 || f === totalFrames - 1) {
        const el = ((Date.now() - t0) / 1000).toFixed(1);
        console.log(`Frame ${f + 1}/${totalFrames} (${el}s)`);
      }
    }
    ff.stdin.end();
    await new Promise((res, rej) => ff.on('close', code => code === 0 ? res() : rej(new Error(`ffmpeg exited ${code}: ${ffErr.slice(-400)}`))));

    fs.copyFileSync(rawVid, args.out);

    // Synthesize & mux 48 kHz cross-platform tremolo audio via Python stdlib
    const audioScript = path.join(SKILL_DIR, 'scripts', 'generate_audio.py');
    const py = spawnSync('python3', [audioScript, cuesPath, args.out], { stdio: 'inherit' });
    if (py.status !== 0) throw new Error('Audio generation failed');

    console.log(`DONE: ${args.out} (${totalFrames} frames @ ${args.res}x${args.res})`);
  } finally {
    cdp.close();
    chrome.kill('SIGKILL');
    server.close();
    fs.rmSync(tmpDir, { recursive: true, force: true });
  }
}

main().catch(err => { console.error(err); process.exit(1); });
