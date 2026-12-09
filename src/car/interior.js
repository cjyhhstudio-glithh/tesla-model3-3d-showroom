// 参数化内饰件：座椅、仪表台、方向盘、中控屏、中央扶手箱、踏板。
// 官方模型里 M03 / G9 等车型缺少这些部件，用这套零件按车型尺寸补齐。
// 坐标：+X 车头，+Y 向上，+Z 车身右侧；单位米。
import * as THREE from 'three';
import { RoundedBoxGeometry } from 'three/addons/geometries/RoundedBoxGeometry.js';

const DEG = Math.PI / 180;

/** 程序化皮革法线贴图（细颗粒 + 可选打孔）。 */
function makeLeatherNormal({ size = 256, holes = false, repeat = 6 } = {}) {
  const c = document.createElement('canvas');
  c.width = c.height = size;
  const g = c.getContext('2d');
  const img = g.createImageData(size, size);
  // 高度场：随机颗粒
  const h = new Float32Array(size * size);
  let seed = 1337;
  const rnd = () => ((seed = (seed * 1664525 + 1013904223) >>> 0) / 4294967296);
  for (let i = 0; i < h.length; i++) h[i] = rnd();
  // 轻微模糊，形成皮革纹理
  const hb = new Float32Array(size * size);
  for (let y = 0; y < size; y++) {
    for (let x = 0; x < size; x++) {
      let s = 0;
      for (let dy = -1; dy <= 1; dy++) for (let dx = -1; dx <= 1; dx++) s += h[((y + dy + size) % size) * size + ((x + dx + size) % size)];
      hb[y * size + x] = s / 9;
    }
  }
  for (let y = 0; y < size; y++) {
    for (let x = 0; x < size; x++) {
      let v = hb[y * size + x];
      if (holes) {
        // 打孔：规则圆孔
        const cell = size / 16;
        const fx = (x % cell) - cell / 2;
        const fy = (y % cell) - cell / 2;
        const d = Math.hypot(fx, fy);
        if (d < cell * 0.2) v -= 0.9 * (1 - d / (cell * 0.2));
      }
      const i = (y * size + x) * 4;
      const n = v * 255;
      img.data[i] = n;
      img.data[i + 1] = n;
      img.data[i + 2] = n;
      img.data[i + 3] = 255;
    }
  }
  g.putImageData(img, 0, 0);
  // 高度 → 法线
  const out = g.createImageData(size, size);
  const H = (x, y) => hb[((y + size) % size) * size + ((x + size) % size)];
  for (let y = 0; y < size; y++) {
    for (let x = 0; x < size; x++) {
      const dx = (H(x + 1, y) - H(x - 1, y)) * 2.2;
      const dy = (H(x, y + 1) - H(x, y - 1)) * 2.2;
      const l = Math.hypot(dx, dy, 1);
      const i = (y * size + x) * 4;
      out.data[i] = (-dx / l) * 127 + 128;
      out.data[i + 1] = (dy / l) * 127 + 128;
      out.data[i + 2] = (1 / l) * 127 + 128;
      out.data[i + 3] = 255;
    }
  }
  g.putImageData(out, 0, 0);
  const tex = new THREE.CanvasTexture(c);
  tex.wrapS = tex.wrapT = THREE.RepeatWrapping;
  tex.repeat.set(repeat, repeat);
  tex.anisotropy = 4;
  return tex;
}

