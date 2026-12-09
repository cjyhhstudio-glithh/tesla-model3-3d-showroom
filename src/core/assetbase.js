// 素材地址：本地优先，本地没有就自动改用远程素材仓库。
//
// 仓库里已随附 CC BY 4.0 授权的 3D 模型，本地直接可用；
// 万一本地缺文件（例如只拉了代码），就自动切到公开仓库下载，线上效果与本地完全一致。
// 远程有多个源（Pages / raw / jsDelivr），谁先响应就用谁——
// 各地网络到 GitHub 的快慢差很多，不写死一个地址。
import * as THREE from 'three';

/**
 * 远程素材候选源（同一份素材的多个分发地址）。
 * 顺序无所谓——启动时会并行探测，谁先响应且可用就用谁。
 * 把自己的 CDN / 对象存储地址加到最前面即可（例如国内更快的边缘平台）。
 */
export const REMOTE_BASES = [
  // 本项目自己的 GitHub Pages / raw / jsDelivr 三个分发地址（同一份素材的多路分发）
  'https://cjyhhstudio-glithh.github.io/tesla-model3-3d-showroom/',
  'https://raw.githubusercontent.com/cjyhhstudio-glithh/tesla-model3-3d-showroom/main/',
  'https://cdn.jsdelivr.net/gh/cjyhhstudio-glithh/tesla-model3-3d-showroom@main/',
];

/**
 * 允许用 URL 参数临时指定素材源，方便测试自己的部署地址：
 * 例：index.html?assets=https://xxx.pages.edgeone.ai/ 
 */
export function queryBase() {
  try {
    const v = new URLSearchParams(location.search).get('assets');
    return v && /^https?:\/\//.test(v) ? v.replace(/\/$/, '/') : '';
  } catch {
    return '';
  }
}

let remote = false;
let base = REMOTE_BASES[0];

/** 现在是不是在用远程素材。 */
export function isRemote() {
  return remote;
}

/** 当前用的远程源。 */
export function currentBase() {
  return base;
}

/**
 * 切换素材来源。three 的默认加载管理器负责改写所有 assets/ 开头的相对路径，
 * 所以 GLB、HDR、贴图会一起换掉。
 */
export function setRemote(on) {
  remote = !!on;
  THREE.DefaultLoadingManager.setURLModifier(
    remote ? (url) => (url.startsWith('assets/') ? base + url : url) : null,
  );
}

/** 不是 three 加载的资源（例如官方配置里的 <img>）用这个换地址。 */
export function assetUrl(path) {
  if (!path) return path;
  return remote && path.startsWith('assets/') ? base + path : path;
}

/** 探测本地有没有这个文件（HEAD，不下载正文）。 */
export async function hasLocal(path) {
  try {
    const res = await fetch(path, { method: 'HEAD', cache: 'no-store' });
    return res.ok;
  } catch {
    return false;
  }
}

/** 并行探测候选源，取最先响应且可用的那个。 */
export async function pickRemoteBase(samplePath, timeout = 8000) {
  const probe = async (b) => {
    const ctl = new AbortController();
    const timer = setTimeout(() => ctl.abort(), timeout);
    try {
      const res = await fetch(b + samplePath, { method: 'HEAD', signal: ctl.signal });
      return res.ok ? b : null;
    } catch {
      return null;
    } finally {
      clearTimeout(timer);
    }
  };
  const candidates = [queryBase(), ...REMOTE_BASES].filter(Boolean);
  const found = await Promise.all(candidates.map(probe));
  const ok = found.find(Boolean);
  base = ok || candidates[0] || REMOTE_BASES[0];
  return base;
}
