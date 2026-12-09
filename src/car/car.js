// 车辆构建：加载官方 GLB → 归一化 → 材质接管 → 模型补丁 → 铰链绑定 → 内饰件 → 轮毂 → 屏幕/底盘/传感器。
import * as THREE from 'three';
import { loadGLB } from '../core/assets.js';
import { collectNodes, boxIn, toFrame, facesInUVRect, fitRect, autoDoorPivot, autoLidPivot, analyzeWheel, meshComponents, extractTriangles, TriGrid, removeCoincident, componentRect, cutOutByMesh } from './geo.js';
import { makeInteriorMaterials, buildInteriorKit } from './interior.js';
import { ScreenManager } from './screens.js';
import { SensorSuite } from './sensors.js';
import { AirFlow } from './airflow.js';
import { Chassis } from './chassis.js';

const SHADOW_RE = /软阴影|shadow|(^|_)ryy($|_|\.)/i;
const _v = new THREE.Vector3();
const ease = (t) => t * t * (3 - 2 * t);

/** 生成亮度归一化（均值 0.5）的灰度贴图，保留纹理细节。 */
function normalizedMap(tex) {
  if (tex.userData.norm) return tex.userData.norm;
  const img = tex.image;
  if (!img || !img.width) return tex;
  const c = document.createElement('canvas');
  c.width = img.width;
  c.height = img.height;
  const g = c.getContext('2d');
  g.drawImage(img, 0, 0);
  const d = g.getImageData(0, 0, c.width, c.height);
  const px = d.data;
  let sum = 0;
  const n = px.length / 4;
  for (let i = 0; i < px.length; i += 4) sum += 0.2126 * px[i] + 0.7152 * px[i + 1] + 0.0722 * px[i + 2];
  const k = 127.5 / Math.max(sum / n, 1);
  for (let i = 0; i < px.length; i += 4) {
    px[i] = Math.min(255, px[i] * k);
    px[i + 1] = Math.min(255, px[i + 1] * k);
    px[i + 2] = Math.min(255, px[i + 2] * k);
  }
  g.putImageData(d, 0, 0);
  const out = new THREE.CanvasTexture(c);
  out.colorSpace = tex.colorSpace;
  out.flipY = tex.flipY;
  out.wrapS = tex.wrapS;
  out.wrapT = tex.wrapT;
  out.channel = tex.channel;
  out.anisotropy = tex.anisotropy;
  tex.userData.norm = out;
  return out;
}

function isVisible(o) {
  while (o) {
    if (!o.visible) return false;
    o = o.parent;
  }
  return true;
}

export class Car {
  constructor(def) {
    this.def = def;
    this.group = new THREE.Group();
    this.group.name = 'car:' + def.id;
    this.body = new THREE.Group(); // 车身壳体 + 门/盖（爆炸图时整体上移）
    this.body.name = 'body';
    this.interior = new THREE.Group(); // 座椅/仪表台/内饰件
    this.interior.name = 'interior';
    this.group.add(this.body, this.interior);
    this.holder = null;
    this.hinges = {};
    this.wheels = [];
    this.mats = { paint: null, paints: [], paintDouble: null, glass: [], glassRefl: [], lights: {}, interior: {} };
    this.anchors = {};
    this.info = {};
    this.screens = new ScreenManager();
    this.sensors = null;
    this.airflow = null;
    this.chassis = null;
    this.kit = null;
    this.bounds = new THREE.Box3();
    this.state = { explode: 0, xray: 0, cut: null, scissor: false, glassRefl: 1 };
    this._disposables = [];
    this._cutPlane = new THREE.Plane(new THREE.Vector3(-1, 0, 0), 0);
  }

  async load(opts = {}) {
    const def = this.def;
    this.noPatch = !!opts.noPatch; // 调试：跳过模型补丁，看原始模型
    const jobs = [loadGLB(def.body, { maxTextureSize: 2048, onProgress: opts.onProgress })];
    if (def.wheels?.url) jobs.push(loadGLB(def.wheels.url, { maxTextureSize: 2048 }));
    const t0 = performance.now();
    const mark = (name) => console.log(`[car] ${name} @${Math.round(performance.now() - t0)}ms`);
    const [body, wheels] = await Promise.all(jobs);
    mark('glb loaded');
    this._normalize(body.scene);
    this._prepareRideHeight(wheels?.scene);
    mark('normalized');
    this._setupMaterials();
    mark('materials');
    if (!this.noPatch) this._applyPatches();
    this._setupLights();
    mark('patches');
    this._buildHinges();
    mark('hinges');
    this._buildInteriorKit();
    this._moveInteriorNodes();
    this._finish();
    if ((wheels || def.wheels?.embedded) && this.info.axle.front && this.info.axle.rear) this._buildWheels(wheels?.scene);
    mark('wheels');
    this._extractAnchors();
    this._deriveCabin();
    this._buildCabinLights();
    this._buildScreens();
    this._buildChassis();
    mark('extras');
    // 包围盒只算可见网格（排除阴影贴片、隐藏的鹏翼门等）
    // 有些节点把"展开姿态"直接存在节点变换里（如升起的尾翼），会被放到几十米外，
    // 会把包围盒和地面接触阴影一起撑大，这类节点不计入
    const box = new THREE.Box3();
    this.group.updateMatrixWorld(true);
    this.group.traverse((o) => {
      if (!o.isMesh || !isVisible(o)) return;
      if (!o.geometry.boundingBox) o.geometry.computeBoundingBox();
      const b = o.geometry.boundingBox.clone().applyMatrix4(o.matrixWorld);
      if (Math.abs(b.min.x) > 12 || Math.abs(b.max.x) > 12 || Math.abs(b.min.y) > 12 || Math.abs(b.max.y) > 12 || Math.abs(b.min.z) > 12 || Math.abs(b.max.z) > 12) return;
      box.union(b);
    });
    this.bounds.copy(box);
    if (def.defaultInterior) this.setInterior(def.defaultInterior);
    return this;
  }

  // ───────────────────────── 归一化 ─────────────────────────
  _normalize(root) {
    const def = this.def;
    root.updateMatrixWorld(true);
    const hullNodes = def.bboxNodes ? collectNodes(root, def.bboxNodes) : [];
    const box = boxIn(hullNodes.length ? hullNodes : root, root);
    const size = box.getSize(new THREE.Vector3());
    const center = box.getCenter(new THREE.Vector3());

    const lengthAxis = size.x >= size.z ? 'x' : 'z';
    let frontSign = 1;
    const hint = def.frontHint ? collectNodes(root, def.frontHint)[0] : null;
    if (hint) {
      const hc = boxIn(hint, root).getCenter(new THREE.Vector3());
      const delta = lengthAxis === 'x' ? hc.x - center.x : hc.z - center.z;
      if (Math.abs(delta) > 1e-3) frontSign = Math.sign(delta);
    }
    let rotY = 0;
    // 绕 Y 轴旋转 θ：x' = x·cosθ + z·sinθ，z' = −x·sinθ + z·cosθ。车头方向要落到 +X。
    if (lengthAxis === 'x') rotY = frontSign > 0 ? 0 : Math.PI;
    else rotY = frontSign > 0 ? Math.PI / 2 : -Math.PI / 2;

    const rot = new THREE.Matrix4().makeRotationY(rotY);
    // 模型单位不一定是米：def.scale 把源模型统一缩放到米制（默认 1）。
    // 顺序是「绕包围盒中心缩放 → 绕 Y 轴转向 → 平移把包围盒中心移到原点」。
    const s = def.scale || 1;
    const c = new THREE.Vector3(center.x, 0, center.z).multiplyScalar(s).applyMatrix4(rot);
    const m = new THREE.Matrix4().makeTranslation(-c.x, 0, -c.z).multiply(rot).multiply(new THREE.Matrix4().makeScale(s, s, s));

    const holder = new THREE.Group();
    holder.name = 'holder';
    holder.applyMatrix4(m);
    holder.add(root);
    this.holder = holder;
    this.body.add(holder);
    this.group.updateMatrixWorld(true);

    // 车桥位置（由卡钳或标定值给出）与车身抬升量
    const axle = { front: null, rear: null };
    if (def.axleFrom) {
      for (const k of ['front', 'rear']) {
        const n = collectNodes(this.group, def.axleFrom[k])[0];
        if (!n) continue;
        const b = boxIn(n, this.group);
        axle[k] = { x: (b.min.x + b.max.x) / 2, y: (b.min.y + b.max.y) / 2, z: (b.min.z + b.max.z) / 2 };
      }
    }
    for (const k of ['front', 'rear']) {
      if (!axle[k] && def.axle) axle[k] = { x: def.axle[k].x, y: def.axle[k].y, z: 0 };
    }
    this.info.axle = axle;
    this.info.rotY = rotY;
    this.info.scale = s;
    // 缩放后的实际尺寸（米）
    this.info.rawSize = size.toArray().map((v) => +(v * s).toFixed(3));
  }

