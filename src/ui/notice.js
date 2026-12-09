// 体验公告：进站先弹一个版本提示框，几句话说清这次更新了什么，关掉即可上手体验。
//
// 支持多个版本：每页一个版本，手机上左右滑动切换，桌面上用左右按钮 / 方向键切换。
// 单独成文件，方便开源后每次发版只改 NOTICES 数组里的一条内容。
// 走的是纯 DOM，不依赖 three 或任何渲染状态。

/**
 * 历次版本公告内容（按时间从早到晚排列）。
 * 发版时在数组末尾追加一条即可，不用改别的地方。
 */
export const NOTICES = [
  {
    version: 'v1.1',
    date: '2026-12-07',
    title: '本次更新',
    lead: '这一版把整套界面重做成多设备自适应，手机、平板、电脑、大屏都能正常看车。',
    points: [
      '手机只显示车模，左右面板收在两侧，点边缘拉手展开',
      '每个视角重新取景，车身不再被面板或工具栏压住',
      '修复尾翼导致的地面阴影异常、开关滑块不滑动等问题',
    ],
    cta: '开始体验',
  },
  {
    version: 'v1.2',
    date: '2026-12-07',
    title: '中控屏音乐',
    lead: '这一版给车内中控屏加了音乐播放，进去就能听。',
    points: [
      '进到车内视角点一下中控屏，打开「音乐」应用即可播放',
      '音轨由 WebAudio 程序合成，有声音，仓库不含任何音频文件',
      '屏幕上的播放 / 暂停用屏内按钮或空格键，Model 3 支持',
    ],
    cta: '开始体验',
  },
  {
    version: 'v1.3',
    date: '2026-12-09',
    title: '特斯拉 Model 3',
    lead: '这一版把整车换成了 Model 3：沿用同一套交互代码，只替换车型配置与 3D 模型。',
    points: [
      '3D 模型来自 Sketchfab《Tesla 2018 Model 3》（作者 Ameer Studio），CC BY 4.0 授权，仓库内附署名与许可说明',
      '模型中所有特斯拉「T」标识（引擎盖 / 尾门 / 方向盘 / 轮毂）均已移除，本工程与 Tesla, Inc. 无任何隶属或授权关系',
      '左侧参数与右侧「官方配置」全部换成 Model 3 的真实数据（续航、充电、配置版本）',
      '座舱交互、热点讲解、配色切换等能力全部保留',
    ],
    cta: '开始体验',
  },
];

/** 兼容旧引用：指向最新一版公告。 */
export const NOTICE = NOTICES[NOTICES.length - 1];

const esc = (s) => String(s).replace(/[&<>"]/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' }[c]));

function pageHtml(n) {
  return `
    <section class="notice-page" data-version="${esc(n.version)}">
      <div class="notice-head">
        <span class="notice-tag">${esc(n.version)}</span>
        <span class="notice-date">${esc(n.date)}</span>
      </div>
      <h3 class="notice-title">${esc(n.title)}</h3>
      <p class="notice-lead">${esc(n.lead)}</p>
      <ul class="notice-points">${n.points.map((p) => `<li>${esc(p)}</li>`).join('')}</ul>
    </section>
  `;
}

/**
 * 显示公告（多页，可左右滑动切换版本）。
 * @param {HTMLElement} root 挂载容器
 * @param {object} opts { notices, onClose }
 * @returns {{ el: HTMLElement, close: () => void, goto: (i:number)=>void, index: ()=>number }}
 */
export function showNotice(root, opts = {}) {
  const list = (opts.notices || NOTICES).filter(Boolean);
  const pages = list.length ? list : [NOTICE];
  const multi = pages.length > 1;

  const el = document.createElement('div');
  el.className = 'notice';
  el.setAttribute('role', 'dialog');
  el.setAttribute('aria-modal', 'true');
  el.setAttribute('aria-label', pages[0].title);
  el.innerHTML = `
    <div class="notice-backdrop"></div>
    <div class="notice-box">
      <div class="notice-viewport">
        <div class="notice-track" style="--n:${pages.length}">${pages.map(pageHtml).join('')}</div>
      </div>
      <div class="notice-nav${multi ? '' : ' is-single'}">
        <button class="notice-arrow notice-prev" type="button" aria-label="上一版本">‹</button>
        <div class="notice-dots">${pages.map((n, i) => `<button class="notice-dot" type="button" data-i="${i}" aria-label="${esc(n.version)}"></button>`).join('')}</div>
        <button class="notice-arrow notice-next" type="button" aria-label="下一版本">›</button>
      </div>
      <button class="notice-cta" type="button">${esc(pages[0].cta || '开始体验')}</button>
      <div class="notice-hint">${multi ? '左右滑动切换版本，按 Esc 也可以关闭' : '按 Esc 也可以关闭'}</div>
    </div>
  `;
  root.appendChild(el);

  const track = el.querySelector('.notice-track');
  const cta = el.querySelector('.notice-cta');
  const dots = [...el.querySelectorAll('.notice-dot')];
  let index = 0;

  const goto = (i) => {
    index = Math.max(0, Math.min(pages.length - 1, i));
    // 每页宽度 = 100% 视口宽，轨道宽 = 100% 视口，所以第 n 页要位移 n 个整屏宽
    track.style.transform = `translateX(-${index * 100}%)`;
    dots.forEach((d, k) => d.classList.toggle('on', k === index));
    cta.textContent = pages[index].cta || '开始体验';
    el.setAttribute('aria-label', pages[index].title);
    el.querySelector('.notice-prev').disabled = index === 0;
    el.querySelector('.notice-next').disabled = index === pages.length - 1;
  };

  let closed = false;
  const close = () => {
    if (closed) return;
    closed = true;
    el.classList.add('closing');
    // 过渡结束后彻底移除，避免残留元素挡住画布的交互
    setTimeout(() => el.remove(), 320);
    document.removeEventListener('keydown', onKey);
    opts.onClose?.();
  };
  const onKey = (e) => {
    if (e.key === 'Escape') close();
    else if (multi && e.key === 'ArrowLeft') goto(index - 1);
    else if (multi && e.key === 'ArrowRight') goto(index + 1);
  };

  cta.onclick = close;
  el.querySelector('.notice-backdrop').onclick = close;
  el.querySelector('.notice-prev').onclick = () => goto(index - 1);
  el.querySelector('.notice-next').onclick = () => goto(index + 1);
  dots.forEach((d) => { d.onclick = () => goto(Number(d.dataset.i)); });
  document.addEventListener('keydown', onKey);

  // 触屏左右滑动切换版本
  const vp = el.querySelector('.notice-viewport');
  let sx = 0, sy = 0, tracking = false;
  vp.addEventListener('pointerdown', (e) => {
    if (!multi) return;
    tracking = true; sx = e.clientX; sy = e.clientY;
  });
  vp.addEventListener('pointerup', (e) => {
    if (!tracking) return;
    tracking = false;
    const dx = e.clientX - sx, dy = e.clientY - sy;
    if (Math.abs(dx) > 40 && Math.abs(dx) > Math.abs(dy)) goto(index + (dx < 0 ? 1 : -1));
  });
  vp.addEventListener('pointercancel', () => { tracking = false; });

  goto(0);
  // 让按钮直接拿到焦点，键盘用户可以直接回车关闭
  requestAnimationFrame(() => cta?.focus());

  return { el, close, goto, index: () => index };
}
