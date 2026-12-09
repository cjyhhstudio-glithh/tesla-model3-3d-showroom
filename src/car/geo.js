// 几何工具：节点收集、包围盒、UV 区域反查三维位置、车门铰链自动定位。
import * as THREE from 'three';

const _a = new THREE.Vector3();
const _b = new THREE.Vector3();
const _c = new THREE.Vector3();
const _n = new THREE.Vector3();
const _e1 = new THREE.Vector3();
const _e2 = new THREE.Vector3();

/** 收集名字匹配正则的节点（命中后不再下钻，避免多图元网格重复）。 */
export function collectNodes(root, re) {
  const out = [];
  const visit = (o) => {
    if (re.test(o.name || '')) {
      out.push(o);
      return;
    }
    for (const c of o.children) visit(c);
  };
  visit(root);
  return out;
}

/** 节点（及其子网格）在给定坐标系下的包围盒。node 可以是单个节点或节点数组。 */
export function boxIn(node, frame) {
  const box = new THREE.Box3();
  const nodes = Array.isArray(node) ? node : [node];
  const inv = new THREE.Matrix4().copy(frame.matrixWorld).invert();
  for (const n of nodes) {
    n.updateWorldMatrix(true, true);
    n.traverse((o) => {
      if (!o.isMesh || !o.geometry) return;
      if (!o.geometry.boundingBox) o.geometry.computeBoundingBox();
      const m = new THREE.Matrix4().multiplyMatrices(inv, o.matrixWorld);
      const b = o.geometry.boundingBox.clone().applyMatrix4(m);
      box.union(b);
    });
  }
  return box;
}

/** 网格相对 frame 的变换矩阵。 */
export function relMatrix(frame, mesh) {
  // 先刷新世界矩阵：新加的子节点（如玻璃反射层）可能还没被 updateMatrixWorld 扫到
  mesh.updateWorldMatrix(true, false);
  return new THREE.Matrix4().multiplyMatrices(new THREE.Matrix4().copy(frame.matrixWorld).invert(), mesh.matrixWorld);
}

/** 把世界坐标点转换到 frame 的局部坐标。 */
export function toFrame(frame, worldPoint) {
  return frame.worldToLocal(worldPoint.clone());
}

/**
 * 找出网格中 UV 落在矩形内的三角形（UV 以图片左上角为原点，与 glTF 一致），
 * 返回它们在 frame 坐标系下的包围盒、面积加权中心与法线。
 */
export function facesInUVRect(mesh, rect, frame) {
  const g = mesh.geometry;
  const pos = g.attributes.position;
  const uv = g.attributes.uv;
  const idx = g.index;
  if (!uv) return null;
  const triCount = idx ? idx.count / 3 : pos.count / 3;
  const m = relMatrix(frame, mesh);
  const res = {
    tris: 0,
    area: 0,
    box: new THREE.Box3(),
    center: new THREE.Vector3(),
    normal: new THREE.Vector3(),
    points: [],
  };
  for (let t = 0; t < triCount; t++) {
    const i0 = idx ? idx.getX(t * 3) : t * 3;
    const i1 = idx ? idx.getX(t * 3 + 1) : t * 3 + 1;
    const i2 = idx ? idx.getX(t * 3 + 2) : t * 3 + 2;
    const u = (uv.getX(i0) + uv.getX(i1) + uv.getX(i2)) / 3;
    const v = (uv.getY(i0) + uv.getY(i1) + uv.getY(i2)) / 3;
    if (u < rect.u0 || u > rect.u1 || v < rect.v0 || v > rect.v1) continue;
    _a.fromBufferAttribute(pos, i0).applyMatrix4(m);
    _b.fromBufferAttribute(pos, i1).applyMatrix4(m);
    _c.fromBufferAttribute(pos, i2).applyMatrix4(m);
    _e1.subVectors(_b, _a);
    _e2.subVectors(_c, _a);
    _n.crossVectors(_e1, _e2);
    const area = _n.length() * 0.5;
    if (area < 1e-10) continue;
    res.tris++;
    res.area += area;
    res.normal.addScaledVector(_n.normalize(), area);
    res.center.addScaledVector(_a, area / 3).addScaledVector(_b, area / 3).addScaledVector(_c, area / 3);
    res.box.expandByPoint(_a).expandByPoint(_b).expandByPoint(_c);
    res.points.push(_a.x, _a.y, _a.z, _b.x, _b.y, _b.z, _c.x, _c.y, _c.z);
  }
  if (res.tris === 0) return null;
  res.center.multiplyScalar(1 / res.area);
  res.normal.normalize();
  return res;
}

/**
 * 自动定位车门铰链：取外蒙皮在 frame 坐标系下的顶点，
 * 铰链位于车门前缘（下半部分最靠前的位置）稍后、蒙皮内侧。
 * @returns {{pivot: THREE.Vector3, frontX: number, skinZ: number}}
 */
