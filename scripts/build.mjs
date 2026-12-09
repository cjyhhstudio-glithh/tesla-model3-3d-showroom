// 生产构建：把 src/ 打成单个 JS，输出到 dist/，可直接丢到任意静态托管上。
// 用法：node scripts/build.mjs        （或 npm run build）
// 预览：node scripts/serve.mjs 5174 dist
import { build } from 'esbuild';
import { cp, mkdir, readdir, readFile, rm, stat, writeFile } from 'node:fs/promises';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';

const root = join(dirname(fileURLToPath(import.meta.url)), '..');
const dist = join(root, 'dist');

await rm(dist, { recursive: true, force: true });
await mkdir(dist, { recursive: true });

// 1) 打包 JS：three 与 addons 从 node_modules 解析并内联，运行时不再需要 vendor/three/build
const result = await build({
  entryPoints: [join(root, 'src/main.js')],
  bundle: true,
  format: 'esm',
  minify: true,
  target: 'es2022',
  outfile: join(dist, 'app.js'),
  legalComments: 'none',
  metafile: true,
  logLevel: 'warning',
});
const out = Object.entries(result.metafile.outputs)[0][1];
console.log(`app.js  ${(out.bytes / 1024).toFixed(0)} KB（未压缩）`);

// 2) 页面：去掉 importmap，指向打包后的脚本与样式
let html = await readFile(join(root, 'index.html'), 'utf8');
html = html.replace(/<script type="importmap">[\s\S]*?<\/script>\s*/, '');
html = html.replace('./src/styles.css', './styles.css');
html = html.replace('<script type="module" src="./src/main.js"></script>', '<script type="module" src="./app.js"></script>');
if (html.includes('importmap') || html.includes('src/main.js')) throw new Error('index.html 改写失败');
await writeFile(join(dist, 'index.html'), html);
await cp(join(root, 'src/styles.css'), join(dist, 'styles.css'));
await writeFile(join(dist, '.nojekyll'), ''); // GitHub Pages：关掉 Jekyll 处理

// 3) Draco 解码器（GLB 里压缩过的网格要用）
await cp(join(root, 'vendor/three/draco'), join(dist, 'vendor/three/draco'), { recursive: true });

// 4) 模型：只拷贝实际用到的（*_event* 是评估过但没用的官方活动版模型）
const models = join(root, 'assets/models');
const dirSize = async (dir) => {
  let sum = 0;
  for (const name of await readdir(dir)) {
    const p = join(dir, name);
    const st = await stat(p);
    sum += st.isDirectory() ? await dirSize(p) : st.size;
  }
  return sum;
};
for (const name of await readdir(models)) {
  if (/_event/.test(name)) continue;
  const src = join(models, name);
  if (!(await stat(src)).isDirectory()) continue;
  await cp(src, join(dist, 'assets/models', name), { recursive: true });
  // source/ 放的是原始下载件（CC BY 4.0 原件，仅用于追溯与再加工），
  // 站点不加载它，剔掉能省一半体积。
  const srcDir = join(src, 'source');
  if (await stat(srcDir).catch(() => null)) await rm(join(dist, 'assets/models', name, 'source'), { recursive: true, force: true });
}
await mkdir(join(dist, 'assets/models'), { recursive: true });
// 5) 官方素材：色板图标（左侧「官方配置」页签用）与官网同款 HDR 环境光
//    本工程没有可再分发的特斯拉官方图标与环境贴图，缺了这两样时
//    配置页签会退回纯色色块、环境光会退回程序化摄影棚。
for (const name of ['official', 'hdr']) {
  const src = join(root, 'assets', name);
  if (!(await stat(src).catch(() => null))) continue;
  await cp(src, join(dist, 'assets', name), { recursive: true });
}

console.log(`dist/  →  ${dist}`);
console.log(`模型 ${(await dirSize(join(dist, 'assets/models')) / 1048576).toFixed(1)} MB`);
