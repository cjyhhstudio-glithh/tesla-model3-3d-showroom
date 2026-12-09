// 特斯拉官方配置数据（市场价格与官方选项名）。
//
// 本文件由 scripts/fetch-official-config.mjs 从特斯拉官网配置器抓取生成，**不要手改**：
//   npm run fetch:official
// 抓取时间：2026-12-09T08:06:34.950Z
//
// 数据来源：https://www.tesla.cn/model3/design
//   配置器内嵌 JSON 的 Lexicon.m3 词典（80 个官方选项）
//   + InitialConfig.Compositor.views（20 个官方机位）
//   官方词典版本：Marketing CN 2026.Dec.04
//
// 说明：
//   1. image 一律留空字符串 ''——特斯拉官方色卡 / 轮毂图标素材版权归特斯拉所有，不随本仓库分发。
//      ui.js 取不到图标时会回退到 hex 色块。
//   2. hex 为从特斯拉官方色卡 PNG 采样得到的近似值，非官方色号，仅作 3D 上色近似。
//   3. 价格单位为「元」（ui.js 会除以 10000 显示为「万元」），为中国市场价格。
//   4. 官方图标素材接口无公开存档，api 留空。

export const OFFICIAL = {
  model3: {
    colors: [
      {
            "name": "海洋蓝车漆",
            "kind": "icon",
            "image": "",
            "hex": "#082049",
            "id": "marineblue",
            "livery": false,
            "matte": false,
            "price": 8000,
            "desc": "官方配置器标价 8,000 元"
      },
      {
            "name": "快银车漆",
            "kind": "icon",
            "image": "",
            "hex": "#b8b8b8",
            "id": "quicksilver",
            "livery": false,
            "matte": false,
            "price": 12000,
            "desc": "官方配置器标价 12,000 元"
      },
      {
            "name": "星空灰车漆",
            "kind": "icon",
            "image": "",
            "hex": "#313139",
            "id": "stealthgrey",
            "livery": false,
            "matte": false,
            "price": null,
            "desc": "官方配置器标为「包括」（标配），不另收费"
      },
      {
            "name": "珍珠白（多涂层）车漆",
            "kind": "icon",
            "image": "",
            "hex": "#ececec",
            "id": "pearlwhite",
            "livery": false,
            "matte": false,
            "price": 8000,
            "desc": "官方配置器标价 8,000 元"
      },
      {
            "name": "烈焰红车漆",
            "kind": "icon",
            "image": "",
            "hex": "#980000",
            "id": "redmulti",
            "livery": false,
            "matte": false,
            "price": 12000,
            "desc": "官方配置器标价 12,000 元"
      },
      {
            "name": "星钻黑车漆",
            "kind": "icon",
            "image": "",
            "hex": "#181818",
            "id": "diamondblack",
            "livery": false,
            "matte": false,
            "price": 8000,
            "desc": "官方配置器标价 8,000 元"
      }
],

    versions: [
      {
            "name": "后轮驱动版",
            "price": 235500,
            "msrp": 235500
      },
      {
            "name": "长续航后轮驱动版",
            "price": 259500,
            "msrp": 259500
      },
      {
            "name": "长续航全轮驱动版",
            "price": 285500,
            "msrp": 285500
      },
      {
            "name": "Performance 高性能全轮驱动版",
            "price": 339500,
            "msrp": 339500
      }
],

    interiors: [
      {
            "name": "深色高级内饰",
            "kind": "pc",
            "image": "",
            "hex": "#202020",
            "price": null,
            "desc": "标配"
      },
      {
            "name": "浅灰色高级内饰",
            "kind": "pc",
            "image": "",
            "hex": "#b8b6b2",
            "price": 8000,
            "desc": "官方配置器标价 8,000 元"
      }
],

    wheels: [
      {
            "id": "photon18",
            "name": "18 英寸光子轮毂",
            "kind": "pc",
            "image": "",
            "price": null,
            "inch": 18,
            "sub": "18 Inch",
            "desc": "标配（18 Inch）"
      },
      {
            "id": "turbine19",
            "name": "19 英寸曲速轮毂",
            "kind": "pc",
            "image": "",
            "price": null,
            "inch": 19,
            "sub": "19 Inch Perf",
            "desc": "标配（19 Inch Perf）"
      },
      {
            "id": "novum19",
            "name": "19 英寸深色新星轮毂",
            "kind": "pc",
            "image": "",
            "price": 6000,
            "inch": 19,
            "sub": "19 Inch",
            "desc": "官方配置器标价 6,000 元"
      }
],

    options: [
      {
            "name": "基础辅助驾驶",
            "kind": "pc",
            "image": "",
            "price": 27800,
            "desc": "辅助驾驶套件"
      },
      {
            "name": "特斯拉辅助驾驶套件",
            "kind": "pc",
            "image": "",
            "price": 64000,
            "desc": "特斯拉辅助驾驶套件"
      },
      {
            "name": "增强辅助驾驶",
            "kind": "pc",
            "image": "",
            "price": 32000,
            "desc": "增强辅助驾驶"
      },
      {
            "name": "高级车载娱乐服务 1 年包",
            "kind": "pc",
            "image": "",
            "price": 118,
            "desc": "高级车载娱乐服务 1 年包"
      },
      {
            "name": "高级车载娱乐服务 2 年包",
            "kind": "pc",
            "image": "",
            "price": 208,
            "desc": "高级车载娱乐服务 2 年包"
      },
      {
            "name": "竞速套件",
            "kind": "pc",
            "image": "",
            "price": 70000,
            "desc": "竞速套件"
      }
],

    // 每个在售版本的官方规格（续航 / 加速 / 极速），直接来自官方词典 lexicon_specs
    trims: [
      {
            "code": "$MT382",
            "name": "后轮驱动版",
            "price": 235500,
            "range": "634 公里",
            "accel": "6.1 秒",
            "topspeed": "200 公里/小时",
            "base": 634
      },
      {
            "code": "$MT383",
            "name": "长续航后轮驱动版",
            "price": 259500,
            "range": "830 公里",
            "accel": "5.2 秒",
            "topspeed": "200 公里/小时",
            "base": 830
      },
      {
            "code": "$MT384",
            "name": "长续航全轮驱动版",
            "price": 285500,
            "range": "753 公里",
            "accel": "3.8 秒",
            "topspeed": "200 公里/小时",
            "base": 753
      },
      {
            "code": "$MT380",
            "name": "Performance 高性能全轮驱动版",
            "price": 339500,
            "range": "670 公里",
            "accel": "3.1 秒",
            "topspeed": "261 公里/小时",
            "base": 670
      }
],

    // 官方机位清单（外景 / 内饰 / 轮毂特写 / 座舱视角）
    views: [
      {
            "key": "STUD_SIDE",
            "label": "Side View",
            "groups": [
                  "WHEELS",
                  "PAINT",
                  "PERFORMANCE",
                  "DRIVE_MODE",
                  "SPOILER",
                  "DRIVE"
            ]
      },
      {
            "key": "STUD_SIDEVIEW",
            "label": "Side View",
            "groups": [
                  "TRIM",
                  "PAINT",
                  "WHEELS",
                  "INTERIOR",
                  "PERFORMANCE",
                  "SPOILER",
                  "DRIVE"
            ]
      },
      {
            "key": "STUD_3QTR",
            "label": "Three Quater View",
            "groups": [
                  "WHEELS",
                  "PAINT",
                  "PERFORMANCE",
                  "DRIVE_MODE",
                  "SPOILER",
                  "TRIM",
                  "INTERIOR",
                  "DRIVE"
            ]
      },
      {
            "key": "FRONT34",
            "label": "Front View",
            "groups": [
                  "TRIM",
                  "PAINT",
                  "WHEELS",
                  "INTERIOR"
            ]
      },
      {
            "key": "STUD_FRONT34",
            "label": "Front View",
            "groups": [
                  "TRIM",
                  "PAINT",
                  "WHEELS",
                  "INTERIOR",
                  "PERFORMANCE",
                  "SPOILER",
                  "DRIVE"
            ]
      },
      {
            "key": "RIMCLOSEUP",
            "label": "Rim Closeup View",
            "groups": []
      },
      {
            "key": "STUD_RIMCLOSEUP",
            "label": "Rim Closeup View",
            "groups": [
                  "TRIM",
                  "PAINT",
                  "WHEELS",
                  "INTERIOR",
                  "PERFORMANCE",
                  "SPOILER"
            ]
      },
      {
            "key": "REAR34",
            "label": "Rear View",
            "groups": [
                  "TRIM",
                  "PAINT",
                  "WHEELS",
                  "INTERIOR",
                  "PERFORMANCE",
                  "SPOILER",
                  "DRIVE"
            ]
      },
      {
            "key": "STUD_REAR34",
            "label": "Rear View",
            "groups": [
                  "TRIM",
                  "PAINT",
                  "WHEELS",
                  "INTERIOR",
                  "PERFORMANCE",
                  "SPOILER",
                  "DRIVE"
            ]
      },
      {
            "key": "SIDE",
            "label": "Side View",
            "groups": [
                  "TRIM",
                  "PAINT",
                  "WHEELS",
                  "INTERIOR",
                  "PERFORMANCE",
                  "SPOILER",
                  "DRIVE"
            ]
      },
      {
            "key": "STUD_SEAT",
            "label": "Seat View",
            "groups": [
                  "INTERIOR",
                  "PAINT",
                  "PERFORMANCE",
                  "DRIVE_MODE",
                  "SPOILER",
                  "DRIVE",
                  "TRIM"
            ]
      },
      {
            "key": "INTERIOR",
            "label": "Interior View",
            "groups": [
                  "INTERIOR",
                  "PAINT",
                  "DRIVE",
                  "TRIM"
            ]
      },
      {
            "key": "STUD_INTERIOR",
            "label": "Interior View",
            "groups": [
                  "INTERIOR",
                  "PAINT",
                  "DRIVE",
                  "TRIM"
            ]
      },
      {
            "key": "INTERIOR_ROW1",
            "label": "Interior View",
            "groups": [
                  "INTERIOR",
                  "PAINT",
                  "DRIVE",
                  "TRIM"
            ]
      },
      {
            "key": "INTERIOR_ROW2",
            "label": "Interior View",
            "groups": [
                  "INTERIOR",
                  "TRIM"
            ]
      },
      {
            "key": "INTERIOR_ROW3",
            "label": "Interior View",
            "groups": []
      },
      {
            "key": "STUD_WHEEL",
            "label": "Wheel View",
            "groups": [
                  "INTERIOR",
                  "PAINT",
                  "WHEELS",
                  "PERFORMANCE",
                  "DRIVE_MODE",
                  "SPOILER",
                  "TRIM"
            ]
      },
      {
            "key": "STUD_WHEEL_PERF",
            "label": "Performance Wheel View",
            "groups": [
                  "INTERIOR",
                  "PAINT",
                  "PERFORMANCE",
                  "DRIVE_MODE",
                  "SPOILER",
                  "TRIM",
                  "WHEELS"
            ]
      },
      {
            "key": "STUD_DRIVER",
            "label": "Driver View",
            "groups": [
                  "INTERIOR",
                  "PERFORMANCE",
                  "DRIVE"
            ]
      },
      {
            "key": "STUD_REAR",
            "label": "Rear View",
            "groups": [
                  "INTERIOR",
                  "PAINT",
                  "WHEELS",
                  "SPOILER",
                  "PERFORMANCE",
                  "DRIVE_MODE",
                  "TRIM"
            ]
      }
],

    source: 'https://www.tesla.cn/model3/design',
    api: '',
    meta: {
      fetchedAt: '2026-12-09T08:06:34.951Z',
      configVersion: 'Marketing CN 2026.Dec.04',
      optionCount: 80,
      viewCount: 20,
    },
  },
};
