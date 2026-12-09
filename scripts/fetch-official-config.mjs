#!/usr/bin/env node
/**
 * 从特斯拉中国官网配置器抓取「官方配置组件数据」，生成 src/models/official.js。
 *
 *   npm run fetch:official              # 抓取并写入 src/models/official.js
 *   npm run fetch:official -- --check   # 只比对差异，不写文件
 *   npm run fetch:official -- --url=https://www.tesla.com/model3/design --out=xxx.js
 *
 * 数据来源：配置器页面里内嵌的 `const dataJson = {...}`（Lexicon.m3 词典 + InitialConfig）。
 *   · 词典里有 80 个官方选项：车漆 / 内饰 / 轮毂 / 版本 / 选装，带官方定价与分组
 *   · 每个版本带官方规格：续航 rangeFormatted、加速 accelerationFormatted、极速
 *   · Compositor 里带 20 个官方机位（外景 / 内饰 / 轮毂特写）
 *
 * 说明：官方色卡 PNG 与图标版权归 Tesla 所有，**不随仓库分发**；
 * 这里只保留从色卡采样得到的十六进制颜色（PAINT_HEX 表），图片本身不入库。
 *
 * 用途：这份数据是「官方组件库」在 3D 侧唯一真正可调用的部分 ——
 * 官方没有可调用的 3D 车辆组件库（见 X平台调研/09-特斯拉车辆资产调研/）。
 */
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const arg = (k, d) => {
  const a = process.argv.find((x) => x.startsWith('--' + k + '='));
  return a ? a.slice(k.length + 3) : d;
};
const URL_ = arg('url', 'https://www.tesla.cn/model3/design');
const OUT = path.resolve(ROOT, arg('out', 'src/models/official.js'));
const CHECK_ONLY = process.argv.includes('--check');

const UA = 'Mozilla/5.0 (Macintosh; Intel Mac OS X 10_15_7) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/140.0.0.0 Safari/537.36';

/**
 * 官方色卡采样值：code → { id, hex }
 * 取自 digitalassets 上的官方色卡 PNG（UI/Paint_*.png 等），
 * 人工采样得到近似值；官方图标本身不随仓库分发。
 */
const PAINT_HEX = {
  $PN01: { id: 'stealthgrey', hex: '#313139' },
  $PPSW: { id: 'pearlwhite', hex: '#ececec' },
  $PX02: { id: 'diamondblack', hex: '#181818' },
  $PR01: { id: 'redmulti', hex: '#980000' },
  $PN00: { id: 'quicksilver', hex: '#b8b8b8' },
  $PB02: { id: 'marineblue', hex: '#082049' },
};
/**
 * 官方轮毂选项 code → 本工程轮毂 id（与 src/models/index.js 的 wheels.variants 一一对应）
 */
const WHEEL_ID = {
  $W38A: 'photon18', // 18 英寸光子轮毂
  $W39C: 'turbine19', // 19 英寸曲速轮毂
  $W39D: 'novum19', // 19 英寸深色新星轮毂
};
/** 内饰取色（同样来自官方色卡采样） */
const INTERIOR_HEX = {
  $IPB11: '#202020',
  $IPB12: '#202020',
  $IPB14: '#202020',
  $IPW15: '#b8b6b2',
  $IPW16: '#b8b6b2',
  $IPW18: '#b8b6b2',
};

const yuan = (v) => (typeof v === 'number' ? Math.round(v) : null);