  /** 根据轮胎半径把车身抬到正确离地高度（需要先知道轮胎半径）。 */
  _applyRideHeight(tireR) {
    const ax = this.info.axle;
    const ref = ax.front || ax.rear;
    if (!ref) return;
    const lift = tireR - ref.y;
    this.holder.position.y += lift;
    this.group.updateMatrixWorld(true);
    this.info.lift = lift;
    this.info.tireR = tireR;
    for (const k of ['front', 'rear']) if (ax[k]) ax[k].y += lift;
  }

  // ───────────────────────── 材质 ─────────────────────────
  _setupMaterials() {
    const def = this.def;
    const meshes = [];
    this.holder.traverse((o) => {
      if (o.isMesh) meshes.push(o);
    });

    for (const o of meshes) {
      const m = o.material;
      if (m && m.transmission) {
        m.transmission = 0;
        m.thickness = 0;
      }
    }

    // 隐藏配置里列出的节点（阴影贴片、重复壳体等）
    if (!this.noPatch) for (const re of def.hide || []) for (const n of collectNodes(this.holder, re)) n.visible = false;

    // 阴影贴片
    for (const o of meshes) {
      const mats = Array.isArray(o.material) ? o.material : [o.material];
      if (SHADOW_RE.test(o.name) || mats.some((m) => SHADOW_RE.test(m.name))) o.visible = false;
    }

    // 车漆：统一换成一个可调色的清漆材质
    const paintRe = def.materials.paint;
    const paintMeshes = meshes.filter((o) => paintRe.test(o.material.name));
    const pm = def.paint || {};
    if (paintMeshes.length) {
      // 每种源材质各生成一份清漆材质（保留各自的贴图），换色时一起改
      const c0 = def.colors.find((c) => c.id === def.defaultColor) || def.colors[0];
      // mapFrom：车壳材质的贴图在另一个材质上（如 G9 的车漆遮罩），借用它的贴图
      let mapFrom = null;
      if (pm.mapFrom) {
        for (const o of meshes) {
          if (pm.mapFrom.test(o.material.name) && o.material.map) {
            mapFrom = o.material.map;
            break;
          }
        }
      }
      const byMat = new Map();
      this.mats.paints = [];
      for (const o of paintMeshes) {
        const orig = o.material;
        if (!byMat.has(orig)) {
          // plain：源贴图是"涂装"或别的东西时，默认不用它（按纯色喷漆），原贴图留给涂装选项
          const plain = !!pm.plain && pm.plain.test(orig.name);
          // normalizeMap：贴图是灰度遮罩 / AO 时先做亮度归一化，再把颜色乘回去（保持配色本身的明度）
          const srcMap = plain ? null : (mapFrom && pm.mapFrom.test(orig.name) ? mapFrom : orig.map) || null;
          const gain = pm.normalizeMap && srcMap ? 2 : 1;
          const paint = new THREE.MeshPhysicalMaterial({
            name: 'paint',
            map: pm.normalizeMap && srcMap ? normalizedMap(srcMap) : srcMap,
            color: new THREE.Color(c0.hex).multiplyScalar(gain),
            metalness: c0.metal ?? pm.metalness ?? 0.62,
            roughness: c0.rough ?? pm.roughness ?? 0.34,
            clearcoat: 1,
            clearcoatRoughness: pm.clearcoatRoughness ?? 0.035,
            aoMap: orig.aoMap || null,
            aoMapIntensity: 0.85,
            side: orig.side,
            envMapIntensity: 1.0,
          });
          paint.userData.gain = gain;
          if (plain) {
            paint.userData.srcMap = orig.map || null;
            paint.userData.livery = false;
          }
          byMat.set(orig, paint);
          this.mats.paints.push(paint);
        }
        o.material = byMat.get(orig);
      }
      this.mats.paint = this.mats.paints[0];
    }

    // 玻璃：按区域给不同透光度；再叠一层只含反射的加色层（高光不被透明度削弱）
    const glassRe = def.materials.glass;
    const innerRe = def.materials.glassInner;
    const variants = def.glassVariants || [{ match: /.*/, opacity: 0.42 }];
    const makeRefl = (intensity) => {
      const m = new THREE.MeshPhysicalMaterial({
        name: 'glassReflection',
        color: 0x000000,
        roughness: 0.0,
        metalness: 0.0,
        transparent: true,
        blending: THREE.AdditiveBlending,
        depthWrite: false,
        side: THREE.DoubleSide,
        envMapIntensity: intensity,
      });
      this._disposables.push(m);
      return m;
    };
    const reflMats = variants.map((v) => makeRefl(v.reflect ?? 0.85));
    this.mats.glassRefl = reflMats;
    const tinted = new Map();
    for (const o of meshes) {
      const m = o.material;
      if (!glassRe.test(m.name)) continue;
      o.castShadow = false;
      let vi = variants.findIndex((v) => v.match.test(o.name) || v.match.test(m.name));
      if (vi < 0) vi = variants.length - 1;
      const v = variants[vi];
      const reflMat = reflMats[vi];
      if (innerRe && innerRe.test(m.name)) {
        // 内层玻璃：只保留反射
        o.material = reflMat;
        o.renderOrder = 6;
        continue;
      }
      const key = m.uuid + ':' + vi;
      if (!tinted.has(key)) {
        const c = m.clone();
        c.transparent = true;
        c.depthWrite = false;
        c.side = THREE.DoubleSide;
        c.roughness = 0.04;
        c.metalness = 0;
        c.envMapIntensity = 0.5;
        if (c.map) c.color.set(0xffffff);
        c.emissive.set(0x000000);
        c.emissiveMap = null;
        c.opacity = v.opacity;
        c.userData.baseOpacity = v.opacity;
        tinted.set(key, c);
        this.mats.glass.push(c);
        this._disposables.push(c);
      }
      o.material = tinted.get(key);
      o.renderOrder = 5;
      // 反射层作为玻璃网格的子节点（共用几何，局部变换为单位阵），随门/盖一起运动
      const refl = new THREE.Mesh(o.geometry, reflMat);
      refl.name = o.name + '_refl';
      refl.renderOrder = 6;
      refl.castShadow = false;
      refl.receiveShadow = false;
      o.add(refl);
    }

    // 内饰：记录材质，按主题换色
    for (const [key, re] of Object.entries(def.materials.interior || {})) {
      const set = new Set();
      for (const o of meshes) if (re.test(o.material.name)) set.add(o.material);
      this.mats.interior[key] = [...set];
    }

    // 内衬：车壳 / 门板的背面（朝座舱一侧）用深色内饰材质，而不是车漆
    if (pm.liner) {
      const liner = new THREE.MeshStandardMaterial({ name: 'liner', color: 0x1b1c20, roughness: 0.9, metalness: 0, side: THREE.BackSide });
      this._disposables.push(liner);
      this.mats.interior.trim = [...(this.mats.interior.trim || []), liner];
      for (const paint of this.mats.paints) paint.side = THREE.FrontSide;
      for (const o of paintMeshes) {
        const back = new THREE.Mesh(o.geometry, liner);
        back.name = o.name + '_liner';
        o.add(back);
      }
    }
  }

  /**
   * 车灯：按材质分组统一接管自发光。
   * spec.nodes：只取名字路径匹配的网格；spec.where(p)：按三角形质心（车体坐标）把网格拆开取一部分。
   * 用到 nodes / where 时每个灯组克隆一份材质，避免共用材质的灯组互相干扰。
   */
  _setupLights() {
    const def = this.def;
    const meshes = [];
    this.holder.traverse((o) => o.isMesh && meshes.push(o));
    const p = new THREE.Vector3();
    const a = new THREE.Vector3();
    const b = new THREE.Vector3();
    const c = new THREE.Vector3();
    for (const [key, spec] of Object.entries(def.materials.lights || {})) {
      const hit = new Map();
      const own = new Map();
      const groupMat = (src) => {
        if (!spec.nodes && !spec.where) return src;
        if (!own.has(src)) own.set(src, src.clone());
        return own.get(src);
      };
      for (const o of [...meshes]) {
        const m = o.material;
        if (!spec.match.test(m.name)) continue;
        if (spec.nodes) {
          let path = o.name;
          for (let q = o.parent; q && q !== this.holder; q = q.parent) path += '|' + q.name;
          if (!spec.nodes.some((re) => re.test(path))) continue;
        }
        let target = o;
        if (spec.where) {
          const g = o.geometry;
          const pos = g.attributes.position;
          const idx = g.index;
          const n = idx ? idx.count / 3 : pos.count / 3;
          o.updateWorldMatrix(true, false);
          const triIdx = [];
          for (let t = 0; t < n; t++) {
            const i0 = idx ? idx.getX(t * 3) : t * 3;
            const i1 = idx ? idx.getX(t * 3 + 1) : t * 3 + 1;
            const i2 = idx ? idx.getX(t * 3 + 2) : t * 3 + 2;
            a.fromBufferAttribute(pos, i0).applyMatrix4(o.matrixWorld);
            b.fromBufferAttribute(pos, i1).applyMatrix4(o.matrixWorld);
            c.fromBufferAttribute(pos, i2).applyMatrix4(o.matrixWorld);
            p.copy(a).add(b).add(c).multiplyScalar(1 / 3);
            if (spec.where(p)) triIdx.push(t);
          }
          if (!triIdx.length) continue;
          if (triIdx.length < n) {
            target = extractTriangles(o, triIdx, o.name + ':' + key, true);
            meshes.push(target);
          }
        }
        const mat = groupMat(m);
        target.material = mat;
        if (!hit.has(mat)) hit.set(mat, { mat, meshes: [] });
        hit.get(mat).meshes.push(target);
      }
      const group = [];
      for (const { mat, meshes: ms } of hit.values()) {
        mat.emissive = new THREE.Color(spec.color ?? 0xffffff);
        mat.emissiveIntensity = spec.on ?? 2;
        if (spec.roughness !== undefined) mat.roughness = spec.roughness;
        group.push({ mat, meshes: ms, base: spec.on ?? 2, off: spec.off ?? 0.0 });
        for (const o of ms) o.castShadow = false;
      }
      this.mats.lights[key] = group;
    }
  }

