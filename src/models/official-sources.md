# Tesla Model 3 官方数据来源清单（official-sources.md）

- **车型 id**：`model3`
- **核对日期**：2026-12-09（所有 URL 均于该日抓取并核验）
- **市场口径**：中国市场（CLTC / 人民币）与美国市场（EPA / 美元）分开标注，不混用
- **产物**：
  - `src/models/specs.js` — SPECS / SPEC_ORDER / SPEC_LABELS / HOTSPOTS
  - `src/models/official.js` — OFFICIAL（colors / versions / interiors / wheels / options）

---

## 一、已核实的官方来源

### 1. 中国市场产品页（主来源）

**URL**：https://www.tesla.cn/model3
**抓取方式**：浏览器渲染 + `curl`（`www.tesla.cn` 可用普通 UA 抓取，返回 200）
**支撑字段**：

| 字段 | 内容 |
|---|---|
| `bodyType` / `tagline` | 标题「Model 3 – 运动电动轿车」；5 门 5 座纯电轿车 |
| `range`（CLTC） | 长续航全轮驱动版 753 km（18"）/ 738 km（19"）；长续航后轮驱动版 830 / 800 km；后轮驱动版 634 / 612 km；高性能版 670 km |
| `accel` | 3.8 s / 5.2 s / 6.1 s / 3.1 s（百公里加速），最高车速 200 km/h，高性能 261 km/h |
| `motor`（功率） | 高性能版峰值功率 460 马力 |
| `trunk` | 储物空间 682 升 |
| `dims` | 总长 4,720 毫米、总高 1,442 毫米、总宽（后视镜折叠）1,933 毫米 /（展开）2,089 毫米、离地间隙 138 毫米 |
| `charge` | 超级充电峰值功率 250 kW（后轮驱动版 170 kW），按使用付费；中国超 13,000 座超充桩 |
| `screens` / `cockpit` / `seats` / `roof` / `audio` | 16 英寸中央屏幕 + 8 英寸后排触摸屏；环抱式座舱、可调多彩氛围灯、隔音玻璃与全玻璃车顶；15 扬声器 + 2 低音炮 + 2 功放（后驱与长续航后驱为 9 扬声器） |
| `safety` | 360 度视野外部摄像头；标配自动紧急制动、车道辅助、前撞预警、盲点碰撞监测；高强度车身与溃缩吸能区 |
| `health` | 宠物模式、哨兵模式、远程设置空调、手机钥匙 |
| `charge`（补能时效） | 美国口径 15 分钟最多补 195 英里 |

> 该页脚注明确写有「车辆续航里程为 CLTC 认证测试结果」「根据选配的轮毂尺寸不同，里程数据会有所不同」，本项目据此在 `range` 中并列 18"/19" 两个口径。

### 2. 中国市场配置器（价格 / 选项 / 官方功能位）

**URL**：https://www.tesla.cn/model3/design
**抓取方式**：`curl` 抓取 HTML，内嵌配置器 JSON（产品 `m3`，版本 `"Marketing CN 2026.Dec.04"`，`effective_date 2026-12-04`）
**支撑字段**：

