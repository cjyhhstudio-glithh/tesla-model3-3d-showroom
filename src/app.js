// 应用壳：舞台 + 车辆 + 界面。负责车型切换、部件开合、灯光、视图模式、热点、导览。
import * as THREE from 'three';
import { Stage, buildContactShadow } from './core/stage.js';
import { Car } from './car/car.js';
import { MODELS, MODEL_ORDER } from './models/index.js';
import { fetchOutdoorAir } from './data/airquality.js';
import { SPECS, HOTSPOTS } from './models/specs.js';
import { UI } from './ui/ui.js';
import * as geo from './car/geo.js';
import { SynthPlayer } from './car/audio.js';
import { hasLocal, setRemote, isRemote, pickRemoteBase } from './core/assetbase.js';

const PARTS = ['doorFL', 'doorFR', 'doorRL', 'doorRR', 'hood', 'trunk']; // 各车型按实际铰链取子集
const DEFAULT_FEATURES = { head: true, tail: true, hazard: false, cabin: true, charge: false, spoiler: false, scissor: false, sensors: false, air: false, massage: false, zeroG: false, hdr: true };

export class App {
  constructor() {
    this.stage = new Stage(document.getElementById('stage'));
    this.ui = new UI(this, document.getElementById('ui'));
    this.car = null;
    this.modelId = null;
    this.shadow = null;
    this.state = {
      parts: {},
      features: { ...DEFAULT_FEATURES },
      mode: 'exterior',
      ranges: { xray: 0, cut: 0.5, explode: 0 },
      hotspots: !this._isPhone(), // 手机上默认只显示车模，热点由用户手动打开
      view: 'front34',
    };
    this.views = [];
    this.hotspots = [];
    this.parts = PARTS;
    this.cabinBounds = null;
    this.clock = new THREE.Clock();
    this._ray = new THREE.Raycaster();
    this._ndc = new THREE.Vector2();
    this._v = new THREE.Vector3();
    this._loading = false;
    this._renderTimer = 0;
    this._lastTick = 0;
    this._lastRaf = 0;
    this.tour = null;
    this.audio = new SynthPlayer(); // 中控屏音乐（WebAudio 程序合成，无音频文件）
    this.screenFocus = false; // 是否处于中控屏放大交互状态
    this.manual = false; // 自动化测试：改用虚拟时钟手动步进
    this._vt = 0;
    this.stage.now = () => (this.manual ? this._vt : performance.now());
    this._bind();
    this._frame = this._frame.bind(this);
    this.THREE = THREE;
    this.geo = geo;
  }

  async init() {
    const params = new URLSearchParams(location.search);
    const id = MODELS[params.get('model')] ? params.get('model') : MODEL_ORDER[0];
    this._modelList(id);
    await this.setModel(id);
    this._lastTick = this._lastRaf = performance.now();
    requestAnimationFrame(this._frame);
    // 兜底：有些内嵌浏览器面板不触发 requestAnimationFrame，改由定时器推进，保证动画与交互照常
    setInterval(() => this._fallbackTick(), 40);
    // 交互即时渲染：主循环不出帧时，拖动相机也要立刻重绘
    this.stage.controls.addEventListener('change', () => this._requestRender());
    // 屏幕尺寸 / 布局变化后重新取景（竖屏、横屏、抽屉展开收起）
    window.addEventListener('resize', () => {
      clearTimeout(this._resizeT);
      this._resizeT = setTimeout(() => this.onLayoutChange(), 200);
    });
  }

  /** 布局变了（换了断点 / 转屏 / 窗口大小）：重算视角并把车重新放进取景框。 */
  onLayoutChange() {
    if (!this.car || this._loading) return;
    this._buildViews();
    const v = this.state.view;
    if (v && this.views.some((x) => x.id === v)) this.goView(v, 0.01);
  }

  /** rAF 超过 120 ms 没触发时，由定时器推进一帧。 */
  _fallbackTick() {
    const now = performance.now();
    if (this.stage.paused || now - this._lastRaf < 120) return;
    const dt = Math.min((now - this._lastTick) / 1000, 0.1);
    this._lastTick = now;
    this._tick(dt);
  }

  /** 主循环不出帧时，相机变化后立即重绘（16 ms 节流）。 */
  _requestRender() {
    if (this.stage.paused || this._renderTimer) return;
    if (performance.now() - this._lastRaf < 120) return; // 主循环正常
    this._renderTimer = setTimeout(() => {
      this._renderTimer = 0;
      this.stage.render();
    }, 16);
  }

  _modelList(current) {
    this.ui.setModels(
      MODEL_ORDER.map((id) => ({ id, name: MODELS[id].name, ready: !MODELS[id].disabled, note: MODELS[id].note })),
      current,
    );
  }

  // ───────────────────────── 素材来源 ─────────────────────────
  /**
   * 本地有素材就用本地；没有（开源版仓库 / 线上 Pages）就切到远程素材仓库，
   * 这样线上演示和本地跑出来完全一样。
   */
  async _resolveAssets(def) {
    if (this._assetMode) return;
    // HDR 是可选项：车型没配环境贴图时（def.hdr 为空）只要求车模在本地
    const local = (await hasLocal(def.body)) && (!def.hdr || (await hasLocal(def.hdr)));
    if (local) {
      setRemote(false);
      this._assetMode = 'local';
      return;
    }
    const base = await pickRemoteBase(def.body); // 多个源（含 ?assets= 指定的）里挑响应最快的
    setRemote(true);
    this._assetMode = 'remote';
    console.info('[app] 本地没有官方模型，改用远程素材仓库：', base);
  }