  setPaint(hex, opts = {}) {
    for (const m of [...(this.mats.paints || []), this.mats.paintDouble]) {
      if (!m) continue;
      if (m.userData.srcMap !== undefined) {
        // 涂装选项：换回模型自带的涂装贴图
        const on = !!opts.livery;
        if (m.userData.livery !== on) {
          m.map = on ? m.userData.srcMap : null;
          m.userData.livery = on;
          m.needsUpdate = true;
        }
        if (on) {
          m.color.set(0xffffff);
          continue;
        }
      }
      m.color.set(hex).multiplyScalar(m.userData.gain ?? 1);
      if (opts.matte !== undefined) {
        m.roughness = opts.matte ? 0.52 : opts.rough ?? this.def.paint?.roughness ?? 0.34;
        m.metalness = opts.matte ? 0.35 : opts.metal ?? this.def.paint?.metalness ?? 0.62;
        m.clearcoat = opts.matte ? 0.25 : 1;
        m.clearcoatRoughness = opts.matte ? 0.5 : 0.035;
      }
    }
  }

  /** 内饰主题：{ seat, trim, ip, accent } 均为 hex；带贴图的材质用归一化贴图着色。 */
  setInterior(theme) {
    const t = this.def.interiorThemes?.[theme];
    if (!t) return;
    const apply = (list, hex) => {
      for (const m of list) {
        if (m.map && t.normalize) {
          // 贴图亮度归一化到 0.5，再用主题色 ×4.5 着色，浅色主题也能保留纹理细节
          m.map = normalizedMap(m.map);
          m.color.set(hex).multiplyScalar(t.gain ?? 2.25); // 归一化贴图均值 0.5，乘 2.25 后平均亮度≈主题色
        } else {
          m.color.set(hex).multiplyScalar(t.gain ?? 1);
        }
      }
    };
    if (t.seat) apply(this.mats.interior.seat || [], t.seat);
    if (t.trim) apply(this.mats.interior.trim || [], t.trim);
    if (t.ip) apply(this.mats.interior.ip || [], t.ip);
    if (t.accent) apply(this.mats.interior.accent || [], t.accent);
    if (this.kitMats) this.kitMats.setTheme({ seat: t.seat, trim: t.kitTrim ?? '#23252a', accent: t.kitAccent ?? '#8f949c' });
    this.info.interior = theme;
  }

  setLights(key, on) {
    const g = this.mats.lights[key];
    if (!g) return;
    for (const e of g) e.mat.emissiveIntensity = on ? e.base : e.off;
  }

  /** 车内视角时压低玻璃反射强度。 */
  setGlassReflection(scale) {
    this.state.glassRefl = scale;
    const variants = this.def.glassVariants || [{ reflect: 0.85 }];
    this.mats.glassRefl.forEach((m, i) => (m.envMapIntensity = (variants[i].reflect ?? 0.85) * scale));
  }

  setCabinLights(on) {
    if (this.cabinLights) this.cabinLights.visible = on;
    const strip = this.kit?.parts.dash?.userData.ambient;
    if (strip) strip.visible = on;
  }

  setAmbient(hex) {
    const strip = this.kit?.parts.dash?.userData.ambient;
    if (strip) strip.material.color.set(hex);
    this.info.ambient = hex;
  }

  // ───────────────────────── 模型补丁 ─────────────────────────
  // 官方模型里有些"外板"被塞在深色大网格里（靠自定义着色器上漆），
  // 这里把它们按连通域/UV 岛拆出来，换成车漆或深色内板材质。
  _applyPatches() {
    const def = this.def;
    const frame = this.group;
    const dark = new THREE.MeshStandardMaterial({ name: 'innerDark', color: 0x0d0e11, roughness: 0.85, metalness: 0, side: THREE.DoubleSide });
    this.mats.innerDark = dark;
    this._disposables.push(dark);
    if (this.mats.paint) {
      const pd = this.mats.paint.clone();
      pd.name = 'paintDouble';
      pd.side = THREE.DoubleSide;
      this.mats.paintDouble = pd;
      this._disposables.push(pd);
    }
    const matFor = (as, doubleSided) => (as === 'paint' ? (doubleSided && this.mats.paintDouble) || this.mats.paint : as === 'dark' ? dark : null);

    // 1) 直接删掉某些连通域（与真实外板重合的重复面）
    for (const rm of def.removeComponents || []) {
      const node = collectNodes(frame, rm.from)[0];
      if (!node) continue;
      const meshes = [];
      node.traverse((o) => {
        if (o.isMesh && (!rm.material || rm.material.test(o.material.name))) meshes.push(o);
      });
      const mesh = meshes[0];
      if (!mesh) continue;
      const sel = rm.select || {};
      let comps = meshComponents(mesh, frame, rm.minTris ?? 8);
      if (sel.bbox) {
        const b = sel.bbox;
        comps = comps.filter((c) => c.center.x >= b[0] && c.center.x <= b[3] && c.center.y >= b[1] && c.center.y <= b[4] && c.center.z >= b[2] && c.center.z <= b[5]);
      }
      if (sel.minArea !== undefined) comps = comps.filter((c) => c.area >= sel.minArea);
      if (sel.minY !== undefined) comps = comps.filter((c) => c.box.min.y >= sel.minY);
      const triIdx = [];
      for (const c of comps) triIdx.push(...c.triIdx);
      if (!triIdx.length) continue;
      const tmp = extractTriangles(mesh, triIdx, '__removed', true);
      tmp.parent.remove(tmp);
      tmp.geometry.dispose();
      console.log(`[car] removeComponents ${rm.from}: 删除 ${triIdx.length} 个三角形`);
    }

    // 2) 去掉与参照网格"重合"的重复面
    for (const cl of def.cleanup || []) {
      const ref = typeof cl.against === 'string' ? this.group.getObjectByName(cl.against) : collectNodes(frame, cl.against)[0];
      if (!ref) {
        console.warn('[car] cleanup 参照未找到:', cl.against);
        continue;
      }
      const refMeshes = [];
      ref.traverse((o) => o.isMesh && refMeshes.push(o));
      const grid = new TriGrid(refMeshes, frame, 0.04, 0.004);
      let removed = 0;
      for (const n of collectNodes(frame, cl.target)) {
        n.traverse((o) => {
          if (o.isMesh && !refMeshes.includes(o) && o.visible) removed += removeCoincident(o, frame, grid, cl.tol ?? 0.0025);
        });
      }
      console.log(`[car] cleanup ${cl.target} ← ${cl.against}: 去掉 ${removed} 个重合三角形`);
    }

    // 3) 拆出连通域生成新网格
    for (const ex of def.extract || []) {
      const node = collectNodes(frame, ex.from)[0];
      if (!node) {
        console.warn('[car] extract 源节点未找到:', ex.from);
        continue;
      }
      const meshes = [];
      node.traverse((o) => {
        if (o.isMesh && (!ex.material || ex.material.test(o.material.name))) meshes.push(o);
      });
      const mesh = meshes[0];
      if (!mesh) continue;
      const g = mesh.geometry;
      const uv = g.attributes.uv;
      const idx = g.index;
      const sel = ex.select || {};
      let triFilter = null;
      if (sel.uv && uv && idx) {
        const r = sel.uv;
        triFilter = (t) => {
          const i0 = idx.getX(t * 3);
          const i1 = idx.getX(t * 3 + 1);
          const i2 = idx.getX(t * 3 + 2);
          const u = (uv.getX(i0) + uv.getX(i1) + uv.getX(i2)) / 3;
          const v = (uv.getY(i0) + uv.getY(i1) + uv.getY(i2)) / 3;
          return u >= r[0] && u <= r[2] && v >= r[1] && v <= r[3];
        };
      }
      let comps = meshComponents(mesh, frame, ex.minTris ?? 8, triFilter);
      if (sel.tris !== undefined) comps = comps.filter((c) => c.tris === sel.tris);
      if (sel.bbox) {
        const b = sel.bbox;
        comps = comps.filter((c) => c.center.x >= b[0] && c.center.x <= b[3] && c.center.y >= b[1] && c.center.y <= b[4] && c.center.z >= b[2] && c.center.z <= b[5]);
      }
      if (sel.minY !== undefined) comps = comps.filter((c) => c.box.min.y >= sel.minY);
      if (sel.minArea !== undefined) comps = comps.filter((c) => c.area >= sel.minArea);
      // near：按连通域中心（侧视 x,y）就近选取，配合 bbox 的 z 范围区分左右；raw 表示坐标取自未做车身抬升的原始车体坐标系
      if (sel.near) {
        const dy = sel.raw ? this.info.lift || 0 : 0;
        comps = comps.filter((c) => Math.hypot(c.center.x - sel.near[0], c.center.y - sel.near[1] - dy) <= (sel.r ?? 0.015));
      }
      if (!comps.length) {
        console.warn('[car] extract 没有选中任何连通域:', ex.name);
        continue;
      }
      const triIdx = [];
      for (const c of comps) triIdx.push(...c.triIdx);
      const out = extractTriangles(mesh, triIdx, ex.name, ex.remove !== false);
      const m = matFor(ex.as, ex.doubleSided);
      if (m) out.material = m;
      if (ex.offset) {
        // 偏移量以车体坐标系给出（加载时车体就在世界原点）
        const target = out.getWorldPosition(new THREE.Vector3()).add(new THREE.Vector3(...ex.offset));
        out.position.copy(out.parent.worldToLocal(target));
        out.updateWorldMatrix(true, false);
      }
      out.userData.extracted = ex.name;
      console.log(`[car] extract ${ex.name}: ${triIdx.length} tris`);
    }

    // 3b) 从整车网格里挖掉某块区域（门板等）在侧视投影上覆盖的蒙皮：挖出的部分作为独立网格，随门开合
    for (const co of def.cutout || []) {
      const src = collectNodes(frame, co.from)[0];
      const ref = co.rect ? null : collectNodes(frame, co.against)[0];
      const mesh = src && (src.isMesh ? src : src.getObjectByProperty('isMesh', true));
      const rmesh = ref && (ref.isMesh ? ref : ref.getObjectByProperty('isMesh', true));
      if (!mesh || (!co.rect && !rmesh)) {
        console.warn('[car] cutout 节点未找到:', co.from, co.against);
        continue;
      }
      const res = cutOutByMesh(mesh, rmesh, frame, { side: co.side, rect: co.rect, outline: co.outline });
      if (!res) {
        console.warn('[car] cutout 没有交集:', co.name);
        continue;
      }
      // 车壳的内衬层（背面深色）与车壳共用几何体，一起挖开
      const liner = mesh.children.find((c) => c.name === mesh.name + '_liner');
      mesh.geometry.dispose();
      mesh.geometry = res.outside;
      if (liner) liner.geometry = res.outside;
      const piece = new THREE.Mesh(res.inside, mesh.material);
      piece.name = co.name;
      piece.position.copy(mesh.position);
      piece.quaternion.copy(mesh.quaternion);
      piece.scale.copy(mesh.scale);
      mesh.parent.add(piece);
      if (liner) {
        const pl = new THREE.Mesh(res.inside, liner.material);
        pl.name = co.name + '_liner';
        piece.add(pl);
      }
      piece.updateWorldMatrix(true, false);
      console.log(`[car] cutout ${co.name}: 挖出 ${res.inside.index.count / 3} 个三角形`);
    }

    // 4) 重新指定材质（as: 'paint' | 'dark'，或 color: 自定义金属/塑料材质）
    for (const rt of def.retint || []) {
      let m = rt.color !== undefined ? null : matFor(rt.as, rt.doubleSided);
      if (rt.color !== undefined) {
        m = new THREE.MeshStandardMaterial({ name: rt.name || 'retint', color: rt.color, metalness: rt.metalness ?? 0.5, roughness: rt.roughness ?? 0.5 });
        this._disposables.push(m);
      }
      if (!m) continue;
      for (const n of collectNodes(frame, rt.node)) n.traverse((o) => o.isMesh && (o.material = m));
    }
  }

