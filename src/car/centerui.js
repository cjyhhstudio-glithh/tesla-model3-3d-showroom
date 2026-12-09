// 中控屏可交互 UI：按官方车机（天玑 AIOS）主界面布局做的示意 —— 中间 3D 车模、顶部搜索栏、
// 左上行车信息、底部四区 Dock（车控快捷 / 舒适控制 / 媒体控制 / 常用应用）。
// 立即模式：每次绘制时重建点击热区，点击 / 悬停用 UV 坐标命中热区后执行对应动作。
// 逻辑分辨率 1024×640（实际画布按比例放大），热区坐标一律用逻辑坐标。
import { OFFICIAL } from '../models/official.js';
import { assetUrl } from '../core/assetbase.js';

const FONT = '"PingFang SC","HarmonyOS Sans SC","Microsoft YaHei",system-ui,sans-serif';
const W = 1024;
const H = 640;
const C = { text: '#e9eef4', muted: '#8c96a4', dim: '#5d6675', accent: '#4da3ff', health: '#5fe0c2', warn: '#ffb454', red: '#ff5a5f', line: 'rgba(255,255,255,0.1)', card: 'rgba(255,255,255,0.065)' };

const APPS = [
  { id: 'nav', name: '导航', glyph: '导', color: '#4da3ff' },
  { id: 'music', name: '音乐', glyph: '乐', color: '#ff7a59' },
  { id: 'video', name: '视频', glyph: '影', color: '#b98cff' },
  { id: 'car', name: '车辆', glyph: '车', color: '#5fe0c2' },
  { id: 'health', name: '健康', glyph: '康', color: '#6dffb0' },
  { id: 'climate', name: '空调', glyph: '温', color: '#ffd166' },
  { id: 'settings', name: '设置', glyph: '设', color: '#8c96a4' },
  { id: 'apps', name: '应用', glyph: '用', color: '#7fbfff' },
];
const DOCK_APPS = ['nav', 'music', 'video', 'car', 'health', 'settings'];
const DESTS = [
  { name: '回家', addr: '天河区 · 珠江新城', km: 7.4, min: 18 },
  { name: '公司', addr: '海珠区 · 琶洲互联网集聚区', km: 12.6, min: 26 },
  { name: '机场', addr: '白云国际机场 T2', km: 41.2, min: 48 },
];
const CLIPS = [
  { name: '星野露营', desc: '座舱影院 · 冥想空间', track: 0 },
  { name: '海岸线', desc: '座舱影院 · 小憩模式', track: 2 },
  { name: '城市夜景', desc: '座舱影院 · 夜间氛围', track: 3 },
];
const AMBIENT = ['#7fd8ff', '#ff7a59', '#b98cff', '#6dffb0', '#ffd166', '#ffffff'];
const FEATURE_PARTS = ['charge', 'spoiler', 'scissor'];

function rr(g, x, y, w, h, r) {
  const k = Math.min(r, w / 2, h / 2);
  g.beginPath();
  g.moveTo(x + k, y);
  g.arcTo(x + w, y, x + w, y + h, k);
  g.arcTo(x + w, y + h, x, y + h, k);
  g.arcTo(x, y + h, x, y, k);
  g.arcTo(x, y, x + w, y, k);
  g.closePath();
}
function text(g, s, x, y, size, color = C.text, weight = 400, align = 'left') {
  g.font = weight + ' ' + size + 'px ' + FONT;
  g.fillStyle = color;
  g.textAlign = align;
  g.textBaseline = 'alphabetic';
  g.fillText(s, x, y);
}
function card(g, x, y, w, h, r = 16) {
  rr(g, x, y, w, h, r);
  g.fillStyle = C.card;
  g.fill();
  g.strokeStyle = C.line;
  g.lineWidth = 1;
  g.stroke();
}
function mmss(sec) {
  const s = Math.max(0, Math.floor(sec));
  return String(Math.floor(s / 60)).padStart(2, '0') + ':' + String(s % 60).padStart(2, '0');
}

/** 矢量小图标（不依赖字体里的符号字形）。 */
function icon(g, kind, cx, cy, s, color = C.text) {
  g.fillStyle = color;
  g.strokeStyle = color;
  g.lineWidth = Math.max(1.6, s * 0.13);
  g.lineCap = 'round';
  g.lineJoin = 'round';
  const tri = (x, dir, k = 1) => {
    g.beginPath();
    g.moveTo(x - dir * s * 0.28 * k, cy - s * 0.36 * k);
    g.lineTo(x + dir * s * 0.32 * k, cy);
    g.lineTo(x - dir * s * 0.28 * k, cy + s * 0.36 * k);
    g.closePath();
    g.fill();
  };
  switch (kind) {
    case 'play':
      tri(cx + s * 0.04, 1);
      break;
    case 'pause':
      g.fillRect(cx - s * 0.3, cy - s * 0.36, s * 0.2, s * 0.72);
      g.fillRect(cx + s * 0.1, cy - s * 0.36, s * 0.2, s * 0.72);
      break;
    case 'prev':
      tri(cx - s * 0.12, -1, 0.85);
      tri(cx + s * 0.24, -1, 0.85);
      g.fillRect(cx - s * 0.44, cy - s * 0.3, s * 0.09, s * 0.6);
      break;
    case 'next':
      tri(cx - s * 0.24, 1, 0.85);
      tri(cx + s * 0.12, 1, 0.85);
      g.fillRect(cx + s * 0.35, cy - s * 0.3, s * 0.09, s * 0.6);
      break;
    case 'minus':
      g.beginPath();
      g.moveTo(cx - s * 0.3, cy);
      g.lineTo(cx + s * 0.3, cy);
      g.stroke();
      break;
    case 'plus':
      g.beginPath();
      g.moveTo(cx - s * 0.3, cy);
      g.lineTo(cx + s * 0.3, cy);
      g.moveTo(cx, cy - s * 0.3);
      g.lineTo(cx, cy + s * 0.3);
      g.stroke();
      break;
    case 'home':
      g.beginPath();
      g.moveTo(cx - s * 0.36, cy + s * 0.02);
      g.lineTo(cx, cy - s * 0.34);
      g.lineTo(cx + s * 0.36, cy + s * 0.02);
      g.stroke();
      g.beginPath();
      g.moveTo(cx - s * 0.24, cy + s * 0.02);
      g.lineTo(cx - s * 0.24, cy + s * 0.32);
      g.lineTo(cx + s * 0.24, cy + s * 0.32);
      g.lineTo(cx + s * 0.24, cy + s * 0.02);
      g.stroke();
      break;
    default:
      break;
  }
}

export class CenterUI {
  constructor() {
    this.page = 'home';
    this.regions = [];
    this.hover = null;
    this.host = null; // 由 app 注入：车型状态与控车动作
    this.sm = null; // ScreenManager（屏幕共享状态）
    this.audio = null; // SynthPlayer
    this.def = null;
    this.modelId = null;
    this.off = {};
    this.images = new Map();
    this.climate = { temp: 23, fan: 3, mode: 'AUTO', seat: 0 };
    this.nav = { dest: 0, active: false, t: 0 };
    this.video = { clip: 0, playing: false, t: 0 };
    this.brightness = 1;
    this._toast = { text: '', until: 0 };
    this._last = 0;
  }