  // ───────────────────────── 车型 ─────────────────────────
  async setModel(id) {
    const def = MODELS[id];
    if (!def || this._loading || id === this.modelId) return;
    this._loading = true;
    this.ui.setTabsEnabled(false);
    this.stopTour();
    this.audio.stop(); // 切换车型时停止播放
    this.screenFocus = false;
    this.ui.setScreenFocus(false);
    const loadText = () => (isRemote() ? '正在从线上素材仓库下载 3D 模型…' : '正在加载 3D 模型…');
    this.ui.setLoading(true, 0, def.name, loadText());
    await new Promise((r) => setTimeout(r, 40)); // 让加载界面先刷新
    await this._resolveAssets(def); // 本地没有素材就改用远程素材仓库
    try {
      if (this.car) {
        this.car.dispose();
        this.car = null;
      }
      const car = new Car(def);
      await car.load({
        noPatch: new URLSearchParams(location.search).has('nopatch'),
        onProgress: (p) => this.ui.setLoading(true, p * 0.92, def.name, loadText()),
      });
      this.car = car;
      this.modelId = id;
      this.stage.scene.add(car.group);
      // 中控屏交互：注入宿主接口（屏幕上的控件通过它控制 3D 车）
      this.state.paint = def.defaultColor;
      this.state.interior = def.defaultInterior;
      car.screens.center.host = this._screenHost();
      car.screens.center.audio = this.audio;
      car.screens.center.setModel(def, id);

      // 接触阴影
      if (this.shadow) {
        this.stage.scene.remove(this.shadow);
        this.shadow.geometry.dispose();
        this.shadow.material.map.dispose();
        this.shadow.material.dispose();
      }
      const b = car.bounds;
      this.shadow = buildContactShadow(b.max.x - b.min.x, b.max.z - b.min.z);
      this.stage.scene.add(this.shadow);

      // 状态复位
      this.parts = PARTS.filter((p) => car.hinges[p]);
      this.state.parts = {};
      for (const p of this.parts) this.state.parts[p] = false;
      this.state.features = { ...DEFAULT_FEATURES };
      this.stage.setEnvironment(this.state.features.hdr ? def.hdr : null);
      this.state.mode = 'exterior';
      this.state.ranges = { xray: 0, cut: 0.5, explode: 0 };
      this.state.cutAxis = 'x';
      // 车内 PM2.5 随净化收敛（模拟）；车外 PM2.5 取实测（Open-Meteo），取不到时回退模拟并标注
      this.state.air = { inside: 68, outside: 75, target: 12, city: def.air?.city || 'shanghai', real: null, error: '' };
      car.setLights('head', true);
      car.setLights('tail', true);
      car.setLights('lamp', !def.materials.lights?.lamp?.signal); // 转向灯平时熄灭

      this._modelList(id);
      this.ui.setInfo(SPECS[id], def);
      this.ui.setControls(def, Object.keys(car.hinges));
      if (def.wheels?.defaultVariant) this.car.setWheelStyle(def.wheels.defaultVariant);
      this.ui.setCutAxis('x');
      this.ui.setAir(this.state.air, def.air, false);
      this.refreshAir(def.air?.city);
      // 先建视角表，再渲染视角栏，最后按真实布局求解取景——
      // 空视角栏与满视角栏高度不同，顺序反了会算错可用区域。
      this._buildViewList();
      this.ui.setViews(this.views.filter((v) => !v.hidden), 'front34');
      this._refitViews();
      this._buildHotspots();
      this._sync();
      this.goView('front34', 0.01);

      // 着色器预编译 + 预热一帧（含剖切变体）：首帧与首次进入剖切都不再卡顿。
      // 全部在加载遮罩后面完成，不占用加载完成后的交互时间。
      this.ui.setLoading(true, 1, def.name, '正在准备渲染…');
      try {
        await this.stage.precompile(this.stage.scene);
        this.stage.render();
        await this.stage.warmVariant(this.stage.scene, () => car.setCut(0, 'x'), () => car.setCut(null));
        this.stage.render();
      } catch (e) {
        console.warn('[app] 着色器预编译失败', e);
      }
    } catch (err) {
      console.error('[app] 加载车型失败', err?.stack || err);
      const msg = String(err?.message || err);
      // 开源版没有官方模型文件：给访客一句人话，而不是原始报错
      const missingAsset = /assets\/\S+\.(glb|hdr)|Failed to fetch|404/.test(msg);
      if (missingAsset) {
        this.ui.showAssetsMissing(def, msg);
      } else {
        window.__showError?.(`加载 ${def.name} 失败：${msg}`);
      }
    } finally {
      this.ui.setLoading(false);
      this.ui.setTabsEnabled(true);
      this._loading = false;
    }
  }

  // ───────────────────────── 视角 ─────────────────────────
  _screenPose() {
    const car = this.car;
    let center;
    let normal;
    const kit = car.kit?.parts.screens[0];
    if (kit) {
      center = kit.group.getWorldPosition(new THREE.Vector3());
      normal = new THREE.Vector3(-1, 0, 0).applyQuaternion(kit.group.getWorldQuaternion(new THREE.Quaternion()));
    } else if (car.anchors.centerScreen) {
      center = car.anchors.centerScreen.center.clone();
      normal = car.anchors.centerScreen.normal.clone();
    } else return null;
    return { eye: center.clone().addScaledVector(normal, 0.52).add(new THREE.Vector3(0, 0.03, 0)).toArray(), look: center.toArray() };
  }

  /** 两侧面板之间可用的横向比例（窄屏面板收起时为 1）。 */
  _freeFraction() {
    const w = window.innerWidth;
    if (w <= 1023) return 1; // 抽屉模式：整屏都留给车
    const cs = getComputedStyle(document.documentElement);
    const num = (v, d) => parseFloat(cs.getPropertyValue(v)) || d;
    const used = num('--panel-w', 316) + num('--panel-w-r', 300) + num('--gap', 16) * 3;
    return Math.max(0.3, (w - used) / w);
  }

  /**
   * 可用取景区域（CSS 像素）：横向避开左右面板，纵向避开顶栏与底部视角栏。
   * 面板收起（抽屉模式）时横向就是整屏。
   *
   * 边界优先量真实元素（.topbar / .viewbar / 侧面板），量不到才退回 CSS 变量——
   * 手机横屏时 --dock-h 与视角栏实际位置对不上，只看变量会算错可用高度。
   */
  _usableRegion() {
    const W = window.innerWidth;
    const H = window.innerHeight;
    const cs = getComputedStyle(document.documentElement);
    const num = (v, d) => parseFloat(cs.getPropertyValue(v)) || d;
    const compact = this.ui?.compact ?? W <= 1023;
    const rect = (sel) => {
      const el = this.ui?.root?.querySelector?.(sel);
      if (!el) return null;
      const b = el.getBoundingClientRect();
      return b.width > 0 && b.height > 0 ? b : null;
    };

    // 横向：避开常驻的左右面板
    let x0 = 0;
    let x1 = W;
    if (!compact) {
      const l = rect('#infoPanel');
      const r = rect('#ctlPanel');
      if (l) x0 = Math.max(x0, l.right + 8);
      if (r) x1 = Math.min(x1, r.left - 8);
    }
    if (x1 - x0 < 120) {
      // 面板量不到（非紧凑模式但面板还没布局）时退回 CSS 变量估算
      const gap = num('--gap', 16);
      x0 = compact ? 0 : gap + num('--panel-w', 316);
      x1 = compact ? W : W - gap - num('--panel-w-r', 300);
    }

    // 纵向：避开顶栏与底部视角栏
    const tb = rect('.topbar');
    const vb = rect('.viewbar');
    let y0 = tb ? tb.bottom : num('--topbar-h', 60);
    let y1 = vb ? vb.top : H - num('--dock-h', 62);
    if (y1 - y0 < 100) {
      y0 = num('--topbar-h', 60);
      y1 = H - num('--dock-h', 62);
    }
    return { x0, x1, y0, y1, w: Math.max(1, x1 - x0), h: Math.max(1, y1 - y0) };
  }

