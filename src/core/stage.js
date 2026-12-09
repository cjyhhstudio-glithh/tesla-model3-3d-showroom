// 舞台：渲染器、相机、轨道控制、展厅环境、反射地面、后期泛光。
import * as THREE from 'three';
import { OrbitControls } from 'three/addons/controls/OrbitControls.js';
import { EffectComposer } from 'three/addons/postprocessing/EffectComposer.js';
import { RenderPass } from 'three/addons/postprocessing/RenderPass.js';
import { UnrealBloomPass } from 'three/addons/postprocessing/UnrealBloomPass.js';
import { OutputPass } from 'three/addons/postprocessing/OutputPass.js';
import { Reflector } from 'three/addons/objects/Reflector.js';
import { HDRLoader } from 'three/addons/loaders/HDRLoader.js';

const easeInOut = (t) => (t < 0.5 ? 4 * t * t * t : 1 - Math.pow(-2 * t + 2, 3) / 2);

/** 程序化摄影棚环境：暗房 + 顶部柔光箱 + 两侧长条灯，给车漆干净的长高光。 */
function buildStudioEnvironment(renderer) {
  const env = new THREE.Scene();
  const add = (w, h, d, x, y, z, rgb, intensity = 1) => {
    const m = new THREE.Mesh(
      new THREE.BoxGeometry(w, h, d),
      new THREE.MeshBasicMaterial({ color: new THREE.Color().setRGB(rgb[0] * intensity, rgb[1] * intensity, rgb[2] * intensity), side: THREE.DoubleSide }),
    );
    m.position.set(x, y, z);
    env.add(m);
    return m;
  };
  // 暗房
  const room = new THREE.Mesh(new THREE.BoxGeometry(60, 24, 60), new THREE.MeshBasicMaterial({ color: 0x07090c, side: THREE.BackSide }));
  room.position.y = 11.9;
  env.add(room);
  // 地面（略带反射感的深灰）
  add(60, 0.1, 60, 0, -0.1, 0, [0.05, 0.055, 0.065]);
  // 顶部主柔光箱
  add(13, 0.1, 6.5, 0, 8.2, 0, [1, 1, 1.04], 2.3);
  // 两侧长条灯（车身侧面高光带）
  add(16, 1.3, 0.1, 0, 3.3, 9.5, [0.92, 0.97, 1], 3.6);
  add(16, 1.3, 0.1, 0, 3.3, -9.5, [0.92, 0.97, 1], 3.6);
  // 前后补光
  add(0.1, 3.2, 9, 12.5, 3.6, 0, [1, 0.98, 0.95], 1.9);
  add(0.1, 3.2, 9, -12.5, 3.6, 0, [0.95, 0.98, 1], 1.6);
  // 斜上方两条窄灯（车顶/风挡勾边）
  add(14, 0.1, 0.5, 0, 6.6, 4.2, [1, 1, 1], 5);
  add(14, 0.1, 0.5, 0, 6.6, -4.2, [1, 1, 1], 5);

  const pmrem = new THREE.PMREMGenerator(renderer);
  const tex = pmrem.fromScene(env, 0.035).texture;
  pmrem.dispose();
  env.traverse((o) => {
    if (o.isMesh) {
      o.geometry.dispose();
      o.material.dispose();
    }
  });
  return tex;
}