/** 内饰材质组（按主题换色）。 */
export function makeInteriorMaterials(theme = {}) {
  const seat = theme.seat ?? '#c9ccd2';
  const trim = theme.trim ?? '#2a2c31';
  const accent = theme.accent ?? '#8f949c';
  const leatherN = makeLeatherNormal({ repeat: 5 });
  const perfN = makeLeatherNormal({ holes: true, repeat: 9 });
  const m = {
    seat: new THREE.MeshStandardMaterial({ name: 'kitSeat', color: seat, roughness: 0.6, metalness: 0, normalMap: leatherN, normalScale: new THREE.Vector2(0.35, 0.35) }),
    seatPerf: new THREE.MeshStandardMaterial({ name: 'kitSeatPerf', color: seat, roughness: 0.66, metalness: 0, normalMap: perfN, normalScale: new THREE.Vector2(0.55, 0.55) }),
    trim: new THREE.MeshStandardMaterial({ name: 'kitTrim', color: trim, roughness: 0.72, metalness: 0 }),
    // 方向盘：深色真皮，不随座椅主题变浅
    wheel: new THREE.MeshStandardMaterial({ name: 'kitWheel', color: 0x1d1e22, roughness: 0.55, metalness: 0, normalMap: leatherN, normalScale: new THREE.Vector2(0.3, 0.3) }),
    soft: new THREE.MeshStandardMaterial({ name: 'kitSoft', color: trim, roughness: 0.9, metalness: 0, normalMap: leatherN, normalScale: new THREE.Vector2(0.2, 0.2) }),
    accent: new THREE.MeshStandardMaterial({ name: 'kitAccent', color: accent, roughness: 0.35, metalness: 0.75 }),
    gloss: new THREE.MeshStandardMaterial({ name: 'kitGloss', color: 0x0a0b0d, roughness: 0.18, metalness: 0.3 }),
    chrome: new THREE.MeshStandardMaterial({ name: 'kitChrome', color: 0xc8ccd2, roughness: 0.2, metalness: 1 }),
    brushed: new THREE.MeshStandardMaterial({ name: 'kitBrushed', color: 0x8a8e94, roughness: 0.5, metalness: 0.9 }),
    rubber: new THREE.MeshStandardMaterial({ name: 'kitRubber', color: 0x0b0c0e, roughness: 0.95, metalness: 0 }),
  };
  m.setTheme = (t) => {
    m.seat.color.set(t.seat ?? seat);
    m.seatPerf.color.set(t.seat ?? seat);
    m.trim.color.set(t.trim ?? trim);
    m.soft.color.set(t.trim ?? trim);
    m.accent.color.set(t.accent ?? accent);
  };
  return m;
}

const rbox = (w, h, d, r, mat, seg = 4) => {
  const m = new THREE.Mesh(new RoundedBoxGeometry(w, h, d, seg, Math.min(r, Math.min(w, h, d) / 2 - 1e-4)), mat);
  m.castShadow = false;
  m.receiveShadow = true;
  return m;
};

/**
 * 单个座椅。原点在 H 点（胯点），朝向 +X。
 * 返回 { group, backrest, cushion, setRecline(deg), setLegRest(t) }。
 */