  /** 车外视角的视野：竖屏时放宽，否则 30°。 */
  _outFov() {
    const aspect = this.stage?.camera?.aspect || 1;
    return aspect < 0.85 ? 44 : 30;
  }

  /**
   * 手机形态：竖屏（宽 ≤640px）或横屏（高 ≤520px）都算手机；
   * 平板与桌面不算。热点默认只在非手机上开，窄屏上 15 个数字圈会糊住车身。
   */
  _isPhone() {
    return window.innerWidth <= 640 || window.innerHeight <= 520;
  }

  /** 手机横屏：屏幕矮而宽，横向视野有余，竖向才是短板。 */
  _isShortLandscape() {
    return window.innerHeight <= 520 && window.innerWidth > window.innerHeight;
  }

  /** 车内视角的视野：竖屏时也放宽一点，否则 68°。 */
  _inFov() {
    const aspect = this.stage?.camera?.aspect || 1;
    return aspect < 0.85 ? 78 : 68;
  }

  /**
   * 车外视角的距离：既要让整车落在两侧面板之间的空白里，
   * 也要在竖屏（横向视野是短板）时退到整车不被裁掉。
   */
  _viewDistance(L, H, W) {
    const aspect = this.stage?.camera?.aspect || 1;
    const vFov = (this._outFov() * Math.PI) / 180;
    const hHalf = Math.atan(Math.tan(vFov / 2) * aspect);
    const proj = (L + W) * 0.707;            // 45° 视角下整车的横向投影
    const dH = (proj * 1.06) / (2 * Math.tan(hHalf));
    const dV = (H + L * 0.22) / (2 * Math.tan(vFov / 2));
    return Math.max(L * 2.15, dH, dV);
  }

  /**
   * 车外取景：把整车完整放进可用区域，并把车摆在区域中央。
   *
   * 做法：按真实投影量出车身包围盒在屏幕上的位置 → 反推相机距离（缩放）
   * → 再沿相机右 / 上方向平移视点（挪位置）。迭代几次收敛。
   * 这样在窄一点的桌面宽度下车不会被侧面板切到，大屏上又能填满空白。
   */
  _frameExterior(D0, dirSpec, fillOverride) {
    const b = this.car.bounds;
    const corners = [];
    for (const x of [b.min.x, b.max.x]) for (const y of [b.min.y, b.max.y]) for (const z of [b.min.z, b.max.z]) corners.push([x, y, z]);
    const W = window.innerWidth;
    const H = window.innerHeight;
    const fov = this._outFov();
    const reg = this._usableRegion();
    const fill = fillOverride ?? 0.94; // 留一点边距，别让车身贴着面板
    const cam = new THREE.PerspectiveCamera(fov, W / H, 0.03, 120);

    // dirSpec：把机位写成「方向 × 距离系数」，再叠一个注视点偏移
    const dir = new THREE.Vector3(...dirSpec.dir).normalize();
    const base = new THREE.Vector3(...dirSpec.target);

    const measure = (D, shift) => {
      cam.position.copy(dir).multiplyScalar(D * (dirSpec.scale ?? 1)).add(shift);
      cam.lookAt(base.clone().add(shift));
      cam.updateMatrixWorld(true);
      let L = Infinity, R = -Infinity, T = Infinity, B = -Infinity;
      const v = new THREE.Vector3();
      for (const c of corners) {
        v.set(c[0], c[1], c[2]).project(cam);
        const px = (v.x * 0.5 + 0.5) * W;
        const py = (-v.y * 0.5 + 0.5) * H;
        if (px < L) L = px;
        if (px > R) R = px;
        if (py < T) T = py;
        if (py > B) B = py;
      }
      return { L, R, T, B };
    };

    // 求解：先定尺寸（距离 D），再定位置（视点平移 shift）。
    // 车身正对镜头时包围盒近端离相机很近，缩放与平移会互相牵动，
    // 所以用阻尼步长迭代，避免来回振荡。
    let D = D0;
    const shift = new THREE.Vector3();
    const minD = 2.0; // 别退到车里面去
    for (let it = 0; it < 40; it++) {
      const m = measure(D, shift);
      const s = Math.max((m.R - m.L) / (reg.w * fill), (m.B - m.T) / (reg.h * fill));
      const dx = (reg.x0 + reg.x1) / 2 - (m.L + m.R) / 2;
      const dy = (reg.y0 + reg.y1) / 2 - (m.T + m.B) / 2;
      const fits = m.L >= reg.x0 - 1 && m.R <= reg.x1 + 1 && m.T >= reg.y0 - 1 && m.B <= reg.y1 + 1;
      const centered = Math.abs(dx) < 1.5 && Math.abs(dy) < 1.5;
      if (fits && centered) break;
      if (Math.abs(s - 1) > 0.0015) {
        const next = D * (1 + (s - 1) * 0.5); // 阻尼：一次只走一半
        if (!Number.isFinite(next) || next < minD) {
          D = Math.max(minD, Number.isFinite(next) ? next : D);
          break;
        }
        D = next;
        continue;
      }
      // 屏幕像素偏移 → 世界坐标平移（沿相机右 / 上方向）
      const wpp = (2 * D * Math.tan((fov * Math.PI) / 360)) / H;
      const right = new THREE.Vector3().setFromMatrixColumn(cam.matrixWorld, 0).normalize();
      const up = new THREE.Vector3().setFromMatrixColumn(cam.matrixWorld, 1).normalize();
      shift.addScaledVector(right, -dx * wpp * 0.35);
      shift.addScaledVector(up, dy * wpp * 0.35);
    }
    // 收尾：若仍有溢出，按超出比例再退一点，保证一定不压到面板
    const mf = measure(D, shift);
    const over = Math.max(
      (mf.L < reg.x0 ? reg.x0 - mf.L : 0) / Math.max(1, reg.w),
      (mf.R > reg.x1 ? mf.R - reg.x1 : 0) / Math.max(1, reg.w),
      (mf.T < reg.y0 ? reg.y0 - mf.T : 0) / Math.max(1, reg.h),
      (mf.B > reg.y1 ? mf.B - reg.y1 : 0) / Math.max(1, reg.h),
    );
    if (over > 0.002) D *= 1 + over * 1.15;
    if (!Number.isFinite(D)) D = D0;
    if (!Number.isFinite(shift.x) || !Number.isFinite(shift.y) || !Number.isFinite(shift.z)) shift.set(0, 0, 0);
    return { D, shift };
  }

