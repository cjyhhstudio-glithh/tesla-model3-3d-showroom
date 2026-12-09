#!/usr/bin/env node
/**
 * 特斯拉 Model 3 · 3D 模型加工脚本（可复现）
 *
 *   npm run prep:tesla
 *
 * 输入（只读原件）：assets/models/tesla/source/tesla-model-3-ameer.glb
 * 输出：              assets/models/tesla/model3_body.glb
 *
 * 处理五步：
 *   1) GLB 头自检：magic / version / 声明长度必须与实际字节数一致，否则中止
 *   2) 删除 Tesla 标识：引擎盖 / 尾门 / 方向盘中心 / 四个轮毂盖（都是独立网格，整体删除）
 *   3) 拆分车轮：按三角形质心的世界 X 符号拆成左右两半，重组为
 *      Wheel_FL / Wheel_FR / Wheel_RL / Wheel_RR 四个独立节点，
 *      顶点烘焙进「Tesla Model 3」节点的局部空间；同时删除 wheel_rf_dummy 组
 *   4) 贴图降采样：最大边 ≤ 1024
 *   5) Draco 几何压缩：quantizePosition = 14
 *
 * 版权：模型来自 Sketchfab《Tesla 2018 Model 3》（作者 Ameer Studio，CC BY 4.0），
 * 署名信息内嵌在 asset.extras 里，加工过程原样保留。
 */
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { Accessor, NodeIO } from '@gltf-transform/core';
import { KHRDracoMeshCompression } from '@gltf-transform/extensions';
import { draco, prune } from '@gltf-transform/functions';
import { createDecoderModule, createEncoderModule } from 'draco3dgltf';
import sharp from 'sharp';
import { Matrix3, Matrix4, Vector3 } from 'three';

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const SRC = path.join(ROOT, 'assets/models/tesla/source/tesla-model-3-ameer.glb');
const OUT = path.join(ROOT, 'assets/models/tesla/model3_body.glb');
const ROOT_NODE = 'Tesla Model 3';
const MAX_TEXTURE_SIZE = 1024;
const QUANTIZE_POSITION = 14;

/**
 * Tesla 标识清单：每一条都是独立网格（整块删除，不在漆面上开洞）。
 * 路径以「Tesla Model 3」节点为根，/ 分隔。
 *   - 引擎盖 / 尾门 / 方向盘中心：独立节点，各自一块徽标
 *   - 轮毂盖：wheels / wheels.001 两个整轴网格里各含左右两个 T 形徽标
 */
const BADGES = [
  { path: 'chassis_dummy/bonnet_dummy/bonnet_ok/chrome_bonnet_ok', label: '引擎盖前部中央的 T' },
  { path: 'chassis_dummy/boot_dummy/black_boot/chrome.001', label: '尾门上的 T' },
  { path: 'steering_dummy/movsteer_1.0/movsteer_1.0_movsteer_1.0.1_0', label: '方向盘中心的 T' },
  { path: 'wheel_rf_dummy/wheels/wheels_movsteer_1.0.1_0', label: '前轴两个轮毂盖的 T' },
  { path: 'wheel_rf_dummy/wheels.001/wheels.001_movsteer_1.0.1_0', label: '后轴两个轮毂盖的 T' },
];

const r3 = (v) => Math.round(v * 1000) / 1000;
const fmtV = (a) => '[' + Array.from(a).map(r3).join(', ') + ']';

// ───────────────────────────────── 基础工具 ─────────────────────────────────