  // ───────────────────────── 内饰件 ─────────────────────────
  _buildInteriorKit() {
    const def = this.def;
    if (!def.interiorKit) return;
    const theme = def.interiorThemes?.[def.defaultInterior] || {};
    const M = makeInteriorMaterials({ seat: theme.seat, trim: theme.kitTrim ?? '#23252a', accent: theme.kitAccent ?? '#8f949c' });
    const kit = buildInteriorKit(M, def.interiorKit);
    this.interior.add(kit.group);
    this.kit = kit;
    this.kitMats = M;
    // 座舱补光（不投影，只照亮车内）；只补方向盘的车型由 _buildCabinLights 按座舱视角补光
    const k = def.interiorKit;
    if (k.seatFront || k.seatRear) {
    const lights = new THREE.Group();
    lights.name = 'cabinLights';
    for (const [x, intensity] of [[(k.seatFront?.x ?? 0.2) + 0.15, 0.9], [(k.seatRear?.x ?? -0.8) + 0.25, 0.8]]) {
      const l = new THREE.PointLight(0xfff4e6, intensity, 3.6, 1.4);
      l.position.set(x, (k.dash?.yTop ?? 0.95) + 0.08, 0);
      lights.add(l);
    }
    kit.group.add(lights);
    this.cabinLights = lights;
    }
  }

  /** 把官方模型里的座椅/仪表台等移到"内饰"组（爆炸图时与车身分开）。 */
  _moveInteriorNodes() {
    for (const re of this.def.interiorNodes || []) {
      for (const n of collectNodes(this.group, re)) this.interior.attach(n);
    }
  }

  // ───────────────────────── 铰链 ─────────────────────────
  _buildHinges() {
    const def = this.def;
    const frame = this.group; // 归一化后的车体坐标系（holder 的父级）
    this.group.updateMatrixWorld(true);
    // 车漆蒙皮：材质可能已被换成统一的清漆材质，按材质对象判断
    const isPaint = (o) => this.mats.paints.includes(o.material) || def.materials.paint.test(o.material.name);
    for (const [id, h] of Object.entries(def.hinges || {})) {
      const nodes = [];
      for (const re of [].concat(h.nodes)) nodes.push(...collectNodes(frame, re));
      if (!nodes.length) {
        console.warn('[car] hinge nodes not found:', id);
        continue;
      }
      const meshesOf = (list) => {
        const out = [];
        for (const n of list) n.traverse((o) => o.isMesh && out.push(o));
        return out;
      };
      const hinge = new THREE.Group();
      hinge.name = 'hinge:' + id;
      let pivot = null;
      let sign = h.sign ?? 1;
      if (h.pivot === 'autoDoor') {
        const skins = meshesOf(nodes).filter(isPaint);
        pivot = autoDoorPivot(skins.length ? skins : meshesOf(nodes), frame).pivot;
      } else if (h.pivot === 'autoHood' || h.pivot === 'autoTrunk') {
        pivot = autoLidPivot(meshesOf(nodes), frame, h.pivot === 'autoHood' ? 'hood' : 'trunk').pivot;
      } else if (h.pivot === 'autoCover') {
        // 充电口盖等侧面小盖板：绕前缘或后缘的竖轴向外翻开
        const b = boxIn(meshesOf(nodes), frame);
        const rear = h.edge === 'rear';
        const side = (b.min.z + b.max.z) / 2 >= 0 ? 1 : -1;
        pivot = new THREE.Vector3(rear ? b.min.x : b.max.x, (b.min.y + b.max.y) / 2, side > 0 ? b.max.z : b.min.z);
        sign = side * (rear ? -1 : 1);
      } else if (h.pivot === 'node' || h.pivot === 'pose') {
        pivot = toFrame(frame, nodes[0].getWorldPosition(new THREE.Vector3()));
      } else if (Array.isArray(h.pivot)) {
        pivot = new THREE.Vector3(...h.pivot);
      }
      const entry = { id, group: hinge, axis: new THREE.Vector3(...(h.axis || [0, 1, 0])).normalize(), sign, max: h.max ?? 1, t: 0, target: 0, nodes, type: 'rotate' };

      if (h.pivot === 'pose') {
        // 节点自带"打开"姿态：闭合 = 逆旋转
        hinge.position.copy(pivot);
        this.body.add(hinge);
        this.group.updateMatrixWorld(true);
        for (const n of nodes) hinge.attach(n);
        entry.type = 'pose';
        entry.qClosed = nodes[0].quaternion.clone().invert();
        entry.qOpen = new THREE.Quaternion();
        hinge.visible = false; // 默认显示普通门
      } else if (h.type === 'slide') {
        // 侧滑门：沿车身外侧平移（先外移再后移）
        hinge.position.set(0, 0, 0);
        this.body.add(hinge);
        this.group.updateMatrixWorld(true);
        for (const n of nodes) hinge.attach(n);
        entry.type = 'slide';
        entry.offset = new THREE.Vector3(...h.slide);
      } else if (h.type === 'lift') {
        // 升降件（如主动尾翼）：节点自身是"升起"姿态，闭合 = 姿态归零并平移 closedOffset
        const n0 = nodes[0];
        const parent = n0.parent;
        const wp = parent.getWorldPosition(new THREE.Vector3());
        const off = new THREE.Vector3(...(h.closedOffset || [0, 0, 0]));
        const offLocal = parent.worldToLocal(wp.clone().add(off)).sub(wp);
        entry.type = 'lift';
        entry.posOpen = n0.position.clone();
        entry.posClosed = n0.position.clone().add(offLocal);
        entry.quatOpen = n0.quaternion.clone();
        entry.hideClosed = (h.hideClosed || []).flatMap((re) => collectNodes(frame, re));
        entry.showOpen = (h.showOpen || []).flatMap((re) => collectNodes(frame, re));
        entry.hideOpen = (h.hideOpen || []).flatMap((re) => collectNodes(frame, re));
        // parent：升降件安装在哪扇门 / 盖上（如尾翼装在尾门上），开合时跟着它一起动，点击也归属它
        if (h.parent && this.hinges[h.parent]) {
          for (const n of [...nodes, ...entry.hideClosed, ...entry.showOpen, ...entry.hideOpen]) this.hinges[h.parent].group.attach(n);
        }
      } else {
        hinge.position.copy(pivot);
        this.body.add(hinge);
        this.group.updateMatrixWorld(true);
        for (const n of nodes) hinge.attach(n);
      }
      for (const n of nodes) n.visible = true;
      this.hinges[id] = entry;
      this._applyHinge(entry);
    }
  }