  /** 换车型：重置页面状态，并预载官方色卡图。 */
  setModel(def, id) {
    this.def = def;
    this.modelId = id;
    this.off = OFFICIAL[id] || {};
    this.page = 'home';
    this.nav = { dest: 0, active: false, t: 0 };
    this.video = { clip: 0, playing: false, t: 0 };
    const list = [...(this.off.colors || []), ...(this.off.interiors || [])].filter((o) => o.kind === 'icon');
    for (const o of list) {
      if (this.images.has(o.image)) continue;
      const img = new Image();
      img.src = assetUrl(o.image); // 线上演示时官方色卡图来自素材仓库
      this.images.set(o.image, img);
    }
  }

  go(page) {
    this.page = page;
    if (page !== 'video' && this.video.playing) {
      this.video.playing = false;
      this.audio?.pause();
    }
  }

  toast(msg) {
    this._toast = { text: msg, until: (this.s?.t ?? 0) + 2.4 };
  }

  // ───────── 热区 ─────────
  _reg(id, x, y, w, h, fn) {
    if (fn) this.regions.push({ id, x, y, w, h, fn });
  }

  _btn(g, id, x, y, w, h, label, o = {}) {
    const on = this.hover === id;
    const active = !!o.active;
    rr(g, x, y, w, h, o.r ?? 12);
    g.fillStyle = active ? o.activeFill || 'rgba(77,163,255,0.3)' : on ? 'rgba(255,255,255,0.16)' : o.fill || 'rgba(255,255,255,0.07)';
    g.fill();
    if (active || on) {
      g.strokeStyle = active ? C.accent : 'rgba(255,255,255,0.3)';
      g.lineWidth = 1.2;
      g.stroke();
    }
    const size = o.size ?? 15;
    if (o.icon) icon(g, o.icon, x + w / 2, y + h / 2, o.iconSize ?? Math.min(w, h) * 0.5, active ? '#fff' : o.color || C.text);
    else if (label) text(g, label, x + w / 2, y + h / 2 + size * 0.36, size, active ? '#fff' : o.color || C.text, o.weight ?? 500, 'center');
    this._reg(id, x, y, w, h, o.fn);
  }

  _appIcon(g, app, x, y, s) {
    const on = this.hover === 'app-' + app.id;
    const cur = this.page === app.id;
    const grad = g.createLinearGradient(x, y, x + s, y + s);
    grad.addColorStop(0, app.color);
    grad.addColorStop(1, 'rgba(255,255,255,0.18)');
    rr(g, x, y, s, s, s * 0.28);
    g.fillStyle = grad;
    g.globalAlpha = cur ? 1 : on ? 0.95 : 0.82;
    g.fill();
    g.globalAlpha = 1;
    if (cur) {
      g.strokeStyle = '#fff';
      g.lineWidth = 1.6;
      g.stroke();
    }
    text(g, app.glyph, x + s / 2, y + s / 2 + s * 0.19, s * 0.46, '#0b1220', 700, 'center');
    this._reg('app-' + app.id, x, y, s, s, () => this.go(app.id));
  }

  /** 点击：u、v 为屏幕 UV（v 向下为 1）。命中热区返回 true。 */
  click(u, v) {
    const x = u * W;
    const y = v * H;
    for (let i = this.regions.length - 1; i >= 0; i--) {
      const r = this.regions[i];
      if (x >= r.x && x <= r.x + r.w && y >= r.y && y <= r.y + r.h) {
        r.fn(u, v);
        return true;
      }
    }
    return false;
  }

  hoverAt(u, v) {
    const x = u * W;
    const y = v * H;
    let id = null;
    for (let i = this.regions.length - 1; i >= 0; i--) {
      const r = this.regions[i];
      if (x >= r.x && x <= r.x + r.w && y >= r.y && y <= r.y + r.h) {
        id = r.id;
        break;
      }
    }
    if (id !== this.hover) this.hover = id;
    return !!id;
  }

  // ───────── 绘制 ─────────
  draw(g, s) {
    this.s = s;
    const dt = Math.max(0, Math.min(0.2, s.t - this._last));
    this._last = s.t;
    this.regions.length = 0;
    const bg = g.createLinearGradient(0, 0, W, H);
    bg.addColorStop(0, '#0a1220');
    bg.addColorStop(1, '#0c1a2c');
    g.fillStyle = bg;
    g.fillRect(0, 0, W, H);
    this._status(g, s);
    switch (this.page) {
      case 'nav': this._nav(g, s, dt); break;
      case 'music': this._music(g, s); break;
      case 'video': this._video(g, s, dt); break;
      case 'car': this._car(g, s); break;
      case 'health': this._health(g, s); break;
      case 'climate': this._climate(g, s); break;
      case 'settings': this._settings(g, s); break;
      case 'apps': this._apps(g, s); break;
      default: this._home(g, s); break;
    }
    this._dock(g, s);
    this._toastDraw(g, s);
  }

  _status(g, s) {
    text(g, s.time, 24, 30, 18, C.text, 600);
    text(g, this.climate.temp.toFixed(1) + '°C', 94, 30, 14, C.muted);
    text(g, '5G', W - 196, 30, 14, C.muted, 500, 'right');
    rr(g, W - 182, 15, 38, 18, 5);
    g.strokeStyle = C.muted;
    g.lineWidth = 1.4;
    g.stroke();
    g.fillStyle = C.health;
    rr(g, W - 179, 18, 28, 12, 3);
    g.fill();
    text(g, '86%', W - 134, 30, 14, C.text, 500, 'right');
    if (this.page !== 'home') this._btn(g, 'home', W - 116, 9, 92, 28, '', { r: 14, icon: 'home', iconSize: 15, fn: () => this.go('home') });
  }

  _title(g, t, sub = '') {
    text(g, t, 24, 74, 21, C.text, 600);
    if (sub) text(g, sub, 24 + g.measureText(t).width + 12, 74, 13, C.muted);
  }

  _toastDraw(g, s) {
    const t = this._toast;
    if (!t.text || s.t > t.until) return;
    g.font = '500 15px ' + FONT;
    const ww = Math.min(560, g.measureText(t.text).width + 44);
    rr(g, (W - ww) / 2, 52, ww, 36, 18);
    g.fillStyle = 'rgba(8,12,18,0.92)';
    g.fill();
    g.strokeStyle = 'rgba(255,255,255,0.18)';
    g.lineWidth = 1;
    g.stroke();
    text(g, t.text, W / 2, 75, 15, C.text, 500, 'center');
  }

