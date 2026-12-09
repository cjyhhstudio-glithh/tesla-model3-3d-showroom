// 车外空气质量实测：Open-Meteo Air Quality API。
//
// 为什么用外部数据：座舱健康面板原先只有模拟 PM2.5，「更真实」的最低成本做法是把
// **车外** PM2.5 换成真实观测值，车内值仍由净化动画收敛（座舱内没有传感器可读）。
//
// 口径说明：
//   · 数据源是 Open-Meteo 的 CAMS 全球大气模型 + 地面观测再分析，**不是特斯拉官方数据**，
//     也不是本机传感器实测，UI 里标为「实测 · Open-Meteo」并附城市与时间。
//   · 免费、无需 API key、开放跨域（access-control-allow-origin: *）。
//   · 取不到时由调用方回退到模拟值，并把失败原因显示出来，不静默假装实测。
export const CITIES = [
  { id: 'shanghai', name: '上海', lat: 31.2304, lon: 121.4737 },
  { id: 'beijing', name: '北京', lat: 39.9042, lon: 116.4074 },
  { id: 'hangzhou', name: '杭州', lat: 30.2741, lon: 120.1551 },
  { id: 'shenzhen', name: '深圳', lat: 22.5431, lon: 114.0579 },
  { id: 'guangzhou', name: '广州', lat: 23.1291, lon: 113.2644 },
  { id: 'chengdu', name: '成都', lat: 30.5728, lon: 104.0668 },
];

export const CITY_BY_ID = Object.fromEntries(CITIES.map((c) => [c.id, c]));

/**
 * 取某城市当前小时的空气质量。
 * @param {string} cityId CITIES 里的城市 id
 * @param {number} timeoutMs 超时（毫秒），默认 8 秒
 * @returns {Promise<{city:string,cityName:string,pm25:number,pm10:number|null,aqi:number|null,time:string,source:string}>}
 */
export async function fetchOutdoorAir(cityId, timeoutMs = 8000) {
  const city = CITY_BY_ID[cityId] || CITIES[0];
  const url =
    'https://air-quality-api.open-meteo.com/v1/air-quality' +
    `?latitude=${city.lat}&longitude=${city.lon}` +
    '&current=pm2_5,pm10,european_aqi&timezone=auto';
  const ctrl = new AbortController();
  const timer = setTimeout(() => ctrl.abort(), timeoutMs);
  try {
    const res = await fetch(url, { signal: ctrl.signal });
    if (!res.ok) throw new Error('HTTP ' + res.status);
    const json = await res.json();
    const cur = json.current || {};
    if (typeof cur.pm2_5 !== 'number') throw new Error('返回里没有 pm2_5');
    return {
      city: city.id,
      cityName: city.name,
      pm25: cur.pm2_5,
      pm10: typeof cur.pm10 === 'number' ? cur.pm10 : null,
      aqi: typeof cur.european_aqi === 'number' ? cur.european_aqi : null,
      time: cur.time || '',
      source: 'Open-Meteo Air Quality API',
    };
  } finally {
    clearTimeout(timer);
  }
}