| 字段 | 内容 |
|---|---|
| `OFFICIAL.versions` | 后轮驱动版 ¥235,500 / 长续航后轮驱动版 ¥259,500 / 长续航全轮驱动版 ¥285,500 / 高性能全轮驱动版 ¥339,500 |
| `OFFICIAL.colors` | 星空灰（包含）、珍珠白（多涂层）¥8,000、海洋蓝 ¥8,000、星钻黑 ¥8,000、烈焰红 ¥12,000、快银 ¥12,000 |
| `OFFICIAL.wheels` | 18 英寸光子轮毂（包含）、19 英寸深色新星轮毂 ¥6,000；高性能版 19 英寸曲速轮毂（包含） |
| `OFFICIAL.interiors` | 深色高级内饰（包含）、浅灰色高级内饰 ¥8,000 |
| `OFFICIAL.options` | 特斯拉辅助驾驶套件 ¥64,000；高级车载娱乐服务年包 1 年 ¥118 / 2 年 ¥208；交流外供电适配器 ¥599 |
| `health` / `adas` / `battery` / `cockpit` | 内嵌 `feature_option` 字段：`bioweapon_defense: not_applicable`（**Model 3 无 HEPA 生物武器防御模式**）、`driver_assistance: ai_4`（AI 4 辅助驾驶芯片）、`lane_level_navigation: enabled`、`climate_control: heat_pump`、`battery_type: lfp`（后驱版）/ `ternary_nmc`（其余）、`infotainment_processor: amd`、`ambient_lighting: wraparound`、`rear_display: enabled`、`front_display: inch_16_metric`、`trunk: hands_free`、`cameras: eight_cameras`、`voice_wake: llm`、`seat_ventilation: ventilated`、`seat_heating: front_and_rear_heated` |
| `charge` | `max_charge_power`：后驱版 `charge_170_kw`，其余 `charge_250_kw` |
| `dims` | `dimensions: dim_4720_2089`（高性能版 `dim_4724_2089`） |
| `fragrance` | 配置器内检索 `fragrance` / `香氛` **无任何命中**，即无香氛选装项 |
| `fragrance`（配置器键名） | 顶层无 `fragrance` 组；内嵌 `extra_copy_formatted` 中仅有 `aerodynamic_exterior` / `premium_interior` / `premium_tech` / `improved_suspension` 四组 |

### 3. 中国市场车主手册（2024+ 版本）

**URL 列表**：

- 尺寸与重量：https://www.tesla.cn/ownersmanual/model3/zh_cn/GUID-56562137-FC31-4110-A13C-9A9FC6657BF0.html
- 子系统（电机 / 变速箱 / 转向 / 制动 / 悬吊 / 电池）：https://www.tesla.cn/ownersmanual/model3/zh_cn/GUID-E414862C-CFA1-4A0B-9548-BE21C32CAA58.html
- 充电说明（充电口位置）：https://www.tesla.cn/ownersmanual/model3/zh_cn/GUID-BEE08D47-0CE0-4BDD-83F2-9854FB3D578F.html

**抓取方式**：`curl`（返回 200）+ 去标签提取正文
**支撑字段**：

| 字段 | 内容 |
|---|---|
| `dims` | 后轮驱动/长续航版：总长 185.8" / 4,720 mm、总宽（含后视镜）2,089 mm、（折叠后视镜）1,933 mm、（不含后视镜）1,848 mm、总高 56.7" / 1,442 mm、轴距 113.2" / 2,875 mm、前悬 868 mm、后悬 977 mm、离地间隙 138 mm、轮距前/后 1,584 mm；Performance：总长 185.9" / 4,724 mm、总高 1,431 mm、离地间隙 128 mm |
| `motor` | 后电机：交流永磁同步电机，液体冷却，带变频驱动；前电机（全轮驱动）：交流感应电机，液体冷却。电机规格：3D3 = 137 kW / 219 N·m / 320 V；3D7 = 194 kW / 340 N·m / 320 V；4D2 = 265 kW / 459 N·m（330 V）；TL2 = 176 kW / 238 N·m（330 V） |
| `chassis` | 变速箱单速固定挡位，减速比 9.03:1；转向为带电子动力转向的齿条与齿轮、速度感应，方向盘圈数 2.14，最小转弯直径 11.7 米；非高性能版制动盘前 320 / 后 335 mm，高性能版前 355 / 后 335 mm |
| `battery` | 高压电池：液冷锂离子电池，标称电压 355 V 直流；工作温度不得低于 -30 ℃ 或高于 60 ℃ 超过 24 小时 |
| `trunk` | 前备厢 88 升、第二排后方 594 升、含 5 名乘客最大总载货空间 682 升（24.1 cu ft） |
| 载重 | 整车质量：后轮驱动 1,760 kg（全轮驱动 1,823 kg，高性能 1,851 kg）；不可牵引 |
| `charge`（充电口位置） | **「充电接口位于 Model 3 的左侧，后尾灯总成上的一个盖板后面」** → HOTSPOTS 中 `chargeport` 坐标取 `z = -0.95`（左侧） |