/** GLB 头自检：magic / version / 声明长度必须与实际字节数一致。 */
function checkGlbHeader(file) {
  const buf = fs.readFileSync(file);
  if (buf.length < 12) throw new Error(`${file}：文件过短（${buf.length} 字节），不是 GLB`);
  const magic = buf.readUInt32LE(0);
  const version = buf.readUInt32LE(4);
  const declared = buf.readUInt32LE(8);
  if (magic !== 0x46546c67) throw new Error(`${file}：magic 不是 "glTF"（0x${magic.toString(16)}）`);
  if (version !== 2) throw new Error(`${file}：GLB 版本 ${version}（期望 2）`);
  if (declared !== buf.length) {
    throw new Error(
      `${file}：GLB 头声明长度 ${declared} ≠ 实际字节数 ${buf.length}（文件被截断），已中止加工`,
    );
  }
  const jsonLen = buf.readUInt32LE(12);
  if (20 + jsonLen > buf.length) throw new Error(`${file}：JSON 块长度 ${jsonLen} 越界，已中止加工`);
  return { bytes: buf.length, declared, jsonLen };
}

/** 按相对路径找节点（路径以 ROOT_NODE 为根）。 */
function findByPath(root, relPath) {
  let node = root.listNodes().find((n) => n.getName() === ROOT_NODE);
  if (!node) throw new Error(`找不到根节点「${ROOT_NODE}」`);
  const trail = [ROOT_NODE];
  for (const seg of relPath.split('/')) {
    const child = node.listChildren().find((c) => c.getName() === seg);
    if (!child) throw new Error(`路径不存在：${trail.join('/')}/${seg}`);
    node = child;
    trail.push(seg);
  }
  return node;
}

/** 节点子树里的三角形数。 */
function trianglesOf(node) {
  let tris = 0;
  const mesh = node.getMesh();
  if (mesh) {
    for (const prim of mesh.listPrimitives()) {
      const idx = prim.getIndices();
      tris += (idx ? idx.getCount() : prim.getAttribute('POSITION').getCount()) / 3;
    }
  }
  for (const child of node.listChildren()) tris += trianglesOf(child);
  return tris;
}

/** 文档统计。 */
function stats(root) {
  let tris = 0;
  for (const mesh of root.listMeshes()) {
    for (const prim of mesh.listPrimitives()) {
      const idx = prim.getIndices();
      tris += (idx ? idx.getCount() : prim.getAttribute('POSITION').getCount()) / 3;
    }
  }
  return {
    nodes: root.listNodes().length,
    meshes: root.listMeshes().length,
    materials: root.listMaterials().length,
    textures: root.listTextures().length,
    tris: Math.round(tris),
  };
}

/** 世界坐标包围盒（真顶点，不是 accessor 的 min/max）。 */
function boundsOf(node) {
  const min = [Infinity, Infinity, Infinity];
  const max = [-Infinity, -Infinity, -Infinity];
  const eat = (p) => {
    for (let k = 0; k < 3; k++) {
      if (p[k] < min[k]) min[k] = p[k];
      if (p[k] > max[k]) max[k] = p[k];
    }
  };
  const visit = (n) => {
    const mesh = n.getMesh();
    if (mesh) {
      const W = n.getWorldMatrix();
      for (const prim of mesh.listPrimitives()) {
        const pos = prim.getAttribute('POSITION');
        const arr = pos.getArray();
        if (!arr) continue;
        for (let i = 0; i < pos.getCount(); i++) {
          const x = arr[i * 3];
          const y = arr[i * 3 + 1];
          const z = arr[i * 3 + 2];
          eat([
            W[0] * x + W[4] * y + W[8] * z + W[12],
            W[1] * x + W[5] * y + W[9] * z + W[13],
            W[2] * x + W[6] * y + W[10] * z + W[14],
          ]);
        }
      }
    }
    for (const child of n.listChildren()) visit(child);
  };
  visit(node);
  if (!isFinite(min[0])) return null;
  const center = [0, 1, 2].map((k) => (min[k] + max[k]) / 2);
  return { min, max, center };
}

// ───────────────────────────────── 车轮拆分 ─────────────────────────────────

/**
 * 把一个 primitive 按三角形质心的世界 X 符号拆成左右两半。
 * 输出顶点在 relMatrix（世界 → 「Tesla Model 3」局部空间）下烘焙好，
 * 因此拆分出来的节点可以做成单位变换。
 */
