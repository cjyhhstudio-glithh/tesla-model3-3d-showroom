#!/usr/bin/env node
// 多视口验证：在手机 / 平板 / 笔电 / 展厅大屏下真实打开页面，截图并断言关键行为。
//
// 用法：
//   node scripts/serve.mjs 5207 &
//   node scripts/verify-responsive.mjs --base=http://127.0.0.1:5207/ --out=/tmp/p7-shots
//
// 检查项：
//   · 页面无控制台报错、加载完成
//   · ≤1023px：左右面板默认收起，边缘拉手常驻可见
//   · ≥1024px：左右面板常驻可见
//   · 手机竖屏：热点默认关闭、顶栏折行、车模不被裁切
//   · 抽屉互斥：开一侧时另一侧关闭
//   · 缩放窗口（改宽度）后布局重新取景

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
  for (const base of bases) {
    try {
      puppeteer = createRequire(base)('puppeteer-core');
      break;
    } catch {
      /* 换下一个位置 */
    }
  }
}
if (!puppeteer) {
  console.error('未找到 puppeteer-core');
  process.exit(1);
}

const arg = (k, d) => {
  const a = process.argv.find((x) => x.startsWith(`--${k}=`));
  return a ? a.slice(k.length + 3) : d;
};
const BASE = arg('base', 'http://127.0.0.1:5207/');
const OUT = arg('out', '/tmp/p7-shots');

const FULL_VIEWPORTS = [
  { name: '01-手机竖屏', w: 390, h: 844, dpr: 3, mobile: true, touch: true },
  { name: '02-手机横屏', w: 844, h: 390, dpr: 3, mobile: true, touch: true },
  { name: '03-平板竖屏', w: 820, h: 1180, dpr: 2, mobile: true, touch: true },
  { name: '04-平板横屏', w: 1180, h: 820, dpr: 2, mobile: true, touch: true },
  { name: '05-笔电', w: 1440, h: 900, dpr: 2 },
  { name: '06-1080p', w: 1920, h: 1080, dpr: 1 },
  { name: '07-2560p', w: 2560, h: 1440, dpr: 1 },
];
// CI 上没有 GPU，走的是 swiftshader 纯软件渲染，7 个视口全跑要十几分钟；
// 所以 CI 只跑「手机竖屏 + 笔电」两个代表视口，完整 7 视口在本地跑（README 有说明）。
const CI_QUICK = !!process.env.CI && process.env.CI !== 'false';
// CI 上没有 GPU，走 swiftshader 纯软件渲染，像素量直接决定耗时，
// 所以 CI 下只跑两个代表视口并把 dpr 压到 1（本地跑完整 7 视口 + 原始 dpr）。
const VIEWPORTS = CI_QUICK
  ? FULL_VIEWPORTS.filter((v) => v.name === '01-手机竖屏' || v.name === '05-笔电').map((v) => ({ ...v, dpr: 1 }))
  : FULL_VIEWPORTS;
if (CI_QUICK) console.log('CI 模式：只跑 ' + VIEWPORTS.map((v) => v.name).join(' / ') + '（软件渲染，dpr=1；完整 7 视口请在本地跑）');

fs.mkdirSync(OUT, { recursive: true });

const results = [];
const ok = (name, pass, detail = '') => {
  results.push({ name, pass, detail });
  console.log(`${pass ? '  ✓' : '  ✗'} ${name}${detail ? ' — ' + detail : ''}`);
};

const browser = await puppeteer.launch({
  executablePath: CHROME,
  headless: 'new',
  args: [
    '--no-sandbox',
    '--disable-dev-shm-usage',
    '--enable-unsafe-swiftshader',
    '--use-gl=angle',
    '--enable-webgl',
    '--ignore-gpu-blocklist',
    '--hide-scrollbars',
  ],
});