export function buildSeat(M, o = {}) {
  const width = o.width ?? 0.5;
  const cushionLen = o.cushionLen ?? 0.5;
  const backH = o.backH ?? 0.6;
  const headH = o.headH ?? 0.19;
  const g = new THREE.Group();
  g.name = 'seat';

  // 坐垫
  const cushion = new THREE.Group();
  cushion.name = 'cushion';
  cushion.position.set(0.02, -0.03, 0);
  cushion.rotation.z = (o.cushionTilt ?? 6) * DEG;
  const cMain = rbox(cushionLen, 0.11, width - 0.08, 0.045, M.seatPerf, 5);
  cMain.position.set(cushionLen / 2 - 0.16, -0.055, 0);
  cushion.add(cMain);
  for (const s of [-1, 1]) {
    const bol = rbox(cushionLen - 0.04, 0.085, 0.075, 0.036, M.seat, 5);
    bol.position.set(cushionLen / 2 - 0.17, -0.025, s * (width / 2 - 0.0375));
    cushion.add(bol);
  }
  // 腿托（零重力时升起）
  const leg = new THREE.Group();
  leg.name = 'legRest';
  leg.position.set(cushionLen - 0.14, -0.03, 0);
  const legPad = rbox(0.3, 0.07, width - 0.12, 0.03, M.seatPerf, 4);
  legPad.position.set(0.15, -0.03, 0);
  leg.add(legPad);
  leg.rotation.z = -78 * DEG;
  leg.visible = false;
  cushion.add(leg);
  g.add(cushion);

  // 靠背（含侧翼、头枕），绕 H 点后方的铰链倾斜
  const back = new THREE.Group();
  back.name = 'backrest';
  back.position.set(-0.13, -0.01, 0);
  const bMain = rbox(0.115, backH, width - 0.08, 0.05, M.seatPerf, 5);
  bMain.position.set(0.0, backH / 2, 0);
  back.add(bMain);
  for (const s of [-1, 1]) {
    const bol = rbox(0.15, backH - 0.08, 0.075, 0.036, M.seat, 5);
    bol.position.set(0.022, backH / 2 - 0.01, s * (width / 2 - 0.0375));
    back.add(bol);
  }
  // 肩部过渡
  const shoulder = rbox(0.11, 0.12, width - 0.02, 0.05, M.seat, 5);
  shoulder.position.set(0.0, backH - 0.02, 0);
  back.add(shoulder);
  // 头枕
  const head = rbox(0.095, headH, 0.26, 0.042, M.seat, 5);
  head.position.set(0.02, backH + headH / 2 + 0.035, 0);
  back.add(head);
  for (const s of [-1, 1]) {
    const post = new THREE.Mesh(new THREE.CylinderGeometry(0.007, 0.007, 0.07, 10), M.chrome);
    post.position.set(0.0, backH + 0.03, s * 0.06);
    back.add(post);
  }
  // 靠背背面的储物袋
  const shell = rbox(0.02, 0.24, width - 0.14, 0.01, M.trim, 3);
  shell.position.set(-0.066, 0.2, 0);
  back.add(shell);
  g.add(back);

  // 底座与滑轨
  const base = rbox(0.42, 0.09, width - 0.12, 0.02, M.trim, 2);
  base.position.set(0.08, -0.16, 0);
  g.add(base);
  for (const s of [-1, 1]) {
    const rail = rbox(0.5, 0.025, 0.03, 0.008, M.gloss, 2);
    rail.position.set(0.08, -0.215, s * (width / 2 - 0.1));
    g.add(rail);
  }
  // 外侧调节按键
  const side = rbox(0.2, 0.05, 0.012, 0.006, M.gloss, 2);
  side.position.set(0.1, -0.09, (o.sideSign ?? 1) * (width / 2 - 0.03));
  g.add(side);

  const api = {
    group: g,
    backrest: back,
    cushion,
    legRest: leg,
    recline: o.recline ?? 22,
    setRecline(deg) {
      api.recline = deg;
      back.rotation.z = deg * DEG;
    },
    setLegRest(t) {
      leg.visible = t > 0.02;
      leg.rotation.z = (-78 + 78 * t) * DEG;
    },
  };
  api.setRecline(api.recline);
  return api;
}