  _buildViews() {
    this._buildViewList();
    // 视角栏渲染完成后，按真实布局再解一次取景
    // （空视角栏与满视角栏高度不同，前者算出来的可用区域是错的）
    if (this.ui?.el?.views?.children?.length) this._refitViews();
  }

  /** 按当前布局重新求解所有车外视角的距离与位置。 */
  _refitViews() {
    const car = this.car;
    if (!car) return;
    const b = car.bounds;
    const L = b.max.x - b.min.x;
    const W = b.max.z - b.min.z;
    const H = b.max.y;
    const y = H * 0.46;
    const D0 = this._viewDistance(L, H, W);
    const specs = {
      front34: { dir: [0.68, 0.27, -0.73], target: [0, y, 0] },
      side: { dir: [0, 0.06, -1], target: [0, y, 0] },
      rear34: { dir: [-0.68, 0.27, -0.73], target: [0, y, 0] },
      front: { dir: [1, 0.06, 0.01], target: [0, y, 0] },
      rear: { dir: [-1, 0.06, 0.01], target: [0, y, 0] },
      top: { dir: [0.02, 1, 0.02], target: [0, 0, 0] },
      sideR: { dir: [0, 0.06, 1], target: [0, y, 0] },
      chassis: { dir: [0.6, 0.2, -0.7], target: [0, 0.35, 0] },
    };
    for (const v of this.views) {
      const s = specs[v.id];
      if (!s) continue;
      // 正前 / 正后视角车身正对镜头，投影最宽，留更多余量避免顶到面板
      const fill = v.id === 'front' || v.id === 'rear' ? 0.86 : v.id === 'chassis' ? 0.82 : 0.94;
      const { D, shift } = this._frameExterior(D0, s, fill);
      v.pos = [shift.x + s.dir[0] * D, shift.y + s.dir[1] * D, shift.z + s.dir[2] * D];
      v.target = [shift.x + s.target[0], shift.y + s.target[1], shift.z + s.target[2]];
    }
    // 轮毂特写：固定机位，按实际轮心位置求解
    for (const v of this.views) {
      if (!v.wheel) continue;
      const wh = car.wheels.find((x) => x.id === v.wheel);
      if (!wh) continue;
      const p = wh.group.position;
      const out = Math.sign(p.z) || 1;
      v.pos = [p.x + 0.46, p.y + 0.2, p.z + out * 1.12];
      v.target = [p.x, p.y, p.z];
    }
    // 官方机位：复制对应基础机位的取景（官方只给机位名与可调分组，不含相机变换）
    for (const v of this.views) {
      if (!v.base) continue;
      const src = this.views.find((x) => x.id === v.base);
      if (!src) continue;
      if (src.pos) v.pos = [...src.pos];
      if (src.target) v.target = [...src.target];
      v.eye = src.eye;
      v.look = src.look;
      v.interior = src.interior;
    }
  }

  _buildViewList() {
    const car = this.car;
    const b = car.bounds;
    const L = b.max.x - b.min.x;
    const W = b.max.z - b.min.z;
    const H = b.max.y;
    const y = H * 0.46;
    const c = car.info.cabin || {};
    const scr = this._screenPose();
    // 车外视角表：这里只定「有哪些视角」，取景由 _refitViews() 按实际布局求解。
    const D0 = this._viewDistance(L, H, W);
    const specs = [
      { id: 'front34', label: '前 45°', group: 'out' },
      { id: 'side', label: '侧面', group: 'out' },
      { id: 'rear34', label: '后 45°', group: 'out' },
      { id: 'front', label: '正前', group: 'out' },
      { id: 'rear', label: '正后', group: 'out' },
      { id: 'top', label: '俯视', group: 'out' },
      { id: 'sideR', label: '右侧', group: 'out', hidden: true },
      { id: 'chassis', label: '底盘', group: 'tech' },
    ];
    this.views = specs.map((s) => ({ id: s.id, label: s.label, group: s.group, hidden: s.hidden, pos: [0, 0, 0], target: [0, y, 0] }));
    this.views.push(
      { id: 'driver', label: '主驾', group: 'in', interior: true, ...(c.driver || { eye: [0, 1.1, -0.37], look: [0.6, 0.85, -0.1] }) },
      { id: 'passenger', label: '副驾', group: 'in', interior: true, ...(c.passenger || { eye: [0, 1.1, 0.37], look: [0.6, 0.85, 0] }) },
      { id: 'rearSeat', label: '后排', group: 'in', interior: true, ...(c.rear || { eye: [-1, 1.05, 0], look: [0.4, 0.8, 0] }) },
      ...(scr ? [{ id: 'screen', label: '中控屏', group: 'in', interior: true, ...scr }] : []),
      { id: 'wide', label: '全景', group: 'tech', hidden: true, pos: [D0 * 0.8, D0 * 0.5, -D0 * 0.9], target: [0, H * 1.05, 0] },
    );
    // 内饰全景（官方机位 INTERIOR / STUD_INTERIOR）
    this.views.push({ id: 'cabin', label: '内饰全景', group: 'in', hidden: true, interior: true, ...(c.cabin || { eye: [-1.0, 1.16, 0], look: [0.55, 0.86, 0] }) });
    // 轮毂特写（官方机位 RIMCLOSEUP / STUD_WHEEL）：固定机位，按实际轮心求解
    this.views.push({ id: 'wheelFL', label: '轮毂特写（前轴）', group: 'off', hidden: true, wheel: 'FL' });
    this.views.push({ id: 'wheelRL', label: '轮毂特写（后轴）', group: 'off', hidden: true, wheel: 'RL' });
    // 官方机位（配置器词典的 20 个 key）：进视角表但不进底部视角栏，由左栏「官方机位」页签调用
    for (const [key, spec] of Object.entries(car.def.officialViews || {})) {
      this.views.push({ id: 'off_' + key, label: spec.zh, group: 'off', hidden: true, offKey: key, base: spec.view });
    }
    // 座舱范围（车内滚轮平移的边界、车内热点的判定）：车型给了就用车型的，否则按整车包围盒估算
    const cb = car.def.cabinBounds;
    this.cabinBounds = cb ? new THREE.Box3(new THREE.Vector3(cb[0], cb[1], cb[2]), new THREE.Vector3(cb[3], cb[4], cb[5])) : new THREE.Box3(new THREE.Vector3(b.min.x + 0.35, 0.45, b.min.z + 0.3), new THREE.Vector3(b.max.x - 0.6, H - 0.2, b.max.z - 0.3));
  }

