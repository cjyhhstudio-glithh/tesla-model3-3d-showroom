// 车内屏幕 UI：用 2D Canvas 画出中控屏 / 仪表 / 后排屏 / HUD 的界面，贴到 3D 里的显示面上。
// 屏幕内容为演示用示意（健康数据为模拟值）。

const FONT = '"PingFang SC","HarmonyOS Sans SC","Microsoft YaHei",system-ui,sans-serif';
const C = { bg0: '#070b12', bg1: '#0d1626', card: 'rgba(255,255,255,0.065)', line: 'rgba(255,255,255,0.1)', text: '#e9eef4', muted: '#8c96a4', accent: '#4da3ff', health: '#5fe0c2', warn: '#ffb454', red: '#ff5a5f' };

function rr(g, x, y, w, h, r) {
  g.beginPath();
  g.moveTo(x + r, y);
  g.arcTo(x + w, y, x + w, y + h, r);
  g.arcTo(x + w, y + h, x, y + h, r);
  g.arcTo(x, y + h, x, y, r);
  g.arcTo(x, y, x + w, y, r);
  g.closePath();
}
function card(g, x, y, w, h, r = 18) {
  rr(g, x, y, w, h, r);
  g.fillStyle = C.card;
  g.fill();
  g.strokeStyle = C.line;
  g.lineWidth = 1;
  g.stroke();
}
function text(g, s, x, y, size, color = C.text, weight = 400, align = 'left') {
  g.font = `${weight} ${size}px ${FONT}`;
  g.fillStyle = color;
  g.textAlign = align;
  g.textBaseline = 'alphabetic';
  g.fillText(s, x, y);
}

/** 顶视车身示意图（车门状态）。 */
function carTop(g, cx, cy, s, doors, color = C.accent) {
  g.save();
  g.translate(cx, cy);
  g.scale(s, s);
  g.lineWidth = 1.6 / s;
  g.strokeStyle = 'rgba(255,255,255,0.5)';
  g.fillStyle = 'rgba(255,255,255,0.05)';
  rr(g, -22, -52, 44, 104, 16);
  g.fill();
  g.stroke();
  // 车窗
  g.fillStyle = 'rgba(120,170,220,0.16)';
  rr(g, -15, -24, 30, 46, 7);
  g.fill();
  const part = (id, x, y, w, h, open) => {
    rr(g, x, y, w, h, 3);
    g.fillStyle = open ? color : 'rgba(255,255,255,0.1)';
    g.globalAlpha = open ? 0.95 : 1;
    g.fill();
    g.globalAlpha = 1;
  };
  const d = doors || {};
  part('hood', -17, -49, 34, 20, d.hood);
  part('trunk', -17, 29, 34, 20, d.trunk);
  part('doorFL', -25, -24, 6, 23, d.doorFL);
  part('doorRL', -25, 1, 6, 23, d.doorRL);
  part('doorFR', 19, -24, 6, 23, d.doorFR);
  part('doorRR', 19, 1, 6, 23, d.doorRR);
  g.restore();
}

class CanvasScreen {
  constructor(w, h) {
    this.canvas = document.createElement('canvas');
    this.canvas.width = w;
    this.canvas.height = h;
    this.g = this.canvas.getContext('2d');
  }
}

/** 仪表（768×288）。 */
function drawCluster(scr, s) {
  const g = scr.g;
  const W = scr.canvas.width;
  const H = scr.canvas.height;
  g.fillStyle = '#05080d';
  g.fillRect(0, 0, W, H);
  // 车道线
  g.strokeStyle = 'rgba(120,180,255,0.5)';
  g.lineWidth = 3;
  for (const sgn of [-1, 1]) {
    g.beginPath();
    g.moveTo(W / 2 + sgn * 70, H - 30);
    g.lineTo(W / 2 + sgn * 190, 40);
    g.stroke();
  }
  g.strokeStyle = 'rgba(255,255,255,0.22)';
  g.setLineDash([14, 12]);
  for (const sgn of [-1, 1]) {
    g.beginPath();
    g.moveTo(W / 2 + sgn * 22, H - 30);
    g.lineTo(W / 2 + sgn * 60, 40);
    g.stroke();
  }
  g.setLineDash([]);
  // 本车
  rr(g, W / 2 - 26, H - 96, 52, 72, 14);
  g.fillStyle = 'rgba(255,255,255,0.14)';
  g.fill();
  g.strokeStyle = C.accent;
  g.lineWidth = 2;
  g.stroke();
  // 车速
  text(g, '0', 92, 170, 110, C.text, 600, 'center');
  text(g, 'km/h', 92, 204, 20, C.muted, 400, 'center');
  rr(g, 62, 224, 60, 34, 10);
  g.fillStyle = 'rgba(77,163,255,0.22)';
  g.fill();
  text(g, 'P', 92, 249, 22, C.accent, 600, 'center');
  // 右侧信息
  text(g, '86%', W - 60, 96, 40, C.text, 600, 'right');
  text(g, 'CLTC 702 km', W - 60, 126, 17, C.muted, 400, 'right');
  text(g, '23.0°C', W - 60, 190, 22, C.text, 500, 'right');
  text(g, 'READY', W - 60, 228, 16, C.health, 500, 'right');
}

