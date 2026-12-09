// 资源加载：GLB（支持 Draco）+ 贴图降采样 + 进度回调。
import * as THREE from 'three';
import { GLTFLoader } from 'three/addons/loaders/GLTFLoader.js';
import { DRACOLoader } from 'three/addons/loaders/DRACOLoader.js';

let gltfLoader = null;
function getLoader() {
  if (gltfLoader) return gltfLoader;
  const draco = new DRACOLoader();
  draco.setDecoderPath('./vendor/three/draco/');
  gltfLoader = new GLTFLoader();
  gltfLoader.setDRACOLoader(draco);
  return gltfLoader;
}

const cache = new Map();

/**
 * 深拷贝场景：几何体与材质各自复制一份（贴图共享）。
 * 车辆构建会改节点层级、替换材质、拆分几何体，所以每次加载都要拿到一份干净的副本。
 */
function cloneScene(src) {
  const root = src.clone(true);
  const geos = new Map();
  const mats = new Map();
  const mat = (m) => {
    if (!mats.has(m)) mats.set(m, m.clone());
    return mats.get(m);
  };
  root.traverse((o) => {
    if (!o.isMesh) return;
    if (!geos.has(o.geometry)) geos.set(o.geometry, o.geometry.clone());
    o.geometry = geos.get(o.geometry);
    o.material = Array.isArray(o.material) ? o.material.map(mat) : mat(o.material);
  });
  return root;
}

/** 把超大贴图缩到 maxSize 以内（显存优化），并按需翻转/设置色彩空间。 */
export function downscaleTexture(tex, maxSize) {
  const img = tex.image;
  if (!img || !img.width || !img.height) return tex;
  const big = Math.max(img.width, img.height);
  if (big <= maxSize) return tex;
  const scale = maxSize / big;
  const w = Math.max(1, Math.round(img.width * scale));
  const h = Math.max(1, Math.round(img.height * scale));
  const canvas = document.createElement('canvas');
  canvas.width = w;
  canvas.height = h;
  const ctx = canvas.getContext('2d');
  ctx.drawImage(img, 0, 0, w, h);
  const out = new THREE.CanvasTexture(canvas);
  out.colorSpace = tex.colorSpace;
  out.wrapS = tex.wrapS;
  out.wrapT = tex.wrapT;
  out.flipY = tex.flipY;
  out.channel = tex.channel;
  out.anisotropy = tex.anisotropy;
  out.needsUpdate = true;
  tex.dispose();
  return out;
}

/**
 * 加载 GLB。返回 { scene, animations, json }。
 * @param {string} url
 * @param {{maxTextureSize?: number, onProgress?: (p:number)=>void}} opts
 */
export function loadGLB(url, opts = {}) {
  const key = url + '|' + (opts.maxTextureSize || 0);
  if (!cache.has(key)) cache.set(key, loadOnce(url, opts));
  // 缓存的是原始解析结果；每次调用返回一份独立的场景副本
  return cache.get(key).then((gltf) => ({ scene: cloneScene(gltf.scene), animations: gltf.animations, json: gltf.parser?.json }));
}

function loadOnce(url, opts) {
  return new Promise((resolve, reject) => {
    getLoader().load(
      url,
      (gltf) => {
        const max = opts.maxTextureSize || 0;
        if (max > 0) {
          const seen = new Map();
          gltf.scene.traverse((o) => {
            if (!o.isMesh) return;
            const mats = Array.isArray(o.material) ? o.material : [o.material];
            for (const m of mats) {
              for (const k of ['map', 'normalMap', 'roughnessMap', 'metalnessMap', 'aoMap', 'emissiveMap']) {
                const t = m[k];
                if (!t) continue;
                if (!seen.has(t)) seen.set(t, downscaleTexture(t, max));
                m[k] = seen.get(t);
              }
            }
          });
        }
        resolve(gltf);
      },
      (e) => {
        if (opts.onProgress) opts.onProgress(e.total ? e.loaded / e.total : 0);
      },
      reject,
    );
  });
}
