// 座舱健康 · 座舱空气净化气流（概念演示）：
// 出风口送出的洁净空气 → 经过座舱 → 回风口 → 滤芯（CN95 / PM2.5）→ 再次送出。
// 粒子沿流线循环，颜色表示"洁净 → 吸附污染物 → 过滤"的过程；车内 PM2.5 越高，座舱段的粒子越偏暖色。
// 气流路径按车型座舱尺寸生成的示意，不代表任何量产车型的真实风道。
import * as THREE from 'three';
import { RoundedBoxGeometry } from 'three/addons/geometries/RoundedBoxGeometry.js';

const CLEAN = new THREE.Color(0x7fe8ff);
const DIRTY = new THREE.Color(0xffa94d);
const ION = new THREE.Color(0x8aa8ff);

const POINT_VS = /* glsl */ `
  attribute float aSize;
  attribute vec4 aColor;
  uniform float uScale;
  varying vec4 vColor;
  void main() {
    vColor = aColor;
    vec4 mv = modelViewMatrix * vec4(position, 1.0);
    gl_PointSize = clamp(aSize * uScale / max(-mv.z, 0.05), 1.0, 64.0);
    gl_Position = projectionMatrix * mv;
  }`;
const POINT_FS = /* glsl */ `
  varying vec4 vColor;
  void main() {
    vec2 p = gl_PointCoord * 2.0 - 1.0;
    float d = dot(p, p);
    if (d > 1.0) discard;
    float a = (1.0 - d) * (1.0 - d) * vColor.a;
    gl_FragColor = vec4(vColor.rgb * a, a);
  }`;

export class AirFlow {
  /**
   * @param {THREE.Object3D} root  挂载点（车辆的内饰组）
   * @param {object} s  气流锚点：
   *   dashX/dashY：前排出风口位置；floorY/roofY/xRear/halfWidth：座舱范围；
   *   rearVent：二排出风口（可选）；roofVents：车顶出风口（可选）；ret：回风口；filter：滤芯；pm：PM2.5/AQS 传感器；ion：负离子发生器（可选）
   */
  constructor(root, s) {
    this.root = root;
    this.s = s;
    this.group = new THREE.Group();
    this.group.name = 'airflow';
    this.group.visible = false;
    root.add(this.group);
    this.level = 0.6; // 车内 PM2.5（μg/m³），决定座舱段粒子的"脏"的程度
    this.labels = [];
    this._build();
  }

