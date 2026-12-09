// 把 three.js 的运行时文件从 node_modules 拷到 vendor/，让项目脱离 node_modules 也能跑。
// 用法：node scripts/vendor.mjs
import { cp, mkdir, rm } from 'node:fs/promises';
import { resolve } from 'node:path';
import { fileURLToPath } from 'node:url';

const ROOT = resolve(fileURLToPath(new URL('..', import.meta.url)));
const SRC = resolve(ROOT, 'node_modules/three');
const DST = resolve(ROOT, 'vendor/three');

const BUILD = ['three.module.js', 'three.core.js'];
const JSM = ['controls', 'postprocessing', 'shaders', 'objects', 'geometries', 'environments', 'lines', 'utils', 'math'];
const LOADERS = ['GLTFLoader.js', 'DRACOLoader.js', 'HDRLoader.js']; // 官方 GLB（轮毂为 Draco 压缩）与官方 HDR 环境光要用

await rm(DST, { recursive: true, force: true });
await mkdir(resolve(DST, 'build'), { recursive: true });
await mkdir(resolve(DST, 'examples/jsm/loaders'), { recursive: true });
for (const f of BUILD) await cp(resolve(SRC, 'build', f), resolve(DST, 'build', f));
for (const d of JSM) await cp(resolve(SRC, 'examples/jsm', d), resolve(DST, 'examples/jsm', d), { recursive: true });
for (const f of LOADERS) await cp(resolve(SRC, 'examples/jsm/loaders', f), resolve(DST, 'examples/jsm/loaders', f));
// Draco 解码器（运行时由 DRACOLoader 按 decoderPath 加载）
await cp(resolve(SRC, 'examples/jsm/libs/draco/gltf'), resolve(DST, 'draco'), { recursive: true });
await cp(resolve(SRC, 'LICENSE'), resolve(DST, 'LICENSE'));
console.log('vendor/three 已更新');
