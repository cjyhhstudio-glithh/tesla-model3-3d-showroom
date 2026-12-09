// 界面层：顶栏车型切换、左侧信息面板、右侧控制面板、底部视角栏、热点与字幕。
import { OFFICIAL } from '../models/official.js';
import { CITIES } from '../data/airquality.js';
import { showNotice } from './notice.js';
import { assetUrl } from '../core/assetbase.js';
const ICON = {
  play: '<svg viewBox="0 0 16 16" fill="currentColor"><path d="M4.5 2.8v10.4a.6.6 0 0 0 .92.5l8-5.2a.6.6 0 0 0 0-1L5.42 2.3a.6.6 0 0 0-.92.5z"/></svg>',
  pin: '<svg viewBox="0 0 16 16" fill="none" stroke="currentColor" stroke-width="1.4"><path d="M8 14s4.5-4.1 4.5-7.6A4.5 4.5 0 0 0 3.5 6.4C3.5 9.9 8 14 8 14z"/><circle cx="8" cy="6.4" r="1.6"/></svg>',
  camera: '<svg viewBox="0 0 16 16" fill="none" stroke="currentColor" stroke-width="1.4"><path d="M2 5.2h2.2l1-1.7h5.6l1 1.7H14v7.6H2z"/><circle cx="8" cy="9" r="2.3"/></svg>',
  full: '<svg viewBox="0 0 16 16" fill="none" stroke="currentColor" stroke-width="1.4"><path d="M2.5 6V2.5H6M10 2.5h3.5V6M13.5 10v3.5H10M6 13.5H2.5V10"/></svg>',
  x: '<svg viewBox="0 0 20 20" fill="none" stroke="currentColor" stroke-width="2"><path d="M5 5l10 10M15 5L5 15"/></svg>',
};