  // ───────── 底部 Dock：车控快捷 / 舒适控制 / 媒体控制 / 常用应用 ─────────
  _dock(g, s) {
    const y = 548;
    const h = 80;
    rr(g, 16, y, W - 32, h, 22);
    g.fillStyle = 'rgba(255,255,255,0.06)';
    g.fill();
    g.strokeStyle = C.line;
    g.lineWidth = 1;
    g.stroke();
    const host = this.host;
    const parts = host?.parts?.() || {};
    const f = host?.features?.() || {};
    const anyOpen = Object.values(parts).some(Boolean);

    // 1) 车控快捷
    this._btn(g, 'dock-doors', 28, y + 14, 62, 52, '车门', { size: 14, active: anyOpen, fn: () => host?.setAllParts?.(!anyOpen) });
    this._btn(g, 'dock-trunk', 96, y + 14, 62, 52, '尾门', { size: 14, active: !!parts.trunk, fn: () => host?.togglePart?.('trunk') });
    this._btn(g, 'dock-hazard', 164, y + 14, 62, 52, '双闪', { size: 14, active: !!f.hazard, activeFill: 'rgba(255,90,95,0.3)', fn: () => host?.toggleFeature?.('hazard') });
    this._divider(g, 240, y);

    // 2) 舒适控制
    this._btn(g, 'temp-', 252, y + 20, 40, 40, '', { icon: 'minus', r: 20, fn: () => this._setTemp(-0.5) });
    text(g, this.climate.temp.toFixed(1) + '°C', 322, y + 47, 17, C.text, 600, 'center');
    this._btn(g, 'temp+', 352, y + 20, 40, 40, '', { icon: 'plus', r: 20, fn: () => this._setTemp(0.5) });
    this._btn(g, 'dock-massage', 400, y + 20, 56, 40, '按摩', { size: 13, active: !!f.massage, fn: () => host?.toggleFeature?.('massage') });
    this._divider(g, 468, y);

    // 3) 媒体控制
    const a = this.audio;
    const playing = !!a?.playing;
    this._btn(g, 'm-prev', 480, y + 22, 38, 36, '', { icon: 'prev', iconSize: 16, fn: () => a?.prev() });
    this._btn(g, 'm-play', 524, y + 16, 48, 48, '', { icon: playing ? 'pause' : 'play', iconSize: 20, r: 24, active: playing, fn: () => a?.toggle() });
    this._btn(g, 'm-next', 578, y + 22, 38, 36, '', { icon: 'next', iconSize: 16, fn: () => a?.next() });
    text(g, a ? a.track.title : '音乐', 626, y + 38, 14, C.text, 600);
    text(g, playing ? '正在播放' : '已暂停', 626, y + 58, 12, playing ? C.accent : C.muted);
    this._reg('m-open', 620, y + 14, 110, 52, () => this.go('music'));
    this._divider(g, 738, y);

    // 4) 常用应用
    DOCK_APPS.forEach((id, i) => {
      const app = APPS.find((x) => x.id === id);
      this._appIcon(g, app, 750 + i * 42, y + 20, 38);
    });
  }

  _divider(g, x, y) {
    g.strokeStyle = 'rgba(255,255,255,0.12)';
    g.lineWidth = 1;
    g.beginPath();
    g.moveTo(x, y + 18);
    g.lineTo(x, y + 62);
    g.stroke();
  }

  _setTemp(d) {
    this.climate.temp = Math.max(16, Math.min(32, this.climate.temp + d));
    this.toast('空调温度 ' + this.climate.temp.toFixed(1) + '°C');
  }

  // ───────── 主页 ─────────
  _home(g, s) {
    const host = this.host;
    const parts = host?.parts?.() || {};
    const f = host?.features?.() || {};
    const def = this.def || {};
    const paint = (def.colors || []).find((c) => c.id === host?.paintId?.());

    // 左：行车信息
    card(g, 20, 56, 216, 476);
    text(g, '行车信息', 40, 90, 16, C.text, 600);
    const spd = this.nav.active ? 62 : 0;
    text(g, String(spd), 40, 176, 68, C.text, 600);
    text(g, 'km/h', 40 + g.measureText(String(spd)).width * 1.02 + 6, 176, 16, C.muted);
    rr(g, 40, 196, 54, 30, 9);
    g.fillStyle = 'rgba(77,163,255,0.22)';
    g.fill();
    text(g, this.nav.active ? 'D' : 'P', 67, 218, 18, C.accent, 600, 'center');
    text(g, this.nav.active ? '导航中' : '驻车', 104, 218, 14, C.muted);
    const rows = [
      ['剩余续航', '702 km'],
      ['电量', '86%'],
      ['车门', Object.values(parts).some(Boolean) ? '已开启' : '已关闭'],
      ['座舱空气', s.pm25 <= 35 ? '优 ' + s.pm25 : '良 ' + s.pm25],
    ];
    rows.forEach(([k, v], i) => {
      const y = 268 + i * 40;
      g.strokeStyle = C.line;
      g.lineWidth = 1;
      g.beginPath();
      g.moveTo(40, y - 24);
      g.lineTo(216, y - 24);
      g.stroke();
      text(g, k, 40, y, 14, C.muted);
      text(g, v, 216, y, 14, C.text, 500, 'right');
    });
    if (this.modelId === 'model3') text(g, '本车无独立仪表，行车信息显示于此', 40, 452, 11.5, C.dim);
    text(g, '点击屏幕上的控件可直接控车', 40, 474, 11.5, C.dim);

    // 中：搜索栏 + 3D 车模
    this._btn(g, 'search', 300, 58, 424, 42, '', { r: 21, fill: 'rgba(255,255,255,0.09)', fn: () => this.go('nav') });
    icon(g, 'plus', 326, 79, 13, C.muted);
    text(g, '搜索目的地 / 说出目的地', 346, 85, 15, C.muted);
    this._carTop(g, 512, 300, 3.3, parts, paint?.hex);
    text(g, def.name || '', 512, 498, 16, C.text, 600, 'center');
    text(g, (paint?.name || '') + ' · 点击车身部位可开关', 512, 520, 12.5, C.muted, 400, 'center');

    // 右：空调 / 媒体 / 健康
    card(g, 776, 56, 228, 148);
    text(g, '空调', 794, 86, 15, C.text, 600);
    text(g, this.climate.temp.toFixed(1) + '°C', 794, 136, 34, C.text, 600);
    text(g, '风量 ' + this.climate.fan + ' · ' + this.climate.mode, 794, 162, 12.5, C.muted);
    this._btn(g, 'h-temp-', 906, 96, 34, 34, '', { icon: 'minus', r: 17, fn: () => this._setTemp(-0.5) });
    this._btn(g, 'h-temp+', 948, 96, 34, 34, '', { icon: 'plus', r: 17, fn: () => this._setTemp(0.5) });
    this._btn(g, 'h-climate', 906, 140, 76, 26, '更多', { size: 12, r: 13, fn: () => this.go('climate') });

    card(g, 776, 214, 228, 148);
    text(g, '媒体', 794, 244, 15, C.text, 600);
    const a = this.audio;
    text(g, a ? a.track.title : '音乐', 794, 282, 19, C.text, 600);
    text(g, a ? a.track.artist : '', 794, 304, 12, C.muted);
    const bars = a ? a.spectrum(14) : new Array(14).fill(0);
    bars.forEach((v, i) => {
      const hh = 4 + v * 30;
      g.fillStyle = a?.playing ? C.accent : 'rgba(255,255,255,0.2)';
      g.fillRect(794 + i * 9, 344 - hh, 5, hh);
    });
    this._btn(g, 'h-play', 930, 316, 40, 40, '', { icon: a?.playing ? 'pause' : 'play', iconSize: 17, r: 20, active: !!a?.playing, fn: () => a?.toggle() });
    this._reg('h-music', 786, 224, 130, 130, () => this.go('music'));

    card(g, 776, 372, 228, 160);
    text(g, '健康管家', 794, 402, 15, C.text, 600);
    rr(g, 928, 384, 62, 22, 11);
    g.fillStyle = 'rgba(95,224,194,0.16)';
    g.fill();
    text(g, '仅记录', 959, 399, 11.5, C.health, 500, 'center');
    text(g, String(s.hr), 794, 462, 40, C.text, 600);
    text(g, 'bpm', 794 + g.measureText(String(s.hr)).width * 1.02 + 5, 462, 14, C.muted);
    text(g, '呼吸 ' + s.rr + ' · RMSSD ' + s.hrv + ' ms', 794, 486, 12.5, C.muted);
    text(g, 'PM2.5 ' + s.pm25 + ' μg/m³', 794, 508, 12.5, f.air ? C.health : C.muted);
    this._reg('h-health', 786, 382, 208, 140, () => this.go('health'));
  }