/** 展厅地面：镜面反射 + 距离淡出 + 展台光环。 */
function buildFloor() {
  const group = new THREE.Group();
  group.name = 'floor';

  const shader = {
    name: 'ShowroomFloor',
    uniforms: {
      color: { value: null },
      tDiffuse: { value: null },
      textureMatrix: { value: null },
      uReflect: { value: 0.42 },
      uRingRadius: { value: 3.75 },
      uRingColor: { value: new THREE.Color(0x6fb6ff) },
      uRingGlow: { value: 0.55 },
      uTime: { value: 0 },
      uHorizon: { value: new THREE.Color(0x0c1016) },
    },
    vertexShader: /* glsl */ `
      uniform mat4 textureMatrix;
      varying vec4 vUv;
      varying vec3 vWorld;
      #include <common>
      #include <logdepthbuf_pars_vertex>
      void main() {
        vUv = textureMatrix * vec4( position, 1.0 );
        vec4 wp = modelMatrix * vec4( position, 1.0 );
        vWorld = wp.xyz;
        gl_Position = projectionMatrix * viewMatrix * wp;
        #include <logdepthbuf_vertex>
      }`,
    fragmentShader: /* glsl */ `
      uniform vec3 color;
      uniform sampler2D tDiffuse;
      uniform float uReflect;
      uniform float uRingRadius;
      uniform vec3 uRingColor;
      uniform float uRingGlow;
      uniform float uTime;
      uniform vec3 uHorizon;
      varying vec4 vUv;
      varying vec3 vWorld;
      #include <logdepthbuf_pars_fragment>

      float hash(vec2 p) { return fract(sin(dot(p, vec2(127.1, 311.7))) * 43758.5453123); }
      float noise(vec2 p) {
        vec2 i = floor(p), f = fract(p);
        f = f * f * (3.0 - 2.0 * f);
        return mix(mix(hash(i), hash(i + vec2(1, 0)), f.x), mix(hash(i + vec2(0, 1)), hash(i + vec2(1, 1)), f.x), f.y);
      }

      void main() {
        #include <logdepthbuf_fragment>
        vec2 xz = vWorld.xz;
        float r = length(xz);

        // 轻微模糊的反射（5 点采样），越远越糊
        vec2 px = vec2(vUv.w * 0.0022 * (0.6 + r * 0.22));
        vec3 refl = texture2DProj( tDiffuse, vUv ).rgb * 0.36;
        refl += texture2DProj( tDiffuse, vUv + vec4( px.x,  px.y, 0.0, 0.0) ).rgb * 0.16;
        refl += texture2DProj( tDiffuse, vUv + vec4(-px.x,  px.y, 0.0, 0.0) ).rgb * 0.16;
        refl += texture2DProj( tDiffuse, vUv + vec4( px.x, -px.y, 0.0, 0.0) ).rgb * 0.16;
        refl += texture2DProj( tDiffuse, vUv + vec4(-px.x, -px.y, 0.0, 0.0) ).rgb * 0.16;

        // 地面底色：展台中心被顶灯打亮，向外渐暗，带极细颗粒
        float grain = noise(xz * 55.0) * 0.006;
        float pool = exp(-r * r / 34.0);
        vec3 base = color * (0.35 + 1.25 * pool) + grain;

        // 反射随距离淡出（菲涅尔感：掠射角更强）
        vec3 viewDir = normalize(cameraPosition - vWorld);
        float fres = pow(1.0 - clamp(viewDir.y, 0.0, 1.0), 2.0);
        float fade = smoothstep(30.0, 4.0, r);
        vec3 col = base + refl * uReflect * fade * (0.5 + 1.1 * fres);

        // 展台光环：细亮线 + 柔和辉光 + 缓慢流动的亮弧
        float d = abs(r - uRingRadius);
        float line = smoothstep(0.018, 0.004, d);
        float glow = exp(-d * 9.0) * 0.22;
        float ang = atan(xz.y, xz.x);
        float sweep = 0.35 + 0.65 * pow(0.5 + 0.5 * sin(ang * 2.0 - uTime * 0.6), 6.0);
        col += uRingColor * (line * uRingGlow * sweep + glow * 0.5);

        // 刻度短线的内圈（每 5° 一格）
        float tick = smoothstep(0.012, 0.004, abs(fract(ang * 36.0 / 6.2831853 + 0.5) - 0.5) * r * 0.1745) * step(uRingRadius + 0.05, r) * step(r, uRingRadius + 0.13);
        col += uRingColor * tick * 0.28;

        // 远处融入地平线色，隐藏地面边界
        col = mix(uHorizon, col, smoothstep(34.0, 12.0, r));

        gl_FragColor = vec4(col, 1.0);
        #include <tonemapping_fragment>
        #include <colorspace_fragment>
      }`,
  };

  const reflector = new Reflector(new THREE.CircleGeometry(40, 96), {
    clipBias: 0.003,
    textureWidth: 1536,
    textureHeight: 1536,
    color: 0x1a1f27,
    shader,
    multisample: 4,
  });
  reflector.rotation.x = -Math.PI / 2;
  reflector.position.y = -0.002;
  reflector.name = 'floorReflector';
  group.add(reflector);

  // 阴影接收层
  const shadowPlane = new THREE.Mesh(new THREE.CircleGeometry(14, 48), new THREE.ShadowMaterial({ opacity: 0.55, color: 0x000000 }));
  shadowPlane.rotation.x = -Math.PI / 2;
  shadowPlane.position.y = 0.001;
  shadowPlane.receiveShadow = true;
  shadowPlane.name = 'floorShadow';
  group.add(shadowPlane);

  group.userData.reflector = reflector;
  return group;
}