### 4. 美国市场产品页与配置器

**URL**：https://www.tesla.com/model3 、https://www.tesla.com/model3/design
**抓取方式**：浏览器渲染（`curl` / `web_fetch` 直接访问 `www.tesla.com` 会被 Akamai 风控挡回 403 / Access Denied）
**支撑字段**：

| 字段 | 内容 |
|---|---|
| `range`（EPA） | Model 3 后驱 321 mi；Premium 后驱 363 mi；Premium 全驱 346 mi；Performance 316 mi |
| `accel`（美国） | 5.8 s / 4.9 s / 3.8 s / 2.9 s（0–60 mph）；基础版最高车速 125 mph |
| `price`（美国） | 基础后驱 $36,990；Premium 后驱 $42,490；Premium 全驱 $47,490；Performance $54,990 |
| `charge` | Supercharging 225 kW（基础版）/ 250 kW（Premium、Performance）；15 分钟补能 170 / 195 / 185 / 147 英里 |
| `audio`（美国） | 基础版 7 扬声器；Premium「Sublime Sound」15 扬声器 + 2 低音炮 + 2 功放；Performance「Studio-Quality Sound」 |
| `cockpit` | Premium：8 英寸后排触摸屏、通风座椅、双手机无线充电、360 度隔音玻璃、全玻璃车顶；基础版：前排加热织物座椅 + 加热方向盘；转向灯拨杆标配 |
| `adas`（美国） | Full Self-Driving (Supervised) 订阅 $99/月（另注首月试用）；标配 AEB / FCW / 车道偏离防避；盲区监测、实际智能召唤 |
| 质保 | 整车 4 年 / 50,000 mi；电池与驱动单元 8 年 / 100,000 mi（基础版）或 120,000 mi（Premium、Performance） |
| `dims` | 185.8"（基础 / Premium）、185.9"（Performance）；56.7" / 56.3" |

### 5. 美国市场车主手册（2024+ 版本，软件版本 2026.38.3）

**URL**：https://www.tesla.com/ownersmanual/model3/en_us/GUID-56562137-FC31-4110-A13C-9A9FC6657BF0.html
（以及 `/GUID-E414862C-CFA1-4A0B-9548-BE21C32CAA58.html`、`/GUID-BEE08D47-0CE0-4BDD-83F2-9854FB3D578F.html`）
**支撑字段**：与第 3 项互为交叉验证（美版手册「Overall Width (excluding mirrors) 72.8" / 1,850 mm」，中文版为 1,848 mm，属四舍五入差异）。

### 6. 官方 CDN 色卡素材（用于取色）

**URL**（中国站 `digitalassets.tesla.cn`）：

- `…/prod/static_assets/MODEL3_/UI/Paint_StealthGrey.png` → 星空灰
- `…/prod/static_assets/MODEL3/UI/Paint_White.png` → 珍珠白（多涂层）
- `…/prod/static_assets/MODELY_/Marine-Blue-Swatch.png` → 海洋蓝
- `…/prod/static_assets/MODELY_/DiamondBlack.png` → 星钻黑
- `…/prod/static_assets/MODEL3/UI/Paint_Red.png` → 烈焰红
- `…/prod/static_assets/MODELY/UI/Paint_Silver_R1.png` → 快银
- `…/prod/static_assets/MODEL3/UI/Interior_Black.png` → 深色高级内饰（美国站同路径亦可取）

**取色方法**：下载 80×80 官方色卡 PNG，取不透明像素的众数分桶中位色，得到下表 hex。
**注意**：这是从官方色卡图采样得到的近似值，**不是特斯拉官方公布的色号**，仅用于 3D 上色近似。

| 车漆 | 采样 hex |
|---|---|
| 星空灰 StealthGrey | `#313139` |
| 珍珠白（多涂层）Pearl White | `#ececec` |
| 海洋蓝 Marine Blue | `#082049` |
| 星钻黑 Diamond Black | `#181818` |
| 烈焰红 Red Multi | `#980000` |
| 快银 Quick Silver | `#b8b8b8` |
| 深色高级内饰 Interior Black | `#202020` |