/** 后排娱乐屏（512×320）。 */
function drawRear(scr, s) {
  const g = scr.g;
  const W = scr.canvas.width;
  const H = scr.canvas.height;
  const bg = g.createLinearGradient(0, 0, W, H);
  bg.addColorStop(0, '#141a2a');
  bg.addColorStop(1, '#0a0f1a');
  g.fillStyle = bg;
  g.fillRect(0, 0, W, H);
  // 封面
  const art = g.createLinearGradient(36, 40, 196, 200);
  art.addColorStop(0, '#4da3ff');
  art.addColorStop(1, '#b98cff');
  rr(g, 36, 44, 160, 160, 18);
  g.fillStyle = art;
  g.fill();
  // 律动条
  for (let i = 0; i < 9; i++) {
    const h = 20 + 60 * Math.abs(Math.sin(s.t * 2.2 + i * 0.9));
    rr(g, 62 + i * 13, 124 - h / 2, 7, h, 3);
    g.fillStyle = 'rgba(255,255,255,0.85)';
    g.fill();
  }
  text(g, s.track || '座舱音乐厅', 222, 92, 24, C.text, 600);
  text(g, s.playing ? '正在播放 · Xopera' : 'Xopera · 7.1.4 声道', 222, 122, 15, s.playing ? C.accent : C.muted);
  const air = s.pm25 <= 35 ? '优' : s.pm25 <= 75 ? '良' : '中';
  text(g, `座舱健康 · 座舱空气${air}`, 222, 160, 15, C.health);
  // 进度条
  rr(g, 222, 190, 250, 5, 2.5);
  g.fillStyle = 'rgba(255,255,255,0.14)';
  g.fill();
  const k = s.playing ? s.progress : (s.t * 0.03) % 1;
  rr(g, 222, 190, 250 * k, 5, 2.5);
  g.fillStyle = C.accent;
  g.fill();
  text(g, '01:28', 222, 216, 13, C.muted);
  text(g, '04:06', 472, 216, 13, C.muted, 400, 'right');
  // 底部
  rr(g, 36, 248, 440, 48, 14);
  g.fillStyle = 'rgba(255,255,255,0.06)';
  g.fill();
  text(g, `心率 ${s.hr} bpm · 呼吸 ${s.rr} 次/分 · RMSSD ${s.hrv} ms`, 56, 278, 15, C.text);
}

/** AR-HUD（768×320，透明底）。 */
function drawHud(scr, s) {
  const g = scr.g;
  const W = scr.canvas.width;
  const H = scr.canvas.height;
  g.clearRect(0, 0, W, H);
  g.strokeStyle = 'rgba(120,220,255,0.9)';
  g.lineWidth = 5;
  g.lineCap = 'round';
  for (const sgn of [-1, 1]) {
    g.beginPath();
    g.moveTo(W / 2 + sgn * 120, H - 10);
    g.quadraticCurveTo(W / 2 + sgn * 150, H / 2, W / 2 + sgn * 250, 20);
    g.stroke();
  }
  g.fillStyle = 'rgba(255,255,255,0.95)';
  g.font = `600 96px ${FONT}`;
  g.textAlign = 'center';
  g.fillText('0', W / 2, 150);
  g.font = `400 22px ${FONT}`;
  g.fillText('km/h', W / 2, 182);
  // 限速
  g.beginPath();
  g.arc(W / 2 + 170, 86, 34, 0, Math.PI * 2);
  g.fillStyle = '#fff';
  g.fill();
  g.lineWidth = 7;
  g.strokeStyle = C.red;
  g.stroke();
  g.fillStyle = '#111';
  g.font = `600 30px ${FONT}`;
  g.fillText('60', W / 2 + 170, 97);
  g.fillStyle = 'rgba(120,220,255,0.95)';
  g.font = `500 22px ${FONT}`;
  g.textAlign = 'left';
  g.fillText('前方 300 m 右转', 60, 60);
}