  /** 顶视车模：车门 / 机盖 / 尾门可直接点击（真实控制 3D 车）。 */
  _carTop(g, cx, cy, sc, parts, paint) {
    const host = this.host;
    g.save();
    g.translate(cx, cy);
    g.scale(sc, sc);
    g.lineWidth = 1.4 / sc;
    rr(g, -22, -52, 44, 104, 16);
    g.fillStyle = paint || '#3a4250';
    g.fill();
    g.strokeStyle = 'rgba(255,255,255,0.35)';
    g.stroke();
    g.fillStyle = 'rgba(8,12,20,0.78)';
    rr(g, -15, -24, 30, 46, 7);
    g.fill();
    g.fillStyle = 'rgba(255,255,255,0.1)';
    rr(g, -11, -14, 22, 26, 5);
    g.fill();
    const reg = (id, x, y, w, h) => {
      if (!host?.hasPart?.(id)) return;
      const open = !!parts[id];
      g.save();
      g.translate(x + w / 2, y);
      if (id.startsWith('door') && open) g.rotate(id.endsWith('L') ? 1.05 : -1.05);
      rr(g, -w / 2, 0, w, h, 3);
      g.fillStyle = open ? C.accent : 'rgba(255,255,255,0.18)';
      g.globalAlpha = open ? 0.95 : 1;
      g.fill();
      g.globalAlpha = 1;
      g.restore();
      this._reg('part-' + id, cx + x * sc, cy + y * sc, w * sc, h * sc, () => host.togglePart(id));
    };
    reg('hood', -17, -49, 34, 20);
    reg('trunk', -17, 29, 34, 20);
    reg('doorFL', -25, -24, 6, 23);
    reg('doorRL', -25, 1, 6, 23);
    reg('doorFR', 19, -24, 6, 23);
    reg('doorRR', 19, 1, 6, 23);
    g.restore();
  }

  // ───────── 导航 ─────────
  _nav(g, s, dt) {
    this._title(g, '导航', '目的地 · 路线 · 实时路况');
    const n = this.nav;
    if (n.active) n.t += dt;
    card(g, 20, 92, 280, 440);
    this._btn(g, 'nav-search', 36, 108, 248, 40, '', { r: 20, fill: 'rgba(255,255,255,0.09)', fn: () => this.toast('语音输入：说出目的地') });
    icon(g, 'plus', 58, 128, 12, C.muted);
    text(g, '搜索目的地', 76, 133, 14, C.muted);
    DESTS.forEach((d, i) => {
      const y = 162 + i * 74;
      const cur = n.dest === i;
      this._btn(g, 'dest-' + i, 36, y, 248, 64, '', { r: 14, active: cur, fn: () => { n.dest = i; n.active = false; n.t = 0; } });
      text(g, d.name, 54, y + 26, 16, C.text, 600);
      text(g, d.addr, 54, y + 46, 12, C.muted);
      text(g, d.km + ' km', 270, y + 26, 13, C.text, 500, 'right');
      text(g, d.min + ' 分钟', 270, y + 46, 12, C.muted, 400, 'right');
    });
    this._btn(g, 'nav-go', 36, 396, 248, 52, n.active ? '结束导航' : '开始导航', { size: 16, r: 16, active: n.active, activeFill: 'rgba(255,90,95,0.3)', fn: () => { n.active = !n.active; n.t = 0; this.toast(n.active ? '导航至「' + DESTS[n.dest].name + '」' : '已结束导航'); } });
    text(g, '路线为示意，非真实路况', 36, 474, 11.5, C.dim);

    // 地图
    const mx = 316;
    const my = 92;
    const mw = 688;
    const mh = 440;
    g.save();
    rr(g, mx, my, mw, mh, 18);
    g.clip();
    g.fillStyle = '#0b1726';
    g.fillRect(mx, my, mw, mh);
    g.strokeStyle = 'rgba(255,255,255,0.09)';
    g.lineWidth = 8;
    for (const [x0, y0, x1, y1] of [[0.05, 0.2, 0.95, 0.34], [0.02, 0.55, 0.98, 0.47], [0.22, 0, 0.3, 1], [0.58, 0, 0.5, 1], [0, 0.8, 1, 0.86]]) {
      g.beginPath();
      g.moveTo(mx + mw * x0, my + mh * y0);
      g.lineTo(mx + mw * x1, my + mh * y1);
      g.stroke();
    }
    const pts = [[0.24, 0.92], [0.29, 0.78], [0.52, 0.74], [0.56, 0.45], [0.74, 0.3]];
    g.strokeStyle = C.accent;
    g.lineWidth = 9;
    g.lineJoin = 'round';
    g.beginPath();
    pts.forEach(([px, py], i) => (i ? g.lineTo(mx + mw * px, my + mh * py) : g.moveTo(mx + mw * px, my + mh * py)));
    g.stroke();
    const k = n.active ? (n.t / 40) % 1 : 0;
    const seg = Math.min(pts.length - 2, Math.floor(k * (pts.length - 1)));
    const f = k * (pts.length - 1) - seg;
    const px = mx + mw * (pts[seg][0] + (pts[seg + 1][0] - pts[seg][0]) * f);
    const py = my + mh * (pts[seg][1] + (pts[seg + 1][1] - pts[seg][1]) * f);
    g.fillStyle = '#fff';
    g.beginPath();
    g.arc(px, py, 12, 0, Math.PI * 2);
    g.fill();
    g.fillStyle = C.accent;
    g.beginPath();
    g.arc(px, py, 8, 0, Math.PI * 2);
    g.fill();
    g.fillStyle = C.red;
    g.beginPath();
    g.arc(mx + mw * 0.74, my + mh * 0.3, 9, 0, Math.PI * 2);
    g.fill();
    g.restore();
    const d = DESTS[n.dest];
    rr(g, mx + 18, my + 18, 236, 72, 14);
    g.fillStyle = 'rgba(8,12,18,0.85)';
    g.fill();
    const left = n.active ? Math.max(1, Math.round(d.min * (1 - k))) : d.min;
    text(g, left + ' 分钟', mx + 36, my + 52, 22, C.text, 600);
    text(g, d.km + ' km · ' + d.name, mx + 36, my + 76, 13, C.muted);
    if (n.active) text(g, '前方 300 m 右转', mx + mw - 24, my + 52, 16, C.accent, 600, 'right');
  }