/** 后排座椅（整体式，4:6 分体靠背）。原点在中间 H 点。 */
export function buildRearBench(M, o = {}) {
  const width = o.width ?? 1.3;
  const cushionLen = o.cushionLen ?? 0.48;
  const backH = o.backH ?? 0.58;
  const g = new THREE.Group();
  g.name = 'rearBench';
  const cushion = new THREE.Group();
  cushion.rotation.z = (o.cushionTilt ?? 5) * DEG;
  const cMain = rbox(cushionLen, 0.11, width, 0.045, M.seatPerf, 5);
  cMain.position.set(cushionLen / 2 - 0.14, -0.055, 0);
  cushion.add(cMain);
  for (const s of [-1, 1]) {
    const bol = rbox(cushionLen - 0.04, 0.08, 0.08, 0.036, M.seat, 5);
    bol.position.set(cushionLen / 2 - 0.15, -0.028, s * (width / 2 - 0.04));
    cushion.add(bol);
  }
  g.add(cushion);

  const back = new THREE.Group();
  back.position.set(-0.14, -0.01, 0);
  back.rotation.z = (o.recline ?? 24) * DEG;
  // 4:6 分体
  const wL = width * 0.4 - 0.006;
  const wR = width * 0.6 - 0.006;
  const bL = rbox(0.115, backH, wL, 0.05, M.seatPerf, 5);
  bL.position.set(0, backH / 2, -(width / 2 - wL / 2));
  const bR = rbox(0.115, backH, wR, 0.05, M.seatPerf, 5);
  bR.position.set(0, backH / 2, width / 2 - wR / 2);
  back.add(bL, bR);
  const shell = rbox(0.03, backH - 0.04, width - 0.04, 0.014, M.trim, 3);
  shell.position.set(-0.065, backH / 2, 0);
  back.add(shell);
  // 头枕
  const heads = o.headrests ?? [-0.42, 0, 0.42];
  for (const z of heads) {
    const head = rbox(0.09, 0.16, 0.24, 0.04, M.seat, 5);
    head.position.set(0.02, backH + 0.1, z);
    back.add(head);
  }
  g.add(back);

  const base = rbox(0.4, 0.1, width - 0.1, 0.02, M.trim, 2);
  base.position.set(0.06, -0.16, 0);
  g.add(base);
  // 中央扶手（可放下）
  const arm = rbox(0.36, 0.1, 0.2, 0.04, M.seat, 4);
  arm.position.set(0.08, 0.0, 0);
  arm.name = 'rearArmrest';
  g.add(arm);
  return { group: g, backrest: back, cushion, armrest: arm };
}

/** 沿 z 方向放样一个 (x,y) 截面轮廓，生成光滑曲面（用于仪表台等）。 */
function loftProfile(pts, zStations, endTaper = 0.05) {
  // pts: [[x,y],...] 闭合或开放轮廓；zStations: [z...]
  const n = pts.length;
  const m = zStations.length;
  const pos = [];
  const uv = [];
  const idx = [];
  // 轮廓总长用于 UV
  let len = 0;
  const cum = [0];
  for (let i = 1; i < n; i++) {
    len += Math.hypot(pts[i][0] - pts[i - 1][0], pts[i][1] - pts[i - 1][1]);
    cum.push(len);
  }
  // 轮廓质心（收口用）
  let cx = 0;
  let cy = 0;
  for (const p of pts) {
    cx += p[0] / n;
    cy += p[1] / n;
  }
  const z0 = zStations[0];
  const z1 = zStations[m - 1];
  for (let j = 0; j < m; j++) {
    const z = zStations[j];
    // 两端向质心收缩，形成圆润的端头
    const e = Math.min(z - z0, z1 - z);
    const k = e < endTaper ? 1 - Math.pow(1 - e / endTaper, 2) * 0.12 : 1;
    for (let i = 0; i < n; i++) {
      pos.push(cx + (pts[i][0] - cx) * k, cy + (pts[i][1] - cy) * k, z);
      uv.push(cum[i] / len, (z - z0) / (z1 - z0));
    }
  }
  for (let j = 0; j < m - 1; j++) {
    for (let i = 0; i < n - 1; i++) {
      const a = j * n + i;
      const b = a + 1;
      const c = a + n;
      const d = c + 1;
      idx.push(a, c, b, b, c, d);
    }
  }
  const geo = new THREE.BufferGeometry();
  geo.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3));
  geo.setAttribute('uv', new THREE.Float32BufferAttribute(uv, 2));
  geo.setIndex(idx);
  geo.computeVertexNormals();
  return geo;
}