export function autoDoorPivot(skinMeshes, frame) {
  let minX = Infinity;
  let maxX = -Infinity;
  let minY = Infinity;
  let maxY = -Infinity;
  const pts = [];
  let m = new THREE.Matrix4();
  for (const mesh of skinMeshes) {
    const pos = mesh.geometry.attributes.position;
    m = relMatrix(frame, mesh);
    for (let i = 0; i < pos.count; i++) {
      _a.fromBufferAttribute(pos, i).applyMatrix4(m);
      if (_a.x < minX) minX = _a.x;
      if (_a.x > maxX) maxX = _a.x;
      if (_a.y < minY) minY = _a.y;
      if (_a.y > maxY) maxY = _a.y;
      pts.push(_a.x, _a.y, _a.z);
    }
  }
  const h = maxY - minY;
  // 下半部分最靠前的 x（门的前下角；车头朝 +X）
  let frontLow = -Infinity;
  for (let i = 0; i < pts.length; i += 3) {
    if (pts[i + 1] < minY + h * 0.4 && pts[i] > frontLow) frontLow = pts[i];
  }
  if (!isFinite(frontLow)) frontLow = maxX;
  // 前缘附近的外蒙皮 z（取最外侧）
  let skinZ = 0;
  let found = 0;
  const band = (i) => pts[i + 1] > minY + h * 0.15 && pts[i + 1] < minY + h * 0.75;
  for (let i = 0; i < pts.length; i += 3) {
    if (pts[i] > frontLow - 0.08 && band(i)) {
      if (Math.abs(pts[i + 2]) > Math.abs(skinZ) || found === 0) skinZ = pts[i + 2];
      found++;
    }
  }
  // 前缘是斜线时放宽范围；仍然找不到就取整块蒙皮最外侧的 z
  for (const reach of [0.3, Infinity]) {
    if (found) break;
    for (let i = 0; i < pts.length; i += 3) {
      if (pts[i] > frontLow - reach && (reach === Infinity || band(i))) {
        if (Math.abs(pts[i + 2]) > Math.abs(skinZ) || found === 0) skinZ = pts[i + 2];
        found++;
      }
    }
  }
  const sign = skinZ >= 0 ? 1 : -1;
  const pivot = new THREE.Vector3(frontLow - 0.035, minY + h * 0.5, skinZ - sign * 0.04);
  return { pivot, frontX: frontLow, skinZ, minX, maxX, minY, maxY };
}

/** 自动定位机盖/尾门铰链：沿 z 轴，取靠车内一端的上缘。 */
export function autoLidPivot(meshes, frame, kind) {
  const box = new THREE.Box3();
  let m = new THREE.Matrix4();
  let edgeY = -Infinity;
  let edgeX = 0;
  for (const mesh of meshes) {
    const pos = mesh.geometry.attributes.position;
    m = relMatrix(frame, mesh);
    for (let i = 0; i < pos.count; i++) {
      _a.fromBufferAttribute(pos, i).applyMatrix4(m);
      box.expandByPoint(_a);
    }
  }
  // 铰链端：机盖在最小 x（靠近座舱），尾门在最大 x（靠近车顶）
  edgeX = kind === 'hood' ? box.min.x : box.max.x;
  for (const mesh of meshes) {
    const pos = mesh.geometry.attributes.position;
    m = relMatrix(frame, mesh);
    for (let i = 0; i < pos.count; i++) {
      _a.fromBufferAttribute(pos, i).applyMatrix4(m);
      if (Math.abs(_a.x - edgeX) < 0.06 && _a.y > edgeY) edgeY = _a.y;
    }
  }
  const pivot = new THREE.Vector3(kind === 'hood' ? edgeX + 0.02 : edgeX - 0.02, edgeY - 0.015, 0);
  return { pivot, box };
}

/**
 * 分析车轮（在世界坐标系里，调用前需 updateMatrixWorld）：
 * 返回轴向、外侧面方向、半径、宽度、中心。
 */
export function analyzeWheel(meshes) {
  const box = new THREE.Box3();
  for (const m of meshes) {
    if (!m.geometry.boundingBox) m.geometry.computeBoundingBox();
    box.union(m.geometry.boundingBox.clone().applyMatrix4(m.matrixWorld));
  }
  const size = box.getSize(new THREE.Vector3());
  const center = box.getCenter(new THREE.Vector3());
  const axisName = size.x <= size.y && size.x <= size.z ? 'x' : size.y <= size.z ? 'y' : 'z';
  const axis = new THREE.Vector3(axisName === 'x' ? 1 : 0, axisName === 'y' ? 1 : 0, axisName === 'z' ? 1 : 0);
  const radius = (axisName === 'x' ? Math.max(size.y, size.z) : axisName === 'y' ? Math.max(size.x, size.z) : Math.max(size.x, size.y)) / 2;
  const width = size[axisName];
  // 外侧面：靠近轴线的顶点（轮毂盖）所在的一侧
  let sum = 0;
  let cnt = 0;
  const p = new THREE.Vector3();
  for (const m of meshes) {
    const pos = m.geometry.attributes.position;
    for (let i = 0; i < pos.count; i++) {
      p.fromBufferAttribute(pos, i).applyMatrix4(m.matrixWorld).sub(center);
      const axial = p.dot(axis);
      const radial = Math.sqrt(Math.max(p.lengthSq() - axial * axial, 0));
      if (radial < radius * 0.22) {
        sum += axial;
        cnt++;
      }
    }
  }
  const outer = cnt > 0 && sum < 0 ? -1 : 1;
  return { axis, axisName, outer, radius, width, center, box };
}