  // ───────── 音乐 ─────────
  _music(g, s) {
    this._title(g, '音乐', 'Xopera · 程序合成演示音轨');
    const a = this.audio;
    if (!a) return;
    const tr = a.track;
    const pos = a.position;
    const dur = a.duration;
    // 封面
    const cx = 190;
    const cy = 292;
    const R = 124;
    const grad = g.createLinearGradient(cx - R, cy - R, cx + R, cy + R);
    grad.addColorStop(0, tr.cover[0]);
    grad.addColorStop(1, tr.cover[1]);
    g.beginPath();
    g.arc(cx, cy, R, 0, Math.PI * 2);
    g.fillStyle = grad;
    g.fill();
    g.strokeStyle = 'rgba(0,0,0,0.22)';
    g.lineWidth = 1.5;
    for (let r = 46; r < R - 6; r += 13) {
      g.beginPath();
      g.arc(cx, cy, r, 0, Math.PI * 2);
      g.stroke();
    }
    const ang = a.playing ? s.t * 1.4 : 0.6;
    g.save();
    g.translate(cx, cy);
    g.rotate(ang);
    g.fillStyle = 'rgba(255,255,255,0.85)';
    g.beginPath();
    g.arc(0, -R + 22, 7, 0, Math.PI * 2);
    g.fill();
    g.restore();
    g.beginPath();
    g.arc(cx, cy, 34, 0, Math.PI * 2);
    g.fillStyle = '#0b1220';
    g.fill();
    text(g, tr.tag, cx, cy + 5, 14, C.text, 600, 'center');
    // 频谱
    const bars = a.spectrum(28);
    bars.forEach((v, i) => {
      const hh = 4 + v * 46;
      g.fillStyle = a.playing ? tr.cover[1] : 'rgba(255,255,255,0.18)';
      g.fillRect(60 + i * 9.4, 512 - hh, 6, hh);
    });

    // 右侧：信息 + 控制
    const x0 = 380;
    text(g, tr.title, x0, 150, 34, C.text, 600);
    text(g, tr.artist, x0, 180, 15, C.muted);
    const bx = x0;
    const bw = 600;
    const by = 222;
    rr(g, bx, by, bw, 6, 3);
    g.fillStyle = 'rgba(255,255,255,0.14)';
    g.fill();
    rr(g, bx, by, Math.max(6, (bw * pos) / dur), 6, 3);
    g.fillStyle = C.accent;
    g.fill();
    g.beginPath();
    g.arc(bx + (bw * pos) / dur, by + 3, 8, 0, Math.PI * 2);
    g.fillStyle = '#fff';
    g.fill();
    this._reg('seek', bx - 8, by - 14, bw + 16, 34, (u) => a.seek(((u * W - bx) / bw) * dur));
    text(g, mmss(pos), bx, by + 28, 13, C.muted);
    text(g, mmss(dur), bx + bw, by + 28, 13, C.muted, 400, 'right');
    this._btn(g, 'mu-prev', x0 + 180, 268, 56, 56, '', { icon: 'prev', iconSize: 22, r: 28, fn: () => a.prev() });
    this._btn(g, 'mu-play', x0 + 252, 260, 72, 72, '', { icon: a.playing ? 'pause' : 'play', iconSize: 28, r: 36, active: a.playing, fn: () => a.toggle() });
    this._btn(g, 'mu-next', x0 + 340, 268, 56, 56, '', { icon: 'next', iconSize: 22, r: 28, fn: () => a.next() });
    // 音量
    text(g, '音量', x0, 366, 14, C.muted);
    this._btn(g, 'vol-', x0 + 46, 348, 36, 32, '', { icon: 'minus', r: 16, fn: () => a.setVolume(a.volume - 0.1) });
    rr(g, x0 + 92, 361, 200, 6, 3);
    g.fillStyle = 'rgba(255,255,255,0.14)';
    g.fill();
    rr(g, x0 + 92, 361, Math.max(6, 200 * a.volume), 6, 3);
    g.fillStyle = C.accent;
    g.fill();
    this._reg('vol', x0 + 86, 347, 212, 34, (u) => a.setVolume((u * W - (x0 + 92)) / 200));
    this._btn(g, 'vol+', x0 + 302, 348, 36, 32, '', { icon: 'plus', r: 16, fn: () => a.setVolume(a.volume + 0.1) });
    text(g, Math.round(a.volume * 100) + '%', x0 + 348, 366, 13, C.muted);
    // 播放列表
    text(g, '播放列表', x0, 406, 14, C.muted);
    a.tracks.forEach((t, i) => {
      const y = 416 + i * 30;
      const cur = i === a.index;
      this._btn(g, 'pl-' + i, x0, y, 600, 27, '', { r: 9, active: cur, fn: () => a.select(i) });
      text(g, String(i + 1), x0 + 16, y + 19, 13, C.muted);
      text(g, t.title, x0 + 44, y + 19, 14, C.text, cur ? 600 : 400);
      text(g, t.tag, x0 + 200, y + 19, 12, C.muted);
      text(g, mmss(t.duration), x0 + 584, y + 19, 12, C.muted, 400, 'right');
      if (cur && a.playing) icon(g, 'play', x0 + 300, y + 14, 11, C.accent);
    });
  }

  // ───────── 视频（座舱影院）─────────
  _video(g, s, dt) {
    this._title(g, '座舱影院', '程序生成画面 · 合成音轨');
    const v = this.video;
    if (v.playing) v.t += dt;
    const x = 20;
    const y = 92;
    const w = 700;
    const h = 394;
    g.save();
    rr(g, x, y, w, h, 16);
    g.clip();
    this._scene(g, x, y, w, h, v.clip, v.t);
    g.restore();
    this._reg('v-toggle', x, y, w, h, () => this._toggleVideo());
    if (!v.playing) {
      rr(g, x, y, w, h, 16);
      g.fillStyle = 'rgba(0,0,0,0.35)';
      g.fill();
      g.beginPath();
      g.arc(x + w / 2, y + h / 2, 40, 0, Math.PI * 2);
      g.fillStyle = 'rgba(255,255,255,0.9)';
      g.fill();
      icon(g, 'play', x + w / 2 + 3, y + h / 2, 30, '#0b1220');
    }
    const dur = 60;
    const k = Math.min(1, v.t / dur);
    rr(g, x + 16, y + h - 20, w - 32, 5, 2.5);
    g.fillStyle = 'rgba(255,255,255,0.25)';
    g.fill();
    rr(g, x + 16, y + h - 20, Math.max(5, (w - 32) * k), 5, 2.5);
    g.fillStyle = '#fff';
    g.fill();
    this._reg('v-seek', x + 8, y + h - 32, w - 16, 30, (u) => { v.t = Math.max(0, Math.min(dur, ((u * W - x - 16) / (w - 32)) * dur)); });
    text(g, mmss(v.t), x + 16, y + h - 28, 12, '#fff');
    text(g, mmss(dur), x + w - 16, y + h - 28, 12, '#fff', 400, 'right');

    card(g, 736, 92, 268, 440);
    text(g, '片单', 754, 122, 15, C.text, 600);
    CLIPS.forEach((c, i) => {
      const yy = 140 + i * 86;
      const cur = v.clip === i;
      this._btn(g, 'clip-' + i, 752, yy, 236, 74, '', { r: 14, active: cur, fn: () => { v.clip = i; v.t = 0; this._startVideo(); } });
      const th = g.createLinearGradient(764, yy + 12, 812, yy + 62);
      th.addColorStop(0, ['#3b6fd9', '#ff7a59', '#1d2b4f'][i]);
      th.addColorStop(1, ['#8f5cf0', '#ffd166', '#4da3ff'][i]);
      rr(g, 764, yy + 14, 56, 46, 10);
      g.fillStyle = th;
      g.fill();
      text(g, c.name, 832, yy + 34, 15, C.text, 600);
      text(g, c.desc, 832, yy + 54, 12, C.muted);
    });
    this._btn(g, 'v-play', 752, 412, 236, 48, v.playing ? '暂停' : '播放', { size: 16, r: 16, active: v.playing, fn: () => this._toggleVideo() });
    text(g, '画面与声音均为程序合成，仅作演示', 754, 486, 11.5, C.dim);
  }

