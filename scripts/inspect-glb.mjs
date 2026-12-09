// 解剖 GLB：只解析 JSON 块（不执行任何外部代码），打印节点树 / 网格 / 材质 / 贴图概况。
// 用法：node scripts/inspect-glb.mjs <文件.glb> [--brief]
import { readFileSync } from 'node:fs';

const file = process.argv[2];
const brief = process.argv.includes('--brief');
if (!file) {
  console.error('usage: node scripts/inspect-glb.mjs <file.glb> [--brief]');
  process.exit(1);
}
const buf = readFileSync(file);
if (buf.readUInt32LE(0) !== 0x46546c67) throw new Error('not a GLB');
const jsonLen = buf.readUInt32LE(12);
const json = JSON.parse(buf.subarray(20, 20 + jsonLen).toString('utf8'));

const fmt = (n) => (Math.round(n * 1000) / 1000).toString();
const v3 = (a) => (a ? a.map(fmt).join(',') : '-');
const mat4 = (a) => (a ? a.map(fmt).join(',') : '-');

console.log(`== ${file}`);
console.log(`generator: ${json.asset?.generator} | extensionsUsed: ${(json.extensionsUsed || []).join(', ') || '-'} | required: ${(json.extensionsRequired || []).join(', ') || '-'}`);
console.log(`scenes: ${(json.scenes || []).length} | nodes: ${(json.nodes || []).length} | meshes: ${(json.meshes || []).length} | materials: ${(json.materials || []).length} | textures: ${(json.textures || []).length} | images: ${(json.images || []).length} | animations: ${(json.animations || []).length} | skins: ${(json.skins || []).length}`);

let totalTris = 0;
for (const m of json.meshes || []) {
  for (const p of m.primitives) {
    const cnt = p.indices !== undefined ? json.accessors[p.indices].count / 3 : json.accessors[p.attributes.POSITION].count / 3;
    totalTris += cnt;
  }
}
console.log(`total triangles: ${Math.round(totalTris)}`);

if (json.materials) {
  console.log('\n-- materials');
  for (const [i, m] of json.materials.entries()) {
    const pbr = m.pbrMetallicRoughness || {};
    const tex = [];
    if (pbr.baseColorTexture) tex.push('base');
    if (pbr.metallicRoughnessTexture) tex.push('mr');
    if (m.normalTexture) tex.push('normal');
    if (m.occlusionTexture) tex.push('ao');
    if (m.emissiveTexture) tex.push('emissive');
    if (m.extensions?.KHR_materials_transmission) tex.push('transmission');
    if (m.extensions?.KHR_materials_clearcoat) tex.push('clearcoat');
    if (m.extensions?.KHR_materials_specular) tex.push('specular');
    if (m.extensions?.KHR_materials_ior) tex.push('ior');
    if (m.extensions?.KHR_materials_volume) tex.push('volume');
    if (m.extensions?.KHR_materials_sheen) tex.push('sheen');
    console.log(
      `  [${i}] ${m.name} | base=${pbr.baseColorFactor ? v3(pbr.baseColorFactor) : '-'} m=${fmt(pbr.metallicFactor ?? 1)} r=${fmt(pbr.roughnessFactor ?? 1)} ` +
        `alpha=${m.alphaMode || 'OPAQUE'}${m.alphaCutoff !== undefined ? '(' + m.alphaCutoff + ')' : ''} ds=${!!m.doubleSided} emissive=${m.emissiveFactor ? v3(m.emissiveFactor) : '-'} ext=${tex.join('+') || '-'}`,
    );
  }
}

if (json.images) {
  console.log('\n-- images');
  for (const [i, im] of json.images.entries()) {
    const bv = im.bufferView !== undefined ? json.bufferViews[im.bufferView] : null;
    console.log(`  [${i}] ${im.name || ''} ${im.mimeType || im.uri || ''} ${bv ? Math.round(bv.byteLength / 1024) + 'KB' : ''}`);
  }
}

console.log('\n-- node tree');
const meshes = json.meshes || [];
const acc = json.accessors || [];
function primInfo(p) {
  const pos = acc[p.attributes.POSITION];
  const tris = p.indices !== undefined ? acc[p.indices].count / 3 : pos.count / 3;
  const mat = p.material !== undefined ? json.materials[p.material].name : '-';
  const attrs = Object.keys(p.attributes).join('/');
  return `mat=${mat} tris=${Math.round(tris)} verts=${pos.count} min=[${v3(pos.min)}] max=[${v3(pos.max)}] ${attrs}${p.extensions ? ' ext=' + Object.keys(p.extensions).join(',') : ''}`;
}
function walk(idx, depth) {
  const n = json.nodes[idx];
  const pad = '  '.repeat(depth);
  let line = `${pad}- ${n.name || '(unnamed)'}`;
  if (n.mesh !== undefined) {
    const m = meshes[n.mesh];
    line += `  <mesh ${m.name || ''} ×${m.primitives.length} prims>`;
    if (!brief) for (const p of m.primitives) line += `\n${pad}    · ${primInfo(p)}`;
  }
  if (n.translation) line += `  T=[${v3(n.translation)}]`;
  if (n.rotation) line += `  R=[${v3(n.rotation)}]`;
  if (n.scale) line += `  S=[${v3(n.scale)}]`;
  if (n.matrix) line += `  M=[${mat4(n.matrix)}]`;
  if (n.skin !== undefined) line += `  skin=${n.skin}`;
  if (n.extras) line += `  extras=${JSON.stringify(n.extras)}`;
  console.log(line);
  for (const c of n.children || []) walk(c, depth + 1);
}
for (const s of json.scenes || []) {
  console.log(`scene ${s.name || ''}`);
  for (const r of s.nodes) walk(r, 1);
}

if (json.animations?.length) {
  console.log('\n-- animations');
  for (const a of json.animations) {
    const targets = new Set();
    for (const c of a.channels) targets.add(`${json.nodes[c.target.node]?.name}.${c.target.path}`);
    console.log(`  ${a.name}: ${a.channels.length} channels → ${[...targets].slice(0, 12).join(', ')}${targets.size > 12 ? ' …' : ''}`);
  }
}
