// 座舱健康 · 座舱传感器场（概念演示）：
// DMS 摄像头（rPPG）、方向盘 ECG/PPG 电极、座椅电位传感器、毫米波雷达、ToF 呼吸、麦克风阵列。
// 传感器布置参考公开文献与量产车惯例，属于方案示意，不代表任何量产车型的实际配置。
import * as THREE from 'three';

const HEALTH = 0x5fe0c2;
const WARM = 0xffb454;

/** 半透明光束材质（加色混合 + 扫描纹 + 边缘增亮）。 */
function beamMaterial(color, opacity = 0.5) {
  return new THREE.ShaderMaterial({
    transparent: true,
    depthWrite: false,
    side: THREE.DoubleSide,
    blending: THREE.AdditiveBlending,
    uniforms: { uColor: { value: new THREE.Color(color) }, uTime: { value: 0 }, uOpacity: { value: opacity } },
    vertexShader: /* glsl */ `
      varying vec3 vN; varying vec3 vV; varying float vAxis; varying vec3 vPos;
      void main() {
        vAxis = uv.y; vPos = position;
        vec4 mv = modelViewMatrix * vec4(position, 1.0);
        vN = normalize(normalMatrix * normal);
        vV = normalize(-mv.xyz);
        gl_Position = projectionMatrix * mv;
      }`,
    fragmentShader: /* glsl */ `
      uniform vec3 uColor; uniform float uTime; uniform float uOpacity;
      varying vec3 vN; varying vec3 vV; varying float vAxis; varying vec3 vPos;
      void main() {
        float ndv = abs(dot(normalize(vN), normalize(vV)));
        float fres = pow(clamp(1.0 - ndv, 0.0, 1.0), 1.4);
        float scan = 0.5 + 0.5 * sin(vAxis * 46.0 - uTime * 5.0);
        float fade = smoothstep(0.0, 0.12, vAxis) * (1.0 - smoothstep(0.82, 1.0, vAxis) * 0.75);
        float a = (0.16 + 0.84 * fres) * (0.55 + 0.45 * scan) * fade * uOpacity;
        gl_FragColor = vec4(uColor * clamp(a, 0.0, 1.0), clamp(a, 0.0, 1.0));
      }`,
  });
}

/** 从 from 指向 to 的圆锥光束（顶点在 from）。 */
function makeBeam(from, to, radius, material, radial = 40) {
  const dir = new THREE.Vector3().subVectors(to, from);
  const len = dir.length();
  const geo = new THREE.ConeGeometry(radius, len, radial, 1, true);
  geo.translate(0, -len / 2, 0); // 顶点移到原点
  const m = new THREE.Mesh(geo, material);
  m.position.copy(from);
  m.quaternion.setFromUnitVectors(new THREE.Vector3(0, -1, 0), dir.clone().normalize());
  m.renderOrder = 20;
  m.frustumCulled = false;
  return m;
}

export class SensorSuite {
  /**
   * @param {THREE.Object3D} root  车体根节点
   * @param {object} a  锚点：{ driverHead, dms, wheel:{center,normal,u,v,radius}, seats:[{frame, meshes}], mirror, chest }
   */
  constructor(root, a) {
    this.root = root;
    this.a = a;
    this.group = new THREE.Group();
    this.group.name = 'sensors';
    this.group.visible = false;
    root.add(this.group);
    this.beams = [];
    this.labels = [];
    this.mode = 'sensor'; // 'sensor' | 'massage'
    this._build();
  }

