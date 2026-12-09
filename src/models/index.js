// 车型定义：几何映射（节点名正则）+ 配色 + 屏幕/传感器/底盘/视角锚点。
// 坐标约定：+X 车头、+Y 向上、+Z 车身右侧；单位米。
//
// 本工程的 3D 模型来自 Sketchfab 上的《Tesla 2018 Model 3》（作者 Ameer Studio），
// 以 CC BY 4.0 授权使用；模型本身不是特斯拉官方资产，详见 README「素材来源与许可」。
// 源模型单位不是米、车身朝向沿 -Z，因此这里用 scale + frontHint 交给 car._normalize() 统一归一。

export const MODELS = {
  model3: {
    id: 'model3',
    name: 'Model 3',
    tagline: '纯电中型智能轿跑',
    note: '3D 模型：Sketchfab《Tesla 2018 Model 3》· CC BY 4.0',

    body: 'assets/models/tesla/model3_body.glb',
    // 无可再分发的官方 HDR 环境贴图，留空走程序化摄影棚环境
    hdr: null,
    // 源模型 1 单位 ≈ 0.008924 m（车长 525.84 单位 → 4.693 m）
    scale: 0.008924,

    // 车身包围盒取「车身外壳 + 前后保险杠」，用于判定车长轴与车头方向
    bboxNodes: /^(body_primary_0|front_bumper_ok_primary_0|rear_bumper_ok_primary_0)$/,
    // 车头在 -Z：前保险杠中心相对包围盒中心为负 → 旋转后车头落到 +X
    frontHint: /^front_bumper_ok_primary_0$/,

    // 轮心位置（终态坐标系，米；已按 scale 换算）
    // 前轮心 X=1.559 / 后轮心 X=-1.291 → 轴距 2.850 m；轮心离地 0.339 m
    axle: { front: { x: 1.559, y: -0.3317 }, rear: { x: -1.291, y: -0.3317 } },
    track: { front: 1.65, rear: 1.65 },

    // 车轮已随车体拆成四个独立节点（由 scripts/prep-tesla-glb.mjs 生成）
    wheels: {
      embedded: {
        FL: /^Wheel_FL$/,
        FR: /^Wheel_FR$/,
        RL: /^Wheel_RL$/,
        RR: /^Wheel_RR$/,
      },
      disc: true,
      discRatio: 0.62,
    },

    // 需要隐藏的节点（商标红线：本工程不使用特斯拉标识，模型内的「T」徽标一律不出现）
    //   chrome_bonnet_ok        → 引擎盖前部中央的「T」（8.0 × 9.5 cm chrome 件）
    //   chrome001               → 尾门上的「T」（2.6 × 9.5 cm chrome 件）
    //   movsteer_10_movsteer_101_0 → 方向盘中心的「T」（约 2.2 × 5.6 × 6.2 cm 独立网格）
    //   hub_(rf|lf)_hub_(rf|lb)1_0 → 前轮毂盖中心的空白贴花面片（2 三角），
    //     原先用来贴轮毂「T」，徽标删掉后它会变成一块白斑，一并隐藏
    // 上面四条徽标在加工后的 model3_body.glb 里已被物理删除（scripts/prep-tesla-glb.mjs），
    // 这里再写一遍是为了「直接加载 source/ 原件」时同样不出现标识。
    // 注意：three.js 会把节点名里的 '.' 与 '/' 直接删除（不是替换成 '_'），
    // 这里必须按删除后的名字来匹配。
    hide: [
      /chrome_bonnet_ok/,
      /chrome001/,
      /movsteer_10_movsteer_101_0/,
      /^hub_(rf|lf)_hub_(rf|lb)1_0$/,
    ],

    // 车内件（座椅 / 地毯 / 仪表台 / 中控屏）
    interiorNodes: [/^Seat_Leather_white/, /^Leather_white/, /^Carpet/, /^texture_Leather/, /^LCDs/],

    materials: {
      // 车漆：primary 系列（车身外壳 / 车门 / 前后保险杠 / 机盖 / 尾门）
      paint: /^primary(\.\d+)?$/,
      // 玻璃：glass.0（挡风 / 后窗）/ glass.1（侧窗）
      glass: /^glass(\.\d+)?$/,
      glassVariants: [
        { match: /windscreen_ok_glass/, opacity: 0.2, reflect: 0.72 },
        { match: /door_[lr][fr]_glass/, opacity: 0.38, reflect: 0.85 },
        { match: /glass_glass1_0/, opacity: 0.34, reflect: 0.72 },
        { match: /glass_glass0_0/, opacity: 0.3, reflect: 0.5 },
        { match: /.*/, opacity: 0.4, reflect: 0.85 },
      ],
      lights: {
        head: { match: /front_light$/, color: 0xf2f6ff, on: 3.2, off: 0 },
        tail: { match: /rear_light$/, color: 0xff1418, on: 2.6, off: 0 },
        // 转向灯（琥珀）
        turn: { match: /^indicator_(lf|rf|lr|rr)$/, color: 0xff9c1a, on: 2.2, off: 0 },
        // 雾灯 / 倒车灯 / 车内灯 / 牌照灯
        lamp: { match: /^(foglight_[rl]|breaklight_l|revlight_L|light_night|light_pantulan\.0)$/, color: 0xffffff, on: 1.5, off: 0.1 },
        // 灯壳镀铬件
        trim: { match: /^(aluminium_light\.0|back_chrome_light\.0)$/, color: 0x8f959d, on: 0.15, off: 0.15 },
      },
      interior: {
        seat: /^Seat_Leather_white\.0$/,
        trim: /^(Putih\.0|Carpet_Light\.0)$/,
        ip: /^(movsteer_1\.0\.0|texture_Buttons\.0)$/,
      },
    },

    paint: { metalness: 0.58, roughness: 0.3 },

    // 车漆取自特斯拉官方色卡（十六进制为官方页面取色近似值）
    colors: [
      { id: 'ultrawhite', name: '珍珠白', hex: '#f2f4f5' },
      { id: 'black', name: '黑色', hex: '#121416' },
      { id: 'silver', name: '银灰', hex: '#b7bcc1' },
      { id: 'stealthgrey', name: '深灰', hex: '#5c6065' },
      { id: 'deepblue', name: '深海蓝', hex: '#1f3a6e' },
      { id: 'redmulti', name: '烈焰红', hex: '#9d1b26' },
      { id: 'iceblue', name: '冰河蓝', hex: '#9fb4c4' },
    ],
    defaultColor: 'silver',

    interiorThemes: {
      black: { name: '黑色', seat: '#1b1d20', trim: '#1b1d20', ip: '#222428' },
      white: { name: '黑白', seat: '#e8e8e6', trim: '#e8e8e6', ip: '#2a2c30' },
      grey: { name: '浅灰', seat: '#9ea1a6', trim: '#9ea1a6', ip: '#33363b' },
    },
    defaultInterior: 'black',

    // 由连通域自动定位的部件（Model 3 只有一块中控屏，没有独立仪表）
    compAnchors: {
      centerScreen: {
        node: /^LCDs_LCDs0_0$/,
        pick: { size: [0.09, 0.32, 0.38], center: [0.637, 0.818, 0] },
        hint: [-1, 0, 0],
      },
      steeringWheel: {
        node: /^movsteer_10_movsteer_100_0$/,
        pick: { size: [0.28, 0.42, 0.42], center: [0.59, 0.812, -0.419] },
        hint: [-1, 0, 0],
      },
    },

    // Model 3 无后排娱乐屏、无仪表屏
    screens: [{ id: 'center', type: 'center', anchor: 'centerScreen' }],

    // 座舱传感器锚点（概念演示）
    health: {
      dms: [0.3, 1.02, -0.38],
      driverHead: [0.05, 1.1, -0.38],
      chest: [0.08, 0.86, -0.38],
      mirror: [0.426, 1.2, 0],
      wheelAnchor: 'steeringWheel',
      wheelRadius: 0.185,
      seats: [
        { meshes: /^Seat_Leather_white/, cushion: { origin: [-0.32, 0.52, -0.62], du: [0.46, 0, 0], dv: [0, 0, 0.3] }, back: { origin: [-0.36, 0.58, -0.62], du: [-0.16, 0.44, 0], dv: [0, 0, 0.3] } },
        { meshes: /^Seat_Leather_white/, cushion: { origin: [-0.32, 0.52, 0.32], du: [0.46, 0, 0], dv: [0, 0, 0.3] }, back: { origin: [-0.36, 0.58, 0.32], du: [-0.16, 0.44, 0], dv: [0, 0, 0.3] } },
      ],
      mics: [[0.0, 1.36, -0.38], [0.0, 1.36, 0.38], [-0.95, 1.34, -0.38], [-0.95, 1.34, 0.38]],
      seatRearX: -0.95,
    },

    // 座舱气流锚点（示意）：前排出风口 / 后排出风口 / 回风口 / 滤芯 / PM2.5 传感器
    air: {
      dashX: 0.55, dashY: 0.88, floorY: 0.32, roofY: 1.34, xRear: -1.45, halfWidth: 0.72,
      rearVent: [-0.95, 0.55, 0],
      ret: [0.72, 0.5, 0.3], filter: [0.98, 0.78, 0.3], pm: [0.6, 0.9, 0.3],
      aqs: true, fragrance: false,
    },

    // 座舱范围 [x0, y0, z0, x1, y1, z1]：车内滚轮平移的边界
    cabinBounds: [-1.5, 0.45, -0.78, 0.8, 1.32, 0.78],

    chassis: {
      drive: 'RWD',
      air: false,
      clearance: 0.14,
      battery: { label: '结构电池包 · 60 kWh', rows: 2, cols: 8 },
    },

    cabin: {
      driver: { eye: [0.05, 1.08, -0.38], look: [0.62, 0.84, -0.1] },
      passenger: { eye: [0.05, 1.08, 0.38], look: [0.6, 0.84, 0.05] },
      rear: { eye: [-0.95, 1.06, 0], look: [0.45, 0.8, 0] },
    },

    hinges: {
      doorFL: { nodes: [/^door_lf/], pivot: 'autoDoor', axis: [0, 1, 0], sign: -1, max: 1.2 },
      doorFR: { nodes: [/^door_rf/], pivot: 'autoDoor', axis: [0, 1, 0], sign: 1, max: 1.2 },
      doorRL: { nodes: [/^door_lr/], pivot: 'autoDoor', axis: [0, 1, 0], sign: -1, max: 1.12 },
      doorRR: { nodes: [/^door_rr/], pivot: 'autoDoor', axis: [0, 1, 0], sign: 1, max: 1.12 },
      // 机盖
      hood: { nodes: [/^bonnet_ok/], pivot: 'autoHood', axis: [0, 0, 1], sign: 1, max: 0.78 },
      // 尾门：Model 3 的尾门与后风挡一体，尾灯装在尾门上，随尾门一起开
      trunk: {
        nodes: [
          /^boot_primary_0$/,
          /^black_boot_/,
          /^platnomor_/,
          /^chrome_light_/,
          /^rear_lightsr_/,
          /^rear_lightsl_/,
          /^light_turn_rr_boot/,
          /^light_turn_lr_boot/,
          /^lightrevese_boot/,
          /^tembus_boot_ok/,
        ],
        pivot: 'autoTrunk',
        axis: [0, 0, 1],
        sign: -1,
        max: 1.0,
      },
    },
  },
};

export const MODEL_ORDER = ['model3'];