const esc = (s) => String(s).replace(/[&<>"]/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' })[c]);

export class UI {
  constructor(app, root) {
    this.app = app;
    this.root = root;
    this.hotspots = [];
    this.card = null;
    this._cities = CITIES;
    this._build();
    // 进站先弹版本公告：盖在加载遮罩之上，关掉即可上手体验
    this.notice = showNotice(this.root);
  }

  _build() {
    this.root.innerHTML = `
      <header class="topbar">
        <div class="brand">
          <div class="mark"><svg viewBox="0 0 20 20" fill="none" stroke="#7fbfff" stroke-width="2.2" stroke-linecap="round"><path d="M4 4l12 12M16 4L4 16"/></svg></div>
          <div><div class="title">特斯拉 Model 3 · 3D 结构可视化</div><div class="sub">座舱交互演示 · CC BY 4.0 开源 3D 模型</div></div>
        </div>
        <nav class="models" id="modelTabs"></nav>
        <div class="actions">
          <button id="btnTour" title="自动导览">${ICON.play}<span>自动导览</span></button>
          <button id="btnHot" class="on" title="显示/隐藏热点">${ICON.pin}<span>热点</span></button>
          <button id="btnShot" title="保存截图">${ICON.camera}<span>截图</span></button>
          <button id="btnFull" title="全屏">${ICON.full}</button>
        </div>
      </header>
      <div class="scrim" id="scrim"></div>
      <button class="panel-tab left" id="tabInfo" aria-label="车型信息" aria-expanded="false">车型信息</button>
      <button class="panel-tab right" id="tabCtl" aria-label="控制台" aria-expanded="false">控制台</button>
      <aside class="panel left" id="infoPanel"><button class="panel-close floating" id="closeInfo" aria-label="关闭">×</button><div class="scroll" id="infoBody"></div></aside>
      <aside class="panel right" id="ctlPanel"><div class="ctl-head">控制台<span id="ctlModel"></span><button class="panel-close" id="closeCtl" aria-label="关闭">×</button></div><div class="scroll" id="ctlBody"></div></aside>
      <div class="hotspots" id="hotspots"></div>
      <div class="card hidden" id="hotCard"></div>
      <div class="hintbar">左键拖拽旋转 · 滚轮缩放 · 右键平移 · 点击车门可直接开关 · 车内视角点中控屏可放大操作</div>
      <div class="focusbar" id="focusBar">中控屏交互中 · 点击屏幕上的应用与控件 · 拖动环视 · 空格播放/暂停 · Esc 退出</div>
      <div class="caption" id="caption"></div>
      <footer class="viewbar" id="viewBar"></footer>
      <div class="loading" id="loading"><div class="box"><div class="ring"></div><div class="name" id="loadName"></div><div class="txt" id="loadTxt">正在加载 3D 模型…</div><div class="bar"><i id="loadBar"></i></div></div></div>
    `;
    const $ = (id) => this.root.querySelector('#' + id);
    this.el = {
      tabs: $('modelTabs'), info: $('infoBody'), ctl: $('ctlBody'), ctlModel: $('ctlModel'), views: $('viewBar'), hotspots: $('hotspots'), card: $('hotCard'),
      caption: $('caption'), loading: $('loading'), loadName: $('loadName'), loadTxt: $('loadTxt'), loadBar: $('loadBar'),
      infoPanel: $('infoPanel'), ctlPanel: $('ctlPanel'), btnTour: $('btnTour'), btnHot: $('btnHot'),
      scrim: $('scrim'), tabInfo: $('tabInfo'), tabCtl: $('tabCtl'), focusBar: $('focusBar'),
    };
    $('btnTour').onclick = () => this.app.toggleTour();
    $('btnHot').onclick = () => this.app.toggleHotspots();
    $('btnShot').onclick = () => this.app.screenshot();
    $('btnFull').onclick = () => this.app.toggleFullscreen();
    // 边缘拉手 / 抽屉
    this.el.tabInfo.onclick = () => this.togglePanel('left');
    this.el.tabCtl.onclick = () => this.togglePanel('right');
    $('closeInfo').onclick = () => this.closePanel('left');
    $('closeCtl').onclick = () => this.closePanel('right');
    this.el.scrim.onclick = () => this.closePanels();
    this._mq = window.matchMedia('(max-width: 1023px)');
    this._onMq = () => this.applyLayout();
    if (this._mq.addEventListener) this._mq.addEventListener('change', this._onMq);
    else this._mq.addListener(this._onMq);
    window.addEventListener('keydown', (e) => {
      if (e.key === 'Escape') this.closePanels();
    });
    this.el.card.addEventListener('click', (e) => {
      if (e.target.closest('.x')) this.hideCard();
    });
    // 面板内的事件委托
    this.root.addEventListener('click', (e) => {
      const t = e.target.closest('[data-act]');
      if (!t) return;
      this._act(t.dataset.act, t.dataset.arg, t);
    });
    this.root.addEventListener('input', (e) => {
      const t = e.target.closest('[data-range]');
      if (!t) return;
      this._range(t.dataset.range, parseFloat(t.value), t);
    });
    this.applyLayout();
  }

  // ───────── 面板（抽屉）─────────
  /** 平板 / 手机：面板默认收起贴边，点边缘拉手展开；桌面：面板常驻两侧。 */
  applyLayout() {
    const compact = this._mq.matches;
    const was = this.compact;
    this.compact = compact;
    document.body.classList.toggle('compact', compact);
    if (compact) {
      // 进入紧凑模式：面板收起，只留边缘拉手
      this.el.infoPanel.classList.remove('show');
      this.el.ctlPanel.classList.remove('show');
      this.el.infoPanel.classList.add('hidden');
      this.el.ctlPanel.classList.add('hidden');
      this.el.scrim.classList.remove('on');
    } else {
      // 回到桌面：面板常驻
      this.el.infoPanel.classList.remove('hidden', 'show');
      this.el.ctlPanel.classList.remove('hidden', 'show');
      this.el.scrim.classList.remove('on');
    }
    this._syncTabs();
    if (was !== compact) this.app.onLayoutChange?.();
  }

  _panel(side) {
    return side === 'left' ? this.el.infoPanel : this.el.ctlPanel;
  }

  _syncTabs() {
    for (const [side, tab] of [['left', this.el.tabInfo], ['right', this.el.tabCtl]]) {
      const open = this._panel(side).classList.contains('show');
      tab.classList.toggle('on', open);
      tab.setAttribute('aria-expanded', open ? 'true' : 'false');
    }
  }

  togglePanel(side) {
    const el = this._panel(side);
    if (el.classList.contains('show')) this.closePanel(side);
    else this.openPanel(side);
  }

  openPanel(side) {
    if (!this.compact) return;
    const other = this._panel(side === 'left' ? 'right' : 'left');
    other.classList.remove('show');
    other.classList.add('hidden');
    const el = this._panel(side);
    el.classList.remove('hidden');
    el.classList.add('show');
    this.el.scrim.classList.add('on');
    this._syncTabs();
  }

  closePanel(side) {
    const el = this._panel(side);
    el.classList.remove('show');
    if (this.compact) el.classList.add('hidden');
    if (!this.el.infoPanel.classList.contains('show') && !this.el.ctlPanel.classList.contains('show')) {
      this.el.scrim.classList.remove('on');
    }
    this._syncTabs();
  }

  closePanels() {
    if (!this.compact) return;
    for (const side of ['left', 'right']) this.closePanel(side);
    this.el.scrim.classList.remove('on');
  }

  // ───────── 加载 ─────────
  setLoading(on, progress = 0, name = '', text = '') {
    clearTimeout(this._loadTimer);
    if (on) this.el.loading.classList.remove('hidden', 'gone');
    else this._loadTimer = setTimeout(() => this.el.loading.classList.add('gone'), 600); // 过渡不推进时也一定隐藏
    this.el.loading.classList.toggle('hidden', !on);
    if (name) this.el.loadName.textContent = name;
    if (text) this.el.loadTxt.textContent = text;
    this.el.loadBar.style.width = Math.round(Math.min(1, progress) * 100) + '%';
  }

  /**
   * 模型文件缺失（开源版不含官方模型）：给访客一个可读的说明，
   * 而不是丢一个原始报错。线上 Pages 演示必然走这条路。
   */
  showAssetsMissing(def, errText) {
    let el = this.root.querySelector('.asset-missing');
    if (!el) {
      el = document.createElement('div');
      el.className = 'asset-missing';
      this.root.appendChild(el);
    }
    el.innerHTML = `
      <div class="am-box">
        <button class="am-close" type="button" aria-label="关闭">×</button>
        <div class="am-title">3D 模型文件未随仓库分发</div>
        <div class="am-lead">3D 车模来自第三方公开模型（Sketchfab《Tesla 2018 Model 3》，CC BY 4.0）。若模型文件没有随仓库分发，线上版本就没有车模可加载。</div>
        <div class="am-steps">
          <div><b>1</b> 克隆仓库</div>
          <div><b>2</b> 按 README「获取 3D 模型」把文件放进 <code>assets/models/tesla/</code></div>
          <div><b>3</b> 运行 <code>node scripts/serve.mjs</code>，本地打开就是完整整车</div>
        </div>
        <div class="am-links">
          <a href="https://sketchfab.com/3d-models/tesla-2018-model-3-5ef9b845aaf44203b6d04e2c677e444f" target="_blank" rel="noreferrer">模型原始页面（CC BY 4.0）</a>
          <a href="https://github.com/cjyhhstudio-glithh" target="_blank" rel="noreferrer">查看源码</a>
        </div>
        <div class="am-note">界面、响应式适配与体验公告都能正常看；关掉这个提示即可继续浏览界面。${errText ? '<div class="am-err">技术信息：' + esc(errText) + '</div>' : ''}</div>
      </div>
    `;
    el.classList.add('on');
    el.querySelector('.am-close').onclick = () => el.classList.remove('on');
  }

  // ───────── 车型 ─────────
  setModels(list, current) {
    this.el.tabs.innerHTML = list.map((m) => `<button data-act="model" data-arg="${m.id}" class="${m.id === current ? 'on' : ''}" data-off="${m.ready ? '' : '1'}" ${m.ready ? '' : 'disabled'} title="${esc(m.note || '')}"><i class="dot"></i>${esc(m.name)}</button>`).join('');
    const cur = this.el.tabs.querySelector('.on');
    if (cur && cur.scrollIntoView) cur.scrollIntoView({ block: 'nearest', inline: 'center' });
  }

  /** 加载期间禁用车型标签，避免重复切换。 */
  setTabsEnabled(on) {
    for (const b of this.el.tabs.children) b.disabled = !on || b.dataset.off === '1';
  }

  setInfo(spec, def) {
    const d = spec.dims;
    const rows = [
      ['尺寸', `${d.l} × ${d.w} × ${d.h} mm`],
      ['轴距', `${d.wb} mm`],
      ['后备厢', spec.trunk],
      ['风阻', spec.cd ? `Cd ${spec.cd}` : '官方未公布'],
      ['续航', spec.range],
      ['电池', spec.battery],
      ['电机', spec.motor],
      ['加速', spec.accel],
      ['补能', spec.charge],
      ['底盘', spec.chassis],
      ['智驾', spec.adas],
      ['座舱', spec.cockpit],
      ['屏幕', spec.screens],
      ['方向盘', spec.wheel],
      ['座椅', spec.seats],
      ['天幕', spec.roof],
      ['音响', spec.audio],
    ];
    const off = OFFICIAL[def.id] || {};
    const offIcon = (id, list) => {
      const o = (list || []).find((x) => x.id === id && x.kind === 'icon' && !x.livery && !x.matte);
      return o ? assetUrl(o.image) : '';
    };
    const sw = (list, act, cur, icons) =>
      list
        .map((c) => {
          const img = offIcon(c.id, icons);
          const style = img ? 'background-image:url(' + img + ');background-size:cover' : 'background:' + c.hex;
          return '<button class="swatch' + (c.id === cur ? ' on' : '') + '" data-act="' + act + '" data-arg="' + c.id + '" title="' + esc(c.name) + '"><i class="' + (c.livery ? 'livery' : '') + '" style="' + style + '"></i><span>' + esc(c.name) + '</span></button>';
        })
        .join('');
    const themes = Object.entries(def.interiorThemes || {}).map(([id, t]) => ({ id, name: t.name, hex: t.swatch || t.seat }));
    const yuan = (v) => (v ? '¥' + v.toLocaleString('zh-CN') : '标配');
    const offCard = (o) =>
      '<div class="offitem">' +
      (o.image ? '<img src="' + assetUrl(o.image) + '" alt="" loading="lazy">' : '') +
      '<div><b>' + esc(o.name) + '</b>' +
      (o.desc ? '<p>' + esc(o.desc) + '</p>' : '') +
      '<span>' + yuan(o.price) + (o.origin && o.origin !== o.price ? ' · 原价 ' + yuan(o.origin) : '') + '</span></div></div>';
    const offSec = (title, list) => '<div class="sub-title">' + title + '</div>' + (list || []).map(offCard).join('');
    // 官方轮毂：车型配置里的 3 款 + 官方词典里的名称与价格
    const wheelList = (def.wheels?.variants || []).map((v) => {
      const o = (off.wheels || []).find((x) => x.name === v.name);
      const price = o && o.price != null ? '¥' + o.price.toLocaleString('zh-CN') : '标配';
      const hex = '#' + (v.rim?.color ?? 0x8d949b).toString(16).padStart(6, '0');
      return '<div class="offitem wheel' + (v.id === def.wheels.defaultVariant ? ' on' : '') + '" data-act="wheel" data-arg="' + esc(v.id) + '">' +
        '<i class="rimdot" style="background:' + hex + '"></i>' +
        '<div><b>' + esc(v.name) + '</b>' +
        '<p>' + esc(v.desc || '') + '</p>' +
        '<span>' + price + '</span></div></div>';
    }).join('');
    // 官方机位：配置器词典里的 20 个机位 key（官方只给机位名与可调分组，不含相机变换）
    const offViewList = (off.views || []).map((v) => {
      const m = (def.officialViews || {})[v.key];
      const gs = v.groups || [];
      const g = gs.length ? gs.slice(0, 3).join(' / ') + (gs.length > 3 ? ' …' : '') : '';
      return '<button class="offview" data-act="offview" data-arg="' + esc(v.key) + '">' +
        '<b>' + esc(m ? m.zh : v.label) + '</b>' +
        '<small>' + esc(v.label) + (g ? ' · 可调 ' + esc(g) : '') + '</small></button>';
    }).join('');
    const officialViewPane =
      '<div class="tabpane" data-pane="offview">' +
      '<div class="sub-title" style="margin-top:4px">官方机位（' + (off.views || []).length + '）</div>' +
      '<div class="offviews">' + offViewList + '</div>' +
      '<div class="source">机位名称与可调分组来自特斯拉官网配置器词典 InitialConfig.Compositor.views（' + esc(off.meta?.configVersion || '') + '）。官方未公开相机变换，页面里的取景由本工程自拟，相同机位 key 指向同一取景。</div>' +
      '</div>';
    const officialPane =
      '<div class="tabpane" data-pane="official">' +
      '<div class="sub-title" style="margin-top:4px">官方在售版本</div>' +
      '<div class="offlist">' + (off.versions || []).map((v) => {
        // 每个版本的官方规格直接来自官网词典的 lexicon_specs（续航 / 0-100 / 极速）
        const t = (off.trims || []).find((x) => x.price === v.price);
        const spec = t ? [t.range, t.accel ? '0–100 ' + t.accel : '', t.topspeed].filter(Boolean).join(' · ') : '';
        const money = typeof v.price === 'number' ? '¥' + (v.price / 10000).toFixed(2) + ' 万' : '标配';
        return '<div><span>' + esc(v.name) + (spec ? '<i>' + esc(spec) + '</i>' : '') + '</span><b>' + money + '</b></div>';
      }).join('') + '</div>' +
      offSec('官方外观配色', off.colors) +
      offSec('官方内饰', (off.interiors || []).filter((o) => o.kind === 'pc')) +
      offSec('官方轮毂', off.wheels) +
      offSec('官方选装', (off.options || []).filter((o) => o.kind === 'pc')) +
      '<div class="source">配置数据整理自特斯拉官网（' + esc(off.api || off.source || '') + '）；商标与图片版权归 Tesla, Inc. 所有，价格以官网实时为准。</div>' +
      '</div>';
    this.el.info.innerHTML = `
      <div class="hero">
        <div class="row"><h1>${esc(spec.name)}</h1><span class="chip">${esc(spec.year)}</span></div>
        <div class="tag">${esc(spec.tagline)} · ${esc(spec.bodyType)}</div>
        <div class="price"><small>官方指导价</small>${esc(spec.price)}</div>
        <div class="meta">${esc(spec.launch)}<br>${esc(spec.modelNote || '')}</div>
      </div>
      <div class="tabs" id="infoTabs">
        <button class="on" data-act="tab" data-arg="param">参数</button>
        <button data-act="tab" data-arg="color">配色</button>
        <button data-act="tab" data-arg="point">亮点</button>
        <button data-act="tab" data-arg="official">官方配置</button>
        <button data-act="tab" data-arg="offview">官方机位</button>
      </div>
      <div class="tabpane on" data-pane="param">
        <dl class="kv">${rows.map(([k, v]) => `<dt>${k}</dt><dd>${esc(v)}</dd>`).join('')}</dl>
        <div class="sub-title">座舱健康</div>
        <div class="tags">${spec.health.map((h) => `<span>${esc(h)}</span>`).join('')}</div>
        <div class="sub-title">安全</div>
        <div style="font-size:12.5px;line-height:1.6;color:#cfd6de">${esc(spec.safety)}</div>
      </div>
      <div class="tabpane" data-pane="color">
        <div class="sub-title" style="margin-top:4px">外观车漆</div>
        <div class="swatches">${sw(def.colors, 'paint', def.defaultColor, off.colors)}</div>
        <div class="sub-title">内饰主题</div>
        <div class="swatches">${sw(themes, 'interior', def.defaultInterior, off.interiors)}</div>
        <div class="sub-title">官方轮毂</div>
        <div class="wheels">${wheelList}</div>
        <div class="hint">车漆名称与色值取自特斯拉官方色卡；轮毂按官方 3 款做质感差异化（社区模型只有一套轮毂几何）。3D 模型为 CC BY 4.0 的社区模型，非官方资产。</div>
      </div>
      <div class="tabpane" data-pane="point">
        <ul class="bullets">${spec.highlights.map((h) => `<li>${esc(h)}</li>`).join('')}</ul>
        <div class="source">资料来源：<a href="${esc(spec.source)}" target="_blank" rel="noreferrer">${esc(spec.source)}</a><br>参数以特斯拉官网为准（2026-12 核对）。</div>
      </div>
    `;
    this.el.info.insertAdjacentHTML('beforeend', officialPane);
    this.el.info.insertAdjacentHTML('beforeend', officialViewPane);
  }

  // ───────── 控制面板 ─────────
  setControls(def, parts) {
    this.el.ctlModel.textContent = def.name;
    const has = (id) => parts.includes(id);
    const toggle = (id, label, sub = '', on = false, cls = '') => `<div class="toggle"><span>${label}${sub ? `<small>${sub}</small>` : ''}</span><button class="switch ${cls} ${on ? 'on' : ''}" data-act="toggle" data-arg="${id}"></button></div>`;
    const off = (id) => (has(id) ? '' : ' off');
    const extra = [];
    if (has('charge')) extra.push(toggle('charge', '充电口盖'));
    if (has('spoiler')) extra.push(toggle('spoiler', '主动尾翼', '升降'));
    if (has('scissor')) extra.push(toggle('scissor', '鹏翼门', '前排剪刀门'));
    this.el.ctl.innerHTML = `
      <div class="group">
        <h3>车门与舱盖</h3>
        <div class="doorrow">
          <div class="doormap">
            <svg viewBox="0 0 150 268">
              <path class="outline" d="M52 8 C30 12 24 40 24 70 L24 214 C24 242 34 258 52 260 L98 260 C116 258 126 242 126 214 L126 70 C126 40 120 12 98 8 Z"/>
              <path class="part${off('hood')}" data-act="part" data-arg="hood" d="M52 14 C38 18 32 38 31 66 L119 66 C118 38 112 18 98 14 Z"/>
              <path class="glass" d="M33 70 L117 70 L110 96 L40 96 Z"/>
              <path class="glass" d="M40 100 L110 100 L110 182 L40 182 Z"/>
              <path class="glass" d="M40 186 L110 186 L116 206 L34 206 Z"/>
              <path class="part${off('trunk')}" data-act="part" data-arg="trunk" d="M33 210 L117 210 C117 236 110 252 98 254 L52 254 C40 252 33 236 33 210 Z"/>
              <path class="part${off('doorFL')}" data-act="part" data-arg="doorFL" d="M25 74 L38 74 L38 148 L25 148 Z"/>
              <path class="part${off('doorRL')}" data-act="part" data-arg="doorRL" d="M25 152 L38 152 L38 222 L25 222 Z"/>
              <path class="part${off('doorFR')}" data-act="part" data-arg="doorFR" d="M112 74 L125 74 L125 148 L112 148 Z"/>
              <path class="part${off('doorRR')}" data-act="part" data-arg="doorRR" d="M112 152 L125 152 L125 222 L112 222 Z"/>
              <text x="75" y="44" class="${off('hood')}">机盖</text><text x="75" y="236" class="${off('trunk')}">尾门</text>
            </svg>
          </div>
          <div class="doorside">
            <button class="btn" data-act="allOpen">全部打开</button>
            <button class="btn ghost" data-act="allClose">全部关闭</button>
            ${extra.length ? extra.join('') : '<div class="hint">点击示意图上的车门、机盖、尾门可直接开关；也可以在 3D 里点车门。</div>'}
          </div>
        </div>
      </div>
      <div class="group">
        <h3>视图</h3>
        <div class="seg" id="viewSeg">
          <button class="on" data-act="mode" data-arg="exterior">外观</button>
          <button data-act="mode" data-arg="xray">透视</button>
          <button data-act="mode" data-arg="cut">剖切</button>
          <button data-act="mode" data-arg="explode">结构</button>
        </div>
        <div class="slider" data-for="xray"><label>车身透视<b data-val>0%</b></label><input type="range" min="0" max="100" value="0" data-range="xray"></div>
        <div class="slider" data-for="cut"><label>剖切位置<b data-val>50%</b></label><input type="range" min="0" max="100" value="50" data-range="cut"><div class="seg mini" id="cutAxis"><button class="on" data-act="cutAxis" data-arg="x">横向</button><button data-act="cutAxis" data-arg="z">纵向</button><button data-act="cutAxis" data-arg="y">水平</button></div></div>
        <div class="slider" data-for="explode"><label>爆炸分解<b data-val>0%</b></label><input type="range" min="0" max="100" value="0" data-range="explode"></div>
      </div>
      <div class="group">
        <h3>座舱健康<em>概念演示</em></h3>
        ${toggle('sensors', '座舱传感器场', 'DMS / 方向盘 / 座椅 / 雷达', false, 'health')}
        ${toggle('massage', '座椅按摩', '点阵波动', false, 'health')}
        ${toggle('zeroG', '零重力姿态', '副驾', false, 'health')}
        ${toggle('air', '座舱空气净化', '气流 · PM2.5 · 滤芯', false, 'health')}
        <div class="airq" id="airQ">
          <div class="row"><span>车内 PM2.5</span><b id="aqIn">--</b><small>μg/m³</small></div>
          <div class="bar"><i id="aqInBar"></i></div>
          <div class="row"><span>车外 PM2.5</span><b id="aqOut">--</b><small>μg/m³</small></div>
          <div class="citysw" id="aqCities"></div>
          <div class="tags" id="aqTags"></div>
          <div class="note"><span id="aqSource">模拟数据 · 非实测</span><em id="aqState">未开启</em></div>
        </div>
        <div class="legend" id="legend"></div>
        <div class="vitals">
          <div class="nums"><div><b id="vHR">68</b><span>心率 bpm</span></div><div><b id="vRR">15</b><span>呼吸 次/分</span></div><div><b id="vHRV">42</b><span>RMSSD ms</span></div></div>
          <canvas id="vWave" width="560" height="124"></canvas>
          <div class="note"><span>模拟数据 · 非实测</span><em>仅记录 · 不提示 · 不诊断</em></div>
        </div>
      </div>
      <div class="group">
        <h3>灯光</h3>
        ${toggle('head', '近光灯 / 日行灯', '', true)}
        ${toggle('tail', '尾灯', '', true)}
        ${toggle('hazard', '双闪', '转向灯闪烁')}
        ${toggle('cabin', '座舱灯', '', true)}
        ${toggle('hdr', '官方环境光', '官网配置器同款 HDR', true)}
        <div class="toggle"><span>氛围灯</span></div>
        <div class="amb" id="ambSwatches">
          ${['#7fd8ff', '#ff7a59', '#b98cff', '#6dffb0', '#ffd166', '#ffffff'].map((c, i) => `<button data-act="ambient" data-arg="${c}" class="${i === 0 ? 'on' : ''}" style="background:${c}" title="${c}"></button>`).join('')}
        </div>
      </div>
    `;
    this._vitals = this.el.ctl.querySelector('#vWave');
    this._vCtx = this._vitals ? this._vitals.getContext('2d') : null;
    this.setMode('exterior');
  }

  /** 座舱空气面板：车内 / 车外 PM2.5（车外接实测，失败回退模拟）与该车型的净化配置。 */
  setAir(air, spec, on) {
    const el = this.el.ctl.querySelector('#airQ');
    if (!el) return;
    el.classList.toggle('on', !!on);
    el.querySelector('#aqIn').textContent = Math.round(air.inside);
    el.querySelector('#aqOut').textContent = air.outside;
    const bar = el.querySelector('#aqInBar');
    bar.style.width = Math.min(100, (air.inside / 150) * 100) + '%';
    bar.dataset.level = air.inside <= 35 ? 'good' : air.inside <= 75 ? 'mid' : 'bad';
    el.querySelector('#aqState').textContent = on ? (air.inside > air.target + 2 ? '净化中' : '已达标') : '未开启';
    const tags = ['CN95 / PM2.5 滤芯'];
    if (spec?.aqs) tags.push('AQS');
    if (spec?.ion) tags.push('负离子');
    if (spec?.fragrance) tags.push('香氛');
    el.querySelector('#aqTags').innerHTML = tags.map((t) => `<span>${esc(t)}</span>`).join('');
    // 城市切换（车外 PM2.5 取实测）
    const cw = el.querySelector('#aqCities');
    if (cw) {
      cw.innerHTML = (this._cities || [])
        .map((c) => `<button data-act="aircity" data-arg="${esc(c.id)}" class="${c.id === air.city ? 'on' : ''}">${esc(c.name)}</button>`)
        .join('');
    }
    const src = el.querySelector('#aqSource');
    if (src) {
      const raw = String((air.real && air.real.time) || '').replace('T', ' ');
      src.textContent = air.real
        ? `实测 · ${air.real.cityName} · ${raw.slice(11, 16)} · Open-Meteo`
        : `模拟数据 · 非实测${air.error ? '（' + air.error + '）' : ''}`;
      src.title = air.real ? `${air.real.source} · ${raw} · PM10 ${air.real.pm10 ?? '--'} μg/m³ · 欧洲空气质量指数 ${air.real.aqi ?? '--'}` : '车外 PM2.5 取不到实测值，当前为模拟值';
      src.classList.toggle('real', !!air.real);
    }
  }

  /** 图例：当前开启的传感器 / 座舱空气部件。 */
  setLegend(items) {
    const el = this.el.ctl.querySelector('#legend');
    if (!el) return;
    el.innerHTML = items.map((l) => `<div class="item ${l.kind}"><b>${esc(l.title)}</b><span>${esc(l.text)}</span></div>`).join('');
  }

  setCutAxis(axis) {
    for (const b of this.root.querySelectorAll('#cutAxis button')) b.classList.toggle('on', b.dataset.arg === axis);
  }

  /** 短暂提示（默认 2.2 秒后自动消失）。 */
  flash(html, ms = 2200) {
    this.setCaption(html);
    clearTimeout(this._flashTimer);
    this._flashTimer = setTimeout(() => {
      if (!this.app.tour) this.setCaption('');
    }, ms);
  }

  /** 外部设置滑块值（模式切换时用）。 */
  setRange(name, value) {
    const el = this.el.ctl.querySelector(`[data-range="${name}"]`);
    if (!el) return;
    el.value = Math.round(value * 100);
    const label = el.parentElement.querySelector('[data-val]');
    if (label) label.textContent = Math.round(value * 100) + '%';
  }

  setMode(mode) {
    const seg = this.root.querySelector('#viewSeg');
    if (!seg) return;
    for (const b of seg.children) b.classList.toggle('on', b.dataset.arg === mode);
    for (const s of this.el.ctl.querySelectorAll('.slider')) {
      const show = s.dataset.for === mode || (mode === 'exterior' && false);
      s.style.display = show ? '' : 'none';
    }
  }

  syncParts(state) {
    for (const p of this.root.querySelectorAll('.doormap .part')) p.classList.toggle('on', !!state[p.dataset.arg]);
    for (const b of this.root.querySelectorAll('.switch[data-act="toggle"]')) b.classList.toggle('on', !!state[b.dataset.arg]);
  }

  // ───────── 视角栏 ─────────
  setViews(views, active) {
    this.el.views.innerHTML = views.map((v, i) => `${i > 0 && v.group !== views[i - 1].group ? '<span class="sep"></span>' : ''}<button data-act="view" data-arg="${v.id}" class="${v.id === active ? 'on' : ''}">${esc(v.label)}</button>`).join('');
  }
  setActiveView(id) {
    for (const b of this.el.views.children) if (b.dataset.act === 'view') b.classList.toggle('on', b.dataset.arg === id);
  }

  // ───────── 热点 ─────────
  setHotspots(list) {
    this.el.hotspots.innerHTML = '';
    this.hotspots = list.map((h, i) => {
      const el = document.createElement('button');
      el.className = 'hotspot' + (h.group === '健康' ? ' health' : '');
      el.innerHTML = `${i + 1}<span class="tip">${esc(h.title)}</span>`;
      el.onclick = (e) => {
        e.stopPropagation();
        this.showCard(h, el);
      };
      this.el.hotspots.appendChild(el);
      return { h, el };
    });
    this.hideCard();
  }

  /** 每帧更新热点位置。pts: [{x, y, visible, occluded}]（屏幕像素） */
  placeHotspots(pts) {
    for (let i = 0; i < this.hotspots.length; i++) {
      const { el } = this.hotspots[i];
      const p = pts[i];
      if (!p || !p.visible) {
        el.style.display = 'none';
        continue;
      }
      el.style.display = '';
      el.style.transform = `translate(${p.x.toFixed(1)}px, ${p.y.toFixed(1)}px)`;
      el.classList.toggle('occluded', !!p.occluded);
    }
    if (this.card && this.cardAnchor) {
      const p = pts[this.cardAnchor.index];
      if (!p || !p.visible) this.hideCard(); // 锚点热点被隐藏（压在中控屏上）：卡片一并收起
      else {
        const w = this.el.card.offsetWidth;
        const x = Math.min(Math.max(p.x + 22, 16), window.innerWidth - w - 16);
        const y = Math.min(Math.max(p.y - 30, 70), window.innerHeight - this.el.card.offsetHeight - 90);
        this.el.card.style.transform = `translate(${x}px, ${y}px)`;
      }
    }
  }

  showCard(h, el) {
    const idx = this.hotspots.findIndex((x) => x.el === el);
    this.card = h;
    this.cardAnchor = { index: idx, el };
    for (const x of this.hotspots) x.el.classList.toggle('on', x.el === el);
    this.el.card.className = 'card' + (h.group === '健康' ? ' health' : '');
    this.el.card.innerHTML = `<button class="x">${ICON.x}</button><div class="k">${esc(h.group)}</div><h4>${esc(h.title)}</h4><p>${esc(h.text)}</p>`;
    this.app._updateHotspots(); // 立即定位卡片，不等下一帧
    this.app.focusHotspot(h);
  }

  hideCard() {
    this.card = null;
    this.cardAnchor = null;
    this.el.card.classList.add('hidden');
    for (const x of this.hotspots) x.el.classList.remove('on');
  }

  setHotspotsVisible(on) {
    this.el.hotspots.style.display = on ? '' : 'none';
    this.el.btnHot.classList.toggle('on', on);
    if (!on) this.hideCard();
  }

  /** 中控屏放大交互状态：显示提示条、收起面板、隐藏热点。 */
  setScreenFocus(on) {
    document.body.classList.toggle('screen-focus', !!on);
    if (this.el.focusBar) this.el.focusBar.classList.toggle('on', !!on);
    if (on) this.closePanels();
  }

  /** 在 3D 屏幕里改了配色后，同步左侧面板的选中态。 */
  setActiveSwatch(kind, id) {
    for (const b of this.el.info.querySelectorAll('.swatch[data-act="' + kind + '"]')) b.classList.toggle('on', b.dataset.arg === id);
  }

  // ───────── 字幕 ─────────
  setCaption(html) {
    if (!html) {
      this.el.caption.classList.remove('on');
      return;
    }
    this.el.caption.innerHTML = html;
    this.el.caption.classList.add('on');
  }

  // ───────── 事件 ─────────
  _act(act, arg, el) {
    const app = this.app;
    switch (act) {
      case 'model': app.setModel(arg); break;
      case 'tab': {
        const tabs = el.parentElement;
        for (const b of tabs.children) b.classList.toggle('on', b === el);
        for (const p of this.el.info.querySelectorAll('.tabpane')) p.classList.toggle('on', p.dataset.pane === arg);
        break;
      }
      case 'paint': app.setPaint(arg); this._select('.swatches', el); break;
      case 'interior': app.setInterior(arg); this._select('.swatches', el); break;
      case 'part': app.togglePart(arg); break;
      case 'allOpen': app.setAllParts(true); break;
      case 'allClose': app.setAllParts(false); break;
      case 'toggle': app.toggleFeature(arg); break;
      case 'ambient': app.setAmbient(arg); for (const b of el.parentElement.children) b.classList.toggle('on', b === el); break;
      case 'mode': app.setMode(arg); break;
      case 'cutAxis': app.setCutAxis(arg); break;
      case 'view': app.goView(arg); break;
      case 'offview': app.goOfficialView(arg); break;
      case 'wheel': app.setWheel(arg); this._select('.wheels', el); break;
      case 'aircity': app.setAirCity(arg); break;
      default: break;
    }
  }

  _select(sel, el) {
    const box = el.closest(sel);
    if (box) for (const b of box.children) b.classList.toggle('on', b === el);
  }

  _range(name, value, el) {
    const label = el.parentElement.querySelector('[data-val]');
    if (label) label.textContent = Math.round(value) + '%';
    this.app.setRange(name, value / 100);
  }

  // ───────── 体征波形（模拟） ─────────
  drawVitals(t) {
    const c = this._vCtx;
    if (!c) return;
    const W = this._vitals.width;
    const H = this._vitals.height;
    c.clearRect(0, 0, W, H);
    const hr = 68;
    const rr = 15;
    // 脉搏波（PPG 形态）
    c.lineWidth = 2.4;
    c.strokeStyle = '#5fe0c2';
    c.beginPath();
    for (let x = 0; x <= W; x += 2) {
      const ph = ((x / W) * 5 + t * (hr / 60)) % 1;
      const v = Math.exp(-Math.pow((ph - 0.18) / 0.07, 2)) * 1 + Math.exp(-Math.pow((ph - 0.42) / 0.11, 2)) * 0.42 - 0.1;
      const y = H * 0.42 - v * H * 0.3;
      if (x === 0) c.moveTo(x, y);
      else c.lineTo(x, y);
    }
    c.stroke();
    // 呼吸波
    c.lineWidth = 1.8;
    c.strokeStyle = 'rgba(160, 200, 255, 0.85)';
    c.beginPath();
    for (let x = 0; x <= W; x += 2) {
      const ph = (x / W) * 1.5 + t * (rr / 60);
      const y = H * 0.84 - Math.sin(ph * Math.PI * 2) * H * 0.1;
      if (x === 0) c.moveTo(x, y);
      else c.lineTo(x, y);
    }
    c.stroke();
  }
}