/** 把折线按圆角细分（每个拐点用二次贝塞尔过渡）。 */
function roundPolyline(pts, radius = 0.03, seg = 6) {
  const out = [pts[0]];
  for (let i = 1; i < pts.length - 1; i++) {
    const p0 = pts[i - 1];
    const p1 = pts[i];
    const p2 = pts[i + 1];
    const d1 = Math.hypot(p1[0] - p0[0], p1[1] - p0[1]);
    const d2 = Math.hypot(p2[0] - p1[0], p2[1] - p1[1]);
    const r = Math.min(radius, d1 * 0.45, d2 * 0.45);
    const a = [p1[0] - ((p1[0] - p0[0]) / d1) * r, p1[1] - ((p1[1] - p0[1]) / d1) * r];
    const b = [p1[0] + ((p2[0] - p1[0]) / d2) * r, p1[1] + ((p2[1] - p1[1]) / d2) * r];
    for (let k = 0; k <= seg; k++) {
      const t = k / seg;
      const u = 1 - t;
      out.push([u * u * a[0] + 2 * u * t * p1[0] + t * t * b[0], u * u * a[1] + 2 * u * t * p1[1] + t * t * b[1]]);
    }
  }
  out.push(pts[pts.length - 1]);
  return out;
}

/**
 * 仪表台。截面轮廓从风挡根部沿顶面向后、再沿迎面往下、最后向前收到底部。
 * o: { xFront, xRear, yTop, yBottom, halfWidth }
 */
export function buildDashboard(M, o) {
  const { xFront, xRear, yTop, yBottom, halfWidth } = o;
  const g = new THREE.Group();
  g.name = 'dashboard';
  const depth = xFront - xRear;
  const prof = roundPolyline(
    [
      [xFront + 0.02, yTop - 0.05],
      [xFront - 0.02, yTop - 0.012],
      [xFront - depth * 0.45, yTop + 0.02],
      [xRear + 0.05, yTop + 0.012],
      [xRear, yTop - 0.05],
      [xRear + 0.012, yTop - 0.16],
      [xRear + 0.05, yBottom + 0.1],
      [xRear + 0.14, yBottom],
      [xRear + depth * 0.55, yBottom - 0.03],
      [xFront + 0.02, yBottom - 0.05],
    ],
    0.035,
    6,
  );
  const zs = [];
  const N = 24;
  for (let i = 0; i <= N; i++) zs.push(-halfWidth + (2 * halfWidth * i) / N);
  // 闭合截面：末尾接回起点，形成前壁，避免从座舱看穿到机舱
  prof.push(prof[0].slice());
  const body = new THREE.Mesh(loftProfile(prof, zs, 0.06), M.soft);
  body.receiveShadow = true;
  g.add(body);
  // 防火墙：封住仪表台下方到地板之间的空隙
  if (o.yFloor !== undefined) {
    const fw = new THREE.Mesh(new THREE.PlaneGeometry(halfWidth * 2, yBottom - o.yFloor + 0.12), M.rubber);
    fw.material = M.rubber.clone();
    fw.material.side = THREE.DoubleSide;
    fw.rotation.y = -Math.PI / 2;
    fw.position.set(xFront - 0.06, (yBottom + o.yFloor) / 2 - 0.02, 0);
    g.add(fw);
  }

  // 贯穿式出风口（深色凹槽）+ 氛围灯带
  const vent = rbox(0.02, 0.028, halfWidth * 2 - 0.16, 0.006, M.gloss, 2);
  vent.position.set(xRear + 0.004, yTop - 0.085, 0);
  g.add(vent);
  const glow = new THREE.Mesh(new THREE.BoxGeometry(0.006, 0.006, halfWidth * 2 - 0.2), new THREE.MeshBasicMaterial({ color: 0x7fd8ff, toneMapped: false }));
  glow.position.set(xRear - 0.001, yTop - 0.115, 0);
  glow.name = 'ambientStrip';
  g.add(glow);
  // 饰板（副驾侧）
  const trim = rbox(0.012, 0.05, halfWidth - 0.12, 0.005, M.accent, 2);
  trim.position.set(xRear + 0.006, yTop - 0.16, halfWidth / 2 + 0.02);
  g.add(trim);
  // 手套箱缝线
  const glove = rbox(0.006, 0.11, halfWidth - 0.2, 0.003, M.trim, 2);
  glove.position.set(xRear + 0.045, yBottom + 0.2, halfWidth / 2 + 0.02);
  g.add(glove);
  g.userData.ambient = glow;
  return g;
}

