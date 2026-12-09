// 特斯拉 Model 3 官方参数与 3D 热点。
// 数据来源（一手官方）：
//   中国市场 https://www.tesla.cn/model3 与 https://www.tesla.cn/model3/design（配置器接口内嵌 JSON）
//   美国市场 https://www.tesla.com/model3 与 https://www.tesla.com/model3/design
//   车主手册 https://www.tesla.cn/ownersmanual/model3/zh_cn/（2024+ 版本）与
//             https://www.tesla.com/ownersmanual/model3/en_us/
// 核对日期：2026-12-09。
//
// 市场口径说明：续航与充电为中国市场（CLTC / 中国定价）为主，美国市场数据（EPA / 美元定价）
//   以括号或「美国」字样单独标注，两个市场不混用。
// 尺寸口径：现款（2024 改款后 / 2026 在售）Model 3 总长 4,720 mm、轴距 2,875 mm；
//   2017–2023 改款前老款总长 4,694 mm、总高 1,443 mm（见 official-sources.md）。

export const SPECS = {
  model3: {
    name: 'Model 3',
    fullName: 'Tesla Model 3',
    tagline: '运动电动轿车',
    year: '2026 款',
    launch: '2016 年发布、2017 年量产交付；2024 款完成「Highland」改款；2026 年在售中国版含后驱 / 长续航后驱 / 长续航全驱 / 高性能四款',
    price: '中国大陆 23.55 万 – 33.95 万元（2026-12-09 官网配置器标价，含限时权益；美国市场 36,990 – 54,990 美元）',
    bodyType: '5 门 5 座纯电中型轿车（掀背式后备厢）',
    dims: { l: 4720, w: 1849, h: 1443, wb: 2875 },
    trunk: '前备厢 88 L · 后备厢（第二排后方）594 L · 5 人满员最大总容积 682 L（24.1 cu ft）',
    cd: '未确认（特斯拉官网 Model 3 规格表未公布风阻系数；Model X 等车型页面才列 Drag Coefficient 字段）',
    range: '中国市场 CLTC：634 / 830 / 753 / 670 公里（后驱 / 长续航后驱 / 长续航全驱 / 高性能；18 英寸轮毂口径，19 英寸为 612 / 800 / 738 公里）· 美国市场 EPA：321 / 363 / 346 / 316 英里',
    battery: '磷酸铁锂（后驱版）/ 三元锂 NMC（长续航后驱、长续航全驱、高性能）· 标称电压 355 V DC 液冷锂离子电池 · 低温 -30 ℃ 至高温 60 ℃',
    motor: '后置交流永磁同步电机（液冷）+ 全轮驱动前置交流感应电机（液冷）· 后电机 137 kW/219 N·m（3D3）、194 kW/340 N·m（3D7）、265 kW/459 N·m（4D2）· 高性能版峰值功率 460 马力',
    accel: '中国 0–100 km/h：6.1 / 5.2 / 3.8 / 3.1 秒（后驱 / 长续航后驱 / 长续航全驱 / 高性能）· 最高车速 200 km/h，高性能 261 km/h · 美国 0–60 mph：5.8 / 4.9 / 3.8 / 2.9 秒',
    charge: '中国：超级充电峰值 250 kW（后驱版 170 kW），按使用付费；15 分钟补能最高 195 英里（美国口径）· 全球超 80,000+ 座超充桩，中国超 13,000 座',
    chassis: '前独立双叉臂螺旋弹簧/伸缩式减振器 + 防倾杆 · 后独立多连杆螺旋弹簧/减振器 · 单速固定挡位，减速比 9.03:1 · 齿条齿轮转向，锁止 2.14 圈，最小转弯直径 11.7 米 · 非性能版制动盘前 320 / 后 335 mm，高性能版前 355 / 后 335 mm',
    adas: '标配基础辅助驾驶套件（自适应巡航 + 车道内辅助转向）· 可选「特斯拉辅助驾驶套件」64,000 元（含车道保持、变道、环岛、匝道、辅助泊车、基础召唤、特斯拉召唤）· 中国在售版本官方标注 AI 4 辅助驾驶芯片，车道级导航已启用 · 8 路外部摄像头 · 美国市场 Full Self-Driving (Supervised) 订阅 99 美元/月',
    cockpit: '环抱式极简座舱 · 环绕式可调多彩氛围灯 · 高级内饰材质（面料 / 真皮可选）· AMD 座舱芯片 + 大模型语音唤醒（LLM）· 前排座椅通风与加热、后排座椅加热且可折叠放平 · 双手机无线充电 + 升级麦克风',
    screens: '16 英寸中央触摸屏（QHD）+ 8 英寸后排触摸屏（可调风量 / 座椅加热 / 播放影音）· 美国基础版仅 16 英寸中央屏',
    wheel: '圆形方向盘 + 左右多功能滚轮 · 左滚轮控制音量/雨刷，右滚轮控制辅助驾驶与 Grok · 转向灯拨杆标配 · 方向盘加热依配置',
    seats: '5 座 · 前排座椅加热 + 通风，后排座椅加热且可折叠放平 · 高性能版为通风运动座椅 + 碳纤维饰板',
    roof: '全玻璃车顶（有效阻隔紫外线）· 360 度隔音玻璃静谧座舱',
    audio: '中国市场：15 扬声器 + 2 个低音炮 + 2 个功放（长续航全驱 / 高性能），后驱与长续航后驱为 9 扬声器 · 美国市场：基础版 7 扬声器，Premium / Performance 为 15 扬声器 Sublime Sound',
    fragrance: '无（官网配置器与车主手册均未提供香氛系统选装项）',
    health: [
      '空气与滤清：官方配置数据 bioweapon_defense 标注 not_applicable，即 Model 3 无「HEPA 生物武器防御模式」',
      '热泵空调：官方配置数据 climate_control 标注 heat_pump',
      '座舱紫外线防护：全玻璃车顶有效阻隔紫外线',
      '静谧性：360 度隔音玻璃（官方文案「A Quiet Cabin」）',
      '通风与便利：前排座椅通风、后排可折叠放平，后备厢支持电动开合（官方配置数据 trunk 标注 hands_free）',
      '通话健康：升级麦克风，手机无线充电',
      '远程健康监测：Tesla App 远程空调预热/预冷、宠物模式、哨兵模式',
    ],
    safety: '碰撞吸能区 + 高强度乘员舱 + 多个安全气囊 · 标配前撞预警、主动紧急制动、车道偏离防避、盲点碰撞监测 · 环绕车身 8 路摄像头 360 度视野',
    highlights: [
      '中国市场最高 830 公里 CLTC 续航（长续航后轮驱动版）',
      '高性能版 3.1 秒破百 / 261 km/h 极速，460 马力峰值功率',
      '后电机 194 kW + 340 N·m（3D7）或 265 kW + 459 N·m（4D2）后驱平台',
      '16 英寸中央触摸屏 + 8 英寸后排触摸屏双屏座舱',
      '15 扬声器 + 2 低音炮 + 2 功放的自研音响系统',
      '全玻璃车顶 + 360 度隔音玻璃的静谧座舱',
    ],
    source: 'https://www.tesla.cn/model3',
    modelNote: '3D 模型：Sketchfab《Tesla 2018 Model 3》by Ameer Studio，CC BY 4.0（https://sketchfab.com/3d-models/tesla-2018-model-3-5ef9b845aaf44203b6d04e2c677e444f）。注意：该模型为 2018 改款前车体（当时总长 4,694 mm、总高 1,443 mm），与 2026 在售现款（总长 4,720 mm）在保险杠、灯组与前脸细节上有差异。',
  },
};