const DRAW = { cluster: drawCluster, rear: drawRear, hud: drawHud };
const SIZE = { center: [1280, 800], cluster: [768, 288], rear: [512, 320], hud: [768, 320] };
const RATE = { center: 8, cluster: 4, rear: 3, hud: 2 };

export class ScreenManager {
  constructor() {
    this.items = [];
    this.state = { t: 0, time: '10:28', name: '', doors: {}, hr: 68, rr: 15, hrv: 42, pm25: 9, sqi: '良好', ambientOn: true, track: '', playing: false, progress: 0 };
    this._acc = 0;
    // 中控屏可交互 UI（点击放大后可在屏内点应用、控车、听歌）
    this.center = new CenterUI();
    this.center.sm = this;
    this.focus = false; // 放大交互时提高中控屏刷新率
  }

  /** 把一块显示面（Mesh）接上 UI。 */
  attach(mesh, type, opts = {}) {
    const [w, h] = SIZE[type];
    const scr = new CanvasScreen(w, h);
    const tex = new THREE.CanvasTexture(scr.canvas);
    tex.colorSpace = THREE.SRGBColorSpace;
    tex.anisotropy = 8;
    const mat = new THREE.MeshBasicMaterial({ map: tex, toneMapped: false, transparent: type === 'hud', depthWrite: type !== 'hud' });
    if (type === 'hud') {
      mat.blending = THREE.AdditiveBlending;
      mat.opacity = opts.opacity ?? 0.85;
    }
    const gain = opts.gain ?? 1.12;
    mat.color.setScalar(gain);
    mesh.material = mat;
    mesh.renderOrder = 8;
    const item = { mesh, type, scr, tex, mat, gain, acc: Math.random() };
    this.items.push(item);
    this._draw(item);
    return item;
  }

  detachAll() {
    for (const it of this.items) {
      it.tex.dispose();
      it.mat.dispose();
    }
    this.items = [];
  }

  _draw(it) {
    if (it.type === 'center') {
      // 中控屏：按逻辑分辨率 1024×640 绘制，画布按比例放大
      const k = it.scr.canvas.width / 1024;
      const g = it.scr.g;
      g.setTransform(k, 0, 0, k, 0, 0);
      this.center.draw(g, this.state);
      g.setTransform(1, 0, 0, 1, 0, 0);
    } else DRAW[it.type](it.scr, this.state);
    it.tex.needsUpdate = true;
  }

  /** 射线拾取中控屏：命中返回 { item, uv, distance }。 */
  pick(raycaster) {
    const list = this.items.filter((i) => i.type === 'center');
    if (!list.length) return null;
    const hit = raycaster.intersectObjects(list.map((i) => i.mesh), false)[0];
    if (!hit || !hit.uv) return null;
    return { item: list.find((i) => i.mesh === hit.object), uv: hit.uv, distance: hit.distance };
  }

  /** 屏幕亮度（设置页可调）。 */
  setBrightness(v) {
    for (const it of this.items) if (it.type === 'center') it.mat.color.setScalar(it.gain * (0.5 + 0.5 * v));
  }

  update(dt) {
    this.state.t += dt;
    const a = this.center.audio;
    this.state.track = a ? a.track.title : '';
    this.state.playing = !!a?.playing;
    this.state.progress = a && a.playing ? a.position / a.duration : 0;
    for (const it of this.items) {
      it.acc += dt;
      const rate = it.type === 'center' ? (this.focus ? 30 : 10) : RATE[it.type];
      if (it.acc >= 1 / rate) {
        it.acc = 0;
        this._draw(it);
      }
    }
  }

  set(patch) {
    Object.assign(this.state, patch);
  }
}

import * as THREE from 'three';
import { CenterUI } from './centerui.js';