/**
 * 把网格拆成连通域（按焊接后的顶点），返回每个连通域在 frame 坐标系下的
 * 包围盒、面积加权中心与法线。用于自动定位座椅、方向盘、屏幕等独立部件。
 */
export function meshComponents(mesh, frame, minTris = 12, triFilter = null) {
  const g = mesh.geometry;
  const pos = g.attributes.position;
  const idx = g.index;
  const triCount = idx ? idx.count / 3 : pos.count / 3;
  const n = pos.count;
  const weld = new Map();
  const vid = new Int32Array(n);
  for (let i = 0; i < n; i++) {
    const k = `${Math.round(pos.getX(i) * 2000)},${Math.round(pos.getY(i) * 2000)},${Math.round(pos.getZ(i) * 2000)}`;
    let w = weld.get(k);
    if (w === undefined) {
      w = i;
      weld.set(k, i);
    }
    vid[i] = w;
  }
  const parent = new Int32Array(n);
  for (let i = 0; i < n; i++) parent[i] = i;
  const find = (a) => {
    while (parent[a] !== a) {
      parent[a] = parent[parent[a]];
      a = parent[a];
    }
    return a;
  };
  const union = (a, b) => {
    a = find(a);
    b = find(b);
    if (a !== b) parent[a] = b;
  };
  const at = (t, k) => vid[idx ? idx.getX(t * 3 + k) : t * 3 + k];
  for (let t = 0; t < triCount; t++) {
    if (triFilter && !triFilter(t)) continue;
    union(at(t, 0), at(t, 1));
    union(at(t, 0), at(t, 2));
  }
  const m = relMatrix(frame, mesh);
  const uvs = g.attributes.uv;
  const comps = new Map();
  for (let t = 0; t < triCount; t++) {
    if (triFilter && !triFilter(t)) continue;
    const root = find(at(t, 0));
    let c = comps.get(root);
    if (!c) {
      c = { tris: 0, area: 0, box: new THREE.Box3(), center: new THREE.Vector3(), normal: new THREE.Vector3(), uv: [Infinity, Infinity, -Infinity, -Infinity], points: [], triIdx: [] };
      comps.set(root, c);
    }
    if (uvs) {
      for (let k = 0; k < 3; k++) {
        const i = idx ? idx.getX(t * 3 + k) : t * 3 + k;
        const u = uvs.getX(i);
        const v = uvs.getY(i);
        if (u < c.uv[0]) c.uv[0] = u;
        if (v < c.uv[1]) c.uv[1] = v;
        if (u > c.uv[2]) c.uv[2] = u;
        if (v > c.uv[3]) c.uv[3] = v;
      }
    }
    _a.fromBufferAttribute(pos, idx ? idx.getX(t * 3) : t * 3).applyMatrix4(m);
    _b.fromBufferAttribute(pos, idx ? idx.getX(t * 3 + 1) : t * 3 + 1).applyMatrix4(m);
    _c.fromBufferAttribute(pos, idx ? idx.getX(t * 3 + 2) : t * 3 + 2).applyMatrix4(m);
    _e1.subVectors(_b, _a);
    _e2.subVectors(_c, _a);
    _n.crossVectors(_e1, _e2);
    const area = _n.length() * 0.5;
    c.tris++;
    c.area += area;
    c.normal.addScaledVector(_n.normalize(), area);
    c.center.addScaledVector(_a, area / 3).addScaledVector(_b, area / 3).addScaledVector(_c, area / 3);
    c.box.expandByPoint(_a).expandByPoint(_b).expandByPoint(_c);
    c.points.push(_a.x, _a.y, _a.z, _b.x, _b.y, _b.z, _c.x, _c.y, _c.z);
    c.triIdx.push(t);
  }
  const out = [];
  for (const c of comps.values()) {
    if (c.tris < minTris) continue;
    c.center.multiplyScalar(1 / c.area);
    c.normal.normalize();
    c.size = c.box.getSize(new THREE.Vector3());
    out.push(c);
  }
  return out.sort((x, y) => y.area - x.area);
}

/**
 * 对一组点做主轴拟合，得到一个矩形（中心、法线、平面内两轴、宽高）。
 * hint 为期望的法线朝向，用来消除符号歧义。
 */