function splitPrimitive(doc, buffer, prim, worldMatrix, relMatrix, name) {
  const pos = prim.getAttribute('POSITION');
  const nrm = prim.getAttribute('NORMAL');
  const uv = prim.getAttribute('TEXCOORD_0');
  const posArr = pos.getArray();
  const nrmArr = nrm ? nrm.getArray() : null;
  const uvArr = uv ? uv.getArray() : null;
  const idxAcc = prim.getIndices();
  const idxArr = idxAcc ? idxAcc.getArray() : null;
  const vcount = pos.getCount();
  const triCount = idxArr ? idxArr.length / 3 : vcount / 3;

  const sides = {
    right: { map: new Map(), pos: [], nrm: [], uv: [], idx: [] },
    left: { map: new Map(), pos: [], nrm: [], uv: [], idx: [] },
  };
  const normalMatrix = new Matrix3().getNormalMatrix(relMatrix);
  const v = new Vector3();

  for (let t = 0; t < triCount; t++) {
    const i0 = idxArr ? idxArr[t * 3] : t * 3;
    const i1 = idxArr ? idxArr[t * 3 + 1] : t * 3 + 1;
    const i2 = idxArr ? idxArr[t * 3 + 2] : t * 3 + 2;
    let wx = 0;
    for (const oi of [i0, i1, i2]) {
      v.set(posArr[oi * 3], posArr[oi * 3 + 1], posArr[oi * 3 + 2]).applyMatrix4(worldMatrix);
      wx += v.x;
    }
    const side = wx > 0 ? 'right' : 'left';
    const s = sides[side];
    for (const oi of [i0, i1, i2]) {
      let ni = s.map.get(oi);
      if (ni === undefined) {
        ni = s.pos.length / 3;
        s.map.set(oi, ni);
        const p = new Vector3(posArr[oi * 3], posArr[oi * 3 + 1], posArr[oi * 3 + 2]).applyMatrix4(relMatrix);
        s.pos.push(p.x, p.y, p.z);
        if (nrmArr) {
          const n = new Vector3(nrmArr[oi * 3], nrmArr[oi * 3 + 1], nrmArr[oi * 3 + 2])
            .applyMatrix3(normalMatrix)
            .normalize();
          s.nrm.push(n.x, n.y, n.z);
        }
        if (uvArr) s.uv.push(uvArr[oi * 2], uvArr[oi * 2 + 1]);
      }
      s.idx.push(ni);
    }
  }

  const out = { right: null, left: null };
  for (const key of ['right', 'left']) {
    const s = sides[key];
    if (!s.idx.length) continue;
    const p = doc.createPrimitive();
    p.setAttribute(
      'POSITION',
      doc
        .createAccessor(`${name}_POSITION`)
        .setType(Accessor.Type.VEC3)
        .setArray(new Float32Array(s.pos))
        .setBuffer(buffer),
    );
    if (s.nrm.length) {
      p.setAttribute(
        'NORMAL',
        doc
          .createAccessor(`${name}_NORMAL`)
          .setType(Accessor.Type.VEC3)
          .setArray(new Float32Array(s.nrm))
          .setBuffer(buffer),
      );
    }
    if (s.uv.length) {
      p.setAttribute(
        'TEXCOORD_0',
        doc
          .createAccessor(`${name}_TEXCOORD_0`)
          .setType(Accessor.Type.VEC2)
          .setArray(new Float32Array(s.uv))
          .setBuffer(buffer),
      );
    }
    const IdxArr = s.pos.length / 3 < 65536 ? new Uint16Array(s.idx) : new Uint32Array(s.idx);
    p.setIndices(
      doc
        .createAccessor(`${name}_INDICES`)
        .setType(Accessor.Type.SCALAR)
        .setArray(IdxArr)
        .setBuffer(buffer),
    );
    if (prim.getMaterial()) p.setMaterial(prim.getMaterial());
    out[key] = p;
  }
  return out;
}

