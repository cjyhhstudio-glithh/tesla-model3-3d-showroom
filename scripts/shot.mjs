#!/usr/bin/env node
// 单张快速截图：起一个无头 Chrome，打开页面，等车模加载完，存 PNG 并回传控制台报错。
// 用法：
//   node scripts/serve.mjs 5173 &
//   node scripts/shot.mjs --base=http://127.0.0.1:5173/ --out=/tmp/m3.png [--w=1440] [--h=900] [--wait=12000]
import fs from 'node:fs';
import path from 'node:path';
import { createRequire } from 'node:module';

const CHROME = process.env.CHROME || '/Applications/Google Chrome.app/Contents/MacOS/Google Chrome';
let puppeteer;
{
  const here = path.dirname(new URL(import.meta.url).pathname);
  const siblings = [];
  for (const dir of [here, path.dirname(here), path.dirname(path.dirname(here))]) {
    let entries = [];
    try {
      entries = fs.readdirSync(dir, { withFileTypes: true });
    } catch {
      continue;
    }
    for (const e of entries) if (e.isDirectory()) siblings.push(path.join(dir, e.name));
  }
  const bases = [
    import.meta.url,
    ...(process.env.PUPPETEER_CORE_DIR ? [`file://${process.env.PUPPETEER_CORE_DIR}/`] : []),
    ...siblings.map((d) => `file://${d}/`),
  ];
  for (const b of bases) {
    try {
      puppeteer = createRequire(b)('puppeteer-core');
      break;
    } catch {
      /* 换下一个位置 */
    }
  }
}
if (!puppeteer) {
  console.error('未找到 puppeteer-core（可用 PUPPETEER_CORE_DIR 指定）');
  process.exit(1);
}

const arg = (k, d) => {
  const a = process.argv.find((x) => x.startsWith(`--${k}=`));
  return a ? a.slice(k.length + 3) : d;
};
const BASE = arg('base', 'http://127.0.0.1:5173/');
const OUT = arg('out', '/tmp/m3-shot.png');
const W = Number(arg('w', 1440));
const H = Number(arg('h', 900));
const WAIT = Number(arg('wait', 14000));
const QUERY = arg('q', '');

const browser = await puppeteer.launch({
  executablePath: CHROME,
  headless: 'shell',
  args: ['--no-sandbox', '--enable-gpu', '--use-gl=angle', '--enable-webgl', '--ignore-gpu-blocklist', '--enable-unsafe-swiftshader'],
  defaultViewport: { width: W, height: H, deviceScaleFactor: 1 },
});
const page = await browser.newPage();
const logs = [];
page.on('console', (m) => logs.push(m.type() + ': ' + m.text()));
page.on('pageerror', (e) => logs.push('pageerror: ' + e.message + '\n' + (e.stack || '')));
const url = BASE + (QUERY ? (QUERY.startsWith('?') ? QUERY : '?' + QUERY) : '');
await page.goto(url, { waitUntil: 'networkidle2', timeout: 60000 });
// 等车模加载完（公告是 init 之后才挂上的，先等模型再关公告，否则关了个寂寞）
await page.waitForFunction(() => window.__app && window.__app.car, { timeout: 60000 }).catch(() => {});
await new Promise((r) => setTimeout(r, 1500));
// 关掉开场的体验公告弹窗
await page.evaluate(() => {
  const btns = [...document.querySelectorAll('button')];
  const b = btns.find((x) => /开始体验|知道了|关闭/.test(x.textContent || ''));
  if (b) b.click();
});
await new Promise((r) => setTimeout(r, 600));
await page.evaluate(() => {
  document.querySelectorAll('.notice').forEach((el) => el.remove());
});
await new Promise((r) => setTimeout(r, 1200));
await new Promise((r) => setTimeout(r, WAIT));

// 车模加载完成的标志：加载遮罩消失
const state = await page.evaluate(() => {
  const ld = document.querySelector('#loading');
  const err = document.querySelector('#err');
  return {
    loadingVisible: ld ? getComputedStyle(ld).display !== 'none' : null,
    errorText: err ? err.textContent.slice(0, 600) : '',
    logs: (window.__logs || []).slice(-40),
    title: document.title,
  };
});
await page.screenshot({ path: OUT });
console.log('saved', OUT);
console.log('title:', state.title);
console.log('loadingOverlayVisible:', state.loadingVisible);
if (state.errorText) console.log('PAGE ERROR:\n' + state.errorText);
console.log('--- console (last 60) ---');
console.log(logs.slice(-60).join('\n'));
console.log('--- window.__logs (last 25) ---');
console.log((state.logs || []).join('\n'));
await browser.close();