/** 展厅背景穹顶：地平线处微亮、向上渐暗，背后有一团柔光。 */
function buildBackdrop() {
  const mat = new THREE.ShaderMaterial({
    side: THREE.BackSide,
    depthWrite: false,
    fog: false,
    uniforms: {
      uHorizon: { value: new THREE.Color(0x0c1016) },
      uZenith: { value: new THREE.Color(0x040508) },
      uGlow: { value: new THREE.Color(0x16202e) },
    },
    vertexShader: /* glsl */ `
      varying vec3 vDir;
      void main() {
        vDir = normalize(position);
        vec4 p = projectionMatrix * modelViewMatrix * vec4(position, 1.0);
        gl_Position = p.xyww; // 永远在最远处
      }`,
    fragmentShader: /* glsl */ `
      uniform vec3 uHorizon;
      uniform vec3 uZenith;
      uniform vec3 uGlow;
      varying vec3 vDir;
      void main() {
        vec3 d = normalize(vDir);
        float h = clamp(d.y, -1.0, 1.0);
        vec3 col = mix(uHorizon, uZenith, smoothstep(0.0, 0.42, h));
        // 展台后方的柔光（朝 -X 方向）
        float g = pow(max(dot(normalize(vec3(d.x, 0.0, d.z)), vec3(-1.0, 0.0, 0.0)), 0.0), 3.0) * exp(-abs(h) * 5.0);
        col += uGlow * g;
        // 细噪点，避免色带
        float n = fract(sin(dot(gl_FragCoord.xy, vec2(12.9898, 78.233))) * 43758.5453);
        col += (n - 0.5) * 0.004;
        gl_FragColor = vec4(col, 1.0);
        #include <tonemapping_fragment>
        #include <colorspace_fragment>
      }`,
  });
  const m = new THREE.Mesh(new THREE.SphereGeometry(50, 48, 24), mat);
  m.name = 'backdrop';
  m.renderOrder = -10;
  m.frustumCulled = false;
  return m;
}

/** 车底接触阴影（径向渐变贴片）。 */
export function buildContactShadow(length, width) {
  const c = document.createElement('canvas');
  c.width = 256;
  c.height = 256;
  const g = c.getContext('2d');
  const grad = g.createRadialGradient(128, 128, 10, 128, 128, 128);
  grad.addColorStop(0, 'rgba(0,0,0,0.92)');
  grad.addColorStop(0.45, 'rgba(0,0,0,0.7)');
  grad.addColorStop(0.8, 'rgba(0,0,0,0.18)');
  grad.addColorStop(1, 'rgba(0,0,0,0)');
  g.fillStyle = grad;
  g.fillRect(0, 0, 256, 256);
  const tex = new THREE.CanvasTexture(c);
  const m = new THREE.Mesh(
    new THREE.PlaneGeometry(length * 1.22, width * 1.32),
    new THREE.MeshBasicMaterial({ map: tex, transparent: true, opacity: 0.82, depthWrite: false, toneMapped: false }),
  );
  m.rotation.x = -Math.PI / 2;
  m.position.y = 0.004;
  m.renderOrder = 1;
  m.name = 'contactShadow';
  return m;
}