// ─────────────────────────────────── 主流程 ───────────────────────────────────

async function main() {
  console.log('== 特斯拉 Model 3 模型加工 ==');

  // 1) 输入自检
  const head = checkGlbHeader(SRC);
  console.log(`[1/6] 输入自检通过：${path.relative(ROOT, SRC)}  ${head.bytes} 字节（GLB 头声明 ${head.declared}）`);

  const io = new NodeIO();
  io.registerExtensions([KHRDracoMeshCompression]);
  io.registerDependencies({
    'draco3d.encoder': await createEncoderModule(),
    'draco3d.decoder': await createDecoderModule(),
  });
  const doc = await io.read(SRC);
  const root = doc.getRoot();
  const before = stats(root);
  const beforeBounds = root.listNodes().find((n) => n.getName() === ROOT_NODE);
  const beforeBox = boundsOf(beforeBounds);
  console.log(
    `      载入：节点 ${before.nodes} / 网格 ${before.meshes} / 三角形 ${before.tris} / 材质 ${before.materials} / 贴图 ${before.textures}`,
  );
  console.log(`      原始世界包围盒 min ${fmtV(beforeBox.min)} max ${fmtV(beforeBox.max)}`);

  // 2) 删除 Tesla 标识
  let removed = 0;
  for (const badge of BADGES) {
    const node = findByPath(root, badge.path);
    const tris = trianglesOf(node);
    removed += tris;
    node.dispose();
    console.log(`[2/6] 删除徽标「${badge.label}」→ ${badge.path}（${tris} 三角形）`);
  }
  console.log(`      合计删除 ${removed} 三角形`);

  // 3) 拆分车轮
  const tesla = root.listNodes().find((n) => n.getName() === ROOT_NODE);
  const dummy = root.listNodes().find((n) => n.getName() === 'wheel_rf_dummy');
  if (!tesla || !dummy) throw new Error('缺少「Tesla Model 3」或「wheel_rf_dummy」节点');
  const teslaWorld = new Matrix4().fromArray(tesla.getWorldMatrix());
  // GLB 只允许 0–1 个 buffer：复用源件已有的 buffer（Draco 压缩数据也写进同一个 buffer）
  const buffer = root.listBuffers()[0] || doc.createBuffer();
  const wheelNodes = new Map(
    ['Wheel_FL', 'Wheel_FR', 'Wheel_RL', 'Wheel_RR'].map((name) => [name, doc.createNode(name)]),
  );
  for (const n of wheelNodes.values()) tesla.addChild(n);

  let splitTris = 0;
  for (const axle of dummy.listChildren()) {
    const axleZ = axle.getWorldTranslation()[2];
    const axleName = axleZ < 0 ? 'front' : 'rear';
    for (const meshNode of axle.listChildren()) {
      const mesh = meshNode.getMesh();
      if (!mesh) continue;
      const name = meshNode.getName();
      const world = new Matrix4().fromArray(meshNode.getWorldMatrix());
      const rel = teslaWorld.clone().invert().multiply(world);
      const halves = { right: [], left: [] };
      for (const prim of mesh.listPrimitives()) {
        const r = splitPrimitive(doc, buffer, prim, world, rel, name);
        if (r.right) halves.right.push(r.right);
        if (r.left) halves.left.push(r.left);
      }
      for (const side of ['right', 'left']) {
        if (!halves[side].length) continue;
        const newMesh = doc.createMesh(name);
        for (const p of halves[side]) newMesh.addPrimitive(p);
        const newNode = doc.createNode(name).setMesh(newMesh);
        // 顶点已烘焙进「Tesla Model 3」局部空间 → 节点变换取单位阵
        newNode.setTranslation([0, 0, 0]).setRotation([0, 0, 0, 1]).setScale([1, 1, 1]);
        const wheelName =
          axleName === 'front'
            ? side === 'right'
              ? 'Wheel_FR'
              : 'Wheel_FL'
            : side === 'right'
              ? 'Wheel_RR'
              : 'Wheel_RL';
        wheelNodes.get(wheelName).addChild(newNode);
        splitTris += trianglesOf(newNode);
      }
      meshNode.dispose();
    }
  }
  dummy.dispose();
  console.log(`[3/6] 车轮拆分完成：Wheel_FL / Wheel_FR / Wheel_RL / Wheel_RR（拆分后车轮三角形 ${splitTris}），已删除 wheel_rf_dummy 组`);

  // 4) 贴图降采样
  let texTotal = 0;
  let texResized = 0;
  let texMaxEdge = 0;
  for (const texture of root.listTextures()) {
    const image = texture.getImage();
    if (!image) continue;
    texTotal++;
    const meta = await sharp(image).metadata();
    const big = Math.max(meta.width || 0, meta.height || 0);
    texMaxEdge = Math.max(texMaxEdge, big);
    if (big > MAX_TEXTURE_SIZE) {
      const scale = MAX_TEXTURE_SIZE / big;
      const w = Math.max(1, Math.round((meta.width || 1) * scale));
      const h = Math.max(1, Math.round((meta.height || 1) * scale));
      const mime = texture.getMimeType();
      const out =
        mime === 'image/jpeg'
          ? await sharp(image).resize(w, h).jpeg().toBuffer()
          : await sharp(image).resize(w, h).png().toBuffer();
      texture.setImage(new Uint8Array(out));
      texture.setMimeType(mime === 'image/jpeg' ? 'image/jpeg' : 'image/png');
      texResized++;
    }
  }
  console.log(
    `[4/6] 贴图检查：${texTotal} 张，最大边 ${texMaxEdge}px，缩放 ${texResized} 张（上限 ${MAX_TEXTURE_SIZE}px）`,
  );

  // 5) 清理孤立资源（保留 extras 与实色贴图）
  await doc.transform(
    prune({ keepExtras: true, keepSolidTextures: true, keepAttributes: true, keepIndices: true }),
  );

  // 6) Draco 压缩
  const afterDracoBefore = stats(root);
  await doc.transform(draco({ quantizePosition: QUANTIZE_POSITION }));

  const after = stats(root);
  const afterBox = boundsOf(tesla);
  console.log(
    `[5/6] Draco 压缩完成（quantizePosition=${QUANTIZE_POSITION}）：节点 ${after.nodes} / 网格 ${after.meshes} / 三角形 ${after.tris}`,
  );
  console.log(`      整体世界包围盒 min ${fmtV(afterBox.min)} max ${fmtV(afterBox.max)}`);
  for (const [name, node] of wheelNodes) {
    const b = boundsOf(node);
    const meshes = node.listChildren().length;
    console.log(
      `      ${name}：${meshes} 个网格 / 中心 ${fmtV(b.center)} / min ${fmtV(b.min)} max ${fmtV(b.max)}`,
    );
  }

  // 写出
  const glb = await io.writeBinary(doc);
  fs.writeFileSync(OUT, Buffer.from(glb));
  const bytes = fs.statSync(OUT).size;
  const outHead = checkGlbHeader(OUT);
  console.log(`[6/6] 写出 ${path.relative(ROOT, OUT)}  ${bytes} 字节（GLB 头声明 ${outHead.declared}）`);
  console.log(
    `      源件 ${head.bytes} → 产物 ${bytes} 字节；三角形 ${before.tris} → ${after.tris}（删除徽标 ${removed}）`,
  );
  console.log(`      extensionsUsed: ${(root.listExtensionsUsed() || []).map((e) => e.extensionName).join(', ') || '-'}`);
}

main().catch((err) => {
  console.error('加工失败：' + (err && err.message ? err.message : err));
  if (err && err.stack) console.error(err.stack);
  process.exit(1);
});