export function fitRect(points, hint) {
  const n = points.length / 3;
  const c = new THREE.Vector3();
  for (let i = 0; i < n; i++) c.x += points[i * 3] / n, c.y += points[i * 3 + 1] / n, c.z += points[i * 3 + 2] / n;
  // 协方差矩阵
  let xx = 0, xy = 0, xz = 0, yy = 0, yz = 0, zz = 0;
  for (let i = 0; i < n; i++) {
    const x = points[i * 3] - c.x, y = points[i * 3 + 1] - c.y, z = points[i * 3 + 2] - c.z;
    xx += x * x; xy += x * y; xz += x * z; yy += y * y; yz += y * z; zz += z * z;
  }
  const cov = [xx, xy, xz, xy, yy, yz, xz, yz, zz];
  const mul = (m, v) => [m[0] * v[0] + m[1] * v[1] + m[2] * v[2], m[3] * v[0] + m[4] * v[1] + m[5] * v[2], m[6] * v[0] + m[7] * v[1] + m[8] * v[2]];
  const norm = (v) => {
    const l = Math.hypot(v[0], v[1], v[2]) || 1;
    return [v[0] / l, v[1] / l, v[2] / l];
  };
  const dot = (a, b) => a[0] * b[0] + a[1] * b[1] + a[2] * b[2];
  const power = (m, seed) => {
    let v = norm(seed);
    for (let k = 0; k < 60; k++) v = norm(mul(m, v));
    return v;
  };
  // 最大方差方向（宽度方向）
  const u = power(cov, [1, 0.3, 0.2]);
  // 在正交补里找第二方向（高度方向）：把协方差矩阵沿 u 收缩
  const proj = mul(cov, u);
  const deflated = cov.slice();
  for (let r = 0; r < 3; r++) for (let q = 0; q < 3; q++) deflated[r * 3 + q] -= proj[r] * u[q];
  let v = power(deflated, [0, 1, 0.3]);
  // 保证 v 与 u 正交
  const d = dot(v, u);
  v = norm([v[0] - d * u[0], v[1] - d * u[1], v[2] - d * u[2]]);
  let nrm = [u[1] * v[2] - u[2] * v[1], u[2] * v[0] - u[0] * v[2], u[0] * v[1] - u[1] * v[0]];
  if (hint && dot(nrm, [hint.x, hint.y, hint.z]) < 0) {
    nrm = [-nrm[0], -nrm[1], -nrm[2]];
    v = [-v[0], -v[1], -v[2]];
  }
  // 投影范围
  let u0 = Infinity, u1 = -Infinity, v0 = Infinity, v1 = -Infinity, w0 = Infinity, w1 = -Infinity;
  for (let i = 0; i < n; i++) {
    const x = points[i * 3] - c.x, y = points[i * 3 + 1] - c.y, z = points[i * 3 + 2] - c.z;
    const pu = x * u[0] + y * u[1] + z * u[2];
    const pv = x * v[0] + y * v[1] + z * v[2];
    const pw = x * nrm[0] + y * nrm[1] + z * nrm[2];
    u0 = Math.min(u0, pu); u1 = Math.max(u1, pu);
    v0 = Math.min(v0, pv); v1 = Math.max(v1, pv);
    w0 = Math.min(w0, pw); w1 = Math.max(w1, pw);
  }
  const cu = (u0 + u1) / 2, cv = (v0 + v1) / 2, cw = w1; // 取法线正向最外侧的面
  const center = new THREE.Vector3(c.x + u[0] * cu + v[0] * cv + nrm[0] * cw, c.y + u[1] * cu + v[1] * cv + nrm[1] * cw, c.z + u[2] * cu + v[2] * cv + nrm[2] * cw);
  return {
    center,
    normal: new THREE.Vector3(...nrm),
    u: new THREE.Vector3(...u),
    v: new THREE.Vector3(...v),
    width: u1 - u0,
    height: v1 - v0,
    depth: w1 - w0,
  };
}

/**
 * 从网格里抽出指定三角形，生成一个共享原变换的新网格（用于把"机盖外板"从大网格里拆出来）。
 * remove=true 时同时把这些三角形从原网格里删掉，避免重合面闪烁。
 */
export function extractTriangles(mesh, triIdx, name, remove = true) {
  const g = mesh.geometry;
  const idx = g.index;
  const src = idx ? idx.array : null;
  const pos = g.attributes.position;
  const remap = new Map();
  const order = [];
  const newIdx = new (pos.count > 65535 ? Uint32Array : Uint16Array)(triIdx.length * 3);
  for (let k = 0; k < triIdx.length; k++) {
    for (let j = 0; j < 3; j++) {
      const old = src ? src[triIdx[k] * 3 + j] : triIdx[k] * 3 + j;
      let n = remap.get(old);
      if (n === undefined) {
        n = order.length;
        remap.set(old, n);
        order.push(old);
      }
      newIdx[k * 3 + j] = n;
    }
  }
  const geo = new THREE.BufferGeometry();
  for (const key of Object.keys(g.attributes)) {
    const a = g.attributes[key];
    const arr = new a.array.constructor(order.length * a.itemSize);
    for (let i = 0; i < order.length; i++) {
      for (let c = 0; c < a.itemSize; c++) arr[i * a.itemSize + c] = a.array[order[i] * a.itemSize + c];
    }
    geo.setAttribute(key, new THREE.BufferAttribute(arr, a.itemSize, a.normalized));
  }
  geo.setIndex(new THREE.BufferAttribute(newIdx, 1));
  geo.computeBoundingBox();
  geo.computeBoundingSphere();
  const out = new THREE.Mesh(geo, mesh.material);
  out.name = name;
  out.position.copy(mesh.position);
  out.quaternion.copy(mesh.quaternion);
  out.scale.copy(mesh.scale);
  out.castShadow = mesh.castShadow;
  out.receiveShadow = mesh.receiveShadow;
  mesh.parent.add(out);
  out.updateWorldMatrix(true, false);

  if (remove && src) {
    const drop = new Set(triIdx);
    const tc = src.length / 3;
    const keep = [];
    for (let t = 0; t < tc; t++) if (!drop.has(t)) keep.push(t);
    const rest = new src.constructor(keep.length * 3);
    for (let k = 0; k < keep.length; k++) {
      rest[k * 3] = src[keep[k] * 3];
      rest[k * 3 + 1] = src[keep[k] * 3 + 1];
      rest[k * 3 + 2] = src[keep[k] * 3 + 2];
    }
    g.setIndex(new THREE.BufferAttribute(rest, 1));
  }
  return out;
}

