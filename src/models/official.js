// 特斯拉官方配置数据（市场价格与官方选项名，取自特斯拉官网配置器，核对日期 2026-12-09）。
//
// 数据来源：
//   中国市场 https://www.tesla.cn/model3/design（配置器接口内嵌 JSON：产品 m3，版本 "Marketing CN 2026.Dec.04"）
//   美国市场 https://www.tesla.com/model3/design（产品 m3，版本 "Marketing US 2026.Dec.04"）
//
// 说明：
//   1. image 一律留空字符串 ''——特斯拉官方色卡 / 轮毂图标素材版权归特斯拉所有，不随本仓库分发。
//      ui.js 取不到图标时会回退到 hex 色块。
//   2. hex 为从特斯拉官方 digitalassets 色卡 PNG（UI/Paint_*.png、Interior_Black.png）采样得到的近似值，
//      非官方色号，仅作 3D 上色近似。
//   3. 价格单位为「元」（ui.js 会除以 10000 显示为「万元」），为中国市场价格；
//      colors[].price 为车漆选装价（null = 标配「包括」），其余项为官网标价；
//      美国市场价格见 specs.js 的 price 字段与 official-sources.md。
//   4. 官方图标素材接口无公开存档，api 留空。

export const OFFICIAL = {
  model3: {
    colors: [
      { name: '星空灰车漆', kind: 'icon', image: '', hex: '#313139', id: 'stealthgrey', livery: false, matte: false, price: null, desc: '官方配置器标为「包括」（标配），不另收费' },
      { name: '珍珠白（多涂层）车漆', kind: 'icon', image: '', hex: '#ececec', id: 'pearlwhite', livery: false, matte: false, price: 8000, desc: '官方配置器标价 8,000 元（多涂层）' },
      { name: '海洋蓝车漆', kind: 'icon', image: '', hex: '#082049', id: 'marineblue', livery: false, matte: false, price: 8000, desc: '官方配置器标价 8,000 元' },
      { name: '星钻黑车漆', kind: 'icon', image: '', hex: '#181818', id: 'diamondblack', livery: false, matte: false, price: 8000, desc: '官方配置器标价 8,000 元' },
      { name: '烈焰红车漆', kind: 'icon', image: '', hex: '#980000', id: 'redmulti', livery: false, matte: false, price: 12000, desc: '官方配置器标价 12,000 元' },
      { name: '快银车漆', kind: 'icon', image: '', hex: '#b8b8b8', id: 'quicksilver', livery: false, matte: false, price: 12000, desc: '官方配置器标价 12,000 元' },
    ],

    versions: [
      { name: '后轮驱动版', price: 235500, msrp: 235500 },
      { name: '长续航后轮驱动版', price: 259500, msrp: 259500 },
      { name: '长续航全轮驱动版', price: 285500, msrp: 285500 },
      { name: '高性能全轮驱动版', price: 339500, msrp: 339500 },
    ],

    interiors: [
      { name: '深色高级内饰', kind: 'pc', image: '', hex: '#202020', price: null, desc: '标配深色高级内饰' },
      { name: '浅灰色高级内饰', kind: 'pc', image: '', hex: '#b8b6b2', price: 8000, desc: '浅灰色高级内饰，官方配置器标价 8,000 元' },
    ],

    wheels: [
      { name: '18 英寸光子轮毂', kind: 'pc', image: '', price: null, desc: '标配 18 英寸光子轮毂' },
      { name: '19 英寸深色新星轮毂', kind: 'pc', image: '', price: 6000, desc: '19 英寸深色新星轮毂，官方配置器标价 6,000 元；美国市场对应 19" Dark Nova Wheels，标价 1,500 美元' },
      { name: '19 英寸曲速轮毂', kind: 'pc', image: '', price: null, desc: '高性能全轮驱动版标配 19 英寸曲速轮毂，配红色制动卡钳；美国市场对应 20" Warp Wheels' },
    ],

    options: [
      { name: '特斯拉辅助驾驶套件', kind: 'pc', image: '', price: 64000, desc: '包含车道保持、变换车道、环岛通行、进出匝道、绕过车道内障碍物、有/无交通信号灯路口通行，以及辅助泊车、基础召唤、特斯拉召唤；需驾驶员全程监管。交付后可通过车主 APP 加购。' },
      { name: '高级车载娱乐服务年包（1 年）', kind: 'pc', image: '', price: 118, desc: '1 年包 118 元' },
      { name: '高级车载娱乐服务年包（2 年）', kind: 'pc', image: '', price: 208, desc: '2 年包 208 元' },
      { name: '交流外供电适配器', kind: 'pc', image: '', price: 599, desc: '外接电源适配器，官方配置器标价 599 元' },
    ],

    source: 'https://www.tesla.cn/model3/design',
    api: '',
  },
};