async function main() {
  console.log('== 抓取官方配置数据 ==');
  console.log('源：' + URL_);
  const res = await fetch(URL_, { headers: { 'user-agent': UA, 'accept-language': 'zh-CN,zh;q=0.9' } });
  if (!res.ok) throw new Error('HTTP ' + res.status);
  const html = await res.text();
  console.log('页面 ' + html.length + ' 字节');

  // 取出内嵌的 const dataJson = { ... };
  const key = 'const dataJson = ';
  const k = html.indexOf(key);
  if (k < 0) throw new Error('页面里没找到 dataJson（页面结构可能变了）');
  const start = k + key.length;
  let depth = 0, instr = false, esc = false, end = -1;
  for (let i = start; i < html.length; i++) {
    const c = html[i];
    if (instr) {
      if (esc) esc = false;
      else if (c === '\\') esc = true;
      else if (c === '"') instr = false;
      continue;
    }
    if (c === '"') instr = true;
    else if (c === '{') depth++;
    else if (c === '}') { depth--; if (depth === 0) { end = i + 1; break; } }
  }
  if (end < 0) throw new Error('dataJson 没闭合');
  // 这是 JS 对象字面量，末尾可能带逗号，先清掉再 JSON.parse
  const blob = html.slice(start, end).replace(/,(\s*[}\]])/g, '$1');
  const data = JSON.parse(blob);
  console.log('dataJson 解析成功');

  const services = data.DSServices || {};
  const lexKey = Object.keys(services).find((x) => x.startsWith('Lexicon.'));
  if (!lexKey) throw new Error('没有 Lexicon');
  const lex = services[lexKey].options || {};
  const initKey = Object.keys(services).find((x) => x.startsWith('InitialConfig.'));
  const views = (initKey && services[initKey].Compositor && services[initKey].Compositor.views) || {};
  const configVersion = (services[lexKey].name || '').split(' ').slice(0, 3).join(' ');
  console.log('词典 ' + lexKey + '：' + Object.keys(lex).length + ' 个选项；机位 ' + Object.keys(views).length + ' 个');

  const priceOf = (o) => {
    if (typeof o.price === 'number' && o.price > 0) return yuan(o.price);
    const up = (o.pricing || []).find((p) => p.type === 'upgrade' && p.value > 0);
    return up ? yuan(up.value) : null;
  };

  let colors = [], interiors = [], wheels = [], options = [], trims = [];
  let versions = [];
  const missingHex = [];
  for (const [code, o] of Object.entries(lex)) {
    if (!o || !o.name) continue;
    const group = o.group || '';
    const price = priceOf(o);
    const sub = o.sub_group && o.sub_group.name ? o.sub_group.name : '';
    if (group === 'PAINT') {
      const h = PAINT_HEX[code];
      if (!h) { missingHex.push(code + ' ' + o.name); continue; }
      colors.push({ name: o.name, kind: 'icon', image: '', hex: h.hex, id: h.id, livery: false, matte: false, price,
        desc: price ? '官方配置器标价 ' + price.toLocaleString('zh-CN') + ' 元' : '官方配置器标为「包括」（标配），不另收费' });
    } else if (group === 'INTERIOR') {
      const hex = INTERIOR_HEX[code];
      if (!hex) { missingHex.push(code + ' ' + o.name); continue; }
      interiors.push({ name: o.name.replace(/（.*?版）/, ''), kind: 'pc', image: '', hex, price,
        desc: price ? '官方配置器标价 ' + price.toLocaleString('zh-CN') + ' 元' : '标配' });
    } else if (group === 'WHEELS') {
      const inchM = /(\d+)\s*英寸/.exec(o.name);
      wheels.push({ id: WHEEL_ID[code] || null, name: o.name, kind: 'pc', image: '', price,
        inch: inchM ? Number(inchM[1]) : null, sub,
        desc: price ? '官方配置器标价 ' + price.toLocaleString('zh-CN') + ' 元' : '标配' + (sub ? '（' + sub + '）' : '') });
    } else if (code.startsWith('$MT3') && o.lexicon_specs) {
      const ls = o.lexicon_specs || {};
      trims.push({ code, name: o.name.replace(/^Model 3\s*/, ''), price,
        range: ls.rangeFormatted || '', accel: ls.accelerationFormatted || '',
        topspeed: ls.topspeedFormatted || ls.topspeed || '',
        base: ls.range || '' });
    } else if (price != null && ['AUTOPILOT', 'CONNECTIVITY', 'CONNECTIVITY_TRIAL', 'SPORT_PACKAGE', 'PREMIUM_PACKAGE'].includes(group)) {
      options.push({ name: o.name, kind: 'pc', image: '', price, desc: o.description || '' });
    }
  }
  // 版本排序：按官方价格升序
  trims.sort((a, b) => (a.price || 0) - (b.price || 0));
  versions = trims.map((t) => ({ name: t.name, price: t.price, msrp: t.price }));
  // 去掉重名版本（不同车型配置共用同一词典项时只留一次）
  const seen = new Set();
  const uniqueTrims = trims.filter((t) => (seen.has(t.name) ? false : (seen.add(t.name), true)));
  options = options.filter((o, i, a) => a.findIndex((x) => x.name === o.name) === i);
  interiors = interiors.filter((o, i, a) => a.findIndex((x) => x.name === o.name) === i);
  wheels = wheels.filter((o, i, a) => a.findIndex((x) => x.name === o.name) === i);

  const viewList = Object.entries(views).map(([key, v]) => ({
    key, label: v.image_alt_description || key, groups: v.relevant_groups || [],
  }));

  if (missingHex.length) {
    console.log('⚠ 以下官方项在本仓库没有取色值，已跳过：' + missingHex.join('、'));
  }

  const out = `// 特斯拉官方配置数据（市场价格与官方选项名）。
//
// 本文件由 scripts/fetch-official-config.mjs 从特斯拉官网配置器抓取生成，**不要手改**：
//   npm run fetch:official
// 抓取时间：${new Date().toISOString()}
//
// 数据来源：${URL_}
//   配置器内嵌 JSON 的 Lexicon.m3 词典（${Object.keys(lex).length} 个官方选项）
//   + InitialConfig.Compositor.views（${Object.keys(views).length} 个官方机位）
//   官方词典版本：${configVersion || '（未取到）'}
//
// 说明：
//   1. image 一律留空字符串 ''——特斯拉官方色卡 / 轮毂图标素材版权归特斯拉所有，不随本仓库分发。
//      ui.js 取不到图标时会回退到 hex 色块。
//   2. hex 为从特斯拉官方色卡 PNG 采样得到的近似值，非官方色号，仅作 3D 上色近似。
//   3. 价格单位为「元」（ui.js 会除以 10000 显示为「万元」），为中国市场价格。
//   4. 官方图标素材接口无公开存档，api 留空。

export const OFFICIAL = {
  model3: {
    colors: ${JSON.stringify(colors, null, 6)},

    versions: ${JSON.stringify(versions, null, 6)},

    interiors: ${JSON.stringify(interiors, null, 6)},

    wheels: ${JSON.stringify(wheels, null, 6)},

    options: ${JSON.stringify(options, null, 6)},

    // 每个在售版本的官方规格（续航 / 加速 / 极速），直接来自官方词典 lexicon_specs
    trims: ${JSON.stringify(uniqueTrims, null, 6)},

    // 官方机位清单（外景 / 内饰 / 轮毂特写 / 座舱视角）
    views: ${JSON.stringify(viewList, null, 6)},

    source: '${URL_}',
    api: '',
    meta: {
      fetchedAt: '${new Date().toISOString()}',
      configVersion: '${configVersion}',
      optionCount: ${Object.keys(lex).length},
      viewCount: ${Object.keys(views).length},
    },
  },
};
`;
  console.log('\n—— 抓取结果 ——');
  console.log('车漆 ' + colors.length + ' / 内饰 ' + interiors.length + ' / 轮毂 ' + wheels.length +
    ' / 版本 ' + versions.length + ' / 选装 ' + options.length + ' / 官方机位 ' + viewList.length);
  console.log('版本：');
  for (const t of uniqueTrims) console.log('  ' + t.name + '  ¥' + t.price + '  续航 ' + t.range + '  0-100 ' + t.accel + '  极速 ' + t.topspeed);

  if (CHECK_ONLY) {
    const old = fs.existsSync(OUT) ? fs.readFileSync(OUT, 'utf8') : '';
    const names = (re) => [...old.matchAll(re)].map((m) => m[1]);
    // 生成的 official.js 用 JSON.stringify（双引号），取名正则要跟生成格式一致
    const diff = (label, oldNames, newNames) => {
      const gone = oldNames.filter((n) => !newNames.includes(n));
      const added = newNames.filter((n) => !oldNames.includes(n));
      console.log('--check：' + label + (added.length || gone.length ? ' 有变化' : ' 无变化') +
        ' → 新增 ' + (added.join('、') || '无') + '；官方已下架 ' + (gone.join('、') || '无'));
      return added.length + gone.length;
    };
    let changed = 0;
    changed += diff('车漆', names(/"name": "([^"]*车漆)"/g), colors.map((c) => c.name));
    changed += diff('轮毂', names(/"name": "([^"]*轮毂)"/g), wheels.map((w) => w.name));
    changed += diff('版本', names(/"name": "([^"]*版)"/g), versions.map((v) => v.name));
    console.log(changed ? '（--check 发现官方数据有更新，未写文件）' : '（--check：与仓库内数据一致，未写文件）');
    return;
  }
  fs.writeFileSync(OUT, out);
  console.log('\n已写入 ' + path.relative(ROOT, OUT) + '（' + out.length + ' 字节）');
}

main().catch((e) => {
  console.error('抓取失败：' + (e && e.message ? e.message : e));
  if (e && e.stack) console.error(e.stack);
  process.exit(1);
});