/**
 * 三角形空间网格（frame 坐标系）：用来快速判断"某个点是否贴着某块三角形"。
 * 官方模型里常有与漆面完全重合的深色重复面（靠自定义着色器上漆），
 * 标准 PBR 渲染下需要把它们剔除。
 */
export class TriGrid {
  constructor(meshes, frame, cell = 0.04, pad = 0.003) {
    this.cell = cell;
    this.map = new Map();
    this.tris = [];
    const m = new THREE.Matrix4();
    for (const mesh of meshes) {
      const g = mesh.geometry;
      const pos = g.attributes.position;
      const idx = g.index;
      const tc = idx ? idx.count / 3 : pos.count / 3;
      m.copy(relMatrix(frame, mesh));
      for (let t = 0; t < tc; t++) {
        const i0 = idx ? idx.getX(t * 3) : t * 3;
        const i1 = idx ? idx.getX(t * 3 + 1) : t * 3 + 1;
        const i2 = idx ? idx.getX(t * 3 + 2) : t * 3 + 2;
        const a = new THREE.Vector3().fromBufferAttribute(pos, i0).applyMatrix4(m);
        const b = new THREE.Vector3().fromBufferAttribute(pos, i1).applyMatrix4(m);
        const c = new THREE.Vector3().fromBufferAttribute(pos, i2).applyMatrix4(m);
        const tri = new THREE.Triangle(a, b, c);
        const id = this.tris.length;
        this.tris.push(tri);
        const minX = Math.floor((Math.min(a.x, b.x, c.x) - pad) / cell);
        const maxX = Math.floor((Math.max(a.x, b.x, c.x) + pad) / cell);
        const minY = Math.floor((Math.min(a.y, b.y, c.y) - pad) / cell);
        const maxY = Math.floor((Math.max(a.y, b.y, c.y) + pad) / cell);
        const minZ = Math.floor((Math.min(a.z, b.z, c.z) - pad) / cell);
        const maxZ = Math.floor((Math.max(a.z, b.z, c.z) + pad) / cell);
        for (let ix = minX; ix <= maxX; ix++)
          for (let iy = minY; iy <= maxY; iy++)
            for (let iz = minZ; iz <= maxZ; iz++) {
              const k = ((ix + 512) << 20) | ((iy + 512) << 10) | (iz + 512);
              let arr = this.map.get(k);
              if (!arr) this.map.set(k, (arr = []));
              arr.push(id);
            }
      }
    }
  }

  /** 点 p 到最近三角形的距离（超出 pad 时返回一个很大的值）。 */
  distance(p) {
    const k = ((Math.floor(p.x / this.cell) + 512) << 20) | ((Math.floor(p.y / this.cell) + 512) << 10) | (Math.floor(p.z / this.cell) + 512);
    const arr = this.map.get(k);
    if (!arr) return Infinity;
    let best = Infinity;
    for (const id of arr) {
      this.tris[id].closestPointToPoint(p, _c);
      const d = _c.distanceTo(p);
      if (d < best) best = d;
    }
    return best;
  }
}

/**
 * 剔除 mesh 中与参照网格"贴在一起"的三角形（距离 < tol），返回被剔除的三角形数量。
 * 同时把被剔除的三角形索引记在 mesh.userData.removedTris 里。
 */
export function removeCoincident(mesh, frame, refGrid, tol = 0.0025) {
  const g = mesh.geometry;
  const pos = g.attributes.position;
  const idx = g.index;
  const tc = idx ? idx.count / 3 : pos.count / 3;
  const m = relMatrix(frame, mesh);
  const keep = [];
  const removed = [];
  const p = new THREE.Vector3();
  for (let t = 0; t < tc; t++) {
    const i0 = idx ? idx.getX(t * 3) : t * 3;
    const i1 = idx ? idx.getX(t * 3 + 1) : t * 3 + 1;
    const i2 = idx ? idx.getX(t * 3 + 2) : t * 3 + 2;
    _a.fromBufferAttribute(pos, i0).applyMatrix4(m);
    _b.fromBufferAttribute(pos, i1).applyMatrix4(m);
    _c.fromBufferAttribute(pos, i2).applyMatrix4(m);
    p.copy(_a).add(_b).add(_c).multiplyScalar(1 / 3);
    if (refGrid.distance(p) < tol) removed.push(t);
    else keep.push(t);
  }
  if (removed.length && idx) {
    const src = idx.array;
    const out = new src.constructor(keep.length * 3);
    for (let k = 0; k < keep.length; k++) {
      out[k * 3] = src[keep[k] * 3];
      out[k * 3 + 1] = src[keep[k] * 3 + 1];
      out[k * 3 + 2] = src[keep[k] * 3 + 2];
    }
    g.setIndex(new THREE.BufferAttribute(out, 1));
  }
  mesh.userData.removedTris = removed;
  return removed.length;
}

/**
 * 在 mesh 里找出与参照三角形集合"重合"的连通域（面积占比 ≥ minFraction），
 * 返回它们的三角形索引（合并）。用于自动定位"真正属于机盖/尾门的漆面"。
 */