export class Stage {
  constructor(container) {
    this.container = container;
    const w = container.clientWidth || window.innerWidth;
    const h = container.clientHeight || window.innerHeight;

    const renderer = new THREE.WebGLRenderer({ antialias: true, powerPreference: 'high-performance', alpha: false });
    renderer.setPixelRatio(Math.min(window.devicePixelRatio || 1, 2));
    renderer.setSize(w, h);
    renderer.outputColorSpace = THREE.SRGBColorSpace;
    renderer.toneMapping = THREE.ACESFilmicToneMapping;
    renderer.toneMappingExposure = 0.95;
    renderer.shadowMap.enabled = true;
    renderer.shadowMap.type = THREE.PCFSoftShadowMap;
    renderer.localClippingEnabled = true;
    container.appendChild(renderer.domElement);
    this.renderer = renderer;

    const scene = new THREE.Scene();
    scene.background = new THREE.Color(0x07090d);
    scene.fog = new THREE.Fog(0x0c1016, 26, 60);
    scene.add(buildBackdrop());
    scene.environment = buildStudioEnvironment(renderer);
    scene.environmentIntensity = 1.0;
    this._studioEnv = scene.environment;
    this._hdrCache = new Map();
    this.scene = scene;

    const camera = new THREE.PerspectiveCamera(30, w / h, 0.03, 120);
    camera.position.set(6.2, 2.3, -5.6);
    this.camera = camera;

    const controls = new OrbitControls(camera, renderer.domElement);
    controls.enableDamping = true;
    controls.dampingFactor = 0.07;
    controls.target.set(0, 0.72, 0);
    controls.minDistance = 1.6;
    controls.maxDistance = 32; // 竖屏时取景要退得更远，限制别卡住相机
    controls.maxPolarAngle = Math.PI / 2 - 0.012;
    controls.zoomSpeed = 0.9;
    controls.rotateSpeed = 0.75;
    controls.panSpeed = 0.6;
    controls.screenSpacePanning = true;
    this.controls = controls;

    // 主光（投影）+ 补光
    const key = new THREE.DirectionalLight(0xffffff, 0.85);
    key.position.set(4.5, 9, -3.5);
    key.castShadow = true;
    key.shadow.mapSize.set(2048, 2048);
    key.shadow.camera.left = -5.5;
    key.shadow.camera.right = 5.5;
    key.shadow.camera.top = 5.5;
    key.shadow.camera.bottom = -5.5;
    key.shadow.camera.near = 1;
    key.shadow.camera.far = 24;
    key.shadow.bias = -0.0004;
    key.shadow.normalBias = 0.03;
    key.shadow.radius = 5;
    scene.add(key);
    this.keyLight = key;
    const hemi = new THREE.HemisphereLight(0xbfd4ff, 0x0a0c10, 0.18);
    scene.add(hemi);

    this.floor = buildFloor();
    scene.add(this.floor);

    // 后期：泛光 + 输出
    const rt = new THREE.WebGLRenderTarget(w, h, { type: THREE.HalfFloatType, samples: 4 });
    const composer = new EffectComposer(renderer, rt);
    composer.setPixelRatio(renderer.getPixelRatio());
    composer.setSize(w, h);
    composer.addPass(new RenderPass(scene, camera));
    const bloom = new UnrealBloomPass(new THREE.Vector2(w, h), 0.3, 0.6, 1.3);
    composer.addPass(bloom);
    composer.addPass(new OutputPass());
    this.composer = composer;
    this.bloom = bloom;

    this.clock = new THREE.Clock();
    this.now = () => performance.now(); // 可注入的时钟（自动化测试用虚拟时间步进）
    this.tweens = new Set();
    this.interiorMode = false;
    this._onResize = () => this.resize();
    window.addEventListener('resize', this._onResize);

    // 车内视角：滚轮改为沿视线方向平移（相机 + 目标一起动）
    renderer.domElement.addEventListener(
      'wheel',
      (e) => {
        if (!this.interiorMode) return;
        e.preventDefault();
        const dir = new THREE.Vector3();
        camera.getWorldDirection(dir);
        const step = -Math.sign(e.deltaY) * Math.min(Math.abs(e.deltaY) / 100, 3) * 0.12;
        const p = camera.position.clone().addScaledVector(dir, step);
        if (this.interiorBounds && !this.interiorBounds.containsPoint(p)) return;
        camera.position.copy(p);
        controls.target.addScaledVector(dir, step);
      },
      { passive: false },
    );
  }

  resize() {
    const w = this.container.clientWidth || window.innerWidth;
    const h = this.container.clientHeight || window.innerHeight;
    this.camera.aspect = w / h;
    this.camera.updateProjectionMatrix();
    this.renderer.setSize(w, h);
    this.composer.setSize(w, h);
  }

  /** 相机飞行到指定位置/目标。 */
  flyTo(position, target, duration = 1.4, opts = {}) {
    const cam = this.camera;
    const ctl = this.controls;
    for (const t of this.tweens) if (t.kind === 'camera') this.tweens.delete(t);
    const p0 = cam.position.clone();
    const t0 = ctl.target.clone();
    const p1 = position.clone();
    const t1 = target.clone();
    const start = this.now();
    const dur = Math.max(duration, 0.001) * 1000;
    const onDone = opts.onDone;
    const tween = {
      kind: 'camera',
      tick: (now) => {
        const k = Math.max(0, Math.min((now - start) / dur, 1));
        const e = easeInOut(k);
        cam.position.lerpVectors(p0, p1, e);
        ctl.target.lerpVectors(t0, t1, e);
        if (k >= 1) {
          this.tweens.delete(tween);
          this.flying = false;
          cam.lookAt(ctl.target); // 先把朝向摆正，再交给回调（瞬时飞行时上一帧的朝向还是旧的）
          if (onDone) onDone();
        }
      },
    };
    this.flying = true; // 飞行期间不让 OrbitControls 的距离限制干预
    this.tweens.add(tween);
    return tween;
  }

