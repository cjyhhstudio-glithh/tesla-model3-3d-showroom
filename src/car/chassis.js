// 底盘结构（示意）：电池包、前后电驱、副车架、悬架、转向机、高压线束。
// 官方模型只含车身与内饰，底盘为按车型参数生成的示意件，用于"结构"视图。
import * as THREE from 'three';
import { RoundedBoxGeometry } from 'three/addons/geometries/RoundedBoxGeometry.js';

const MAT = {
  alu: new THREE.MeshStandardMaterial({ color: 0x9aa1aa, metalness: 0.9, roughness: 0.42 }),
  dark: new THREE.MeshStandardMaterial({ color: 0x2c3036, metalness: 0.7, roughness: 0.55 }),
  steel: new THREE.MeshStandardMaterial({ color: 0x5a5f67, metalness: 0.85, roughness: 0.5 }),
  rubber: new THREE.MeshStandardMaterial({ color: 0x0d0e10, metalness: 0, roughness: 0.9 }),
  hv: new THREE.MeshStandardMaterial({ color: 0xff7a1a, metalness: 0.1, roughness: 0.55 }),
  cell: new THREE.MeshStandardMaterial({ color: 0x1d2a3a, metalness: 0.6, roughness: 0.4, emissive: 0x0a1c30, emissiveIntensity: 0.6 }),
};

function box(w, h, d, mat, x, y, z, r = 0.01) {
  const m = new THREE.Mesh(new RoundedBoxGeometry(w, h, d, 2, Math.min(r, Math.min(w, h, d) / 2 - 1e-4)), mat);
  m.position.set(x, y, z);
  m.castShadow = true;
  m.receiveShadow = true;
  return m;
}

function cyl(r, len, mat, axis = 'z') {
  const m = new THREE.Mesh(new THREE.CylinderGeometry(r, r, len, 24), mat);
  if (axis === 'z') m.rotation.x = Math.PI / 2;
  if (axis === 'x') m.rotation.z = Math.PI / 2;
  m.castShadow = true;
  return m;
}

function tube(points, radius, mat) {
  const curve = new THREE.CatmullRomCurve3(points.map((p) => new THREE.Vector3(...p)));
  const m = new THREE.Mesh(new THREE.TubeGeometry(curve, 24, radius, 8, false), mat);
  m.castShadow = true;
  return m;
}

/** 电池包顶盖贴图：模组排布 + 标注。 */
function batteryTexture(rows, cols, label) {
  const c = document.createElement('canvas');
  c.width = 1024;
  c.height = 512;
  const g = c.getContext('2d');
  g.fillStyle = '#1a2029';
  g.fillRect(0, 0, 1024, 512);
  const padX = 40;
  const padY = 40;
  const w = (1024 - padX * 2) / cols;
  const h = (512 - padY * 2) / rows;
  for (let i = 0; i < cols; i++) {
    for (let j = 0; j < rows; j++) {
      const x = padX + i * w + 6;
      const y = padY + j * h + 6;
      g.fillStyle = '#22303f';
      g.fillRect(x, y, w - 12, h - 12);
      g.strokeStyle = 'rgba(120,180,255,0.35)';
      g.lineWidth = 2;
      g.strokeRect(x, y, w - 12, h - 12);
      g.fillStyle = 'rgba(120,180,255,0.18)';
      for (let k = 0; k < 6; k++) g.fillRect(x + 8 + (k * (w - 28)) / 6, y + 8, (w - 28) / 6 - 4, h - 28);
    }
  }
  g.fillStyle = 'rgba(255,255,255,0.75)';
  g.font = '600 30px "PingFang SC","Microsoft YaHei",sans-serif';
  g.fillText(label, 52, 500);
  const t = new THREE.CanvasTexture(c);
  t.colorSpace = THREE.SRGBColorSpace;
  t.anisotropy = 8;
  return t;
}