export const SPEC_ORDER = ['dims', 'trunk', 'cd', 'range', 'battery', 'motor', 'accel', 'charge', 'chassis', 'adas', 'cockpit', 'screens', 'wheel', 'seats', 'roof', 'audio'];

export const SPEC_LABELS = {
  dims: '长×宽×高',
  wb: '轴距',
  trunk: '后备厢',
  cd: '风阻系数',
  range: '续航',
  battery: '电池',
  motor: '电机',
  accel: '加速',
  charge: '补能',
  chassis: '底盘',
  adas: '智驾',
  cockpit: '座舱',
  screens: '屏幕',
  wheel: '方向盘',
  seats: '座椅',
  roof: '天幕',
  audio: '音响',
};

// 3D 热点（车体坐标：+X 车头，+Y 向上，+Z 车身右侧；主驾在 -Z 侧）
export const HOTSPOTS = {
  model3: [
    { id: 'headlight', group: '外观', title: '前大灯与前脸', text: '前脸取消传统进气格栅，贯穿式灯组与前保险杠一体化；2026 款新增前保险杠摄像头。', pos: [2.30, 0.75, 0] },
    { id: 'taillight', group: '外观', title: '贯穿式尾灯', text: '尾灯贯穿车尾，后备厢盖与尾灯总成一体，电动开合（官方配置数据标注 hands_free）。', pos: [-2.32, 0.90, 0] },
    { id: 'chargeport', group: '外观', title: '充电接口（左侧后尾灯）', text: '充电接口位于 Model 3 左侧、后尾灯总成上的一个盖板后面（车主手册原文）。', pos: [-1.85, 0.80, -0.95] },
    { id: 'door', group: '外观', title: '隐藏式门把手与无框车门', text: '半隐藏式门把手贯穿车门，与感应解锁联动；车门为无框设计。', pos: [0.30, 0.85, -0.95] },
    { id: 'roof', group: '外观', title: '全玻璃车顶', text: '全玻璃车顶有效阻隔紫外线，配合 360 度隔音玻璃构成静谧座舱。', pos: [-0.35, 1.41, 0] },
    { id: 'wheel', group: '外观', title: '18 / 19 英寸轮毂', text: '中国版 18 英寸光子轮毂标配，19 英寸深色新星轮毂 6,000 元；高性能版 19 英寸曲速轮毂配红色卡钳。', pos: [1.50, 0.34, -0.79] },
    { id: 'screen', group: '座舱', title: '16 英寸中央触摸屏', text: 'QHD 中央触摸屏集中承载空调、导航、影音与车辆设置；官方配置数据 front_display 标注 inch_16_metric。', anchor: 'centerScreen' },
    { id: 'rearScreen', group: '座舱', title: '8 英寸后排触摸屏', text: '后排乘客可调节空调风量、座椅加热并播放音乐视频；官方配置数据 rear_display 标注 enabled。', pos: [-0.10, 0.98, 0] },
    { id: 'steering', group: '座舱', title: '方向盘与转向灯拨杆', text: '左滚轮管音量/雨刷，右滚轮管辅助驾驶与 Grok；方向盘加热依配置；转向灯拨杆为 2026 款回归项并标配。', anchor: 'steeringWheel' },
    { id: 'seat', group: '座舱', title: '前排座椅', text: '前排座椅加热 + 通风，后排可折叠放平；高性能版为通风运动座椅 + 碳纤维饰板。', pos: [0.05, 0.62, -0.38] },
    { id: 'ambient', group: '座舱', title: '环绕式氛围灯', text: '官方配置数据 ambient_lighting 标注 wraparound，环抱式座舱配环绕可调氛围灯。', pos: [0.60, 0.92, 0] },
    { id: 'audio', group: '座舱', title: '15 扬声器音响系统', text: '自研音响：15 扬声器 + 2 个低音炮 + 2 个功放（长续航全驱 / 高性能版）。', pos: [-1.30, 0.85, -0.55] },
    { id: 'cabinAir', group: '健康', title: '座舱空气与健康', text: '官方配置数据标注 climate_control 为 heat_pump（热泵空调）、bioweapon_defense 为 not_applicable，即 Model 3 不提供 HEPA 生物武器防御模式；官方所称静谧座舱由全玻璃车顶（有效阻隔紫外线）、360 度隔音玻璃与前排座椅通风 / 加热共同构成。本热点指向 3D 模型内的座舱空气质量传感器位置。', pos: [0.6, 0.9, 0.3] },
    { id: 'battery', group: '结构', title: '高压电池组', text: '液冷锂离子电池，标称 355 V DC，工作温度 -30 ℃ 至 60 ℃；后驱版为磷酸铁锂，长续航与高性能为三元锂。', pos: [0, 0.25, 0] },
    { id: 'motor', group: '结构', title: '后驱动电机', text: '后置交流永磁同步电机（液冷）；官方手册列出 3D3 137 kW、3D7 194 kW、4D2 265 kW 三种后电机。', pos: [-1.39, 0.35, 0] },
    { id: 'frunk', group: '结构', title: '前备厢', text: '前备厢容积 88 L（3.1 cu ft），电机与前舱盖板下方的空间。', pos: [1.95, 0.85, 0] },
  ],
};