  _build() {
    const a = this.a;
    const V = (p) => (p.isVector3 ? p.clone() : new THREE.Vector3(...p));
    const beamMat = beamMaterial(HEALTH, 0.55);
    const beamMat2 = beamMaterial(0x7fd8ff, 0.3);
    this.beams.push(beamMat, beamMat2);

    // 1) DMS 摄像头 → 驾驶员面部（rPPG）
    const dms = V(a.dms);
    const head = V(a.driverHead);
    if (a.dms) {
      const b = makeBeam(dms, head, 0.16, beamMat);
      this.group.add(b);
      const cam = new THREE.Mesh(new THREE.SphereGeometry(0.014, 16, 12), new THREE.MeshBasicMaterial({ color: HEALTH, toneMapped: false }));
      cam.position.copy(dms);
      this.group.add(cam);
      this.labels.push({ id: 'dms', title: 'DMS 摄像头 · rPPG', text: '非接触式心率/呼吸测量；曝光控制是首要变量（公开实测 MAE 4.32 bpm）。', pos: dms.clone() });
    }
    // 2) ToF → 胸壁（呼吸）
    if (a.chest) {
      const chest = V(a.chest);
      const b = makeBeam(dms.clone().add(new THREE.Vector3(0, 0, 0.05)), chest, 0.2, beamMat2);
      this.group.add(b);
      this.labels.push({ id: 'tof', title: 'ToF · 胸壁呼吸', text: 'ToF 胸壁取呼吸率，偏差约 −1.4 bpm（文献值）。', pos: chest.clone().add(new THREE.Vector3(0.08, -0.1, 0)) });
    }
    // 3) 毫米波雷达（顶棚前部，朝后下方覆盖座舱）
    if (a.mirror) {
      const src = V(a.mirror).add(new THREE.Vector3(-0.02, 0.03, 0));
      const dst = new THREE.Vector3(a.seatRearX ?? -0.8, 0.75, 0);
      const b = makeBeam(src, dst, 0.6, beamMat2, 48);
      this.group.add(b);
      this.labels.push({ id: 'radar', title: '毫米波雷达', text: '非相机路线的备选：呼吸/体动监测（>90% 可用率，文献值）。', pos: src.clone() });
    }
    // 4) 方向盘电极
    if (a.wheel) {
      const w = a.wheel;
      const c = V(w.center);
      const u = V(w.u).normalize();
      const v = V(w.v).normalize();
      const n = V(w.normal).normalize();
      const R = w.radius;
      const mat = new THREE.MeshBasicMaterial({ color: HEALTH, toneMapped: false });
      for (const ang of [55, 125]) {
        const rad = (ang * Math.PI) / 180;
        const p = c.clone().addScaledVector(u, Math.cos(rad) * R).addScaledVector(v, Math.sin(rad) * R).addScaledVector(n, 0.004);
        const pad = new THREE.Mesh(new THREE.TorusGeometry(0.024, 0.006, 10, 28), mat);
        pad.position.copy(p);
        pad.quaternion.setFromUnitVectors(new THREE.Vector3(0, 0, 1), n);
        this.group.add(pad);
        this.labels.push({ id: 'ecg' + ang, title: '方向盘 ECG / PPG 电极', text: '接触式心电/光电容积波；与相机融合可提升可用时间占比。', pos: p.clone(), once: 'ecg' });
      }
    }
    // 5) 座椅电位传感器（坐垫 + 靠背点阵）
    this.seatDots = [];
    if (a.seats) {
      const dotGeo = new THREE.CircleGeometry(0.011, 16);
      for (const seat of a.seats) {
        const mat = new THREE.MeshBasicMaterial({ color: HEALTH, toneMapped: false, transparent: true, opacity: 0.95, depthTest: true });
        const cushion = new THREE.InstancedMesh(dotGeo, mat, 12);
        const back = new THREE.InstancedMesh(dotGeo, mat, 16);
        cushion.frustumCulled = back.frustumCulled = false;
        const rc = new THREE.Raycaster();
        const m4 = new THREE.Matrix4();
        const q = new THREE.Quaternion();
        const s = new THREE.Vector3(1, 1, 1);
        const up = new THREE.Vector3(0, 1, 0);
        const fwd = new THREE.Vector3(1, 0, 0);
        const down = new THREE.Vector3(0, -1, 0);
        const rearward = new THREE.Vector3(-1, 0, 0);
        const qInv = new THREE.Quaternion();
        const grp = seat.frame.group;
        grp.updateWorldMatrix(true, false);
        grp.getWorldQuaternion(qInv).invert();
        // 目标点与射线都在 grp 的局部坐标系里；命中后把点转换回局部坐标，实例网格挂在 grp 下随座椅运动
        const place = (inst, cols, rows, spec, rayDir, face, grp) => {
          grp.updateWorldMatrix(true, false);
          const grpQ = grp.getWorldQuaternion(new THREE.Quaternion());
          const qInv = grpQ.clone().invert();
          const origin = V(spec.origin);
          const du = V(spec.du);
          const dv = V(spec.dv);
          let k = 0;
          for (let i = 0; i < cols; i++) {
            for (let j = 0; j < rows; j++) {
              const local = origin.clone().addScaledVector(du, (i + 0.5) / cols).addScaledVector(dv, (j + 0.5) / rows);
              const world = grp.localToWorld(local.clone());
              const dirW = rayDir.clone().applyQuaternion(grpQ);
              rc.set(world.clone().addScaledVector(dirW, -0.3), dirW);
              const hit = rc.intersectObjects(seat.meshes, true)[0];
              let pos = local;
              let nrm = face.clone();
              if (hit) {
                pos = grp.worldToLocal(hit.point.clone().addScaledVector(dirW, -0.004));
                nrm = hit.face.normal.clone().transformDirection(hit.object.matrixWorld).applyQuaternion(qInv);
              }
              q.setFromUnitVectors(new THREE.Vector3(0, 0, 1), nrm.normalize());
              m4.compose(pos, q, s);
              inst.setMatrixAt(k++, m4);
            }
          }
          inst.instanceMatrix.needsUpdate = true;
          grp.add(inst);
        };
        const f = seat.frame;
        place(cushion, 4, 3, f.cushion, down, up, f.group);
        place(back, 4, 4, f.back, rearward, fwd, f.backGroup);
        this.seatDots.push({ cushion, back, mat });
      }
      const s0 = a.seats[0];
      this.labels.push({ id: 'seat', title: '座椅电位传感器', text: '座椅电位法（rc > 0.96，文献值）；也可复用座椅压力/气袋传感器做体压与姿态。', pos: V(s0.frame.cushion.origin).add(new THREE.Vector3(0.1, 0.06, 0.15)) });
    }
    // 6) 麦克风阵列（咳嗽等声音信号）
    if (a.mics) {
      const mat = new THREE.MeshBasicMaterial({ color: 0x9fd0ff, toneMapped: false });
      for (const p of a.mics) {
        const m = new THREE.Mesh(new THREE.SphereGeometry(0.01, 12, 8), mat);
        m.position.set(...p);
        this.group.add(m);
      }
      this.labels.push({ id: 'mic', title: '座舱麦克风阵列', text: '咳嗽等声音信号的非接触检测方向。', pos: new THREE.Vector3(...a.mics[0]) });
    }
    // 去重（同名只保留一个标签）
    const seen = new Set();
    this.labels = this.labels.filter((l) => (seen.has(l.once || l.id) ? false : seen.add(l.once || l.id)));
  }

  setVisible(on) {
    this.group.visible = on;
    for (const d of this.seatDots) {
      d.cushion.visible = d.back.visible = on;
    }
  }

  setMode(mode) {
    this.mode = mode;
    const col = mode === 'massage' ? WARM : HEALTH;
    for (const d of this.seatDots) d.mat.color.set(col);
  }

  update(t) {
    for (const m of this.beams) m.uniforms.uTime.value = t;
    if (!this.group.visible) return;
    // 座椅点阵：传感器模式缓慢呼吸；按摩模式沿靠背波动
    for (const d of this.seatDots) {
      d.mat.opacity = this.mode === 'massage' ? 0.55 + 0.45 * Math.sin(t * 5) : 0.7 + 0.3 * Math.sin(t * 2);
    }
  }

  dispose() {
    this.root.remove(this.group);
    this.group.traverse((o) => {
      if (o.geometry) o.geometry.dispose();
      if (o.material) o.material.dispose();
    });
  }
}