  _build() {
    const s = this.s;
    const V = (a) => new THREE.Vector3(...a);
    const hw = s.halfWidth;
    const xMid = (s.dashX + s.xRear) / 2;
    const yMid = (s.dashY + s.floorY) / 2;
    const ret = V(s.ret);
    const filter = V(s.filter);

    // ── 流线：出风口 → 座舱 → 回风口 → 滤芯 → 回到出风口（闭合）──
    const lines = [];
    const vents = [];
    const nFront = s.frontVents ?? 4;
    for (let i = 0; i < nFront; i++) {
      const z = nFront === 1 ? 0 : -hw * 0.82 + (2 * hw * 0.82 * i) / (nFront - 1);
      vents.push({ p: new THREE.Vector3(s.dashX, s.dashY, z), up: 0.02, spread: 1 });
    }
    if (s.rearVent) vents.push({ p: V(s.rearVent), up: 0.12, spread: 0.7, rear: true });
    for (const rv of s.roofVents || []) vents.push({ p: V(rv), up: -0.1, spread: 0.6, rear: true, roof: true });

    for (const v of vents) {
      const p = v.p;
      const z = p.z;
      const zs = z * 1.08;
      const reach = v.rear ? Math.min(p.x - 0.5, xMid - 0.25) : xMid + 0.25;
      const pts = [
        p.clone(),
        new THREE.Vector3(p.x - 0.2, p.y + v.up, zs),
        new THREE.Vector3(Math.max(reach, p.x - 0.55), p.y - 0.06 + v.up, zs * 1.06),
        new THREE.Vector3(reach - 0.12, Math.max(yMid + 0.12, s.floorY + 0.3), zs * 1.1),
        new THREE.Vector3(p.x - 0.45, s.floorY + 0.14, z * 0.85),
        ret.clone().add(new THREE.Vector3(-0.03, 0, (z - ret.z) * 0.12)),
        filter.clone().add(new THREE.Vector3(0, 0, (z - filter.z) * 0.15)),
        new THREE.Vector3(s.dashX + 0.16, s.dashY - 0.03, z * 0.9),
      ];
      const curve = new THREE.CatmullRomCurve3(pts, true, 'centripetal');
      lines.push({ curve, n: pts.length, reach });
    }
    this.lines = lines;

    // ── 粒子 ──
    const perLine = s.perLine ?? 130;
    const count = lines.length * perLine;
    this.count = count;
    const pos = new Float32Array(count * 3);
    const col = new Float32Array(count * 4);
    const size = new Float32Array(count);
    this.seeds = [];
    for (let i = 0; i < count; i++) {
      const li = Math.floor(i / perLine);
      const u = (i % perLine) / perLine + Math.random() * (0.6 / perLine);
      this.seeds.push({
        line: li,
        u: u % 1,
        speed: 0.045 + Math.random() * 0.02,
        ox: (Math.random() - 0.5) * 0.07,
        oy: (Math.random() - 0.5) * 0.05,
        oz: (Math.random() - 0.5) * 0.07,
        ph: Math.random() * Math.PI * 2,
        size: 0.017 + Math.random() * 0.015,
      });
      size[i] = this.seeds[i].size;
    }
    const geo = new THREE.BufferGeometry();
    geo.setAttribute('position', new THREE.BufferAttribute(pos, 3));
    geo.setAttribute('aColor', new THREE.BufferAttribute(col, 4));
    geo.setAttribute('aSize', new THREE.BufferAttribute(size, 1));
    geo.boundingSphere = new THREE.Sphere(new THREE.Vector3(xMid, yMid, 0), 4);
    this.material = new THREE.ShaderMaterial({
      uniforms: { uScale: { value: 600 } },
      vertexShader: POINT_VS,
      fragmentShader: POINT_FS,
      transparent: true,
      depthWrite: false,
      blending: THREE.AdditiveBlending,
    });
    this.points = new THREE.Points(geo, this.material);
    this.points.frustumCulled = false;
    this.points.renderOrder = 22;
    this.group.add(this.points);

    // ── 流线（淡淡的发丝线，给出流向）──
    this.guideMat = new THREE.LineBasicMaterial({ vertexColors: true, transparent: true, opacity: 0.22, depthWrite: false, blending: THREE.AdditiveBlending });
    for (const l of lines) {
      const pts = l.curve.getSpacedPoints(120);
      const g = new THREE.BufferGeometry().setFromPoints(pts);
      const c = new Float32Array(pts.length * 3);
      for (let i = 0; i < pts.length; i++) {
        const k = this._mix(i / (pts.length - 1), l.n);
        c[i * 3] = CLEAN.r + (DIRTY.r - CLEAN.r) * k;
        c[i * 3 + 1] = CLEAN.g + (DIRTY.g - CLEAN.g) * k;
        c[i * 3 + 2] = CLEAN.b + (DIRTY.b - CLEAN.b) * k;
      }
      g.setAttribute('color', new THREE.BufferAttribute(c, 3));
      const line = new THREE.Line(g, this.guideMat);
      line.renderOrder = 21;
      this.group.add(line);
    }

    // ── 部件：出风口 / 滤芯 / 传感器 / 负离子发生器 ──
    const mk = (color, opacity = 0.9) => new THREE.MeshBasicMaterial({ color, transparent: true, opacity, depthWrite: false, toneMapped: false });
    this.glow = [];
    for (const v of vents) {
      const ring = new THREE.Mesh(new THREE.TorusGeometry(0.028, 0.004, 8, 24), mk(0x7fe8ff, 0.85));
      ring.position.copy(v.p);
      ring.rotation.y = Math.PI / 2;
      ring.renderOrder = 23;
      this.group.add(ring);
      this.glow.push(ring);
    }
    this.labels.push({ id: 'vent', title: '出风口', text: '洁净空气送出；部分车型为柔风 / 康达效应出风。', pos: vents[0].p.clone() });

    // 滤芯
    const fw = s.filterSize ?? [0.05, 0.17, 0.26];
    this.filterMat = new THREE.MeshStandardMaterial({ color: 0x1b2a33, emissive: 0x39d6ff, emissiveIntensity: 0.9, roughness: 0.6, metalness: 0.1, transparent: true, opacity: 0.92 });
    const fmesh = new THREE.Mesh(new RoundedBoxGeometry(fw[0], fw[1], fw[2], 2, 0.012), this.filterMat);
    fmesh.position.copy(filter);
    fmesh.renderOrder = 23;
    this.group.add(fmesh);
    this.labels.push({ id: 'filter', title: 'CN95 / PM2.5 滤芯', text: '回风经滤芯过滤后再次送出；滤芯寿命与更换提醒由车机提示。', pos: filter.clone() });

    // 回风口
    const retMesh = new THREE.Mesh(new THREE.TorusGeometry(0.035, 0.005, 8, 24), mk(0xffa94d, 0.85));
    retMesh.position.copy(ret);
    retMesh.rotation.y = Math.PI / 2;
    retMesh.renderOrder = 23;
    this.group.add(retMesh);
    this.labels.push({ id: 'ret', title: '回风口', text: '座舱空气由此回到空调箱，形成内循环。', pos: ret.clone() });

    // PM2.5 / AQS 传感器
    if (s.pm) {
      const pm = new THREE.Mesh(new THREE.SphereGeometry(0.016, 16, 12), mk(0x9fe8ff, 0.95));
      pm.position.set(...s.pm);
      pm.renderOrder = 23;
      this.group.add(pm);
      this.labels.push({ id: 'pm', title: s.aqs ? 'PM2.5 传感器 · AQS' : 'PM2.5 传感器', text: s.aqs ? '监测车内 PM2.5；AQS 根据车外空气质量自动切换内外循环。' : '监测车内 PM2.5 浓度并在车机显示。', pos: new THREE.Vector3(...s.pm) });
    }

    // 负离子发生器
    this.ion = null;
    if (s.ion) {
      const g = new THREE.Group();
      g.position.set(...s.ion);
      const core = new THREE.Mesh(new THREE.CylinderGeometry(0.022, 0.022, 0.012, 20), mk(ION, 0.95));
      g.add(core);
      const halo = new THREE.Mesh(new THREE.RingGeometry(0.03, 0.036, 32), mk(ION, 0.6));
      halo.rotation.x = Math.PI / 2;
      halo.position.y = -0.01;
      g.add(halo);
      g.renderOrder = 23;
      this.group.add(g);
      this.ion = { group: g, halo, core };
      this.labels.push({ id: 'ion', title: '负离子发生器', text: '释放负离子辅助净化座舱空气。', pos: new THREE.Vector3(...s.ion) });
    }
  }