  goView(id, duration = 1.5) {
    const v = this.views.find((x) => x.id === id);
    if (!v) return;
    if (id === 'screen') return this.focusScreen(Math.min(duration, 0.9)); // 中控屏：放大并进入可交互状态
    if (this.screenFocus) {
      // 从中控屏放大状态切到别的视角：先退出放大交互，否则提示条、热点隐藏与点击逻辑会停在放大态
      this.screenFocus = false;
      if (this.car) this.car.screens.focus = false;
      this.ui.setScreenFocus(false);
    }
    this.state.view = id;
    // 官方机位跳转时，底部视角栏高亮它对应的基础机位
    this.ui.setActiveView(v.base || id);
    const st = this.stage;
    st.stopFly();
    st.setInteriorMode(false);
    st.camera.fov = v.interior ? this._inFov() : this._outFov();
    st.camera.updateProjectionMatrix();
    this.car?.setGlassReflection(v.interior ? 0.1 : 1);
    st.flyTo(new THREE.Vector3(...(v.pos || v.eye)), new THREE.Vector3(...(v.target || v.look)), duration, {
      onDone: () => {
        if (v.interior) st.setInteriorMode(true, this.cabinBounds);
      },
    });
  }

  // ───────────────────────── 中控屏交互 ─────────────────────────
  /** 中控屏 UI 的宿主接口：屏幕上的控件通过它读取状态并控制 3D 车。 */
  _screenHost() {
    const app = this;
    return {
      parts: () => app.state.parts,
      features: () => app.state.features,
      hasPart: (id) => app.parts.includes(id),
      hasFeature: (n) => (n === 'scissor' ? !!app.car?.def.scissor : n === 'charge' || n === 'spoiler' ? !!app.car?.hinges[n] : n in app.state.features),
      togglePart: (id) => app.togglePart(id),
      setAllParts: (open) => app.setAllParts(open),
      toggleFeature: (n) => app.toggleFeature(n),
      setAmbient: (hex) => app.setAmbient(hex),
      setPaint: (id) => app.setPaint(id),
      setInterior: (id) => app.setInterior(id),
      paintId: () => app.state.paint,
      interiorId: () => app.state.interior,
    };
  }

  /** 中控屏放大交互：相机正对屏幕，屏幕占满可用视野，屏内应用可直接点击。 */
  focusScreen(duration = 0.9) {
    const pose = this._screenFocusPose();
    if (!pose) return;
    this.state.view = 'screen';
    this.ui.setActiveView('screen');
    this.screenFocus = true;
    if (this.car) this.car.screens.focus = true;
    this.ui.hideCard(); // 展开的热点卡片会挡住屏幕
    this.ui.setScreenFocus(true);
    const st = this.stage;
    st.stopFly();
    st.setInteriorMode(false);
    st.camera.fov = pose.fov;
    st.camera.updateProjectionMatrix();
    this.car?.setGlassReflection(0.05);
    st.flyTo(pose.eye, pose.center, duration, { onDone: () => st.setInteriorMode(true, this.cabinBounds) });
  }

  exitScreenFocus(view = 'driver') {
    if (!this.screenFocus) return;
    this.screenFocus = false;
    if (this.car) this.car.screens.focus = false;
    this.ui.setScreenFocus(false);
    this.goView(view, 0.9);
  }

  /** 相机正对中控屏的取景：屏幕高度占视野 62%，宽度落在两侧面板之间的空白里。 */
  _screenFocusPose() {
    const it = this.car?.screens.items.find((i) => i.type === 'center');
    if (!it) return null;
    const mesh = it.mesh;
    mesh.updateWorldMatrix(true, false);
    const center = mesh.getWorldPosition(new THREE.Vector3());
    const normal = new THREE.Vector3(0, 0, 1).applyQuaternion(mesh.getWorldQuaternion(new THREE.Quaternion())).normalize();
    const w = mesh.geometry.parameters.width;
    const h = mesh.geometry.parameters.height;
    const aspect = this.stage.camera.aspect || 1;
    const portrait = aspect < 0.85;
    const fov = portrait ? 52 : 42;
    const vHalf = (fov * Math.PI) / 360;
    const hHalf = Math.atan(Math.tan(vHalf) * aspect);
    const free = portrait ? 1 : Math.max(0.3, this._freeFraction());
    const dV = h / (2 * Math.tan(vHalf) * 0.62);
    const dH = w / (2 * Math.tan(hHalf) * Math.min(0.92, free * 0.9));
    const d = Math.max(dV, dH, 0.3);
    return { fov, center, eye: center.clone().addScaledVector(normal, d), w, h };
  }

  // ───────────────────────── 部件 / 功能 ─────────────────────────
  _sync() {
    const f = this.state.features;
    this.ui.syncParts({ ...this.state.parts, ...f });
    if (this.car) {
      const doors = {};
      for (const p of this.parts) doors[p] = this.state.parts[p] ? 1 : 0;
      this.car.screens.set({ doors, ambientOn: f.cabin });
    }
    this.ui.setLegend(this._legendItems());
  }

  /** 右侧面板的图例：当前开启的传感器 / 座舱空气部件。 */
  _legendItems() {
    const car = this.car;
    const f = this.state.features;
    const out = [];
    if (car && f.sensors && car.sensors) out.push(...car.sensors.labels.map((l) => ({ title: l.title, text: l.text, kind: 'sensor' })));
    if (car && f.air && car.airflow) out.push(...car.airflow.labels.map((l) => ({ title: l.title, text: l.text, kind: 'air' })));
    return out;
  }

  togglePart(id) {
    this.setPart(id, !this.state.parts[id]);
  }

  setPart(id, open) {
    if (!(id in this.state.parts)) return;
    this.state.parts[id] = open;
    this.car?.setOpen(id, open ? 1 : 0);
    this._sync();
  }

  setAllParts(open) {
    for (const p of this.parts) this.setPart(p, open);
  }

  toggleFeature(name) {
    this.setFeature(name, !this.state.features[name]);
  }

  setFeature(name, on) {
    const car = this.car;
    if (!car) return;
    const f = this.state.features;
    if (name === 'scissor' && !car.def.scissor) return;
    if ((name === 'charge' || name === 'spoiler') && !car.hinges[name]) return;
    f[name] = on;
    switch (name) {
      case 'head':
        car.setLights('head', on);
        break;
      case 'tail':
        car.setLights('tail', on);
        break;
      case 'hazard':
        if (!on) car.setLights('lamp', !car.def.materials.lights?.lamp?.signal);
        break;
      case 'cabin':
        car.setCabinLights(on);
        break;
      case 'charge':
      case 'spoiler':
        car.setOpen(name, on ? 1 : 0);
        break;
      case 'scissor':
        car.setScissor(on);
        if (on) {
          this.setPart('doorFL', false);
          this.setPart('doorFR', false);
        }
        break;
      case 'sensors':
        car.enableSensors(on);
        break;
      case 'air':
        car.enableAirflow(on);
        if (on) this.state.air.inside = 68; // 每次开启都从"未净化"开始演示
        else car.screens.set({ pm25: 9 });
        this.ui.setAir(this.state.air, car.def.air, on);
        break;
      case 'massage':
        if (on && !f.sensors) {
          f.sensors = true;
          car.enableSensors(true);
        }
        car.sensors?.setMode(on ? 'massage' : 'sensor');
        break;
      case 'zeroG':
        if (on && !car.kit) this.ui.setCaption('该车型的座椅为整体网格，没有零重力姿态演示');
        else if (!this.tour) this.ui.setCaption('');
        break;
      case 'hdr':
        this.stage.setEnvironment(on ? car.def.hdr : null);
        break;
      default:
        break;
    }
    this._sync();
  }

