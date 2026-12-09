// 列出 GLB 里每个网格（节点）使用的材质：node scripts/mesh-materials.mjs <file.glb> [nameFilter]
// 只解析 GLB 的 JSON 块，不解码几何。
import fs from 'node:fs';

const file = process.argv[2];
const filter = process.argv[3] ? new RegExp(process.argv[3]) : null;
if (!file) {
  console.error('usage: node scripts/mesh-materials.mjs <file.glb> [nameFilter]');
  process.exit(1);
}
const buf = fs.readFileSync(file);
const jsonLen = buf.readUInt32LE(12);
const json = JSON.parse(buf.subarray(20, 20 + jsonLen).toString('utf8'));
const mats = json.materials || [];
const meshes = json.meshes || [];
const nodes = json.nodes || [];
const parent = new Array(nodes.length).fill(-1);
nodes.forEach((n, i) => (n.children || []).forEach((c) => (parent[c] = i)));
const pathOf = (i) => {
  const out = [];
  for (let k = i; k >= 0; k = parent[k]) out.unshift(nodes[k].name || `#${k}`);
  return out.join('/');
};
const rows = [];
nodes.forEach((n, i) => {
  if (n.mesh === undefined) return;
  const m = meshes[n.mesh];
  const names = (m.primitives || []).map((p) => (p.material !== undefined ? mats[p.material].name : '—'));
  const tris = (m.primitives || []).reduce((s, p) => s + (p.indices !== undefined ? json.accessors[p.indices].count / 3 : json.accessors[p.attributes.POSITION].count / 3), 0);
  const path = pathOf(i);
  if (filter && !filter.test(path) && !filter.test(names.join(' '))) return;
  rows.push({ path, tris, mats: names });
});
for (const r of rows) console.log(`${r.path.padEnd(60)} ${String(r.tris).padStart(7)}  ${r.mats.join(' | ')}`);