/**
 * 方向盘（D 型平底 + 三幅 + 怀挡拨杆）。原点在轮心。
 * 局部坐标系：+Z 朝向驾驶员（轮面法线），+X 右，+Y 上；随后整体转到车体坐标系。
 */
export function buildSteeringWheel(M, o = {}) {
  const R = (o.diameter ?? 0.37) / 2;
  const tube = o.tube ?? 0.017;
  const g = new THREE.Group();
  g.name = 'steeringWheel';
  const wheel = new THREE.Group();
  // 轮圈（平底）
  const rimGeo = new THREE.TorusGeometry(R, tube, 16, 72);
  const p = rimGeo.attributes.position;
  const flat = o.flatBottom ?? R * 0.86;
  for (let i = 0; i < p.count; i++) {
    const y = p.getY(i);
    if (y < -flat) p.setY(i, -flat - tube * 0.25 * Math.min(1, (-flat - y) / tube));
  }
  rimGeo.computeVertexNormals();
  wheel.add(new THREE.Mesh(rimGeo, M.wheel ?? M.seat));
  // 轮毂
  const hub = new THREE.Mesh(new THREE.CylinderGeometry(0.062, 0.07, 0.05, 32), M.wheel ?? M.seat);
  hub.rotation.x = Math.PI / 2;
  hub.position.z = -0.012;
  wheel.add(hub);
  const hubCap = new THREE.Mesh(new THREE.CylinderGeometry(0.04, 0.04, 0.006, 32), M.gloss);
  hubCap.rotation.x = Math.PI / 2;
  hubCap.position.z = 0.016;
  wheel.add(hubCap);
  // 三幅：沿径向的长条
  const spoke = (angDeg, len, w) => {
    const a = angDeg * DEG;
    const s = rbox(w, len, 0.022, 0.008, M.trim, 2);
    const r = len / 2 + 0.045;
    s.position.set(Math.cos(a) * r, Math.sin(a) * r, -0.004);
    s.rotation.z = a - Math.PI / 2;
    wheel.add(s);
  };
  spoke(0, R - 0.07, 0.05); // 右
  spoke(180, R - 0.07, 0.05); // 左
  spoke(-90, R * 0.86 - 0.07, 0.045); // 下
  // 按键面板 / 卫星旋钮
  for (const s of [-1, 1]) {
    const pad = rbox(0.07, 0.05, 0.012, 0.005, M.gloss, 2);
    pad.position.set(s * 0.105, 0.012, 0.012);
    wheel.add(pad);
    if (o.knobs) {
      const knob = new THREE.Mesh(new THREE.CylinderGeometry(0.016, 0.016, 0.016, 20), M.chrome);
      knob.rotation.x = Math.PI / 2;
      knob.position.set(s * 0.115, -0.045, 0.016);
      wheel.add(knob);
    }
  }
  // 转向柱 + 怀挡拨杆（在轮面后方）
  const column = new THREE.Mesh(new THREE.CylinderGeometry(0.035, 0.042, 0.26, 20), M.trim);
  column.rotation.x = Math.PI / 2;
  column.position.z = -0.15;
  wheel.add(column);
  for (const s of [-1, 1]) {
    const stalk = new THREE.Mesh(new THREE.CylinderGeometry(0.008, 0.008, 0.15, 10), M.trim);
    stalk.rotation.z = Math.PI / 2;
    stalk.position.set(s * 0.11, 0.01, -0.075);
    wheel.add(stalk);
    const tip = rbox(0.035, 0.018, 0.02, 0.006, M.gloss, 2);
    tip.position.set(s * 0.19, 0.01, -0.075);
    wheel.add(tip);
  }
  // 局部 +Z → 车体 -X（朝向驾驶员）
  wheel.rotation.y = -Math.PI / 2;
  const tilt = new THREE.Group();
  tilt.add(wheel);
  tilt.rotation.z = -(o.tiltDeg ?? 22) * DEG; // 轮面上沿前倾
  g.add(tilt);
  g.userData.wheel = wheel;
  return g;
}