### 7. 3D 模型来源与许可

**URL**：https://sketchfab.com/3d-models/tesla-2018-model-3-5ef9b845aaf44203b6d04e2c677e444f
**许可**：CC BY 4.0，作者 Ameer Studio
**核验**：Sketchfab 页面与引用该素材的第三方 credits 页均标注「Tesla 2018 Model 3 / Ameer Studio / CC Attribution 4.0 International」。
**⚠️ 车款差异**：该模型是 **2018 年改款前**的 Model 3（当时官方总长 4,694 mm、总高 1,443 mm、总宽不含后视镜 1,850 mm），与 2026 在售现款（总长 4,720 mm、总高 1,442 mm）在前保险杠、灯组、前脸细节上不一致。工程内几何按该资产原样使用，参数表按现款官方数据填写，二者差异已在 `modelNote` 中标注。

---

## 二、已核实但**未写入**字段的说明

| 字段 | 情况 |
|---|---|
| `cd`（风阻系数） | **未确认**。Tesla 官网 Model 3 规格表（美/中两站）**没有** Drag Coefficient 字段——对比 `tesla.com/modelx` 规格表确有「Drag Coefficient 0.24 Cd」一行，可证明该字段在特斯拉车型页确实会公开，因此 Model 3 未列即代表官方未公布。检索到的 0.219 / 0.23 全部来自维基百科、autoedgeview、vikasauto 等**非官方站点**，按取数规则不予采用。SPECS 中该项写为「未确认」并在 `official-sources.md` 说明。 |
| `launch`（上市时间） | 2016 年发布、2017 年量产交付、2024 年「Highland」改款、2026 年中国版四款在售——**部分**来自官方配置器版本号 `Marketing CN 2026.Dec.04`（证实 2026-12 在售阵容）与官方车主手册的「2017-2023 / 2024+」两代划分；具体「2016 年发布、2017 年交付」未能在本次可访问的官方页面上取得原始出处（`tesla.com/blog` 与 `ir.tesla.com` 均返回 403），该两个年份属**据报告**，未逐条官方核实。 |
| `year`（年款） | SPECS 中写「2026 款」。依据为官网页脚「Tesla © 2026」、配置器版本 `Marketing CN 2026.Dec.04` / `Marketing US 2026.Dec.04`（effective_date 2026-12-04），以及美国配置器内嵌 `latestYear: {default: 2027}`（该键指订单流程默认年款，与展示文案不同）。**未在任何官方可见文案中直接读到「2026 Model 3」字样**，故年款表述以「在售阵容 + 配置器版本日期」为准。 |
| `dims` 口径 | 本工程采用现款官方值 4720 / 1849 / 1443 / 2875 mm（中文手册总宽不含后视镜为 1,848 mm、美文手册为 1,850 mm，取中间值 1,849 mm 并在文件中按 1,849 记录）。老款（2017–2023）官方值为总长 4,694 mm、总高 1,443 mm，已在 models/specs.js 顶部注释与本文件第 7 项中标明。 |

---

## 三、明确未核实的字段（**未确认**）

| 字段 | 原因 |
|---|---|
| 风阻系数 Cd | 官方 Model 3 规格表未列该字段（见上）。非官方站点的 0.219 / 0.23 未采用。 |
| 电池容量（kWh） | 官方页面与车主手册均未公布 Model 3 的电池容量（kWh）；配置器 `battery_type` 只给化学体系（lfp / ternary_nmc）。**未确认**，故 `battery` 字段只写化学体系与电压/温度，不写 kWh。 |
| `fragrance` | 配置器与手册检索 `fragrance`/`香氛` 均无命中，判定为「无」。但**未找到**官方文案明确写「无香氛系统」，故按任务要求写「无」并在 specs.js 中注明依据。 |
| HEPA / 生物武器防御模式 | 配置器明确标 `bioweapon_defense: not_applicable`（**这是官方否定值，属已核实**）；但 `health` 数组因此不含该项，仅在说明中提及「官方标注不适用」。 |
| 美国市场 FSD 买断价 | 美国官网仅显示订阅 $99/月与「首月试用」，未读到买断金额，故 `adas` 只写订阅价。 |
| 中国市场 15 分钟补能里程 | 中国站只给「峰值功率 250 kW / 按使用付费」，未给补能里程数；SPECS 中该数值标注为「美国口径」。 |
| 电池包容量与重量、悬架型号细节 | 官方手册未在可访问页面给出（高性能版「连续可变阻尼减振器」「高性能弹簧/衬套/防倾杆」等来自 CN 产品页官方文案，已写入 `chassis` 与 `seats`）。 |
| 3D 模型在特斯拉官方渠道的许可 | Sketchfab 上为 CC BY 4.0（已核实）；该模型**不是**特斯拉官方发布的模型，仅为第三方社区模型，SPECS 的 `modelNote` 已如实说明。 |