  /** 立即中断相机飞行。 */
  stopFly() {
    for (const t of [...this.tweens]) if (t.kind === 'camera') this.tweens.delete(t);
    this.flying = false;
  }

  /** 车内环视模式：目标点贴在相机前 2cm，拖动即原地转头。 */
  setInteriorMode(on, bounds) {
    this.interiorMode = on;
    this.interiorBounds = bounds || null;
    const ctl = this.controls;
    if (on) {
      const dir = new THREE.Vector3();
      this.camera.getWorldDirection(dir);
      ctl.target.copy(this.camera.position).addScaledVector(dir, 0.02);
      this.camera.lookAt(ctl.target);
      ctl.minDistance = 0.02;
      ctl.maxDistance = 0.02;
      ctl.enableZoom = false;
      ctl.enablePan = false;
      ctl.rotateSpeed = -0.45; // 车内拖拽方向更符合"环视"直觉
      ctl.maxPolarAngle = Math.PI - 0.05;
    } else {
      ctl.minDistance = 1.6;
      ctl.maxDistance = 32;
      ctl.enableZoom = true;
      ctl.enablePan = true;
      ctl.rotateSpeed = 0.75;
      ctl.maxPolarAngle = Math.PI / 2 - 0.012;
    }
  }

  update() {
    const now = this.now();
    for (const tw of [...this.tweens]) tw.tick(now);
    if (this.flying) this.camera.lookAt(this.controls.target);
    else this.controls.update();
    this.floor.userData.reflector.material.uniforms.uTime.value = now / 1000;
  }

  render() {
    this.composer.render();
  }

  /**
   * 预编译场景里所有材质（含当前不可见的对象）的着色器，避免首帧卡顿。
   * 编译目标与实际渲染一致（后处理的离屏目标），否则编译出来的是用不上的变体。
   */
  /** 官方 HDR 环境光（官网配置器同款）；加载失败或传空时回到程序化摄影棚环境。 */
  async setEnvironment(url) {
    if (!url) {
      this.scene.environment = this._studioEnv;
      this.scene.environmentIntensity = 1.0;
      return false;
    }
    try {
      let tex = this._hdrCache.get(url);
      if (!tex) {
        const data = await new HDRLoader().loadAsync(url);
        data.mapping = THREE.EquirectangularReflectionMapping;
        const pmrem = new THREE.PMREMGenerator(this.renderer);
        tex = pmrem.fromEquirectangular(data).texture;
        data.dispose();
        pmrem.dispose();
        this._hdrCache.set(url, tex);
      }
      this.scene.environment = tex;
      this.scene.environmentIntensity = 1.0;
      return true;
    } catch (e) {
      console.warn('[stage] 官方 HDR 加载失败，使用摄影棚环境', e);
      this.scene.environment = this._studioEnv;
      this.scene.environmentIntensity = 1.0;
      return false;
    }
  }

  async precompile(scene) {
    const r = this.renderer;
    const guard = (p) => Promise.race([p, new Promise((res) => setTimeout(res, 6000))]);
    r.setRenderTarget(this.composer.renderTarget1);
    try {
      await guard(r.compileAsync(scene, this.camera));
    } finally {
      r.setRenderTarget(null);
    }
  }

  /**
   * 预热某个材质状态（如剖切）的着色器：暂停渲染 → 临时套用状态 → 异步编译 → 还原。
   * three 只在渲染时更新"裁剪平面数量"，所以先渲染一个带裁剪平面的探针把状态对齐。
   */
  async warmVariant(scene, apply, restore) {
    const r = this.renderer;
    const guard = (p) => Promise.race([p, new Promise((res) => setTimeout(res, 6000))]);
    if (!this._probe) {
      const mat = new THREE.MeshBasicMaterial({ colorWrite: false, depthWrite: false, depthTest: false });
      mat.clippingPlanes = [new THREE.Plane(new THREE.Vector3(0, 1, 0), 1e6)];
      this._probe = new THREE.Scene();
      this._probe.add(new THREE.Mesh(new THREE.BufferGeometry().setAttribute('position', new THREE.BufferAttribute(new Float32Array(9), 3)), mat));
    }
    this.paused = true;
    try {
      apply();
      r.render(this._probe, this.camera);
      r.setRenderTarget(this.composer.renderTarget1);
      await guard(r.compileAsync(scene, this.camera));
    } finally {
      r.setRenderTarget(null);
      try {
        restore();
      } finally {
        this.paused = false; // 无论如何都要恢复出帧
      }
    }
  }

  dispose() {
    window.removeEventListener('resize', this._onResize);
    this.renderer.dispose();
  }
}

export { easeInOut };