  _toggleVideo() {
    const v = this.video;
    if (v.playing) {
      v.playing = false;
      this.audio?.pause();
    } else this._startVideo();
  }

  _startVideo() {
    const v = this.video;
    v.playing = true;
    const a = this.audio;
    if (a) {
      a.select(CLIPS[v.clip].track, false);
      a.seek(0);
      a.play();
    }
  }

  /** 程序生成的影院画面。 */
  _scene(g, x, y, w, h, clip, t) {
    const sky = g.createLinearGradient(0, y, 0, y + h);
    if (clip === 0) {
      sky.addColorStop(0, '#070b1a');
      sky.addColorStop(0.7, '#162447');
      sky.addColorStop(1, '#1f3b5c');
      g.fillStyle = sky;
      g.fillRect(x, y, w, h);
      for (let i = 0; i < 90; i++) {
        const sx = x + ((i * 97.3) % w);
        const sy = y + ((i * 53.7) % (h * 0.62));
        const tw = 0.4 + 0.6 * Math.abs(Math.sin(t * 1.3 + i));
        g.fillStyle = 'rgba(255,255,255,' + (0.25 + tw * 0.6).toFixed(3) + ')';
        g.fillRect(sx, sy, 1.6, 1.6);
      }
      g.fillStyle = '#0c1424';
      g.beginPath();
      g.moveTo(x, y + h * 0.72);
      for (let i = 0; i <= 8; i++) g.lineTo(x + (w * i) / 8, y + h * (0.62 + 0.1 * Math.sin(i * 1.7)));
      g.lineTo(x + w, y + h);
      g.lineTo(x, y + h);
      g.closePath();
      g.fill();
      g.fillStyle = '#ffb454';
      g.beginPath();
      g.moveTo(x + w * 0.42, y + h * 0.86);
      g.lineTo(x + w * 0.48, y + h * 0.66);
      g.lineTo(x + w * 0.54, y + h * 0.86);
      g.closePath();
      g.fill();
      const fl = 6 + 5 * Math.abs(Math.sin(t * 9));
      const fg = g.createRadialGradient(x + w * 0.6, y + h * 0.84, 2, x + w * 0.6, y + h * 0.84, 46 + fl);
      fg.addColorStop(0, 'rgba(255,200,120,0.95)');
      fg.addColorStop(1, 'rgba(255,120,40,0)');
      g.fillStyle = fg;
      g.fillRect(x + w * 0.5, y + h * 0.7, w * 0.2, h * 0.24);
    } else if (clip === 1) {
      sky.addColorStop(0, '#1b2a52');
      sky.addColorStop(0.55, '#e2725b');
      sky.addColorStop(1, '#f6c177');
      g.fillStyle = sky;
      g.fillRect(x, y, w, h);
      const sy = y + h * 0.52;
      const sun = g.createRadialGradient(x + w * 0.5, sy, 4, x + w * 0.5, sy, 90);
      sun.addColorStop(0, 'rgba(255,240,200,1)');
      sun.addColorStop(1, 'rgba(255,180,120,0)');
      g.fillStyle = sun;
      g.fillRect(x + w * 0.3, sy - 90, w * 0.4, 180);
      g.fillStyle = '#123a5a';
      g.fillRect(x, sy, w, h);
      g.strokeStyle = 'rgba(255,220,180,0.5)';
      g.lineWidth = 2;
      for (let i = 0; i < 9; i++) {
        const yy = sy + 12 + i * 22;
        g.beginPath();
        for (let px = 0; px <= w; px += 24) g.lineTo(x + px, yy + Math.sin(px / 60 + t * 2 + i) * 3);
        g.stroke();
      }
    } else {
      sky.addColorStop(0, '#05070f');
      sky.addColorStop(1, '#1a2238');
      g.fillStyle = sky;
      g.fillRect(x, y, w, h);
      for (let i = 0; i < 16; i++) {
        const bw = 40 + ((i * 37) % 50);
        const bh = 90 + ((i * 71) % 190);
        const bx = x + ((i * 52) % (w - 40));
        g.fillStyle = i % 2 ? '#0d1424' : '#111a2c';
        g.fillRect(bx, y + h - bh, bw, bh);
        for (let r = 0; r < 8; r++) {
          for (let c = 0; c < 3; c++) {
            if ((i * 7 + r * 3 + c) % 4 === 0) continue;
            const on = Math.sin(t * 0.7 + i + r * 1.3 + c) > -0.6;
            g.fillStyle = on ? 'rgba(255,214,130,0.85)' : 'rgba(255,255,255,0.08)';
            g.fillRect(bx + 8 + c * 12, y + h - bh + 12 + r * 20, 6, 9);
          }
        }
      }
      for (let i = 0; i < 6; i++) {
        const px = x + ((t * 60 + i * 130) % (w + 80)) - 40;
        g.fillStyle = i % 2 ? '#ffd166' : '#ff5a5f';
        g.fillRect(px, y + h - 26, 26, 4);
      }
    }
  }