  /** 设定开合度（0~1），带缓动。 */
  setOpen(id, value, immediate = false) {
    const h = this.hinges[id];
    if (!h) return;
    h.target = THREE.MathUtils.clamp(value, 0, 1);
    if (immediate) {
      h.t = h.target;
      this._applyHinge(h);
    }
  }

  getOpen(id) {
    return this.hinges[id]?.target ?? 0;
  }

  _applyHinge(h) {
    const e = ease(h.t);
    if (h.type === 'pose') {
      h.group.quaternion.slerpQuaternions(h.qClosed, h.qOpen, e);
    } else if (h.type === 'slide') {
      // 先外移（e 的前 25%），再沿车长方向滑开
      const out = Math.min(1, e / 0.25);
      const along = Math.max(0, (e - 0.25) / 0.75);
      h.group.position.set(h.offset.x * along, h.offset.y * along, h.offset.z * out);
    } else if (h.type === 'lift') {
      for (const n of h.nodes) {
        n.position.lerpVectors(h.posClosed, h.posOpen, e);
        n.quaternion.slerpQuaternions(new THREE.Quaternion(), h.quatOpen, e);
      }
      const closed = h.t < 0.02;
      for (const n of h.hideClosed) n.visible = closed;
      for (const n of h.showOpen) n.visible = !closed;
      for (const n of h.hideOpen) n.visible = closed;
    } else {
      h.group.quaternion.setFromAxisAngle(h.axis, h.sign * h.max * e);
    }
  }

  /** 鹏翼门（剪刀门）切换：普通前门 ⇄ 剪刀门，车窗玻璃跟随当前门组。 */
  setScissor(on) {
    const def = this.def;
    if (!def.scissor) return;
    this.state.scissor = on;
    for (const side of ['FL', 'FR']) {
      const normal = this.hinges['door' + side];
      const sc = this.hinges['scissor' + side];
      if (!normal || !sc) continue;
      const glass = collectNodes(normal.group, def.scissor.glass[side] || def.scissor.glass)[0];
      if (glass) (on ? sc.group : normal.group).attach(glass);
      normal.group.visible = !on;
      sc.group.visible = on;
      this.setOpen('scissor' + side, on ? 1 : 0, true);
    }
  }

  // ───────────────────────── 收尾 ─────────────────────────
  _finish() {
    this.group.traverse((o) => {
      if (!o.isMesh || !o.visible || o.name.endsWith('_refl')) return;
      o.castShadow = true;
      o.receiveShadow = true;
      const mats = Array.isArray(o.material) ? o.material : [o.material];
      for (const m of mats) {
        if (m.map) m.map.anisotropy = 8;
        if (m.normalMap) m.normalMap.anisotropy = 4;
      }
    });
  }

  // ───────────────────────── 轮毂 ─────────────────────────
  _wheelMeshes(scene) {
    if (!scene) return null;
    scene.updateMatrixWorld(true);
    const src = scene.getObjectByName(this.def.wheels.variant);
    if (!src) {
      console.warn('[car] wheel variant not found:', this.def.wheels.variant);
      return null;
    }
    const meshes = [];
    src.traverse((o) => o.isMesh && meshes.push(o));
    return meshes;
  }

  /** 内嵌轮毂：{ embedded: { FL, FR, RL, RR } } 为四个角轮毂节点的名称正则。 */
  _wheelNodes() {
    const e = this.def.wheels?.embedded;
    if (!e) return null;
    const out = {};
    for (const id of ['FL', 'FR', 'RL', 'RR']) {
      const n = collectNodes(this.group, e[id])[0];
      if (!n) {
        console.warn('[car] embedded wheel not found:', id);
        return null;
      }
      out[id] = n;
    }
    return out;
  }

  /** 先按轮胎半径把车身抬到正确高度（后续补丁/铰链都在最终坐标系里做）。 */
  _prepareRideHeight(scene) {
    const nodes = this._wheelNodes();
    if (nodes) {
      const meshes = [];
      nodes.FL.traverse((o) => o.isMesh && meshes.push(o));
      this._applyRideHeight(analyzeWheel(meshes).radius);
      return;
    }
    const meshes = this._wheelMeshes(scene);
    if (!meshes) {
      // 没有可分析的轮子（车轮未单独建模 / 未拆分出来）：
      // 用配置里的轮心高度反推轮胎半径，保证车身离地高度仍然正确
      const ref = this.info.axle?.front || this.info.axle?.rear;
      if (ref && ref.y < 0) this._applyRideHeight(-ref.y);
      return;
    }
    this._applyRideHeight(analyzeWheel(meshes).radius);
  }

  _buildWheels(scene) {
    if (this.def.wheels?.embedded) return this._buildEmbeddedWheels();
    const def = this.def;
    const meshes = this._wheelMeshes(scene);
    if (!meshes) return;
    const info = analyzeWheel(meshes);
    const R = info.radius;

    // 源基：轴(朝外) / 上 / 侧
    const aS = info.axis.clone().multiplyScalar(info.outer).normalize();
    const upS = new THREE.Vector3(info.axisName === 'y' ? 1 : 0, info.axisName === 'y' ? 0 : 1, 0);
    const sideS = new THREE.Vector3().crossVectors(aS, upS).normalize();
    const mSInv = new THREE.Matrix4().makeBasis(aS, upS, sideS).invert();
    const tCenter = new THREE.Matrix4().makeTranslation(-info.center.x, -info.center.y, -info.center.z);

    const trackF = def.track?.front ?? def.track ?? 1.62;
    const trackR = def.track?.rear ?? def.track ?? 1.62;
    const widthRearScale = def.wheels.rearWidthScale ?? 1;
    const ax = this.info.axle;
    const corners = [
      { id: 'FL', x: ax.front.x, z: -trackF / 2, side: -1, rear: false },
      { id: 'FR', x: ax.front.x, z: trackF / 2, side: 1, rear: false },
      { id: 'RL', x: ax.rear.x, z: -trackR / 2, side: -1, rear: true },
      { id: 'RR', x: ax.rear.x, z: trackR / 2, side: 1, rear: true },
    ];
    const discR = R * (def.wheels.discRatio ?? 0.6);
    const discMat = new THREE.MeshStandardMaterial({ color: 0x8d9197, metalness: 1, roughness: 0.42 });
    const hatMat = new THREE.MeshStandardMaterial({ color: 0x2a2c30, metalness: 0.9, roughness: 0.5 });
    this._disposables.push(discMat, hatMat);
    const widen = new THREE.Matrix4().makeScale(1, 1, widthRearScale);

    for (const c of corners) {
      const g = new THREE.Group();
      g.name = 'wheel:' + c.id;
      g.position.set(c.x, R, c.z);
      const aT = new THREE.Vector3(0, 0, c.side);
      const upT = new THREE.Vector3(0, 1, 0);
      const sideT = new THREE.Vector3().crossVectors(aT, upT).normalize();
      const q = new THREE.Matrix4().multiplyMatrices(new THREE.Matrix4().makeBasis(aT, upT, sideT), mSInv);
      g.quaternion.setFromRotationMatrix(q);

      const spin = new THREE.Group();
      spin.name = 'spin';
      g.add(spin);
      for (const m of meshes) {
        const clone = m.clone();
        clone.matrixAutoUpdate = false;
        // 局部矩阵 = 对齐旋转 · 平移到轮心 · 原始世界矩阵
        clone.matrix.multiplyMatrices(q, tCenter).multiply(m.matrixWorld);
        if (c.rear && widthRearScale !== 1) clone.matrix.premultiply(widen);
        clone.castShadow = true;
        clone.receiveShadow = true;
        spin.add(clone);
      }
      // 刹车盘（官方模型不含）
      const disc = new THREE.Mesh(new THREE.CylinderGeometry(discR, discR, 0.026, 56), discMat);
      disc.rotation.x = Math.PI / 2;
      disc.position.z = -0.03;
      spin.add(disc);
      const hat = new THREE.Mesh(new THREE.CylinderGeometry(discR * 0.52, discR * 0.52, 0.06, 40), hatMat);
      hat.rotation.x = Math.PI / 2;
      hat.position.z = -0.01;
      spin.add(hat);

      this.group.add(g);
      this.wheels.push({ id: c.id, group: g, spin, radius: R, side: c.side, baseZ: c.z });
    }
    this.info.wheel = { radius: R, width: info.width, axisName: info.axisName, outer: info.outer };
  }