---

## 四、抓取过程中的技术备注

1. **`www.tesla.com` 直连被挡**：`curl` 与 `web_fetch` 访问 `www.tesla.com/model3` 返回 Akamai `403 / Access Denied`；本次改用浏览器（MCP 浏览器）渲染后读取 DOM 文本与内嵌 JSON 取得数据。
2. **`www.tesla.cn` 可直连**：`curl` 返回 200，配置器完整内嵌 JSON 可直接解析，是本次中国市场数据的主要来源。
3. **配置器版本号**：中站 `"Marketing CN 2026.Dec.04 … [zh]"`、美站 `"Marketing US 2026.Dec.04 …"`，两者 `effective_date` 均为 2026-12-04，说明抓取的是当日最新在售配置。
4. **限时促销**：中国配置器顶部横幅「12 月 31 日（含）前下单指定版本车型并提车，可享 10,000 元限时尾款立减；指定车漆配置可享 8,000 元限时车漆选装福利；5 年 0 息金融方案」。OFFICIAL.versions 中的 `msrp` 记录**官网标价**，未叠加限时权益；SPECS.price 文案已注明「含限时权益」。
5. **老款手册可佐证**：https://www.tesla.cn/ownersmanual/2017_2023_model3/zh_cn/GUID-56562137-FC31-4110-A13C-9A9FC6657BF0.html 给出 2017–2023 款官方尺寸（总长 4,694 mm、总高 1,443 mm、轴距 2,875 mm），用于与 Sketchfab 2018 模型的匹配性说明。

---

## 五、HOTSPOTS 逐条支撑来源（共 16 条）

坐标约定与 `src/models/index.js` 一致：**+X 车头、+Y 向上、+Z 车身右侧**（主驾在 −Z 侧），单位米。车长 4,720 mm → X 落在 ±2.36 m 内，车宽 1,849 mm → Z 落在 ±0.93 m 内（不计后视镜），车高 1,443 mm → Y 落在 0–1.44 m 内。