for (const vp of VIEWPORTS) {
  console.log(`\n▶ ${vp.name}  ${vp.w}×${vp.h} @${vp.dpr}x`);
  const page = await browser.newPage();
  const errors = [];
  page.on('console', (m) => {
    if (m.type() === 'error') errors.push(m.text());
  });
  page.on('pageerror', (e) => errors.push('pageerror: ' + e.message));
  await page.setViewport({
    width: vp.w,
    height: vp.h,
    deviceScaleFactor: vp.dpr,
    isMobile: !!vp.mobile,
    hasTouch: !!vp.touch,
  });
  await page.goto(BASE, { waitUntil: 'domcontentloaded', timeout: 60000 });

  // ── 公告弹窗：应先于一切出现，关掉后不残留、不挡交互 ──
  const notice = await page.evaluate(() => {
    const el = document.querySelector('.notice');
    if (!el) return { present: false };
    const box = el.querySelector('.notice-box');
    const cta = el.querySelector('.notice-cta');
    const b = box.getBoundingClientRect();
    const cb = cta.getBoundingClientRect();
    return {
      present: true,
      visible: getComputedStyle(el).display !== 'none' && parseFloat(getComputedStyle(el).opacity) > 0.05,
      zIndex: getComputedStyle(el).zIndex,
      aboveLoading: Number(getComputedStyle(el).zIndex) > 40,
      text: el.querySelector('.notice-lead')?.textContent?.trim().slice(0, 40),
      points: el.querySelectorAll('.notice-points li').length,
      boxInView: b.left >= 0 && b.right <= innerWidth && b.top >= 0 && b.bottom <= innerHeight,
      ctaReachable: cb.width > 40 && cb.height >= 32 && cb.bottom <= innerHeight && cb.top >= 0,
      ctaLabel: cta.textContent.trim(),
    };
  });
  ok(`${vp.name} 公告弹窗出现`, notice.present && notice.visible, notice.present ? `z=${notice.zIndex}` : '未找到');
  ok(`${vp.name} 公告盖在加载遮罩之上`, notice.aboveLoading === true, `z=${notice.zIndex}`);
  ok(`${vp.name} 公告内容完整`, notice.text && notice.points >= 2, `要点 ${notice.points} 条`);
  ok(`${vp.name} 公告框在视口内`, notice.boxInView === true);
  ok(`${vp.name} 公告按钮可点`, notice.ctaReachable === true, notice.ctaLabel);
  // 多版本公告：左右滑动 / 箭头都能切换版本
  const multi = await page.evaluate(() => {
    const el = document.querySelector('.notice');
    if (!el) return { count: 0 };
    const pages = [...el.querySelectorAll('.notice-page')];
    const dots = [...el.querySelectorAll('.notice-dot')];
    const onIdx = () => dots.findIndex((d) => d.classList.contains('on'));
    const versions = pages.map((p) => p.dataset.version);
    const vp = el.querySelector('.notice-viewport');
    const swipe = (x0, x1) => {
      vp.dispatchEvent(new PointerEvent('pointerdown', { clientX: x0, clientY: 200, bubbles: true }));
      vp.dispatchEvent(new PointerEvent('pointerup', { clientX: x1, clientY: 202, bubbles: true }));
    };
    // 箭头：第 1 页 → 第 2 页（不写死总页数，公告有几版都能测）
    el.querySelector('.notice-next')?.click();
    const afterNext = { i: onIdx(), tag: pages[1]?.querySelector('.notice-tag')?.textContent?.trim() };
    el.querySelector('.notice-prev')?.click();
    const backToFirst = onIdx();
    // 滑动：从第 1 页出发，左滑到下一版、右滑回上一版
    swipe(300, 120);            // 左滑 → 下一版
    const afterSwipeNext = { i: onIdx() };
    swipe(120, 300);            // 右滑 → 上一版
    const afterSwipePrev = { i: onIdx() };
    // 翻到第 2 页后，当前页应与视口左边缘对齐，其余页必须移出可视区
    // （测量的瞬间关掉过渡动画，否则量到的是动画中途的位置）
    const track = vp.querySelector('.notice-track');
    track.style.transition = 'none';
    el.querySelector('.notice-next')?.click();
    const cur = onIdx();
    const vr = vp.getBoundingClientRect();
    const pcur = pages[cur].getBoundingClientRect();
    const others = pages.map((p, i) => ({ i, r: p.getBoundingClientRect() })).filter((o) => o.i !== cur);
    const aligned = Math.abs(pcur.left - vr.left) < 2 && pcur.right <= vr.right + 2 &&
      others.every((o) => o.r.right <= vr.left + 2 || o.r.left >= vr.right - 2);
    const alignInfo = `cur=${cur} p${cur}.left=${pcur.left.toFixed(0)} vp.left=${vr.left.toFixed(0)}`;
    el.querySelector('.notice-prev')?.click();
    return { count: pages.length, versions, afterNext, backToFirst, afterSwipeNext, afterSwipePrev, aligned, alignInfo };
  });
  ok(`${vp.name} 公告含多个版本`, multi.count >= 2, `${multi.count} 页：${multi.versions.join(' / ')}`);
  ok(`${vp.name} 公告箭头切版本`, multi.afterNext && multi.afterNext.i === 1, `切到 ${multi.afterNext?.tag}`);
  ok(`${vp.name} 公告翻页后当前页对齐且不串页`, multi.aligned === true, multi.alignInfo || '');
  ok(`${vp.name} 公告左右滑动切版本`,
    multi.afterSwipeNext?.i === 1 && multi.afterSwipePrev?.i === 0 && multi.backToFirst === 0,
    `左滑→${multi.afterSwipeNext?.i} 右滑→${multi.afterSwipePrev?.i}`);

  // 关掉公告，等它真正从 DOM 移除
  await page.evaluate(() => document.querySelector('.notice-cta')?.click());
  await page.waitForFunction(() => !document.querySelector('.notice'), { timeout: 5000, polling: 100 }).catch(() => {});
  const afterClose = await page.evaluate(() => ({ stillThere: !!document.querySelector('.notice') }));
  ok(`${vp.name} 公告关闭后移除`, afterClose.stillThere === false, afterClose.stillThere ? '仍在 DOM' : '已移除');

  // 等待模型加载完成
  let loaded = false;
  try {
    await page.waitForFunction(
      () => window.__app && window.__app.car && !window.__app._loading && document.getElementById('loading')?.classList.contains('hidden'),
      { timeout: 90000, polling: 400 },
    );
    loaded = true;
  } catch {
    /* 下面的断言会报告失败 */
  }
  ok(`${vp.name} 模型加载完成`, loaded);

  // 虚拟时钟步进，让相机飞行到位
  await page.evaluate(() => window.__app?.step(1 / 60, 120));
  await new Promise((r) => setTimeout(r, 600));

  const state = await page.evaluate(() => {
    const q = (s) => document.querySelector(s);
    const vis = (el) => {
      if (!el) return false;
      const r = el.getBoundingClientRect();
      const st = getComputedStyle(el);
      return r.width > 0 && r.height > 0 && st.visibility !== 'hidden' && st.display !== 'none' && parseFloat(st.opacity) > 0.05;
    };
    const onScreen = (el) => {
      if (!el) return false;
      const r = el.getBoundingClientRect();
      return r.right > 0 && r.left < window.innerWidth && r.bottom > 0 && r.top < window.innerHeight;
    };
    const info = q('#infoPanel');
    const ctl = q('#ctlPanel');
    const tabInfo = q('#tabInfo');
    const tabCtl = q('#tabCtl');
    const canvas = q('#stage canvas');
    // 车模在屏幕上的投影包围盒：热点坐标系不可靠，直接用 3D 包围盒投影
    let carRect = null;
    const app = window.__app;
    if (app?.car && app.stage?.camera) {
      const THREE = app.THREE;
      const b = app.car.bounds;
      const pts = [];
      for (const x of [b.min.x, b.max.x]) for (const y of [b.min.y, b.max.y]) for (const z of [b.min.z, b.max.z]) {
        const v = new THREE.Vector3(x, y, z).project(app.stage.camera);
        pts.push({ x: (v.x * 0.5 + 0.5) * window.innerWidth, y: (-v.y * 0.5 + 0.5) * window.innerHeight });
      }
      const xs = pts.map((p) => p.x);
      const ys = pts.map((p) => p.y);
      carRect = {
        left: Math.min(...xs),
        right: Math.max(...xs),
        top: Math.min(...ys),
        bottom: Math.max(...ys),
        w: Math.max(...xs) - Math.min(...xs),
        h: Math.max(...ys) - Math.min(...ys),
      };
    }
    return {
      innerW: window.innerWidth,
      innerH: window.innerHeight,
      compact: document.body.classList.contains('compact'),
      infoVisible: vis(info) && onScreen(info),
      ctlVisible: vis(ctl) && onScreen(ctl),
      infoShown: info?.classList.contains('show'),
      ctlShown: ctl?.classList.contains('show'),
      tabInfoVisible: vis(tabInfo),
      tabCtlVisible: vis(tabCtl),
      scrimOn: q('#scrim')?.classList.contains('on'),
      hotspotsDisplay: q('#hotspots')?.style.display,
      hotspotCount: document.querySelectorAll('.hotspot').length,
      topbarH: q('.topbar')?.getBoundingClientRect().height,
      modelsRect: q('.models')?.getBoundingClientRect(),
      viewbarRect: q('.viewbar')?.getBoundingClientRect(),
      canvasW: canvas?.getBoundingClientRect().width,
      canvasH: canvas?.getBoundingClientRect().height,
      carRect,
      panelRects: {
        info: (() => { const el = q('#infoPanel'); if (!el) return null; const b = el.getBoundingClientRect(); return { left: b.left, right: b.right, top: b.top, bottom: b.bottom }; })(),
        ctl: (() => { const el = q('#ctlPanel'); if (!el) return null; const b = el.getBoundingClientRect(); return { left: b.left, right: b.right, top: b.top, bottom: b.bottom }; })(),
      },
      docScrollW: document.documentElement.scrollWidth,
    };
  });

  const compact = state.innerW <= 1023;
  ok(
    `${vp.name} 断点判定`,
    compact === state.compact,
    `innerW=${state.innerW} compact=${state.compact}`,
  );

  if (compact) {
    ok(`${vp.name} 面板默认收起`, !state.infoVisible && !state.ctlVisible, `info=${state.infoVisible} ctl=${state.ctlVisible}`);
    ok(`${vp.name} 边缘拉手可见`, state.tabInfoVisible && state.tabCtlVisible, `info=${state.tabInfoVisible} ctl=${state.tabCtlVisible}`);
  } else {
    ok(`${vp.name} 面板常驻两侧`, state.infoVisible && state.ctlVisible, `info=${state.infoVisible} ctl=${state.ctlVisible}`);
  }

  if (vp.w <= 640 || vp.h <= 520) {
    ok(`${vp.name} 热点默认关闭`, state.hotspotsDisplay === 'none', `display=${state.hotspotsDisplay} count=${state.hotspotCount}`);
  }

  // 车模不被裁切：投影包围盒应在视口内
  if (state.carRect) {
    const r = state.carRect;
    const inside = r.left >= -2 && r.right <= state.innerW + 2 && r.top >= -2 && r.bottom <= state.innerH + 2;
    const fill = r.w / state.innerW;
    ok(
      `${vp.name} 整车未被裁切`,
      inside,
      `投影 x[${r.left.toFixed(0)},${r.right.toFixed(0)}] y[${r.top.toFixed(0)},${r.bottom.toFixed(0)}] 视口 ${state.innerW}×${state.innerH}`,
    );
    if (compact) {
      // 手机横屏屏幕矮，横向是富余方向，只要求车模占满竖向即可
      const minFill = vp.h <= 520 ? 0.55 : 0.6;
      ok(`${vp.name} 车模占屏宽度≥${(minFill * 100).toFixed(0)}%`, fill >= minFill, `占屏 ${(fill * 100).toFixed(0)}%`);
    }
  }

  ok(`${vp.name} 无横向溢出`, state.docScrollW <= state.innerW + 1, `scrollW=${state.docScrollW}`);

  // 车身不能被侧面板或底部视角栏压住
  if (state.carRect) {
    const r = state.carRect;
    const overlaps = [];
    if (!compact && state.panelRects) {
      for (const [name, pr] of Object.entries(state.panelRects)) {
        if (pr && r.left < pr.right && r.right > pr.left && r.top < pr.bottom && r.bottom > pr.top) {
          overlaps.push(`${name} 遮挡 ${(pr.right - r.left).toFixed(0)}px`);
        }
      }
    }
    if (state.viewbarRect && r.bottom > state.viewbarRect.top && r.right > state.viewbarRect.left && r.left < state.viewbarRect.right) {
      overlaps.push(`视角栏遮挡 ${(r.bottom - state.viewbarRect.top).toFixed(0)}px`);
    }
    ok(`${vp.name} 车身未被面板/视角栏遮挡`, overlaps.length === 0, overlaps.join(' | ') || '无遮挡');
  }

  // 抽屉互斥（紧凑模式）
  if (compact) {
    const inter = await page.evaluate(() => {
      const click = (id) => document.getElementById(id).click();
      click('tabInfo');
      const a = document.getElementById('infoPanel').classList.contains('show');
      const b = document.getElementById('ctlPanel').classList.contains('show');
      click('tabCtl');
      const a2 = document.getElementById('infoPanel').classList.contains('show');
      const b2 = document.getElementById('ctlPanel').classList.contains('show');
      const scrim = document.getElementById('scrim').classList.contains('on');
      return { a, b, a2, b2, scrim };
    });
    ok(`${vp.name} 抽屉互斥`, inter.a && !inter.b && !inter.a2 && inter.b2 && inter.scrim, JSON.stringify(inter));
    await page.evaluate(() => window.__app?.step(1 / 60, 60));
    await new Promise((r) => setTimeout(r, 500));
    await page.screenshot({ path: path.join(OUT, vp.name + '-抽屉.png') });
    await page.evaluate(() => {
      document.getElementById('scrim').click();
      window.__app?.step(1 / 60, 30);
    });
  }

  await page.evaluate(() => window.__app?.step(1 / 60, 60));
  await new Promise((r) => setTimeout(r, 400));
  await page.screenshot({ path: path.join(OUT, vp.name + '.png') });

  // 加载完成、热点已就位后，确认画布可以正常接收交互（公告不该有残留遮挡）
  const canvasHit = await page.evaluate(() => {
    const c = document.querySelector('#stage canvas');
    if (!c) return { ok: false, why: '无画布' };
    const r = c.getBoundingClientRect();
    // 找一个既不在热点层也不在面板上的点
    const hit = document.elementFromPoint(r.left + r.width * 0.5, r.top + r.height * 0.22);
    return { ok: hit === c, why: hit?.tagName + '.' + (hit?.className || '') };
  });
  ok(`${vp.name} 关闭后画布可正常交互`, canvasHit.ok === true, canvasHit.why);

  ok(`${vp.name} 控制台无报错`, errors.length === 0, errors.slice(0, 3).join(' | '));

  // 逐个车外视角检查：车身不被面板 / 视角栏遮挡，也不被裁切
  for (const view of ['side', 'top', 'front', 'rear34', 'chassis']) {
    const r2 = await page.evaluate(async (v) => {
      window.__app.goView(v, 0.01);
      window.__app.step(1 / 60, 90);
      const app = window.__app;
      const THREE = app.THREE;
      const b = app.car.bounds;
      const pts = [];
      for (const x of [b.min.x, b.max.x]) for (const y of [b.min.y, b.max.y]) for (const z of [b.min.z, b.max.z]) {
        const p = new THREE.Vector3(x, y, z).project(app.stage.camera);
        pts.push({ x: (p.x * 0.5 + 0.5) * innerWidth, y: (-p.y * 0.5 + 0.5) * innerHeight });
      }
      const xs = pts.map((p) => p.x);
      const ys = pts.map((p) => p.y);
      const rect = { l: Math.min(...xs), r: Math.max(...xs), t: Math.min(...ys), b: Math.max(...ys) };
      const box = (sel) => {
        const e = document.querySelector(sel);
        if (!e) return null;
        const b = e.getBoundingClientRect();
        return { left: b.left, right: b.right, top: b.top, bottom: b.bottom };
      };
      const ov = [];
      for (const [n, sel] of [['info', '#infoPanel'], ['ctl', '#ctlPanel']]) {
        const p = box(sel);
        if (p && rect.l < p.right && rect.r > p.left && rect.t < p.bottom && rect.b > p.top) ov.push(n);
      }
      const vb = box('.viewbar');
      if (vb && rect.b > vb.top && rect.r > vb.left && rect.l < vb.right) ov.push('viewbar');
      return { ov, clipped: rect.l < -2 || rect.r > innerWidth + 2 || rect.t < -2 || rect.b > innerHeight + 2, rect };
    }, view);
    ok(`${vp.name} 视角「${view}」无遮挡无裁切`, r2.ov.length === 0 && !r2.clipped, r2.ov.join(',') || (r2.clipped ? '被裁切' : 'ok'));
  }

  await page.close();
}

