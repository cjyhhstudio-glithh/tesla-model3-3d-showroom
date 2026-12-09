# 特斯拉 Model 3 · 3D 结构可视化

[![MIT](https://img.shields.io/badge/license-MIT-green.svg)](LICENSE)
[![model](https://img.shields.io/badge/3D_model-CC--BY--4.0-blue.svg)](ATTRIBUTION.md)
[![three](https://img.shields.io/badge/three.js-r187-black.svg)](https://threejs.org/)

> **「同代码换车型」**：本工程来自开源项目
> [小鹏 P7 · MONA M03 · 3D 车型可视化](https://github.com/cjyhhstudio-glithh/xpeng-p7-simulation)（MIT）。
> 渲染引擎、交互逻辑、座舱 UI、响应式适配**原样复用**，
> 只把「车型」这一层数据换成 Tesla Model 3：**换掉一个 GLB + 一份车型配置 + 一份规格数据，其余代码不动。**

把一台 Tesla Model 3 放进浏览器：四门 / 机盖 / 尾门可以逐个打开，车身可以透视、剖切、
分解到底盘；进到座舱里可以切换主驾、副驾、后排视角，中控屏上有可交互的实时 UI；
座舱传感器场与座舱空气净化气流可以叠加显示。

**概念演示**：传感器布置、健康数据、气流走向均为示意 / 模拟，不代表任何量产配置。

---

## 运行

```bash
node scripts/serve.mjs          # 或 npm start → http://127.0.0.1:5173/
node scripts/serve.mjs 8080     # 换端口
```

运行时**不需要安装依赖**（three.js 已随仓库放在 `vendor/three/`，服务器零依赖）。
ES Module 不能从 `file://` 加载，所以必须走 http。

生产构建：

```bash
npm install
npm run build                   # 输出 dist/（单文件 app.js + 3D 模型），可丢到任意静态托管
node scripts/serve.mjs 5174 dist
```

抓取**官方配置数据**（官网配置器内嵌词典 → 官方在售版本 / 车漆 / 内饰 / 轮毂 / 选装 / 每个版本的官方续航与加速）：

```bash
npm run fetch:official              # 抓取并生成 src/models/official.js
npm run fetch:official -- --check   # 只比对差异，不写文件
```

多视口回归验证（7 个视口、174 项断言，需要本机装有 Google Chrome）：

```bash
node scripts/serve.mjs 5207 &
node scripts/verify-responsive.mjs --base=http://127.0.0.1:5207/ --out=/tmp/m3-shots
```

---

## 车型：Model 3

| 项目 | 内容 |
|---|---|
| 车型 | Tesla Model 3（2018 款社区模型） |
| 3D 模型 | Sketchfab《Tesla 2018 Model 3》，作者 **Ameer Studio**，**CC BY 4.0** |
| 原始页面 | <https://sketchfab.com/3d-models/tesla-2018-model-3-5ef9b845aaf44203b6d04e2c677e444f> |
| 规格数据 | 特斯拉官网（2026-12 核对），逐条来源见 [`src/models/official-sources.md`](src/models/official-sources.md) |
| 环境光 | 程序化摄影棚（无可再分发的官方 HDR） |

### 3D 模型处理

原始 Sketchfab 导出件**不是**特斯拉官方资产，作者以 CC BY 4.0 授权，可自由使用与再分发。
为了让模型适配本工程，`scripts/prep-tesla-glb.mjs` 做了六件事（**可复现**，
源件 22,671,680 字节 → 产物 3,964,892 字节，三角形 684,315 → 665,979）：

1. **删除 Tesla「T」徽标**（商标红线）—— 原始模型里有五处特斯拉标识：
   引擎盖前部中央、尾门、方向盘中心、以及前后两个轮毂盖上各两个。
   它们都是独立网格，脚本整块删除（共 18,336 三角形），**漆面上不留洞**。
   删除后模型里不再出现任何特斯拉标识。
2. **拆分车轮** —— 原始模型把左右车轮合并成整轴网格，无法单独旋转。
   脚本按三角形质心的世界 X 符号拆成左右两半，重组为
   `Wheel_FL` / `Wheel_FR` / `Wheel_RL` / `Wheel_RR` 四个独立节点，
   顶点烘焙进 `Tesla Model 3` 节点的局部空间，车轮位置与原文件一致。
3. 删除原 `wheel_rf_dummy` 组。
4. 贴图降采样到最大边 1024（原始导出件本身已不超过该上限，本步是幂等的兜底）。
5. 清理孤立资源（保留 `asset.extras` 里的署名信息）。
6. Draco 几何压缩（quantizationBits 14）。

另外，`src/models/index.js` 里还有一层**运行时兜底**（`hide` 字段）：
即便有人直接加载未加工的原始导出件，引擎盖 / 尾门 / 方向盘上的徽标也不会出现。

```bash
npm run prep:tesla      # 需要先 npm install
```

改动明细与署名义务见 [`ATTRIBUTION.md`](ATTRIBUTION.md)。

---

## 怎么换一辆车

这是本工程最想留下的东西：**车型是数据，不是代码。**

| 要换什么 | 改哪儿 |
|---|---|
| 几何（车身 / 玻璃 / 灯组 / 车轮 / 内饰分别对应哪些网格） | `src/models/index.js` 的 `materials` / `wheels` / `hinges` |
| 车漆、内饰主题 | `src/models/index.js` 的 `colors` / `interiorThemes` |
| 规格参数、3D 热点 | `src/models/specs.js` 的 `SPECS` / `HOTSPOTS` |
| 官方在售版本、配色、选装 | `src/models/official.js` 的 `OFFICIAL` |
| 归一化（单位缩放 / 车头方向 / 包围盒） | `src/models/index.js` 的 `scale` / `frontHint` / `bboxNodes` / `axle` |

一辆车的完整定义就是一个配置对象。以本工程为例：

```js
model3: {
  body: 'assets/models/tesla/model3_body.glb',
  scale: 0.008924,                  // 源模型 1 单位 ≈ 0.008924 m
  bboxNodes: /^(body_primary_0|front_bumper_ok_primary_0|rear_bumper_ok_primary_0)$/,
  frontHint: /^front_bumper_ok_primary_0$/,   // 车头在 -Z
  axle: { front: { x: 1.559, y: -0.3317 }, rear: { x: -1.291, y: -0.3317 } },
  wheels: { embedded: { FL: /^Wheel_FL$/, FR: /^Wheel_FR$/, RL: /^Wheel_RL$/, RR: /^Wheel_RR$/ } },
  materials: { paint: /^primary(\.\d+)?$/, glass: /^glass(\.\d+)?$/, lights: { ... } },
  colors: [...], interiorThemes: {...},
  compAnchors: {...}, screens: [...], health: {...}, hinges: {...},
}
```

引擎侧只做了一件通用化改动：`car._normalize()` 支持 `scale` 字段，
让非米制模型也能被归一化成「+X 车头 / +Y 上 / +Z 右 / 米」的统一坐标系。
其余渲染、交互、UI 代码与上游工程**逐字节一致**。

---

## 功能

- **开合**：左前门 / 右前门 / 左后门 / 右后门 / 机盖 / 尾门（Model 3 的尾门与后风挡一体，
  尾灯装在尾门上，会随尾门一起开）
- **座舱视角**：主驾 / 副驾 / 后排，可环绕环视
- **中控屏**：中央横置触控屏（官方配置数据标注 16 英寸），屏内有可交互 UI
  （导航 / 音乐 / 设置等），音乐音轨由 WebAudio 程序合成，仓库不含任何音频文件
- **结构演示**：透视 / 剖切 / 爆炸分解到底盘，电池包位置与容量可视化
- **座舱健康**：传感器场（概念演示）与座舱空气净化气流叠加显示
- **配色**：外观车漆 + 内饰主题实时切换
- **热点**：车身热点标注，点击展开说明
- **自动导览 / 截图 / 全屏**，多视口响应式（手机 / 平板 / 笔电 / 展厅大屏）

---

## 目录结构

```
src/
  main.js            入口
  app.js             场景编排、交互状态机、自动导览
  core/              舞台（渲染器 / 相机 / 后处理）、资源加载、素材地址切换
  car/               车辆构建：归一化 → 材质接管 → 铰链 → 内饰件 → 轮毂 → 屏幕 → 传感器
  models/
    index.js         车型定义（几何映射 + 配色 + 锚点）  ← 换车改这里
    specs.js         规格参数与 3D 热点
    official.js      官方在售版本 / 配色 / 选装
  ui/                顶栏、左右面板、体验公告
scripts/
  serve.mjs          零依赖静态服务器
  build.mjs          生产构建（esbuild 打包 → dist/）
  inspect-glb.mjs    GLB 解剖（节点树 / 材质 / 贴图）
  prep-tesla-glb.mjs 模型加工：删徽标 + 拆车轮 + 贴图降采样 + Draco
  fetch-official-config.mjs 抓取官网配置器内嵌词典，生成 official.js
  shot.mjs         单张快速截图（无头 Chrome + 回传控制台报错）
  verify-responsive.mjs  多视口回归验证
vendor/three/        three.js r187（运行时零依赖）
assets/models/tesla/ 3D 模型（CC BY 4.0）
```

---

## 官方配置数据（唯一真正可调用的「官方组件库」）

**特斯拉官方没有任何可调用的 3D 车辆组件库**：`developer.tesla.com` 全站在登录墙后，
Fleet API 的协议范围限定为「与 Product Data 交互」，车型页与配置器页实测 **0 个 `<canvas>`、
0 个 .glb/.gltf/.usdz 引用** —— 官方配置器是切换预渲染图。

但**配置器页面里内嵌了一份机器可读的官方词典**（`const dataJson`），里面是真正的官方组件数据：

| 内容 | 规模 |
|---|---|
| 官方选项（车漆 / 内饰 / 轮毂 / 版本 / 选装），带官方定价与分组 | **80 项** |
| 每个在售版本的官方规格（续航 / 0–100 / 极速） | 4 个版本 |
| 官方机位清单（外景 / 内饰 / 轮毂特写 / 座舱视角） | **20 个** |

本工程用 `scripts/fetch-official-config.mjs` **直接抓这份词典**生成 `src/models/official.js`，
右侧「官方配置」页签与左侧参数页签显示的都是抓回来的实时数据，不是手抄的快照。
配置器改了价格或下架某个车漆，重跑一次脚本就能跟上。

> 官方色卡 PNG 与图标版权归 Tesla, Inc. 所有，**不随仓库分发**；仓库里只保留从色卡采样得到的
> 十六进制颜色（作为 3D 上色近似）。`--check` 模式会在官方新增/下架选项时给出提示。

---

## 数据来源与已知限制

- **规格参数**逐条来源见 [`src/models/official-sources.md`](src/models/official-sources.md)。
  参数以特斯拉官网为准；3D 模型为社区作品，与官方数据存在细节差异。
- **无官方 HDR**：环境光用程序化摄影棚（`src/core/stage.js` 的 `buildStudioEnvironment`）。
- **无官方色板图标**：`assets/official/` 不随仓库分发，配置页签会退回纯色色块。
- **Model 3 无独立仪表屏**，中控屏承担全部行车信息；无后排娱乐屏、无剪刀门、无充电口盖开合。
- 3D 模型是 **2018 款**社区模型，与 2026 款在灯组、轮毂等细节上有差异。

---

## 许可

代码 MIT（[`LICENSE`](LICENSE)）。
3D 模型为第三方作品，适用 CC BY 4.0，需保留署名（[`ATTRIBUTION.md`](ATTRIBUTION.md)）。

**Tesla**、**Model 3** 是 Tesla, Inc. 的注册商标。本项目是社区技术演示，
**与 Tesla, Inc. 无任何隶属、授权或背书关系**。