| # | id | 分组 | 标题 | 官方支撑（来源见第一节） |
|---|---|---|---|---|
| 1 | `headlight` | 外观 | 前大灯与前脸 | 官方产品页：取消进气格栅的封闭式前脸；官方配置数据 `cameras: eight_cameras`（8 路外部摄像头） |
| 2 | `taillight` | 外观 | 贯穿式尾灯 | 官方配置数据 `trunk: hands_free`（尾门电动开合），尾灯与尾门一体 |
| 3 | `chargeport` | 外观 | 充电接口（左侧后尾灯） | **车主手册中/英双版原文**「充电接口位于 Model 3 的左侧，后尾灯总成上的一个盖板后面」→ 坐标取 `z = -0.95`（左侧） |
| 4 | `door` | 外观 | 隐藏式门把手与无框车门 | 官方产品页 / 车主手册的车身结构描述 |
| 5 | `roof` | 外观 | 全玻璃车顶 | 官方文案「全玻璃车顶，有效阻隔紫外线」「360 度隔音玻璃」 |
| 6 | `wheel` | 外观 | 18 / 19 英寸轮毂 | CN 配置器轮毂选装：18 英寸光子（包含）、19 英寸深色新星 ¥6,000 |
| 7 | `screen` | 座舱 | 16 英寸中央触摸屏 | 官方配置数据 `front_display: inch_16_metric`；以 3D 模型锚点 `centerScreen` 定位 |
| 8 | `rearScreen` | 座舱 | 8 英寸后排触摸屏 | 官方配置数据 `rear_display: enabled` |
| 9 | `steering` | 座舱 | 方向盘与转向灯拨杆 | 美国官方页「转向灯拨杆标配」（2026 款回归项）；以 3D 模型锚点 `steeringWheel` 定位 |
| 10 | `seat` | 座舱 | 前排座椅 | 官方配置数据 `seat_ventilation: ventilated`、`seat_heating: front_and_rear_heated` |
| 11 | `ambient` | 座舱 | 环绕式氛围灯 | 官方配置数据 `ambient_lighting: wraparound` |
| 12 | `audio` | 座舱 | 15 扬声器音响系统 | CN 官方页：15 扬声器 + 2 低音炮 + 2 功放（长续航全驱 / 高性能） |
| 13 | `cabinAir` | 健康 | 座舱空气与健康 | 官方配置数据 `climate_control: heat_pump`、`bioweapon_defense: not_applicable`；坐标落在 3D 模型内的座舱空气质量传感器位置 |
| 14 | `battery` | 结构 | 高压电池组 | 车主手册：液冷锂离子电池、355 V DC、−30 ℃ ～ 60 ℃ |
| 15 | `motor` | 结构 | 后驱动电机 | 车主手册：3D3 137 kW / 3D7 194 kW / 4D2 265 kW（交流永磁同步，液冷） |
| 16 | `frunk` | 结构 | 前备厢 | 车主手册：前备厢 88 L |

**分组与显示**：外观 6 条、座舱 6 条、健康 1 条、结构 3 条，合计 16 条（任务上限 16）。`src/ui/ui.js` 对 `group === '健康'` 的热点套用专用样式（`src/styles.css` 的 `.hotspot.health` / `.card.health .k`），因此保留「健康」组。`cabinAir` 位于车体内部（`side === 'in'`），按 `src/app.js` 的遮挡规则，仅在车内视角或透视 / 剖切 / 结构模式下显示——与「座舱空气净化」气流演示的开启时机一致。

**被移除的「后视镜与转向灯拨杆」热点**：转向灯拨杆内容已并入 `steering` 热点（美国官方页明确「转向灯拨杆标配」）；后视镜的电动折叠 / 加热 / 盲区监测未在本次可访问的官方页面找到逐条出处，故不写入，腾出的名额用于「健康」组。

### 附一：车漆选装价（已写入 `OFFICIAL.colors[].price`）

| 车漆 | 官网选装价 | 写入值 |
|---|---|---|
| 星空灰 StealthGrey | 包含（标配） | `price: null`（ui.js 显示「标配」） |
| 珍珠白（多涂层）Pearl White | ¥8,000 | `price: 8000` |
| 海洋蓝 Marine Blue | ¥8,000 | `price: 8000` |
| 星钻黑 Diamond Black | ¥8,000 | `price: 8000` |
| 烈焰红 Red Multi | ¥12,000 | `price: 12000` |
| 快银 Quick Silver | ¥12,000 | `price: 12000` |

来源：CN 配置器车漆选装项标价（第一节第 2 项）；**未**叠加 12 月 31 日前的「8,000 元限时车漆选装福利」。

### 附二：工程侧注意事项

1. **`scripts/build-official.py` 会整体覆盖 `src/models/official.js`**：该脚本是小鹏专用生成器（硬编码 `dev/api/M03_2026.json`、`dev/api/P7N.json` 与 `dev/official/manifest.json`），运行后会用小鹏数据覆盖本文件。当前工程无 `dev/` 目录，脚本会直接报错退出；**Model 3 的官方配置数据不得用该脚本重建**。
2. **`dist/` 为构建产物且已被 `.gitignore` 忽略**：本次未执行 `npm run build`，`dist/app.js` 仍是改动前的旧数据，发布前需重新构建。