// ── 缩放窗口：改变宽度后布局应重新取景 ──
console.log('\n▶ 窗口缩放重取景');
{
  const page = await browser.newPage();
  await page.setViewport({ width: 1440, height: 900, deviceScaleFactor: 1 });
  await page.goto(BASE, { waitUntil: 'domcontentloaded', timeout: 60000 });
  await page.waitForFunction(() => window.__app?.car && !window.__app._loading, { timeout: 90000, polling: 400 });
  await page.evaluate(() => window.__app?.step(1 / 60, 120));
  const before = await page.evaluate(() => ({ d: window.__app.stage.camera.position.length(), compact: document.body.classList.contains('compact') }));
  await page.setViewport({ width: 480, height: 900, deviceScaleFactor: 1, isMobile: true, hasTouch: true });
  await new Promise((r) => setTimeout(r, 900));
  await page.evaluate(() => window.__app?.step(1 / 60, 120));
  const after = await page.evaluate(() => ({
    d: window.__app.stage.camera.position.length(),
    compact: document.body.classList.contains('compact'),
    infoVisible: (() => {
      const el = document.getElementById('infoPanel');
      const st = getComputedStyle(el);
      return parseFloat(st.opacity) > 0.05 && el.getBoundingClientRect().right > 0;
    })(),
  }));
  ok('缩放后进入紧凑模式并收起面板', after.compact && !after.infoVisible, JSON.stringify(after));
  ok('缩放后相机重新取景', Math.abs(after.d - before.d) > 0.5, `${before.d.toFixed(2)} → ${after.d.toFixed(2)}`);
  await page.screenshot({ path: path.join(OUT, '08-桌面缩到手机宽.png') });
  await page.close();
}

await browser.close();

const failed = results.filter((r) => !r.pass);
console.log(`\n${'─'.repeat(56)}`);
console.log(`通过 ${results.length - failed.length} / ${results.length}`);
if (failed.length) {
  console.log('失败项：');
  for (const f of failed) console.log(`  ✗ ${f.name} — ${f.detail}`);
  process.exit(1);
}
console.log('截图目录：' + OUT);