  /** 轮毂已内嵌在车身模型里：原地接管成可旋转/可外移的轮组。 */
  _buildEmbeddedWheels() {
    const def = this.def;
    const nodes = this._wheelNodes();
    if (!nodes) return;
    const R = this.info.tireR;
    const addDisc = def.wheels.disc !== false;
    const discR = R * (def.wheels.discRatio ?? 0.6);
    const discMat = new THREE.MeshStandardMaterial({ color: 0x8d9197, metalness: 1, roughness: 0.42 });
    const hatMat = new THREE.MeshStandardMaterial({ color: 0x2a2c30, metalness: 0.9, roughness: 0.5 });
    this._disposables.push(discMat, hatMat);
    this._wheelHatMat = hatMat;
    // 轮毂可换色的部件：着色标定得出 —— wheels.6 = 10 辐条轮毂面，wheels.1 = 中心盖
    this._wheelParts = [];
    let width = 0;
    for (const id of ['FL', 'FR', 'RL', 'RR']) {
      const n = nodes[id];
      const b = boxIn(n, this.group);
      const c = b.getCenter(new THREE.Vector3());
      width = Math.max(width, b.max.z - b.min.z);
      const side = c.z < 0 ? -1 : 1;
      const g = new THREE.Group();
      g.name = 'wheel:' + id;
      g.position.set(c.x, R, c.z);
      const spin = new THREE.Group();
      spin.name = 'spin';
      g.add(spin);
      this.group.add(g);
      this.group.updateMatrixWorld(true);
      spin.attach(n);
      // 记录轮毂面 / 中心盖，供官方轮毂样式切换时改材质
      n.traverse((o) => {
        if (!o.isMesh || !o.material) return;
        const role = o.material.name === 'wheels.6' ? 'rim' : o.material.name === 'wheels.1' ? 'cap' : null;
        if (role) this._wheelParts.push({ role, mesh: o });
      });
      if (addDisc) {
        // 刹车盘（部分官方模型不含）
        const disc = new THREE.Mesh(new THREE.CylinderGeometry(discR, discR, 0.026, 56), discMat);
        disc.rotation.x = Math.PI / 2;
        disc.position.z = -0.03 * side;
        spin.add(disc);
        const hat = new THREE.Mesh(new THREE.CylinderGeometry(discR * 0.52, discR * 0.52, 0.06, 40), hatMat);
        hat.rotation.x = Math.PI / 2;
        hat.position.z = -0.01 * side;
        spin.add(hat);
      }
      this.wheels.push({ id, group: g, spin, radius: R, side, baseZ: c.z });
    }
    this.info.wheel = { radius: R, width, embedded: true };
  }

  setWheelSpin(angle) {
    for (const w of this.wheels) w.spin.rotation.z = -angle * w.side;
  }

  /**
   * 官方轮毂样式：社区模型只有一套轮毂几何，这里按官方 3 款轮毂做「轮毂面 + 中心盖」差异化。
   * 轮辋直径差（18 寸 / 19 寸）不做几何缩放——本模型的轮胎与轮毂面是同一套整体网格，
   * 缩放轮毂面会让轮辋与胎壁错位、离地间隙失真，因此只做质感差异并在文案里标注英寸数。
   */
  setWheelStyle(id) {
    const def = this.def;
    const v = (def.wheels?.variants || []).find((x) => x.id === id);
    if (!v || !this._wheelParts) return false;
    for (const p of this._wheelParts) {
      const spec = p.role === 'rim' ? v.rim : v.cap;
      if (!spec) continue;
      if (!p.mesh.userData.origMat) p.mesh.userData.origMat = p.mesh.material;
      const src = p.mesh.userData.origMat;
      const m = src.clone(); // 克隆后改色：保留原贴图，色相由 color 乘上去
      m.name = src.name;
      m.color.setHex(spec.color);
      m.metalness = spec.metalness;
      m.roughness = spec.roughness;
      p.mesh.material = m;
    }
    if (this._wheelHatMat) {
      const cap = v.cap || {};
      this._wheelHatMat.color.setHex(cap.color ?? 0x2a2c30);
      this._wheelHatMat.metalness = cap.metalness ?? 0.9;
      this._wheelHatMat.roughness = cap.roughness ?? 0.5;
    }
    this.wheelStyle = id;
    return true;
  }

  // ───────────────────────── 锚点 ─────────────────────────
  _extractAnchors() {
    const def = this.def;
    const frame = this.group;
    const V = (a) => new THREE.Vector3(...a);
    // 1) 由 UV 区域反查三维位置
    for (const [key, spec] of Object.entries(def.uvAnchors || {})) {
      const node = collectNodes(frame, spec.node)[0];
      if (!node) continue;
      const meshes = [];
      node.traverse((o) => o.isMesh && meshes.push(o));
      let best = null;
      for (const m of meshes) {
        const r = facesInUVRect(m, spec.rect, frame);
        if (r && (!best || r.area > best.area)) best = r;
      }
      if (!best) {
        console.warn('[car] uv anchor not found:', key);
        continue;
      }
      const size = best.box.getSize(new THREE.Vector3());
      const rect = fitRect(best.points, spec.hint ? { x: spec.hint[0], y: spec.hint[1], z: spec.hint[2] } : best.normal);
      this.anchors[key] = { center: rect.center, normal: rect.normal, u: rect.u, v: rect.v, width: rect.width, height: rect.height, size, box: best.box.clone(), area: best.area };
    }
    // 2) 由连通域定位（屏幕、方向盘等独立部件）
    for (const [key, spec] of Object.entries(def.compAnchors || {})) {
      const node = collectNodes(frame, spec.node)[0];
      if (!node) continue;
      const meshes = [];
      node.traverse((o) => o.isMesh && meshes.push(o));
      for (const m of meshes) {
        const r = componentRect(m, frame, spec.pick, spec.hint || [-1, 0, 0]);
        if (r) {
          this.anchors[key] = { center: r.center, normal: r.normal, u: r.u, v: r.v, width: r.width, height: r.height, depth: r.depth, box: r.box };
          break;
        }
      }
      if (!this.anchors[key]) console.warn('[car] comp anchor not found:', key);
    }
    // 3) 显式坐标
    for (const [key, v] of Object.entries(def.anchors || {})) this.anchors[key] = { center: V(v) };
  }

  /** 没有显式座舱视角时，由方向盘位置推算主驾 / 副驾 / 后排的人眼位置。 */
  _deriveCabin() {
    const def = this.def;
    if (def.cabin) {
      this.info.cabin = def.cabin;
      return;
    }
    const w = this.anchors.steeringWheel?.center;
    if (!w) {
      this.info.cabin = null;
      return;
    }
    const ex = w.x - (def.cabinBack ?? 0.55);
    const ey = w.y + (def.cabinUp ?? 0.2);
    const side = Math.sign(w.z) || -1;
    this.info.cabin = {
      driver: { eye: [ex, ey, w.z], look: [w.x + 0.2, w.y - 0.02, w.z - side * 0.28] },
      passenger: { eye: [ex, ey, -w.z], look: [w.x + 0.2, w.y - 0.02, 0] },
      rear: { eye: [ex - 0.8, ey - 0.02, 0], look: [w.x, w.y - 0.05, 0] },
    };
  }

  /** 官方内饰模型的座舱补光（不投影，只照亮车内）。 */
  _buildCabinLights() {
    if (this.cabinLights || this.def.cabinLight === false) return;
    const c = this.info.cabin;
    if (!c) return;
    const lights = new THREE.Group();
    lights.name = 'cabinLights';
    const add = (x, y, z, intensity) => {
      const l = new THREE.PointLight(0xfff4e6, intensity, 3.6, 1.4);
      l.position.set(x, y, z);
      lights.add(l);
    };
    add(c.driver.eye[0] + 0.4, c.driver.eye[1] + 0.06, 0, 0.9);
    add(c.rear.eye[0] + 0.35, c.rear.eye[1] + 0.06, 0, 0.8);
    this.interior.add(lights);
    this.cabinLights = lights;
  }