  setAmbient(hex) {
    this.car?.setAmbient(hex);
  }

  setPaint(id) {
    const c = this.car?.def.colors.find((x) => x.id === id);
    if (!c) return;
    this.state.paint = id;
    this.car.setPaint(c.hex, { matte: !!c.matte, livery: !!c.livery, metal: c.metal, rough: c.rough });
    this.ui.setActiveSwatch('paint', id);
  }

  /** 官方轮毂：3 款官方轮毂的质感差异化（社区模型只有一套轮毂几何）。 */
  setWheel(id) {
    const v = this.car?.def.wheels?.variants?.find((x) => x.id === id);
    if (!v) return;
    if (this.car.setWheelStyle(id)) this.state.wheel = id;
  }

  /** 官方机位：按配置器词典的机位 key 跳到对应取景。 */
  goOfficialView(key) {
    const m = this.car?.def.officialViews?.[key];
    if (!m) return;
    this.goView(m.view, 1.2);
  }

  /** 车外空气质量：切城市并重新取实测值。 */
  setAirCity(id) {
    this.refreshAir(id);
  }

  /**
   * 拉取车外空气质量实测值（Open-Meteo Air Quality API，免费、无需 key、支持跨域）。
   * 失败时保留模拟值并把原因显示在面板上，不静默假装是实测。
   */
  async refreshAir(cityId) {
    const air = this.state.air;
    if (cityId) air.city = cityId;
    try {
      const d = await fetchOutdoorAir(air.city);
      air.real = d;
      air.outside = Math.round(d.pm25);
      // 车内初值按车外的 92% 估计（新车 / 滤芯状态），净化开启后再由动画收敛
      if (!this.state.features?.air) air.inside = Math.round(d.pm25 * 0.92);
      air.error = '';
    } catch (e) {
      air.real = null;
      air.error = String((e && e.message) || e).slice(0, 40);
    }
    this.ui.setAir(air, this.car?.def.air, !!this.state.features?.air);
  }

  setInterior(id) {
    if (!this.car?.def.interiorThemes?.[id]) return;
    this.state.interior = id;
    this.car.setInterior(id);
    this.ui.setActiveSwatch('interior', id);
  }

  // ───────────────────────── 视图模式 ─────────────────────────
  setMode(mode) {
    this.state.mode = mode;
    this.ui.setMode(mode);
    const r = this.state.ranges;
    if (mode === 'exterior') Object.assign(r, { xray: 0, explode: 0 });
    else if (mode === 'xray') Object.assign(r, { xray: 0.72, explode: 0 });
    else if (mode === 'cut') Object.assign(r, { xray: 0, explode: 0 });
    else if (mode === 'explode') Object.assign(r, { xray: 0, explode: 0.65 });
    for (const k of Object.keys(r)) this.ui.setRange(k, r[k]);
    this._applyRanges();
    if (mode === 'explode') this.goView('wide', 1.6);
    else if (mode === 'cut') this.goView(this._cutView(), 1.4);
    else if (mode === 'exterior' && (this.state.view === 'wide' || this.state.view === 'chassis')) this.goView('front34', 1.4);
  }

  /** 剖切方向对应的默认视角：横向 → 前 45°，纵向 → 侧面，水平 → 俯视。 */
  _cutView() {
    const ax = this.state.cutAxis;
    return ax === 'z' ? 'side' : ax === 'y' ? 'top' : 'front34';
  }

  setCutAxis(axis) {
    this.state.cutAxis = axis;
    this.ui.setCutAxis(axis);
    this._applyRanges();
    if (this.state.mode === 'cut') this.goView(this._cutView(), 1.2);
  }

  setRange(name, v) {
    this.state.ranges[name] = v;
    this._applyRanges();
  }

  _applyRanges() {
    const car = this.car;
    if (!car) return;
    const r = this.state.ranges;
    const b = car.bounds;
    car.setXray(r.xray);
    car.setExplode(r.explode);
    if (this.state.mode !== 'cut') {
      car.setCut(null);
      return;
    }
    const ax = this.state.cutAxis || 'x';
    const lo = ax === 'z' ? b.min.z : ax === 'y' ? b.min.y : b.min.x;
    const hi = ax === 'z' ? b.max.z : ax === 'y' ? b.max.y : b.max.x;
    car.setCut(THREE.MathUtils.lerp(lo - 0.02, hi + 0.02, r.cut), ax);
  }

  // ───────────────────────── 热点 ─────────────────────────
  _buildHotspots() {
    const car = this.car;
    const b = car.bounds;
    const L = b.max.x - b.min.x;
    const W = b.max.z - b.min.z;
    const H = b.max.y;
    this.hotspots = (HOTSPOTS[this.modelId] || []).map((h) => {
      const a = h.anchor ? car.anchors[h.anchor] : null;
      const p = a ? a.center.clone() : new THREE.Vector3(...h.pos);
      let side = 'in';
      if (Math.abs(p.z) > W * 0.3) side = p.z < 0 ? 'L' : 'R';
      else if (p.y > H * 0.82) side = 'T';
      else if (p.x > L * 0.36) side = 'F';
      else if (p.x < -L * 0.36) side = 'B';
      return { ...h, p, side, interior: !!h.anchor };
    });
    this.ui.setHotspots(this.hotspots);
    this.ui.setHotspotsVisible(this.state.hotspots);
  }