/** 悬浮中控屏：超薄机身 + 可换内容的显示面。返回 { group, screen }。 */
export function buildScreen(M, o = {}) {
  const w = o.w ?? 0.345;
  const h = o.h ?? 0.215;
  const g = new THREE.Group();
  g.name = 'screen';
  const body = rbox(0.012, h + 0.012, w + 0.012, 0.006, M.gloss, 3);
  g.add(body);
  const display = new THREE.Mesh(new THREE.PlaneGeometry(w, h), new THREE.MeshBasicMaterial({ color: 0x0a0d12, toneMapped: false }));
  display.rotation.y = -Math.PI / 2; // 朝 -X（面向车内）
  display.position.x = -0.0065;
  display.name = 'display';
  g.add(display);
  // 背支架
  const arm = rbox(0.05, 0.03, 0.06, 0.008, M.trim, 2);
  arm.position.set(0.03, -h / 2 + 0.02, 0);
  g.add(arm);
  return { group: g, display, body, width: w, height: h };
}

/** 中央扶手箱（中岛）：无线充电板、杯托、扶手。 */
export function buildConsole(M, o) {
  const { x0, x1, halfWidth, yTop, yFloor } = o;
  const g = new THREE.Group();
  g.name = 'console';
  const len = x1 - x0;
  // 主体
  const body = rbox(len, yTop - yFloor - 0.04, halfWidth * 2, 0.03, M.trim, 4);
  body.position.set((x0 + x1) / 2, (yTop + yFloor) / 2 - 0.02, 0);
  g.add(body);
  // 顶面饰板
  const top = rbox(len - 0.02, 0.02, halfWidth * 2 - 0.02, 0.008, M.gloss, 3);
  top.position.set((x0 + x1) / 2, yTop - 0.008, 0);
  g.add(top);
  // 扶手（皮质）
  const armLen = Math.min(0.36, len * 0.42);
  const arm = rbox(armLen, 0.06, halfWidth * 2 - 0.01, 0.028, M.seat, 5);
  arm.position.set(x0 + armLen / 2 + 0.01, yTop + 0.03, 0);
  g.add(arm);
  // 无线充电板（斜面）
  const padLen = Math.min(0.24, len * 0.3);
  const pad = rbox(padLen, 0.012, halfWidth * 2 - 0.05, 0.005, M.soft, 2);
  pad.position.set(x1 - padLen / 2 - 0.06, yTop + 0.012, 0);
  pad.rotation.z = -8 * DEG;
  g.add(pad);
  for (const s of [-1, 1]) {
    const slot = rbox(0.012, 0.004, 0.006, 0.002, M.chrome, 1);
    slot.position.set(x1 - padLen - 0.05, yTop + 0.004, s * (halfWidth - 0.045));
    g.add(slot);
  }
  // 杯托
  const cupX = x0 + armLen + 0.1;
  for (const s of [-1, 1]) {
    const cup = new THREE.Mesh(new THREE.CylinderGeometry(0.038, 0.034, 0.02, 24), M.rubber);
    cup.position.set(cupX, yTop - 0.002, s * (halfWidth - 0.05));
    g.add(cup);
  }
  return g;
}

/** 踏板组。 */
export function buildPedals(M, o) {
  const g = new THREE.Group();
  g.name = 'pedals';
  const mk = (x, y, z, w, h) => {
    const p = rbox(0.012, h, w, 0.004, M.brushed, 2);
    p.position.set(x, y, z);
    p.rotation.z = -32 * DEG;
    g.add(p);
  };
  mk(o.x, o.y, o.z - 0.09, 0.05, 0.1); // 制动
  mk(o.x + 0.01, o.y - 0.01, o.z + 0.06, 0.045, 0.14); // 加速
  // 歇脚板
  const rest = rbox(0.012, 0.2, 0.07, 0.004, M.rubber, 2);
  rest.position.set(o.x + 0.03, o.y + 0.02, o.z - 0.24);
  rest.rotation.z = -38 * DEG;
  g.add(rest);
  return g;
}

