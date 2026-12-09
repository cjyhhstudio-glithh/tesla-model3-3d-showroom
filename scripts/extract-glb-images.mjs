// 从 GLB 里抽出贴图到目录（只读二进制块，不执行外部代码）。
// 用法：node scripts/extract-glb-images.mjs <文件.glb> <输出目录>
import { readFileSync, mkdirSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';

const [, , file, outDir] = process.argv;
if (!file || !outDir) {
  console.error('usage: node scripts/extract-glb-images.mjs <file.glb> <outDir>');
  process.exit(1);
}
const buf = readFileSync(file);
const jsonLen = buf.readUInt32LE(12);
const json = JSON.parse(buf.subarray(20, 20 + jsonLen).toString('utf8'));
const binStart = 20 + jsonLen + 8;
mkdirSync(outDir, { recursive: true });

const texToImages = new Map();
(json.textures || []).forEach((t, i) => {
  const src = t.source !== undefined ? t.source : t.extensions?.KHR_texture_basisu?.source;
  if (src !== undefined) texToImages.set(src, i);
});
const usedBy = new Map();
(json.materials || []).forEach((m) => {
  const pbr = m.pbrMetallicRoughness || {};
  const slots = { base: pbr.baseColorTexture, mr: pbr.metallicRoughnessTexture, normal: m.normalTexture, ao: m.occlusionTexture, emissive: m.emissiveTexture };
  for (const [slot, t] of Object.entries(slots)) {
    if (!t) continue;
    const img = json.textures[t.index].source;
    if (!usedBy.has(img)) usedBy.set(img, []);
    usedBy.get(img).push(`${m.name}:${slot}`);
  }
});

(json.images || []).forEach((im, i) => {
  if (im.bufferView === undefined) return;
  const bv = json.bufferViews[im.bufferView];
  const data = buf.subarray(binStart + (bv.byteOffset || 0), binStart + (bv.byteOffset || 0) + bv.byteLength);
  const ext = im.mimeType === 'image/jpeg' ? 'jpg' : im.mimeType === 'image/png' ? 'png' : 'bin';
  const name = `${String(i).padStart(2, '0')}_${(im.name || 'image').replace(/[^\w.-]+/g, '_')}.${ext}`;
  writeFileSync(join(outDir, name), data);
  console.log(`${name}  ${Math.round(data.length / 1024)}KB  ← ${(usedBy.get(i) || []).join(', ')}`);
});