  /**
   * 中控屏在屏幕上的投影矩形（CSS 像素）。
   * 屏幕背对相机、或有角点落在相机后方时返回 null（这两种情况屏幕都点不到）。
   */
  _screenRect() {
    const it = this.car?.screens.items.find((i) => i.type === 'center');
    if (!it) return null;
    const mesh = it.mesh;
    mesh.updateWorldMatrix(true, false);
    const cam = this.stage.camera;
    const center = mesh.getWorldPosition(new THREE.Vector3());
    const normal = new THREE.Vector3(0, 0, 1).applyQuaternion(mesh.getWorldQuaternion(new THREE.Quaternion())).normalize();
    if (normal.dot(cam.position.clone().sub(center)) <= 0) return null; // 背对相机
    const w = mesh.geometry.parameters.width;
    const h = mesh.geometry.parameters.height;
    const W = window.innerWidth;
    const H = window.innerHeight;
    const rect = { x0: Infinity, x1: -Infinity, y0: Infinity, y1: -Infinity };
    for (const [sx, sy] of [[-1, -1], [1, -1], [1, 1], [-1, 1]]) {
      const v = new THREE.Vector3((sx * w) / 2, (sy * h) / 2, 0).applyMatrix4(mesh.matrixWorld).project(cam);
      if (v.z > 1 || v.z < -1) return null; // 角点在相机后方
      const px = (v.x * 0.5 + 0.5) * W;
      const py = (-v.y * 0.5 + 0.5) * H;
      if (px < rect.x0) rect.x0 = px;
      if (px > rect.x1) rect.x1 = px;
      if (py < rect.y0) rect.y0 = py;
      if (py > rect.y1) rect.y1 = py;
    }
    return rect;
  }

  _updateHotspots() {
    if (!this.state.hotspots || !this.car) return;
    const cam = this.stage.camera;
    const w = window.innerWidth;
    const h = window.innerHeight;
    const cp = cam.position;
    const inside = this.cabinBounds?.containsPoint(cp) ?? false;
    const exposed = inside || this.state.mode !== 'exterior';
    // 压在可点击中控屏上的热点要隐藏，否则圆圈会把屏幕点击吞掉
    const rect = this._screenRect();
    const pad = 16;
    const pts = this.hotspots.map((hs) => {
      const v = this._v.copy(hs.p);
      if (hs.interior) v.y += this.car.interior.position.y;
      v.project(cam);
      const x = (v.x * 0.5 + 0.5) * w;
      const y = (-v.y * 0.5 + 0.5) * h;
      let visible = v.z < 1 && Math.abs(v.x) < 1.05 && Math.abs(v.y) < 1.05;
      if (visible && rect && x > rect.x0 - pad && x < rect.x1 + pad && y > rect.y0 - pad && y < rect.y1 + pad) visible = false;
      let occluded = false;
      if (hs.side === 'L') occluded = cp.z > 0.5;
      else if (hs.side === 'R') occluded = cp.z < -0.5;
      else if (hs.side === 'F') occluded = cp.x < 0;
      else if (hs.side === 'B') occluded = cp.x > 0;
      else if (hs.side === 'T') occluded = cp.y < this.car.bounds.max.y * 0.7;
      else occluded = !exposed;
      return { x, y, visible, occluded };
    });
    this.ui.placeHotspots(pts);
    // 展开的热点卡片压住屏幕时收起，别挡着屏内操作
    if (rect && this.ui.card) {
      const c = this.ui.el.card.getBoundingClientRect();
      if (c.right > rect.x0 - 8 && c.left < rect.x1 + 8 && c.bottom > rect.y0 - 8 && c.top < rect.y1 + 8) this.ui.hideCard();
    }
  }

  focusHotspot(hs) {
    const map = { L: 'side', R: 'sideR', F: 'front34', B: 'rear34', T: 'top', in: 'driver' };
    const id = map[hs.side] || 'front34';
    if (this.state.view !== id) this.goView(id, 1.3);
  }

  toggleHotspots() {
    this.state.hotspots = !this.state.hotspots;
    this.ui.setHotspotsVisible(this.state.hotspots);
  }

  // ───────────────────────── 导览 ─────────────────────────
  toggleTour() {
    if (this.tour) this.stopTour();
    else this.startTour();
  }

  startTour() {
    const spec = SPECS[this.modelId];
    const d = spec.dims;
    this.tour = {
      i: -1,
      t: 0,
      steps: [
        { view: 'front34', caption: `<b>${spec.name}</b> · ${spec.tagline}`, wait: 3 },
        { view: 'side', caption: `${d.l} × ${d.w} × ${d.h} mm · 轴距 ${d.wb} mm`, wait: 3 },
        { view: 'rear34', caption: spec.highlights[0], wait: 3 },
        { view: 'front34', caption: '车门与舱盖全部打开', before: () => this.setAllParts(true), wait: 3.4 },
        { view: 'driver', caption: spec.screens, wait: 3.6 },
        { view: 'rearSeat', caption: spec.seats, wait: 3.2 },
        { view: 'driver', caption: '座舱健康 · 座舱传感器场（<b>概念演示</b>）', before: () => this.setFeature('sensors', true), wait: 4 },
        {
          view: 'rearSeat',
          caption: '座舱空气净化 · 气流内循环（<b>概念演示</b>）',
          before: () => {
            this.setFeature('sensors', false);
            this.setFeature('air', true);
          },
          wait: 4.5,
        },
        { view: 'wide', caption: '结构分解：电池包 / 电驱 / 悬架（示意）', before: () => this.setMode('explode'), wait: 4.5 },
        {
          view: 'front34',
          caption: '',
          before: () => {
            this.setMode('exterior');
            this.setFeature('sensors', false);
            this.setFeature('air', false);
            this.setAllParts(false);
          },
          wait: 0.6,
        },
      ],
    };
    this.ui.el.btnTour.classList.add('on');
    this._nextTourStep();
  }

  _nextTourStep() {
    const t = this.tour;
    if (!t) return;
    t.i++;
    if (t.i >= t.steps.length) {
      this.stopTour(true);
      return;
    }
    const s = t.steps[t.i];
    if (s.before) s.before();
    if (s.view) this.goView(s.view, 1.8);
    this.ui.setCaption(s.caption);
    t.t = s.wait ?? 3;
  }

  stopTour(finished = false) {
    if (!this.tour) return;
    this.tour = null;
    this.ui.el.btnTour.classList.remove('on');
    if (finished) {
      this.ui.setCaption('导览结束 · 可继续自由操作');
      setTimeout(() => {
        if (!this.tour) this.ui.setCaption('');
      }, 2600);
    } else {
      this.ui.setCaption('');
    }
  }

  // ───────────────────────── 杂项 ─────────────────────────
  screenshot() {
    this.stage.render();
    const url = this.stage.renderer.domElement.toDataURL('image/png');
    const a = document.createElement('a');
    a.href = url;
    a.download = `${this.car?.def.name || 'xpeng'}-3D.png`;
    a.click();
    this.ui.flash(`截图已生成：<b>${a.download}</b>（浏览器下载目录）`);
  }

  async toggleFullscreen() {
    try {
      if (document.fullscreenElement) await document.exitFullscreen();
      else await document.documentElement.requestFullscreen();
    } catch (e) {
      // 内嵌浏览器等环境不允许全屏：给出提示，而不是抛出异常
      this.ui.flash('当前浏览器环境不支持全屏');
    }
  }