/**
 * 按车型尺寸生成整套内饰件。
 * spec: { floorY, seatFront, seatRear, dash, steering, screen, console, pedals }
 */
export function buildInteriorKit(M, spec) {
  const g = new THREE.Group();
  g.name = 'interiorKit';
  const parts = { seats: [], screens: [] };
  // only：只建列出的部件（如官方模型已有座椅 / 仪表台，只补方向盘）
  const want = (name) => !spec.only || spec.only.includes(name);

  if (spec.seatFront && want('seatFront')) {
    for (const s of [-1, 1]) {
      const seat = buildSeat(M, { ...spec.seatFront, sideSign: s });
      seat.group.position.set(spec.seatFront.x, spec.seatFront.y, s * spec.seatFront.z);
      seat.group.name = s < 0 ? 'seatDriver' : 'seatPassenger';
      g.add(seat.group);
      parts.seats.push(seat);
    }
  }
  if (spec.seatRear && want('seatRear')) {
    const bench = buildRearBench(M, spec.seatRear);
    bench.group.position.set(spec.seatRear.x, spec.seatRear.y, spec.seatRear.z ?? 0);
    bench.group.name = 'seatRear';
    g.add(bench.group);
    parts.bench = bench;
  }
  if (spec.floor && want('floor')) {
    // 地板（官方模型没有地板的车型用）
    const f = spec.floor;
    const floor = rbox(f.x1 - f.x0, 0.04, f.halfWidth * 2, 0.012, M.soft, 1);
    floor.name = 'floor';
    floor.position.set((f.x0 + f.x1) / 2, (f.y ?? spec.floorY) - 0.02, 0);
    floor.receiveShadow = true;
    g.add(floor);
    parts.floor = floor;
  }
  if (spec.dash && want('dash')) {
    const dash = buildDashboard(M, { yFloor: spec.floorY, ...spec.dash });
    g.add(dash);
    parts.dash = dash;
  }
  if (spec.steering && want('steering')) {
    const sw = buildSteeringWheel(M, spec.steering);
    sw.position.set(spec.steering.x, spec.steering.y, spec.steering.z);
    g.add(sw);
    parts.steering = sw;
  }
  if (spec.screen && want('screen')) {
    const sc = buildScreen(M, spec.screen);
    sc.group.position.set(spec.screen.x, spec.screen.y, spec.screen.z ?? 0);
    sc.group.rotation.z = -(spec.screen.tiltDeg ?? 12) * DEG;
    g.add(sc.group);
    parts.screens.push(sc);
  }
  if (spec.cluster && want('cluster')) {
    const cl = buildScreen(M, spec.cluster);
    cl.group.position.set(spec.cluster.x, spec.cluster.y, spec.cluster.z);
    cl.group.rotation.z = -(spec.cluster.tiltDeg ?? 18) * DEG;
    g.add(cl.group);
    parts.screens.push(cl);
  }
  // 额外的屏幕（如副驾屏）：按数组顺序追加到 parts.screens
  for (const sc of spec.screens || []) {
    const built = buildScreen(M, sc);
    built.group.position.set(sc.x, sc.y, sc.z ?? 0);
    built.group.rotation.z = -(sc.tiltDeg ?? 12) * DEG;
    g.add(built.group);
    parts.screens.push(built);
  }
  if (spec.rearScreen && want('rearScreen')) {
    const rs = buildScreen(M, spec.rearScreen);
    rs.group.position.set(spec.rearScreen.x, spec.rearScreen.y, spec.rearScreen.z ?? 0);
    rs.group.rotation.z = (spec.rearScreen.tiltDeg ?? 50) * DEG;
    g.add(rs.group);
    parts.screens.push(rs);
  }
  if (spec.console && want('console')) {
    const con = buildConsole(M, { yFloor: spec.floorY, ...spec.console });
    g.add(con);
    parts.console = con;
  }
  if (spec.pedals && want('pedals')) {
    const ped = buildPedals(M, spec.pedals);
    g.add(ped);
  }
  return { group: g, parts };
}