  /** 自动求座椅坐垫 / 靠背的采样矩形（车体坐标系）：从上方找坐垫顶面，从前方找靠背正面。 */
  _autoSeatFrame(s, meshes) {
    this.group.updateMatrixWorld(true);
    const rc = new THREE.Raycaster();
    const first = (origin, dir) => {
      rc.set(origin, dir);
      return rc.intersectObjects(meshes, true).find((h) => isVisible(h.object)) || null;
    };
    const [cx, cz] = s.center;
    const len = s.len ?? 0.48;
    const wid = s.wid ?? 0.3;
    const backH = s.backH ?? 0.42;
    const down = new THREE.Vector3(0, -1, 0);
    const back = new THREE.Vector3(-1, 0, 0);
    const top = first(new THREE.Vector3(cx, s.fromY ?? 1.6, cz), down);
    const yc = top ? top.point.y : (s.y ?? 0.5);
    const cushion = { origin: [cx - len / 2, yc + 0.02, cz - wid / 2], du: [len, 0, 0], dv: [0, 0, wid] };
    const y0 = yc + 0.1;
    const y1 = y0 + backH;
    const x0 = first(new THREE.Vector3(cx + len / 2 + 0.3, y0, cz), back)?.point.x;
    const x1 = first(new THREE.Vector3(cx + len / 2 + 0.3, y1, cz), back)?.point.x;
    const xb = x0 ?? cx - len / 2;
    const xt = x1 ?? xb - 0.15;
    return { cushion, back: { origin: [xb, y0, cz - wid / 2], du: [xt - xb, backH, 0], dv: [0, 0, wid] }, yc };
  }

  // ───────────────────────── 屏幕 ─────────────────────────
  _buildScreens() {
    const def = this.def;
    for (const s of def.screens || []) {
      let mesh = null;
      if (s.kit !== undefined) {
        mesh = this.kit?.parts.screens[s.kit]?.display;
      } else if (s.anchor) {
        const a = this.anchors[s.anchor];
        if (!a) continue;
        mesh = new THREE.Mesh(new THREE.PlaneGeometry(s.w ?? a.width, s.h ?? a.height), new THREE.MeshBasicMaterial());
        mesh.quaternion.setFromRotationMatrix(new THREE.Matrix4().makeBasis(a.u, a.v, a.normal));
        mesh.position.copy(a.center).addScaledVector(a.normal, s.lift ?? 0.0015);
        this.interior.add(mesh);
      } else if (s.ray) {
        // 从人眼沿视线找落点（如仪表屏贴在仪表台表面、HUD 贴在前风挡内侧）
        // 起点默认取主驾人眼位置
        const eye = this.info.cabin?.driver?.eye;
        const from = s.ray.from ? new THREE.Vector3(...s.ray.from) : new THREE.Vector3(...(eye || [0, 1.1, -0.37]));
        const dir = new THREE.Vector3(...s.ray.to).sub(from).normalize();
        const targets = s.ray.against ? collectNodes(this.group, s.ray.against) : [this.interior, this.body];
        const rc = new THREE.Raycaster(from, dir, 0.05, 3);
        const hit = rc.intersectObjects(targets, true)[0];
        if (!hit) continue;
        const n = hit.face.normal.clone().transformDirection(hit.object.matrixWorld);
        if (n.dot(dir) > 0) n.negate();
        mesh = new THREE.Mesh(new THREE.PlaneGeometry(s.w, s.h), new THREE.MeshBasicMaterial());
        const u = new THREE.Vector3().crossVectors(new THREE.Vector3(0, 1, 0), n).normalize();
        const v = new THREE.Vector3().crossVectors(n, u).normalize();
        mesh.quaternion.setFromRotationMatrix(new THREE.Matrix4().makeBasis(u, v, n));
        mesh.position.copy(hit.point).addScaledVector(dir, -(s.lift ?? 0.012));
        this.interior.add(mesh);
      } else if (s.pos) {
        mesh = new THREE.Mesh(new THREE.PlaneGeometry(s.w, s.h), new THREE.MeshBasicMaterial());
        const n = new THREE.Vector3(...s.normal).normalize();
        const u = new THREE.Vector3().crossVectors(new THREE.Vector3(0, 1, 0), n).normalize();
        const v = new THREE.Vector3().crossVectors(n, u).normalize();
        mesh.quaternion.setFromRotationMatrix(new THREE.Matrix4().makeBasis(u, v, n));
        mesh.position.set(...s.pos);
        this.interior.add(mesh);
      }
      if (!mesh) continue;
      mesh.name = 'screen:' + s.id;
      this.screens.attach(mesh, s.type, s);
    }
    this.screens.set({ name: def.name });
  }

  // ───────────────────────── 底盘 ─────────────────────────
  _buildChassis() {
    const def = this.def;
    if (!def.chassis) return;
    const ax = this.info.axle;
    this.chassis = new Chassis(this.group, {
      axleF: ax.front.x,
      axleR: ax.rear.x,
      trackF: def.track?.front ?? def.track,
      trackR: def.track?.rear ?? def.track,
      tireR: this.info.tireR,
      ...def.chassis,
    });
  }

  // ───────────────────────── 视图模式 ─────────────────────────
  /** 爆炸分解：车身壳体上移、内饰居中、底盘留在地面、车轮外移。 */
  setExplode(t) {
    this.state.explode = t;
    this.body.position.y = 1.75 * t;
    this.interior.position.y = 0.85 * t;
    for (const w of this.wheels) w.group.position.z = w.baseZ + w.side * 0.45 * t;
    this.chassis?.setVisible(t > 0.01 || this.state.xray > 0.01);
  }

  /** 透视：车漆半透明，露出内饰与底盘。 */
  setXray(t) {
    this.state.xray = t;
    for (const m of [...(this.mats.paints || []), this.mats.paintDouble]) {
      if (!m) continue;
      m.transparent = t > 0.01;
      m.opacity = 1 - 0.9 * t;
      m.depthWrite = t < 0.01;
      m.needsUpdate = true;
    }
    for (const g of this.mats.glass) g.opacity = (g.userData.baseOpacity ?? 0.42) * (1 - 0.6 * t);
    this.chassis?.setVisible(t > 0.01 || this.state.explode > 0.01);
  }

  /**
   * 剖面材质：被剖开的部件，背面用它渲染，实体看起来是实心截面（带 45° 剖面线），空壳看起来有内壁。
   */
  _capMaterial() {
    if (this.capMat) return this.capMat;
    this.capMat = new THREE.ShaderMaterial({
      name: 'sectionCap',
      side: THREE.BackSide,
      clipping: true,
      toneMapped: false,
      uniforms: { uColor: { value: new THREE.Color(0x232b36) }, uLine: { value: new THREE.Color(0x6f8199) }, uScale: { value: 55 } },
      vertexShader: /* glsl */ `
        #include <common>
        #include <clipping_planes_pars_vertex>
        varying vec3 vW;
        void main() {
          vec4 wp = modelMatrix * vec4(position, 1.0);
          vW = wp.xyz;
          vec4 mvPosition = viewMatrix * wp;
          gl_Position = projectionMatrix * mvPosition;
          #include <clipping_planes_vertex>
        }`,
      fragmentShader: /* glsl */ `
        #include <common>
        #include <clipping_planes_pars_fragment>
        uniform vec3 uColor;
        uniform vec3 uLine;
        uniform float uScale;
        varying vec3 vW;
        void main() {
          #include <clipping_planes_fragment>
          float h = fract((vW.x + vW.y + vW.z) * uScale);
          float line = smoothstep(0.40, 0.46, h) * (1.0 - smoothstep(0.54, 0.60, h));
          gl_FragColor = vec4(mix(uColor, uLine, line * 0.75), 1.0);
          #include <colorspace_fragment>
        }`,
    });
    return this.capMat;
  }

  /** 给单面不透明的部件挂上"背面剖面"网格（只在剖切时显示）。 */
  _buildCaps() {
    const mat = this._capMaterial();
    const list = [];
    this.group.traverse((o) => {
      if (!o.isMesh || o.isInstancedMesh) return;
      if (/_refl$|_liner$|_cap$/.test(o.name)) return;
      const m = o.material;
      if (Array.isArray(m) || m.transparent || m.side !== THREE.FrontSide) return;
      if (o.children.some((c) => c.name === o.name + '_liner')) return;
      list.push(o);
    });
    this.caps = [];
    for (const o of list) {
      const cap = new THREE.Mesh(o.geometry, mat);
      cap.name = o.name + '_cap';
      cap.visible = false;
      cap.castShadow = false;
      cap.receiveShadow = false;
      o.add(cap);
      this.caps.push(cap);
    }
  }

  /**
   * 剖切：c 为 null 时关闭；axis 决定方向：
   * 'x' 横向（保留 x ≤ c 的后段）、'z' 纵向（保留 z ≥ c 的右侧）、'y' 水平（保留 y ≤ c 的下部）。
   */
  setCut(c, axis = 'x') {
    const on = c !== null && c !== undefined;
    const changed = on !== !!this._cutOn;
    this._cutOn = on;
    this.state.cut = c;
    if (on) {
      this.state.cutAxis = axis;
      const n = this._cutPlane.normal;
      if (axis === 'z') n.set(0, 0, 1);
      else if (axis === 'y') n.set(0, -1, 0);
      else n.set(-1, 0, 0);
      this._cutPlane.constant = axis === 'z' ? -c : c;
    }
    const planes = on ? [this._cutPlane] : null;
    const seen = new Set();
    this.group.traverse((o) => {
      if (!o.isMesh) return;
      const mats = Array.isArray(o.material) ? o.material : [o.material];
      for (const m of mats) {
        if (seen.has(m)) continue;
        seen.add(m);
        m.clippingPlanes = planes;
        if (changed) m.needsUpdate = true; // 平面数量变了才需要重新编译
      }
    });
    if (!this.caps) this._buildCaps();
    for (const cap of this.caps) cap.visible = on;
    this.capMat.clippingPlanes = planes;
    if (changed) this.capMat.needsUpdate = true;
  }