  /** 调试：直接摆相机（车外）。 */
  setCam(p, t) {
    const st = this.stage;
    st.stopFly();
    st.setInteriorMode(false);
    st.camera.fov = 30;
    st.camera.updateProjectionMatrix();
    st.camera.position.set(...p);
    st.controls.target.set(...t);
    st.controls.update();
    this.car?.setGlassReflection(1);
  }

  /** 调试：车内环视。 */
  lookFrom(eye, at) {
    const st = this.stage;
    st.stopFly();
    st.camera.fov = 68;
    st.camera.updateProjectionMatrix();
    st.camera.position.set(...eye);
    st.camera.lookAt(...at);
    st.setInteriorMode(true, this.cabinBounds);
    st.controls.update();
    this.car?.setGlassReflection(0.1);
  }

  _bind() {
    const el = this.stage.renderer.domElement;
    let down = null;
    const rayAt = (e) => {
      const r = el.getBoundingClientRect();
      this._ndc.set(((e.clientX - r.left) / r.width) * 2 - 1, -((e.clientY - r.top) / r.height) * 2 + 1);
      this._ray.setFromCamera(this._ndc, this.stage.camera);
    };
    el.addEventListener('pointerdown', (e) => {
      down = { x: e.clientX, y: e.clientY, t: performance.now() };
      if (this.tour) this.stopTour();
    });
    el.addEventListener('pointerup', (e) => {
      if (!down || !this.car) return;
      const moved = Math.hypot(e.clientX - down.x, e.clientY - down.y);
      const dt = performance.now() - down.t;
      down = null;
      if (moved > 5 || dt > 450 || e.button !== 0) return;
      rayAt(e);
      // 中控屏与车门谁在前：车门在前就开关车门，否则操作屏幕
      const scr = this.car.screens.pick(this._ray);
      const hit = this.car.pickDetail(this._ray);
      const partFirst = !!hit && this.parts.includes(hit.id) && (!scr || hit.distance < scr.distance);
      if (scr && !partFirst) {
        // 第一次点屏幕：放大；之后点屏幕：操作屏内应用与控件
        if (!this.screenFocus) this.focusScreen();
        else this.car.screens.center.click(scr.uv.x, 1 - scr.uv.y);
        return;
      }
      if (partFirst) {
        this.togglePart(hit.id);
        return;
      }
      if (this.screenFocus) this.exitScreenFocus(); // 点屏幕外：退出放大
    });
    el.addEventListener('pointermove', (e) => {
      if (!this.car || e.buttons) return;
      rayAt(e);
      const scr = this.car.screens.pick(this._ray);
      const ui = this.car.screens.center;
      if (!scr) {
        if (ui.hover) ui.hover = null;
        el.style.cursor = '';
        return;
      }
      el.style.cursor = ui.hoverAt(scr.uv.x, 1 - scr.uv.y) ? 'pointer' : '';
    });
    el.addEventListener('wheel', () => this.tour && this.stopTour(), { passive: true });
    window.addEventListener('keydown', (e) => {
      if (e.key === 'Escape' && this.screenFocus) this.exitScreenFocus();
      else if (e.key === ' ' && this.screenFocus && !e.repeat) {
        e.preventDefault();
        this.audio.toggle();
      }
    });
  }

  /** 手动步进 n 帧（自动化测试用；页面不产生动画帧时也能推进动画）。 */
  step(dt = 1 / 60, n = 1) {
    if (this.stage.paused) return;
    if (!this.manual) {
      // 虚拟时钟从当前真实时间接续，避免进行中的动画因时钟跳变而卡住
      this.manual = true;
      this._vt = performance.now();
      document.body.classList.add('manual'); // 页面不出帧时 CSS 过渡不会推进，直接关掉
      const ov = document.querySelector('.loading');
      if (ov) ov.style.display = 'none'; // 加载遮罩的淡出同样不会推进
    }
    // 中间帧只推进状态不渲染（避免一次性塞给 GPU 几十帧）
    for (let i = 0; i < n; i++) this._tick(dt, i === n - 1);
  }

  _frame() {
    const now = performance.now();
    this._lastRaf = this._lastTick = now;
    const dt = Math.min(this.clock.getDelta(), 0.1);
    if (!this.stage.paused) this._tick(dt); // 预热着色器期间暂停出帧
    requestAnimationFrame(this._frame);
  }

  _tick(dt, render = true) {
    if (this.manual) this._vt += dt * 1000;
    const now = this.stage.now();
    const t = now / 1000;
    this.stage.update();
    const car = this.car;
    if (car) {
      car.update(dt, t);
      const f = this.state.features;
      if (f.hazard) {
        const on = Math.floor(t * 2.2) % 2 === 0;
        car.setLights('lamp', on);
        car.setLights('tail', on || f.tail);
      }
      // 零重力：副驾座椅靠背放倒、腿托升起
      const seat = car.kit?.parts.seats[1];
      if (seat) {
        const k = 1 - Math.exp(-dt * 3);
        seat.baseX ??= seat.group.position.x;
        seat.recline += ((f.zeroG ? 62 : 22) - seat.recline) * k;
        seat.setRecline(seat.recline);
        seat.cushion.rotation.z += ((f.zeroG ? -0.07 : 0.105) - seat.cushion.rotation.z) * k;
        seat.legT = (seat.legT ?? 0) + ((f.zeroG ? 1 : 0) - (seat.legT ?? 0)) * k;
        seat.setLegRest(seat.legT);
        seat.group.position.x = seat.baseX + 0.08 * seat.legT;
      }
      // 座舱空气净化：车内 PM2.5 随净化逐渐降到目标值（模拟）
      if (f.air) {
        const air = this.state.air;
        air.inside += (air.target - air.inside) * (1 - Math.exp(-dt * 0.35));
        car.airflow?.setLevel(air.inside);
        // 车内视角时把粒子放大一些，视野更宽、粒子在画面里偏小
        car.airflow?.setViewport(window.innerHeight, this.stage.camera.fov, this.stage.interiorMode ? 1.7 : 1);
        this._airT = (this._airT || 0) + dt;
        if (this._airT >= 0.2) {
          this._airT = 0;
          this.ui.setAir(air, car.def.air, true);
          car.screens.set({ pm25: Math.round(air.inside) }); // 中控屏 / 后排屏同步显示
        }
      }
    }
    this._updateHotspots();
    this.ui.drawVitals(t);
    if (this.tour) {
      this.tour.t -= dt;
      if (this.tour.t <= 0) this._nextTourStep();
    }
    if (render) this.stage.render();
  }
}