  // ───────── 车辆（控车 + 官方配色）─────────
  _car(g, s) {
    this._title(g, '车辆', '车门 · 灯光 · 官方配色');
    const host = this.host;
    const parts = host?.parts?.() || {};
    const f = host?.features?.() || {};
    const def = this.def || {};
    card(g, 20, 92, 470, 440);
    text(g, '车门与舱盖', 40, 122, 15, C.text, 600);
    const items = [
      ['doorFL', '左前门'], ['doorFR', '右前门'], ['doorRL', '左后门'], ['doorRR', '右后门'],
      ['hood', '机盖'], ['trunk', '尾门'], ['charge', '充电口'], ['spoiler', '尾翼'], ['scissor', '鹏翼门'],
    ].filter(([id]) => (FEATURE_PARTS.includes(id) ? host?.hasFeature?.(id) : host?.hasPart?.(id)));
    items.forEach(([id, label], i) => {
      const x = 40 + (i % 3) * 146;
      const y = 136 + Math.floor(i / 3) * 54;
      const isF = FEATURE_PARTS.includes(id);
      const on = isF ? !!f[id] : !!parts[id];
      const fn = isF ? () => host.toggleFeature(id) : () => host.togglePart(id);
      this._btn(g, 'car-' + id, x, y, 134, 44, label, { size: 14, active: on, fn });
    });
    text(g, '灯光与座舱', 40, 322, 15, C.text, 600);
    [['head', '近光'], ['tail', '尾灯'], ['hazard', '双闪'], ['cabin', '座舱灯']].forEach(([id, label], i) => {
      this._btn(g, 'lt-' + id, 40 + i * 110, 336, 100, 40, label, { size: 13, active: !!f[id], fn: () => host?.toggleFeature?.(id) });
    });
    text(g, '氛围灯', 40, 416, 14, C.muted);
    AMBIENT.forEach((c, i) => {
      const x = 110 + i * 40;
      rr(g, x, 400, 30, 30, 15);
      g.fillStyle = c;
      g.fill();
      if (this.hover === 'amb-' + i) {
        g.strokeStyle = '#fff';
        g.lineWidth = 2;
        g.stroke();
      }
      this._reg('amb-' + i, x, 400, 30, 30, () => { host?.setAmbient?.(c); this.toast('氛围灯已切换'); });
    });
    text(g, '座舱功能', 40, 470, 14, C.muted);
    [['massage', '座椅按摩'], ['zeroG', '零重力'], ['air', '空气净化']].forEach(([id, label], i) => {
      this._btn(g, 'fn-' + id, 110 + i * 118, 450, 108, 36, label, { size: 13, active: !!f[id], fn: () => host?.toggleFeature?.(id) });
    });
    text(g, '开关会直接作用到 3D 车模', 40, 514, 11.5, C.dim);

    // 官方配色（色卡图来自官网）
    card(g, 506, 92, 498, 440);
    text(g, '外观车漆', 526, 122, 15, C.text, 600);
    text(g, '官方色卡', 984, 122, 12, C.muted, 400, 'right');
    const colors = def.colors || [];
    const rows = Math.ceil(colors.length / 5);
    const pitch = rows > 2 ? 68 : 84;
    const tile = rows > 2 ? 62 : 78;
    colors.forEach((c, i) => {
      const x = 526 + (i % 5) * 92 + (78 - tile) / 2;
      const y = 136 + Math.floor(i / 5) * pitch;
      const cur = host?.paintId?.() === c.id;
      const off = (this.off.colors || []).find((o) => o.id === c.id && !o.livery && !o.matte);
      const img = off ? this.images.get(off.image) : null;
      rr(g, x, y, tile, tile, 14);
      g.fillStyle = 'rgba(255,255,255,0.06)';
      g.fill();
      if (img && img.complete && img.naturalWidth) {
        g.save();
        rr(g, x, y, tile, tile, 14);
        g.clip();
        g.drawImage(img, x, y, tile, tile);
        g.restore();
      } else {
        g.beginPath();
        g.arc(x + tile / 2, y + tile / 2, tile * 0.33, 0, Math.PI * 2);
        g.fillStyle = c.hex;
        g.fill();
      }
      if (cur) {
        g.strokeStyle = C.accent;
        g.lineWidth = 2.4;
        rr(g, x, y, tile, tile, 14);
        g.stroke();
      }
      text(g, c.name, x + tile / 2, y + tile + 18, 11.5, cur ? C.text : C.muted, cur ? 600 : 400, 'center');
      this._reg('paint-' + c.id, x - 6, y, tile + 12, tile + 24, () => { host?.setPaint?.(c.id); this.toast('车漆：' + c.name); });
    });
    const ty = 136 + rows * pitch + 14;
    text(g, '内饰主题', 526, ty, 15, C.text, 600);
    const themes = Object.entries(def.interiorThemes || {});
    const tw = Math.min(92, Math.floor(458 / Math.max(1, themes.length)));
    themes.forEach(([id, t], i) => {
      const x = 526 + i * tw;
      const y = ty + 14;
      const th = Math.min(58, tw - 8);
      const cur = host?.interiorId?.() === id;
      const off = (this.off.interiors || []).find((o) => o.id === id && o.kind === 'icon');
      const img = off ? this.images.get(off.image) : null;
      rr(g, x, y, tw - 8, th, 12);
      g.fillStyle = 'rgba(255,255,255,0.06)';
      g.fill();
      if (img && img.complete && img.naturalWidth) {
        g.save();
        rr(g, x, y, tw - 8, th, 12);
        g.clip();
        g.drawImage(img, x + (tw - 8 - th) / 2, y, th, th);
        g.restore();
      } else {
        g.beginPath();
        g.arc(x + (tw - 8) / 2, y + th / 2, Math.min(20, th * 0.34), 0, Math.PI * 2);
        g.fillStyle = t.seat;
        g.fill();
      }
      if (cur) {
        g.strokeStyle = C.accent;
        g.lineWidth = 2.4;
        rr(g, x, y, tw - 8, th, 12);
        g.stroke();
      }
      text(g, t.name, x + (tw - 8) / 2, y + th + 18, tw < 70 ? 10.5 : 12, cur ? C.text : C.muted, cur ? 600 : 400, 'center');
      this._reg('theme-' + id, x, y, tw - 8, th + 24, () => { host?.setInterior?.(id); this.toast('内饰：' + t.name); });
    });
    text(g, '车漆色取自特斯拉官方色卡', 526, 514, 11.5, C.dim);
  }

  // ───────── 健康管家 ─────────
  _health(g, s) {
    this._title(g, '健康管家', '概念演示 · 模拟数据 · 仅记录');
    const host = this.host;
    const f = host?.features?.() || {};
    card(g, 20, 92, 560, 440);
    text(g, String(s.hr), 44, 190, 76, C.text, 600);
    text(g, 'bpm', 44 + g.measureText(String(s.hr)).width * 1.02 + 8, 190, 18, C.muted);
    text(g, '心率', 44, 216, 14, C.muted);
    g.strokeStyle = C.health;
    g.lineWidth = 2.4;
    g.beginPath();
    for (let x = 0; x <= 500; x += 3) {
      const ph = ((x / 500) * 4 + s.t * (s.hr / 60)) % 1;
      const v = Math.exp(-Math.pow((ph - 0.18) / 0.07, 2)) + Math.exp(-Math.pow((ph - 0.42) / 0.11, 2)) * 0.42;
      const y = 300 - v * 44;
      if (x === 0) g.moveTo(44 + x, y);
      else g.lineTo(44 + x, y);
    }
    g.stroke();
    const rows = [['呼吸率', s.rr + ' 次/分'], ['HRV RMSSD', s.hrv + ' ms'], ['座舱 PM2.5', s.pm25 + ' μg/m³'], ['信号质量', s.sqi]];
    rows.forEach(([k, v], i) => {
      const y = 372 + i * 40;
      g.strokeStyle = C.line;
      g.lineWidth = 1;
      g.beginPath();
      g.moveTo(44, y - 26);
      g.lineTo(556, y - 26);
      g.stroke();
      text(g, k, 44, y, 16, C.muted);
      text(g, v, 556, y, 16, C.text, 500, 'right');
    });
    card(g, 596, 92, 408, 440);
    text(g, '座舱功能', 616, 122, 15, C.text, 600);
    [['sensors', '座舱传感器场', 'DMS / 方向盘 / 座椅 / 雷达'], ['massage', '座椅按摩', '点阵波动'], ['zeroG', '副驾零重力', '靠背放倒 · 腿托升起'], ['air', '座舱空气净化', '气流内循环 · PM2.5']].forEach(([id, label, sub], i) => {
      const y = 140 + i * 76;
      this._btn(g, 'h-' + id, 616, y, 368, 62, '', { r: 14, active: !!f[id], fn: () => host?.toggleFeature?.(id) });
      text(g, label, 636, y + 28, 16, C.text, 600);
      text(g, sub, 636, y + 48, 12.5, C.muted);
      rr(g, 916, y + 20, 48, 24, 12);
      g.fillStyle = f[id] ? C.health : 'rgba(255,255,255,0.16)';
      g.fill();
      g.beginPath();
      g.arc(f[id] ? 952 : 928, y + 32, 9, 0, Math.PI * 2);
      g.fillStyle = '#fff';
      g.fill();
    });
    text(g, '体征与空气数据均为模拟值，不提示、不诊断', 616, 470, 11.5, C.dim);
    text(g, '开启后可在 3D 场景中看到对应效果', 616, 492, 11.5, C.dim);
  }