export function findCoincidentComponents(mesh, frame, refGrid, minFraction = 0.5, minTris = 20) {
  const comps = meshComponents(mesh, frame, minTris);
  const out = [];
  const info = [];
  const p = new THREE.Vector3();
  for (const c of comps) {
    let hitArea = 0;
    for (let i = 0; i < c.points.length; i += 9) {
      p.set((c.points[i] + c.points[i + 3] + c.points[i + 6]) / 3, (c.points[i + 1] + c.points[i + 4] + c.points[i + 7]) / 3, (c.points[i + 2] + c.points[i + 5] + c.points[i + 8]) / 3);
      if (refGrid.distance(p) < 0.004) {
        _e1.set(c.points[i + 3] - c.points[i], c.points[i + 4] - c.points[i + 1], c.points[i + 5] - c.points[i + 2]);
        _e2.set(c.points[i + 6] - c.points[i], c.points[i + 7] - c.points[i + 1], c.points[i + 8] - c.points[i + 2]);
        hitArea += _n.crossVectors(_e1, _e2).length() * 0.5;
      }
    }
    const frac = hitArea / c.area;
    info.push({ tris: c.tris, area: c.area, frac });
    if (frac >= minFraction) out.push(...c.triIdx);
  }
  return { triIdx: out, info };
}

/**
 * 按尺寸/中心从网格的连通域里挑出最匹配的一个，拟合成矩形。
 * pick: { size:[x,y,z], center:[x,y,z] }；hint: 期望法线朝向。
 */
export function componentRect(mesh, frame, pick, hint) {
  const comps = meshComponents(mesh, frame, 8);
  let best = null;
  let bd = Infinity;
  for (const c of comps) {
    const d = Math.hypot(c.size.x - pick.size[0], c.size.y - pick.size[1], c.size.z - pick.size[2]) + 0.5 * Math.hypot(c.center.x - pick.center[0], c.center.y - pick.center[1], c.center.z - pick.center[2]);
    if (d < bd) {
      bd = d;
      best = c;
    }
  }
  if (!best) return null;
  const r = fitRect(best.points, { x: hint[0], y: hint[1], z: hint[2] });
  return { ...r, tris: best.tris, area: best.area, box: best.box.clone() };
}

/**
 * 网格在侧视投影（x–y）上面积最大的外边界环（由只被一个三角形使用的边连成）。
 * 门板网格常常只是"框"（中央面板在车壳上），门的完整轮廓要靠这个环。
 */
export function outerLoop2D(mesh, frame, side = -1, zMin = 0.55) {
  const g = mesh.geometry;
  const pos = g.attributes.position;
  const idx = g.index;
  const m = relMatrix(frame, mesh);
  const P = new THREE.Vector3();
  const idOf = new Map();
  const pts = [];
  const vid = (i) => {
    P.fromBufferAttribute(pos, i).applyMatrix4(m);
    const k = Math.round(P.x * 5000) + ',' + Math.round(P.y * 5000) + ',' + Math.round(P.z * 5000);
    let id = idOf.get(k);
    if (id === undefined) {
      id = pts.length;
      idOf.set(k, id);
      pts.push([P.x, P.y, P.z]);
    }
    return id;
  };
  const edges = new Map();
  const n = idx ? idx.count / 3 : pos.count / 3;
  for (let t = 0; t < n; t++) {
    const v = [0, 1, 2].map((k) => vid(idx ? idx.getX(t * 3 + k) : t * 3 + k));
    for (let k = 0; k < 3; k++) {
      const p = v[k];
      const q = v[(k + 1) % 3];
      if (p === q) continue;
      const key = p < q ? p + '_' + q : q + '_' + p;
      edges.set(key, (edges.get(key) || 0) + 1);
    }
  }
  const adj = new Map();
  for (const [key, c] of edges) {
    if (c !== 1) continue;
    const [p, q] = key.split('_').map(Number);
    if (!adj.has(p)) adj.set(p, []);
    if (!adj.has(q)) adj.set(q, []);
    adj.get(p).push(q);
    adj.get(q).push(p);
  }
  let best = null;
  let bestArea = 0;
  const seen = new Set();
  for (const start of adj.keys()) {
    if (seen.has(start)) continue;
    const loop = [start];
    seen.add(start);
    let cur = start;
    let prev = -1;
    for (;;) {
      const nb = adj.get(cur).filter((x) => x !== prev && !seen.has(x));
      if (!nb.length) break;
      prev = cur;
      cur = nb[0];
      seen.add(cur);
      loop.push(cur);
    }
    if (loop.length < 3 || pts[loop[0]][2] * side < zMin) continue;
    let s = 0;
    for (let i = 0; i < loop.length; i++) {
      const p = pts[loop[i]];
      const q = pts[loop[(i + 1) % loop.length]];
      s += p[0] * q[1] - q[0] * p[1];
    }
    const area = Math.abs(s / 2);
    if (area > bestArea) {
      bestArea = area;
      best = loop;
    }
  }
  return best ? best.map((i) => new THREE.Vector2(pts[i][0], pts[i][1])) : null;
}