  // ───────────────────────── 健康传感器 ─────────────────────────
  enableSensors(on) {
    const h = this.def.health;
    if (on && !this.sensors && h) {
      const V = (p) => new THREE.Vector3(...p);
      const wa = h.wheelAnchor ? this.anchors[h.wheelAnchor] : null;
      const wheel = wa ? { center: wa.center, normal: wa.normal, u: wa.u, v: wa.v, radius: h.wheelRadius ?? wa.width / 2 } : h.wheel ? { center: V(h.wheel.center), normal: V(h.wheel.normal), u: V(h.wheel.u), v: V(h.wheel.v), radius: h.wheel.radius } : null;
      const seats = (h.seats || []).map((s) => {
        const kitSeat = s.kit !== undefined ? this.kit?.parts.seats[s.kit] : null;
        const meshes = kitSeat ? [kitSeat.group] : collectNodes(this.interior, s.meshes);
        let cushion = s.cushion;
        let back = s.back;
        if (s.auto && !kitSeat) ({ cushion, back } = this._autoSeatFrame(s, meshes));
        return {
          meshes,
          frame: {
            group: kitSeat ? kitSeat.cushion : this.interior,
            backGroup: kitSeat ? kitSeat.backrest : this.interior,
            origin: V(s.origin || [0, 0, 0]),
            cushion,
            back,
          },
        };
      });
      this.sensors = new SensorSuite(this.interior, {
        dms: h.dms && V(h.dms),
        driverHead: V(h.driverHead),
        chest: h.chest && V(h.chest),
        mirror: h.mirror && V(h.mirror),
        wheel,
        seats,
        mics: h.mics,
        seatRearX: h.seatRearX,
      });
    }
    this.sensors?.setVisible(on);
  }

  // ───────────────────────── 交互 ─────────────────────────
  /** 射线拾取：返回命中的可动部件 id（doorFL / hood / trunk…），没有则返回 null。 */
  pick(raycaster) {
    return this.pickDetail(raycaster)?.id ?? null;
  }

  /** 同 pick，但带上命中距离（用来判断车门和中控屏谁在前）。 */
  pickDetail(raycaster) {
    const hits = raycaster.intersectObject(this.body, true);
    for (const hit of hits) {
      if (!isVisible(hit.object)) continue;
      let p = hit.object;
      while (p && p !== this.body) {
        if (p.name && p.name.startsWith('hinge:')) return { id: p.name.slice(6), distance: hit.distance };
        p = p.parent;
      }
      return null; // 先命中的是车身等固定件
    }
    return null;
  }

  /** 座舱空气净化气流（概念演示）。 */
  enableAirflow(on) {
    const a = this.def.air;
    if (on && !this.airflow && a) this.airflow = new AirFlow(this.interior, a);
    this.airflow?.setVisible(on);
  }

  update(dt, t = performance.now() / 1000) {
    for (const h of Object.values(this.hinges)) {
      if (h.t === h.target) continue;
      const k = 1 - Math.exp(-dt * 6.5);
      h.t += (h.target - h.t) * k;
      if (Math.abs(h.target - h.t) < 0.0015) h.t = h.target;
      this._applyHinge(h);
    }
    this.screens.update(dt);
    this.sensors?.update(t);
    this.airflow?.update(t);
  }

  /** 调试：只显示名字匹配任一正则的网格（连同铰链组里的也算）。 */
  showOnly(res) {
    const list = [].concat(res).map((r) => (typeof r === 'string' ? new RegExp(r) : r));
    this.group.traverse((o) => {
      if (!o.isMesh) return;
      let p = o;
      let hit = false;
      while (p && p !== this.group) {
        if (list.some((re) => re.test(p.name || ''))) hit = true;
        p = p.parent;
      }
      o.visible = hit;
    });
  }

  /** 调试：按名字正则显隐节点。 */
  setVisible(re, on) {
    for (const n of collectNodes(this.holder, re)) n.visible = on;
  }

  /** 调试：列出全部命名节点（车体坐标系包围盒）。 */
  dumpNodes() {
    const out = [];
    this.group.updateMatrixWorld(true);
    this.group.traverse((o) => {
      if (!o.isMesh) return;
      const b = boxIn(o, this.group);
      out.push({
        name: o.name,
        parent: o.parent?.name,
        mat: (Array.isArray(o.material) ? o.material : [o.material]).map((m) => m.name).join('+'),
        min: b.min.toArray().map((v) => +v.toFixed(3)),
        max: b.max.toArray().map((v) => +v.toFixed(3)),
        visible: o.visible,
      });
    });
    return out;
  }

  /**
   * 标定（一次性）：从车身侧面按不同高度扫描"外板缺口"（轮拱开口），
   * 由各高度处开口的中心与宽度拟合出轮心与轮拱半径。用于没有卡钳节点的车型。
   * 返回当前坐标系下的结果；把 lift 临时归零即可得到原始坐标。
   */
  calibrateAxles() {
    const meshes = [];
    this.group.traverse((o) => {
      if (!o.isMesh || !o.visible || o.name.endsWith('_refl')) return;
      const mats = Array.isArray(o.material) ? o.material : [o.material];
      if (mats.includes(this.mats.paint) || mats.includes(this.mats.paintDouble) || mats.some((x) => this.def.materials.paint.test(x.name))) meshes.push(o);
    });
    const rc = new THREE.Raycaster();
    const dir = new THREE.Vector3(0, 0, 1);
    const n = new THREE.Vector3();
    const nm = new THREE.Matrix3();
    const zs = [];
    const m = new THREE.Matrix4();
    this.group.traverse((o) => {
      if (!meshes.includes(o)) return;
      const pos = o.geometry.attributes.position;
      m.copy(new THREE.Matrix4().copy(this.group.matrixWorld).invert().multiply(o.matrixWorld));
      for (let i = 0; i < pos.count; i += 7) zs.push(Math.abs(_v.fromBufferAttribute(pos, i).applyMatrix4(m).z));
    });
    zs.sort((a, b) => a - b);
    const halfW = zs[Math.floor(zs.length * 0.9)] || 0.95;
    const zSkin = -halfW * 0.9;
    const scan = (x0, x1, y) => {
      let open0 = null;
      let open1 = null;
      for (let x = x0; x <= x1; x += 0.005) {
        rc.set(new THREE.Vector3(x, y, -halfW - 1), dir);
        let isBody = false;
        for (const h of rc.intersectObjects(meshes, false)) {
          if (h.point.z > zSkin) continue;
          nm.getNormalMatrix(h.object.matrixWorld);
          n.copy(h.face.normal).applyMatrix3(nm).normalize();
          if (n.z < -0.3) {
            isBody = true;
            break;
          }
        }
        if (!isBody) {
          if (open0 === null) open0 = x;
          open1 = x;
        } else if (open0 !== null && x - open1 > 0.05) break;
      }
      return open0 === null || open1 - open0 < 0.2 ? null : { c: (open0 + open1) / 2, w: open1 - open0, y };
    };
    const box = boxIn(meshes, this.group);
    const mid = (box.min.x + box.max.x) / 2;
    const solve = (x0, x1) => {
      const rows = [];
      for (let y = 0.36; y <= 0.66; y += 0.05) {
        const r = scan(x0, x1, y);
        if (r) rows.push(r);
      }
      if (rows.length < 3) return null;
      const lo = rows[0];
      const hi = rows.at(-1);
      const a = (lo.w / 2) ** 2;
      const b = (hi.w / 2) ** 2;
      const cy = (hi.y ** 2 - lo.y ** 2 - (a - b)) / (2 * (hi.y - lo.y));
      const R = Math.sqrt(a + (lo.y - cy) ** 2);
      const cx = rows.reduce((s, r) => s + r.c, 0) / rows.length;
      return { cx: +cx.toFixed(4), cy: +cy.toFixed(4), r: +R.toFixed(4), samples: rows.length };
    };
    return { halfW: +halfW.toFixed(3), front: solve(mid + 0.3, box.max.x - 0.3), rear: solve(box.min.x + 0.3, mid - 0.3) };
  }

  dispose() {
    this.screens.detachAll();
    this.sensors?.dispose();
    this.airflow?.dispose();
    this.chassis?.dispose();
    this.group.traverse((o) => {
      if (o.isMesh && o.geometry) o.geometry.dispose();
    });
    const seen = new Set();
    this.group.traverse((o) => {
      if (!o.isMesh) return;
      for (const m of Array.isArray(o.material) ? o.material : [o.material]) {
        if (seen.has(m)) continue;
        seen.add(m);
        for (const k of ['map', 'normalMap', 'roughnessMap', 'metalnessMap', 'aoMap', 'emissiveMap']) m[k]?.dispose?.();
        m.dispose();
      }
    });
    for (const d of this._disposables) d.dispose?.();
    this.capMat?.dispose();
    this.group.removeFromParent();
  }
}