  // ───────── 空调 ─────────
  _climate(g, s) {
    this._title(g, '空调', '自动双温区 · PM2.5 净化');
    const host = this.host;
    const f = host?.features?.() || {};
    const c = this.climate;
    card(g, 20, 92, 480, 440);
    text(g, '主驾温度', 44, 128, 15, C.muted);
    this._btn(g, 'c-', 44, 200, 64, 64, '', { icon: 'minus', iconSize: 26, r: 32, fn: () => this._setTemp(-0.5) });
    text(g, c.temp.toFixed(1) + '°C', 240, 250, 56, C.text, 600, 'center');
    this._btn(g, 'c+', 392, 200, 64, 64, '', { icon: 'plus', iconSize: 26, r: 32, fn: () => this._setTemp(0.5) });
    text(g, '风量', 44, 322, 15, C.muted);
    for (let i = 1; i <= 7; i++) {
      this._btn(g, 'fan-' + i, 44 + (i - 1) * 58, 336, 50, 44, String(i), { size: 15, active: c.fan >= i, fn: () => { c.fan = i; this.toast('风量 ' + i); } });
    }
    text(g, '模式', 44, 424, 15, C.muted);
    ['AUTO', '制冷', '制热', '通风'].forEach((m, i) => {
      this._btn(g, 'mode-' + i, 110 + i * 92, 404, 84, 40, m, { size: 13, active: c.mode === m, fn: () => { c.mode = m; this.toast('空调模式：' + m); } });
    });
    text(g, '温度范围 16–32°C（示意）', 44, 486, 11.5, C.dim);

    card(g, 516, 92, 488, 440);
    text(g, '座椅', 536, 128, 15, C.text, 600);
    [['加热', 1], ['通风', -1], ['关闭', 0]].forEach(([label, v], i) => {
      this._btn(g, 'seat-' + i, 536 + i * 152, 144, 140, 48, label, { size: 15, active: c.seat === v, fn: () => { c.seat = v; this.toast('座椅' + label); } });
    });
    text(g, '空气', 536, 246, 15, C.text, 600);
    this._btn(g, 'cl-air', 536, 262, 448, 62, '', { r: 14, active: !!f.air, fn: () => host?.toggleFeature?.('air') });
    text(g, '座舱空气净化', 556, 290, 16, C.text, 600);
    text(g, '车内 PM2.5 ' + s.pm25 + ' μg/m³ · 开启后 3D 场景显示气流', 556, 310, 12.5, C.muted);
    rr(g, 906, 280, 48, 24, 12);
    g.fillStyle = f.air ? C.health : 'rgba(255,255,255,0.16)';
    g.fill();
    g.beginPath();
    g.arc(f.air ? 942 : 918, 292, 9, 0, Math.PI * 2);
    g.fillStyle = '#fff';
    g.fill();
    text(g, '香氛 / 负离子 / AQS 视车型配置而定', 536, 362, 12, C.dim);
  }

  // ───────── 设置 ─────────
  _settings(g, s) {
    this._title(g, '设置', '屏幕 · 声音 · 关于');
    card(g, 20, 92, 480, 440);
    text(g, '屏幕亮度', 44, 128, 15, C.text, 600);
    for (let i = 1; i <= 5; i++) {
      this._btn(g, 'br-' + i, 44 + (i - 1) * 84, 144, 72, 44, i * 20 + '%', { size: 13, active: Math.round(this.brightness * 5) === i, fn: () => { this.brightness = i / 5; this.sm?.setBrightness?.(this.brightness); this.toast('屏幕亮度 ' + i * 20 + '%'); } });
    }
    const a = this.audio;
    const vol = a?.volume ?? 0.7;
    text(g, '媒体音量', 44, 242, 15, C.text, 600);
    this._btn(g, 's-vol-', 44, 258, 56, 44, '', { icon: 'minus', r: 22, fn: () => a?.setVolume(vol - 0.1) });
    rr(g, 116, 277, 260, 6, 3);
    g.fillStyle = 'rgba(255,255,255,0.14)';
    g.fill();
    rr(g, 116, 277, Math.max(6, 260 * vol), 6, 3);
    g.fillStyle = C.accent;
    g.fill();
    this._reg('s-vol', 108, 258, 276, 44, (u) => a?.setVolume((u * W - 116) / 260));
    this._btn(g, 's-vol+', 392, 258, 56, 44, '', { icon: 'plus', r: 22, fn: () => a?.setVolume(vol + 0.1) });
    text(g, '关于本车', 44, 352, 15, C.text, 600);
    const def = this.def || {};
    const off = this.off || {};
    text(g, def.name || '', 44, 380, 16, C.text, 600);
    text(g, def.tagline || '', 44, 402, 13, C.muted);
    if (off.source) text(g, '官方配置数据：' + off.source, 44, 424, 12, C.muted);
    text(g, '3D 模型：Sketchfab《Tesla 2018 Model 3》· CC BY 4.0', 44, 446, 12, C.muted);
    text(g, '屏幕界面为示意，非官方车机界面', 44, 468, 12, C.dim);

    card(g, 516, 92, 488, 440);
    text(g, '官方在售版本', 536, 128, 15, C.text, 600);
    (off.versions || []).slice(0, 6).forEach((v, i) => {
      const y = 150 + i * 46;
      g.strokeStyle = C.line;
      g.lineWidth = 1;
      g.beginPath();
      g.moveTo(536, y - 24);
      g.lineTo(984, y - 24);
      g.stroke();
      text(g, v.name, 536, y, 14, C.text);
      text(g, '¥' + (v.price / 10000).toFixed(2) + ' 万', 984, y, 14, C.text, 600, 'right');
    });
    text(g, '价格以官网实时为准', 536, 470, 11.5, C.dim);
  }

  // ───────── 应用 ─────────
  _apps(g, s) {
    this._title(g, '应用', '全部应用');
    card(g, 20, 92, 984, 440);
    APPS.forEach((app, i) => {
      const x = 60 + (i % 4) * 240;
      const y = 130 + Math.floor(i / 4) * 180;
      this._appIcon(g, app, x + 44, y, 96);
      text(g, app.name, x + 92, y + 56, 18, C.text, 600);
    });
    text(g, '点击图标进入应用；底部 Dock 可随时切换', 60, 490, 12, C.dim);
  }
}