  /** 路径参数（按控制点分段）→ "脏"的程度 0..1。 */
  _mix(t, n) {
    const seg = t * n; // 0..n
    const dirt = Math.min(1, this.level / 90);
    if (seg < 2) return 0; // 送风段：洁净
    if (seg < 4) return ((seg - 2) / 2) * (0.25 + 0.75 * dirt); // 座舱段：逐渐变脏
    if (seg < 5.2) return 0.25 + 0.75 * dirt; // 回风段
    if (seg < 6.4) return (0.25 + 0.75 * dirt) * (1 - (seg - 5.2) / 1.2); // 滤芯：净化
    return 0;
  }

  setVisible(on) {
    this.group.visible = on;
  }

  /** 车内 PM2.5（μg/m³，模拟值）。 */
  setLevel(pm) {
    this.level = pm;
  }

  /** 屏幕高度与相机视角，用于换算粒子像素大小；boost 为额外的放大系数。 */
  setViewport(height, fovDeg, boost = 1) {
    this.material.uniforms.uScale.value = ((height * 0.5) / Math.tan((fovDeg * Math.PI) / 360)) * boost;
  }

  update(t) {
    if (!this.group.visible) return;
    const pos = this.points.geometry.attributes.position;
    const col = this.points.geometry.attributes.aColor;
    const p = new THREE.Vector3();
    for (let i = 0; i < this.count; i++) {
      const sd = this.seeds[i];
      const l = this.lines[sd.line];
      const u = (sd.u + t * sd.speed) % 1;
      l.curve.getPointAt(u, p);
      const tt = l.curve.getUtoTmapping(u);
      const k = this._mix(tt, l.n);
      const wob = 0.7 + 0.3 * Math.sin(t * 1.7 + sd.ph);
      pos.setXYZ(i, p.x + sd.ox * wob, p.y + sd.oy * wob, p.z + sd.oz * wob);
      // 进出风口的瞬间淡入淡出，避免凭空出现
      const edge = Math.min(1, tt * l.n * 4) * Math.min(1, (1 - tt) * l.n * 4);
      col.setXYZW(i, CLEAN.r + (DIRTY.r - CLEAN.r) * k, CLEAN.g + (DIRTY.g - CLEAN.g) * k, CLEAN.b + (DIRTY.b - CLEAN.b) * k, 0.85 * edge);
    }
    pos.needsUpdate = true;
    col.needsUpdate = true;
    // 滤芯与负离子
    this.filterMat.emissiveIntensity = 0.7 + 0.3 * Math.sin(t * 2.2);
    if (this.ion) {
      const k = (t * 0.6) % 1;
      this.ion.halo.scale.setScalar(1 + k * 2.2);
      this.ion.halo.material.opacity = 0.6 * (1 - k);
    }
  }

  dispose() {
    this.root.remove(this.group);
    this.group.traverse((o) => {
      if (o.geometry) o.geometry.dispose();
      if (o.material) o.material.dispose();
    });
  }
}