/**
 * 从 mesh 里挖掉 regionMesh 在侧视投影（x–y）上覆盖的部分。
 * 用于"车壳在门的位置还有一层蒙皮"的官方模型：挖出的部分作为独立几何体，可以跟随门一起开合。
 * 只处理位于同一侧（side: -1 左侧 / +1 右侧）且 |z| ≥ zMin 的三角形。
 * opts.rect = [x0, y0, x1, y1] 直接指定挖除矩形（侧视）；opts.outline 用 regionMesh 的外边界环；
 * 都不给时以 regionMesh 的三角形并集为范围。
 * 返回 { outside, inside }（两个 BufferGeometry，顶点属性按重心坐标插值）；没有交集时返回 null。
 */
export function cutOutByMesh(mesh, regionMesh, frame, opts = {}) {
  const side = opts.side ?? -1;
  const zMin = opts.zMin ?? 0.55;
  const g = mesh.geometry;
  const pos = g.attributes.position;
  const idx = g.index;
  const m = relMatrix(frame, mesh);
  const rm = regionMesh ? relMatrix(frame, regionMesh) : null;
  const P = new THREE.Vector3();

  // 区域三角形（投影到侧视平面）：可以用矩形直接指定，也可以取参照网格的三角形
  const region = [];
  if (opts.rect) {
    const [x0, y0, x1, y1] = opts.rect;
    const a = [x0, y0, 0];
    const b = [x1, y0, 0];
    const c = [x1, y1, 0];
    const d = [x0, y1, 0];
    region.push({ p: [a, b, c], s: 1, bb: [x0, y0, x1, y1] }, { p: [a, c, d], s: 1, bb: [x0, y0, x1, y1] });
  } else if (opts.outline) {
    // 以参照网格面积最大的外边界环（三角化后）为范围：门板只是"框"时用它
    const contour = outerLoop2D(regionMesh, frame, side, zMin);
    if (!contour) return null;
    for (const f of THREE.ShapeUtils.triangulateShape(contour, [])) {
      const a = contour[f[0]];
      const b = contour[f[1]];
      const c = contour[f[2]];
      const area = (b.x - a.x) * (c.y - a.y) - (b.y - a.y) * (c.x - a.x);
      if (Math.abs(area) < 1e-9) continue;
      region.push({ p: [[a.x, a.y, 0], [b.x, b.y, 0], [c.x, c.y, 0]], s: Math.sign(area), bb: [Math.min(a.x, b.x, c.x), Math.min(a.y, b.y, c.y), Math.max(a.x, b.x, c.x), Math.max(a.y, b.y, c.y)] });
    }
  } else {
    const rp = regionMesh.geometry.attributes.position;
    const ri = regionMesh.geometry.index;
    const n = ri ? ri.count / 3 : rp.count / 3;
    for (let t = 0; t < n; t++) {
      const a = [0, 1, 2].map((k) => {
        P.fromBufferAttribute(rp, ri ? ri.getX(t * 3 + k) : t * 3 + k).applyMatrix4(rm);
        return [P.x, P.y, P.z];
      });
      if (a.some((v) => v[2] * side < zMin)) continue;
      const area = (a[1][0] - a[0][0]) * (a[2][1] - a[0][1]) - (a[1][1] - a[0][1]) * (a[2][0] - a[0][0]);
      if (Math.abs(area) < 1e-8) continue;
      region.push({
        p: a,
        s: Math.sign(area),
        bb: [Math.min(a[0][0], a[1][0], a[2][0]), Math.min(a[0][1], a[1][1], a[2][1]), Math.max(a[0][0], a[1][0], a[2][0]), Math.max(a[0][1], a[1][1], a[2][1])],
      });
    }
  }
  if (!region.length) return null;
  const rbb = [Infinity, Infinity, -Infinity, -Infinity];
  for (const r of region) {
    rbb[0] = Math.min(rbb[0], r.bb[0]);
    rbb[1] = Math.min(rbb[1], r.bb[1]);
    rbb[2] = Math.max(rbb[2], r.bb[2]);
    rbb[3] = Math.max(rbb[3], r.bb[3]);
  }

  const keys = Object.keys(g.attributes);
  const makeBuilder = () => ({ idx: [], count: 0, remap: new Map(), arr: Object.fromEntries(keys.map((k) => [k, []])) });
  const vertCopy = (b, i) => {
    if (b.remap.has(i)) return b.remap.get(i);
    const n = b.count++;
    for (const k of keys) {
      const a = g.attributes[k];
      for (let c = 0; c < a.itemSize; c++) b.arr[k].push(a.array[i * a.itemSize + c]);
    }
    b.remap.set(i, n);
    return n;
  };
  const vertMix = (b, i0, i1, i2, w) => {
    const n = b.count++;
    for (const k of keys) {
      const a = g.attributes[k];
      const s = a.itemSize;
      for (let c = 0; c < s; c++) b.arr[k].push(a.array[i0 * s + c] * w[0] + a.array[i1 * s + c] * w[1] + a.array[i2 * s + c] * w[2]);
    }
    return n;
  };
  // poly: [{x, y, w:[b0,b1,b2]}]（凸多边形，顺序与原三角形一致），扇形三角化
  const emit = (b, poly, i0, i1, i2) => {
    const ids = poly.map((v) => (v.w[0] > 1 - 1e-9 ? vertCopy(b, i0) : v.w[1] > 1 - 1e-9 ? vertCopy(b, i1) : v.w[2] > 1 - 1e-9 ? vertCopy(b, i2) : vertMix(b, i0, i1, i2, v.w)));
    for (let k = 1; k + 1 < ids.length; k++) b.idx.push(ids[0], ids[k], ids[k + 1]);
  };
  const area2 = (poly) => {
    let s = 0;
    for (let i = 0; i < poly.length; i++) {
      const a = poly[i];
      const c = poly[(i + 1) % poly.length];
      s += a.x * c.y - c.x * a.y;
    }
    return s / 2;
  };

  const out = makeBuilder();
  const ins = makeBuilder();
  let changed = false;
  const tc = idx ? idx.count / 3 : pos.count / 3;
  for (let t = 0; t < tc; t++) {
    const v = [0, 1, 2].map((k) => (idx ? idx.getX(t * 3 + k) : t * 3 + k));
    const c3 = v.map((i) => {
      P.fromBufferAttribute(pos, i).applyMatrix4(m);
      return [P.x, P.y, P.z];
    });
    const keep = () => out.idx.push(vertCopy(out, v[0]), vertCopy(out, v[1]), vertCopy(out, v[2]));
    if (c3.some((p) => p[2] * side < zMin)) {
      keep();
      continue;
    }
    const poly = [
      { x: c3[0][0], y: c3[0][1], w: [1, 0, 0] },
      { x: c3[1][0], y: c3[1][1], w: [0, 1, 0] },
      { x: c3[2][0], y: c3[2][1], w: [0, 0, 1] },
    ];
    const bb = [Math.min(c3[0][0], c3[1][0], c3[2][0]), Math.min(c3[0][1], c3[1][1], c3[2][1]), Math.max(c3[0][0], c3[1][0], c3[2][0]), Math.max(c3[0][1], c3[1][1], c3[2][1])];
    if (Math.abs(area2(poly)) < 1e-9 || bb[0] > rbb[2] || bb[2] < rbb[0] || bb[1] > rbb[3] || bb[3] < rbb[1]) {
      keep();
      continue;
    }
    const cands = region.filter((r) => !(r.bb[0] > bb[2] || r.bb[2] < bb[0] || r.bb[1] > bb[3] || r.bb[3] < bb[1]));
    let pieces = [poly];
    const inside = [];
    for (const r of cands) {
      const next = [];
      for (const q of pieces) {
        // 与区域三角形不重叠的碎片直接保留，避免被它的三条边切碎
        let qx0 = Infinity, qy0 = Infinity, qx1 = -Infinity, qy1 = -Infinity;
        for (const v of q) {
          if (v.x < qx0) qx0 = v.x;
          if (v.x > qx1) qx1 = v.x;
          if (v.y < qy0) qy0 = v.y;
          if (v.y > qy1) qy1 = v.y;
        }
        if (qx0 > r.bb[2] || qx1 < r.bb[0] || qy0 > r.bb[3] || qy1 < r.bb[1]) {
          next.push(q);
          continue;
        }
        let cur = q;
        for (let e = 0; e < 3 && cur.length >= 3; e++) {
          const u = r.p[e];
          const w = r.p[(e + 1) % 3];
          const ex = w[0] - u[0];
          const ey = w[1] - u[1];
          const f = (p) => (ex * (p.y - u[1]) - ey * (p.x - u[0])) * r.s; // ≥ 0 表示在区域三角形的这一侧
          const inPart = [];
          const outPart = [];
          for (let i = 0; i < cur.length; i++) {
            const a = cur[i];
            const b = cur[(i + 1) % cur.length];
            const fa = f(a);
            const fb = f(b);
            if (fa >= 0) inPart.push(a);
            if (fa <= 0) outPart.push(a);
            if ((fa > 0 && fb < 0) || (fa < 0 && fb > 0)) {
              const k = fa / (fa - fb);
              const x = { x: a.x + (b.x - a.x) * k, y: a.y + (b.y - a.y) * k, w: [a.w[0] + (b.w[0] - a.w[0]) * k, a.w[1] + (b.w[1] - a.w[1]) * k, a.w[2] + (b.w[2] - a.w[2]) * k] };
              inPart.push(x);
              outPart.push(x);
            }
          }
          if (outPart.length >= 3 && Math.abs(area2(outPart)) > 1e-10) next.push(outPart);
          cur = inPart.length >= 3 && Math.abs(area2(inPart)) > 1e-10 ? inPart : [];
        }
        if (cur.length >= 3) inside.push(cur); // 完全落在区域三角形内
      }
      pieces = next;
      if (!pieces.length) break;
    }
    if (!inside.length) {
      keep();
      continue;
    }
    changed = true;
    for (const q of pieces) emit(out, q, v[0], v[1], v[2]);
    for (const q of inside) emit(ins, q, v[0], v[1], v[2]);
  }
  if (!changed) return null;
  const build = (b) => {
    const geo = new THREE.BufferGeometry();
    for (const k of keys) {
      const a = g.attributes[k];
      geo.setAttribute(k, new THREE.BufferAttribute(new a.array.constructor(b.arr[k]), a.itemSize, a.normalized));
    }
    geo.setIndex(new THREE.BufferAttribute(b.count > 65535 ? new Uint32Array(b.idx) : new Uint16Array(b.idx), 1));
    geo.computeBoundingBox();
    geo.computeBoundingSphere();
    return geo;
  };
  return { outside: build(out), inside: build(ins) };
}