export class Chassis {
  /**
   * @param {THREE.Object3D} root 车体根节点
   * @param {object} s { axleF, axleR, trackF, trackR, tireR, clearance, battery:{label,rows,cols}, drive:'FWD'|'RWD'|'AWD', air:boolean }
   */
  constructor(root, s) {
    this.root = root;
    this.group = new THREE.Group();
    this.group.name = 'chassis';
    this.group.visible = false;
    root.add(this.group);
    this.parts = {};
    this._build(s);
  }

  _build(s) {
    const g = this.group;
    const y0 = s.clearance ?? 0.16;
    const trackF = s.trackF;
    const trackR = s.trackR ?? s.trackF;
    const wheelY = s.tireR ?? 0.33; // 轮胎半径：拿不到时用常见值兜底

    // ── 电池包 ──
    const bx0 = s.axleR + 0.46;
    const bx1 = s.axleF - 0.46;
    const bl = bx1 - bx0;
    const bw = Math.min(trackF, trackR) - 0.34;
    const bt = 0.115;
    const by = y0 + bt / 2 + 0.01;
    const pack = new THREE.Group();
    pack.name = 'battery';
    pack.add(box(bl, bt, bw, MAT.dark, (bx0 + bx1) / 2, by, 0, 0.02));
    const topMat = new THREE.MeshStandardMaterial({ map: batteryTexture(s.battery?.rows ?? 2, s.battery?.cols ?? 8, s.battery?.label ?? '电池包'), metalness: 0.5, roughness: 0.5 });
    const top = new THREE.Mesh(new THREE.PlaneGeometry(bl - 0.06, bw - 0.06), topMat);
    top.rotation.x = -Math.PI / 2;
    top.position.set((bx0 + bx1) / 2, by + bt / 2 + 0.002, 0);
    pack.add(top);
    // 侧边防撞梁
    for (const sgn of [-1, 1]) pack.add(box(bl + 0.04, 0.05, 0.035, MAT.alu, (bx0 + bx1) / 2, by, sgn * (bw / 2 + 0.012), 0.01));
    g.add(pack);
    this.parts.battery = pack;

    // ── 电驱 ──
    const motor = (x, z, name) => {
      const m = new THREE.Group();
      m.name = name;
      m.add(cyl(0.125, 0.27, MAT.alu, 'z'));
      for (let i = -2; i <= 2; i++) {
        const fin = cyl(0.135, 0.012, MAT.steel, 'z');
        fin.position.z = i * 0.045;
        m.add(fin);
      }
      m.add(box(0.2, 0.22, 0.12, MAT.dark, -0.02, -0.01, 0.2, 0.03)); // 减速器
      m.add(box(0.26, 0.07, 0.22, MAT.dark, 0.0, 0.15, 0.02, 0.02)); // 电控
      m.add(box(0.05, 0.03, 0.05, MAT.hv, 0.1, 0.19, 0.06, 0.008));
      // 半轴
      for (const sgn of [-1, 1]) {
        const shaft = cyl(0.016, 0.3, MAT.steel, 'z');
        shaft.position.z = sgn * 0.36;
        m.add(shaft);
      }
      m.position.set(x, wheelY + 0.02, z);
      g.add(m);
      return m;
    };
    const drive = s.drive ?? 'RWD';
    if (drive === 'FWD' || drive === 'AWD') this.parts.motorF = motor(s.axleF, 0, 'motorFront');
    if (drive === 'RWD' || drive === 'AWD') this.parts.motorR = motor(s.axleR, 0, 'motorRear');

    // ── 副车架 + 悬架 ──
    const corner = (x, track, sgn, front) => {
      const zHub = sgn * (track / 2 - 0.11);
      const zIn = sgn * 0.34;
      const c = new THREE.Group();
      // 下摆臂
      c.add(tube([[x - 0.16, wheelY - 0.1, zIn], [x, wheelY - 0.11, (zIn + zHub) / 2], [x + 0.12, wheelY - 0.1, zHub]], 0.02, MAT.alu));
      // 上摆臂
      c.add(tube([[x - 0.1, wheelY + 0.16, zIn + sgn * 0.04], [x + 0.08, wheelY + 0.17, zHub - sgn * 0.02]], 0.014, MAT.alu));
      // 转向节
      c.add(box(0.07, 0.32, 0.05, MAT.steel, x + 0.02, wheelY + 0.03, zHub, 0.015));
      // 减振器 + 弹簧/空簧
      const top = [x + (front ? -0.02 : 0.02), wheelY + 0.56, zIn + sgn * 0.12];
      const bot = [x + (front ? -0.02 : 0.02), wheelY - 0.06, zHub - sgn * 0.1];
      c.add(tube([bot, top], 0.022, MAT.steel));
      if (s.air) {
        const mid = [(bot[0] + top[0]) / 2, (bot[1] + top[1]) / 2 + 0.08, (bot[2] + top[2]) / 2];
        const bag = cyl(0.055, 0.2, MAT.rubber, 'y');
        bag.position.set(...mid);
        c.add(bag);
      } else {
        const pts = [];
        const turns = 6;
        for (let i = 0; i <= turns * 16; i++) {
          const t = i / (turns * 16);
          const a = t * turns * Math.PI * 2;
          pts.push([bot[0] + (top[0] - bot[0]) * (0.25 + 0.6 * t) + Math.cos(a) * 0.05, bot[1] + (top[1] - bot[1]) * (0.25 + 0.6 * t), bot[2] + (top[2] - bot[2]) * (0.25 + 0.6 * t) + Math.sin(a) * 0.05]);
        }
        c.add(tube(pts, 0.008, MAT.steel));
      }
      g.add(c);
      return c;
    };
    const subframe = (x, name) => {
      const f = new THREE.Group();
      f.name = name;
      for (const sgn of [-1, 1]) f.add(box(0.62, 0.045, 0.05, MAT.alu, x, wheelY - 0.14, sgn * 0.33, 0.012));
      for (const dx of [-0.29, 0.29]) f.add(box(0.05, 0.045, 0.7, MAT.alu, x + dx, wheelY - 0.14, 0, 0.012));
      g.add(f);
      return f;
    };
    subframe(s.axleF, 'subframeFront');
    subframe(s.axleR, 'subframeRear');
    this.parts.corners = [corner(s.axleF, trackF, -1, true), corner(s.axleF, trackF, 1, true), corner(s.axleR, trackR, -1, false), corner(s.axleR, trackR, 1, false)];

    // ── 转向机 ──
    const rack = new THREE.Group();
    rack.name = 'steering';
    rack.add(cyl(0.02, 0.62, MAT.steel, 'z'));
    rack.children[0].position.set(s.axleF + 0.14, wheelY - 0.05, 0);
    for (const sgn of [-1, 1]) {
      const rod = cyl(0.009, 0.34, MAT.steel, 'z');
      rod.position.set(s.axleF + 0.12, wheelY - 0.04, sgn * 0.46);
      rack.add(rod);
    }
    g.add(rack);

    // ── 高压线束（橙） ──
    const hv = new THREE.Group();
    hv.name = 'hv';
    const from = [bx1 - 0.05, by + 0.04, 0.18];
    if (this.parts.motorF) hv.add(tube([from, [s.axleF - 0.3, by + 0.1, 0.2], [s.axleF - 0.05, wheelY + 0.2, 0.12]], 0.014, MAT.hv));
    if (this.parts.motorR) hv.add(tube([[bx0 + 0.05, by + 0.04, -0.18], [s.axleR + 0.3, by + 0.1, -0.2], [s.axleR + 0.05, wheelY + 0.2, -0.1]], 0.014, MAT.hv));
    g.add(hv);
  }

  setVisible(on) {
    this.group.visible = on;
  }

  dispose() {
    this.root.remove(this.group);
    this.group.traverse((o) => {
      if (o.geometry) o.geometry.dispose();
    });
  }
}
