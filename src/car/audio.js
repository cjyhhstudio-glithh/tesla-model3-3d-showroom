// 程序合成音乐（WebAudio）：不依赖任何音频文件，旋律 / 和弦 / 鼓全部由振荡器与噪声实时合成。
// 浏览器要求用户手势后才能出声，所以 AudioContext 在第一次 play()（点击）时才创建。

const midi = (n) => 440 * Math.pow(2, (n - 69) / 12);

const SCALES = {
  major: [0, 2, 4, 5, 7, 9, 11],
  minor: [0, 2, 3, 5, 7, 8, 10],
};

/** 可复现的伪随机（同一首曲子每次生成都一样）。 */
function rng(seed) {
  let s = seed >>> 0;
  return () => (s = (s * 1664525 + 1013904223) >>> 0) / 4294967296;
}

// 旋律节奏型（[起始拍, 时值]），每小节 4 拍
const RHYTHMS = [
  [[0, 1], [1, 1], [2, 1.5], [3.5, 0.5]],
  [[0, 0.5], [0.5, 0.5], [1, 1], [2, 1], [3, 1]],
  [[0, 1.5], [1.5, 0.5], [2, 2]],
  [[0, 0.5], [0.5, 1], [1.5, 0.5], [2, 1], [3, 1]],
  [[0, 2], [2, 1], [3, 1]],
  [[0, 1], [1, 0.5], [1.5, 0.5], [2, 1], [3, 1]],
];

/** 曲目定义：和弦进行用音阶音级表示（每小节一个根音），和弦 = 根音 + 三度 + 五度。 */
const DEFS = [
  { id: 'xingye', title: '星野漫游', artist: 'Xopera · 合成演示', tag: '氛围', bpm: 84, root: 60, scale: 'major', prog: [0, 5, 3, 4, 0, 5, 3, 4], seed: 11, drums: false, cover: ['#3b6fd9', '#8f5cf0'] },
  { id: 'chenwu', title: '晨雾', artist: 'Xopera · 合成演示', tag: 'Lo-Fi', bpm: 76, root: 57, scale: 'minor', prog: [0, 5, 3, 4, 0, 5, 3, 4], seed: 23, drums: true, cover: ['#2f9e8f', '#7fd8ff'] },
  { id: 'guangnian', title: '光年之外', artist: 'Xopera · 合成演示', tag: '电子', bpm: 108, root: 65, scale: 'major', prog: [0, 4, 5, 3, 0, 4, 5, 3], seed: 37, drums: true, cover: ['#ff7a59', '#b98cff'] },
  { id: 'yehang', title: '夜航', artist: 'Xopera · 合成演示', tag: '纯音乐', bpm: 66, root: 62, scale: 'minor', prog: [0, 5, 3, 4, 0, 5, 3, 4], seed: 51, drums: false, cover: ['#1d2b4f', '#4da3ff'] },
];

/** 把曲目定义展开成音符事件（t / dur 单位：拍）。 */
function compose(def) {
  const rnd = rng(def.seed);
  const scale = SCALES[def.scale];
  const spb = 60 / def.bpm;
  const events = [];
  const deg = (d, oct = 0) => def.root + scale[((d % 7) + 7) % 7] + 12 * (Math.floor(d / 7) + oct);
  let mel = 7; // 旋律当前音级（相对根音）
  def.prog.forEach((root, b) => {
    const t0 = b * 4;
    const chord = [root, root + 2, root + 4];
    // 铺底和弦
    for (const d of chord) events.push({ t: t0, dur: 4, midi: deg(d, 0), type: 'pad', vel: 0.5 });
    // 低音
    for (const bt of def.drums ? [0, 1.5, 2.5] : [0, 2.5]) events.push({ t: t0 + bt, dur: 1.1, midi: deg(root, -2), type: 'bass', vel: 0.9 });
    // 鼓
    if (def.drums) {
      for (const k of [0, 2]) events.push({ t: t0 + k, dur: 0.3, type: 'kick', vel: 1 });
      for (const k of [1, 3]) events.push({ t: t0 + k, dur: 0.2, type: 'snare', vel: 0.6 });
      for (let k = 0; k < 8; k++) events.push({ t: t0 + k * 0.5, dur: 0.05, type: 'hat', vel: k % 2 ? 0.22 : 0.4 });
    }
    // 旋律：强拍落在和弦音上，其余在音阶里随机游走
    const rh = RHYTHMS[Math.floor(rnd() * RHYTHMS.length)];
    for (const [bt, bd] of rh) {
      const strong = Number.isInteger(bt) && bt % 2 === 0;
      if (strong) mel = chord[Math.floor(rnd() * 3)] + 7;
      else mel += Math.round((rnd() - 0.5) * 4);
      mel = Math.max(5, Math.min(13, mel));
      events.push({ t: t0 + bt, dur: bd * 0.92, midi: deg(mel, 0), type: 'lead', vel: strong ? 0.9 : 0.7 });
    }
  });
  events.sort((a, b) => a.t - b.t);
  return { ...def, events, spb, duration: def.prog.length * 4 * spb };
}

export const TRACKS = DEFS.map(compose);

export class SynthPlayer {
  constructor() {
    this.tracks = TRACKS;
    this.index = 0;
    this.playing = false;
    this.volume = 0.7;
    this.ctx = null;
    this._offset = 0; // 暂停时的播放位置（秒）
    this._t0 = 0; // 本次播放开始时的 ctx 时间
    this._start = 0; // 本次播放的起点（秒）
    this._ev = 0; // 下一个待排程的事件下标
    this._timer = 0;
    this._bus = null;
    this._noise = null;
    this.onchange = null;
  }

  get track() {
    return this.tracks[this.index];
  }

  get position() {
    if (!this.playing || !this.ctx) return this._offset;
    return Math.min(this.track.duration, this._start + (this.ctx.currentTime - this._t0));
  }

  get duration() {
    return this.track.duration;
  }

  _ensure() {
    if (this.ctx) return true;
    const AC = window.AudioContext || window.webkitAudioContext;
    if (!AC) return false;
    const ctx = new AC();
    this.ctx = ctx;
    this.master = ctx.createGain();
    this.master.gain.value = this.volume;
    this.analyser = ctx.createAnalyser();
    this.analyser.fftSize = 64;
    this.analyser.smoothingTimeConstant = 0.75;
    const comp = ctx.createDynamicsCompressor();
    this.master.connect(comp);
    comp.connect(this.analyser);
    this.analyser.connect(ctx.destination);
    // 白噪声（军鼓 / 踩镲）
    const len = ctx.sampleRate;
    const buf = ctx.createBuffer(1, len, ctx.sampleRate);
    const d = buf.getChannelData(0);
    const r = rng(7);
    for (let i = 0; i < len; i++) d[i] = r() * 2 - 1;
    this._noise = buf;
    this._freq = new Uint8Array(this.analyser.frequencyBinCount);
    return true;
  }

  /** 每次播放用一条新的总线：暂停 / 跳转时整条静音，已经排进未来的音符也不会再响。 */
  _newBus() {
    const ctx = this.ctx;
    this._killBus();
    const bus = ctx.createGain();
    bus.gain.value = 1;
    const delay = ctx.createDelay(1);
    delay.delayTime.value = Math.min(0.6, this.track.spb * 0.75);
    const fb = ctx.createGain();
    fb.gain.value = 0.28;
    const wet = ctx.createGain();
    wet.gain.value = 0.22;
    delay.connect(fb);
    fb.connect(delay);
    delay.connect(wet);
    wet.connect(bus);
    bus.connect(this.master);
    this._bus = bus;
    this._delay = delay;
  }

  _killBus() {
    const bus = this._bus;
    if (!bus || !this.ctx) return;
    const now = this.ctx.currentTime;
    try {
      bus.gain.cancelScheduledValues(now);
      bus.gain.setTargetAtTime(0, now, 0.02);
    } catch (e) {
      /* 忽略 */
    }
    setTimeout(() => bus.disconnect(), 120);
    this._bus = null;
  }

  _seekIndex(sec) {
    const ev = this.track.events;
    const beat = sec / this.track.spb;
    let i = 0;
    while (i < ev.length && ev[i].t < beat - 1e-6) i++;
    this._ev = i;
  }

  play() {
    if (!this._ensure()) return false;
    if (this.ctx.state === 'suspended') this.ctx.resume();
    if (this.playing) return true;
    if (this._offset >= this.track.duration - 0.05) this._offset = 0;
    this._t0 = this.ctx.currentTime;
    this._start = this._offset;
    this._seekIndex(this._start);
    this._newBus();
    this.playing = true;
    clearInterval(this._timer);
    this._timer = setInterval(() => this._pump(), 50);
    this._pump();
    this.onchange?.();
    return true;
  }

  pause() {
    if (!this.playing) return;
    this._offset = this.position;
    this.playing = false;
    clearInterval(this._timer);
    this._killBus();
    this.onchange?.();
  }

  toggle() {
    if (this.playing) this.pause();
    else this.play();
    return this.playing;
  }

  /** 切歌：keep 为 true 时保持当前播放状态。 */
  select(i, keep = true) {
    const was = this.playing;
    if (was) this.pause();
    this.index = ((i % this.tracks.length) + this.tracks.length) % this.tracks.length;
    this._offset = 0;
    if (was && keep) this.play();
    else this.onchange?.();
  }

  next() {
    this.select(this.index + 1);
  }

  prev() {
    this.select(this.index - 1);
  }

  seek(sec) {
    const d = this.track.duration;
    const s = Math.max(0, Math.min(d - 0.05, sec));
    this._offset = s;
    if (this.playing) {
      this._t0 = this.ctx.currentTime;
      this._start = s;
      this._seekIndex(s);
      this._newBus();
    }
    this.onchange?.();
  }

  setVolume(v) {
    this.volume = Math.max(0, Math.min(1, v));
    if (this.master) this.master.gain.setTargetAtTime(this.volume, this.ctx.currentTime, 0.03);
    this.onchange?.();
  }

  /** 停止并回到开头（切换车型 / 退出时用）。 */
  stop() {
    if (this.playing) this.pause();
    this._offset = 0;
    this.onchange?.();
  }

  /** 频谱（n 段，0–1），给屏幕上的律动条用。 */
  spectrum(n = 16) {
    const out = new Array(n).fill(0);
    if (!this.playing || !this.analyser) return out;
    this.analyser.getByteFrequencyData(this._freq);
    const bins = this._freq.length;
    for (let i = 0; i < n; i++) {
      const a = Math.floor((i / n) * bins * 0.75);
      const b = Math.max(a + 1, Math.floor(((i + 1) / n) * bins * 0.75));
      let s = 0;
      for (let k = a; k < b && k < bins; k++) s += this._freq[k];
      out[i] = s / ((b - a) * 255);
    }
    return out;
  }

  _pump() {
    if (!this.playing) return;
    const now = this.ctx.currentTime;
    const tr = this.track;
    if (this.position >= tr.duration - 0.02) {
      this.next(); // 循环播放下一首
      return;
    }
    const horizon = now + 0.35;
    const ev = tr.events;
    while (this._ev < ev.length) {
      const e = ev[this._ev];
      const at = this._t0 + (e.t * tr.spb - this._start);
      if (at > horizon) break;
      if (at >= now - 0.03) this._voice(e, Math.max(at, now));
      this._ev++;
    }
  }

  _voice(e, at) {
    const ctx = this.ctx;
    const bus = this._bus;
    if (!bus) return;
    const dur = Math.max(0.05, e.dur * this.track.spb);
    const env = (g, peak, attack, hold, release) => {
      g.gain.setValueAtTime(0.0001, at);
      g.gain.linearRampToValueAtTime(peak, at + attack);
      g.gain.setValueAtTime(peak, at + attack + hold);
      g.gain.exponentialRampToValueAtTime(0.0001, at + attack + hold + release);
    };
    const osc = (type, freq, detune = 0) => {
      const o = ctx.createOscillator();
      o.type = type;
      o.frequency.setValueAtTime(freq, at);
      o.detune.value = detune;
      return o;
    };
    switch (e.type) {
      case 'pad': {
        const g = ctx.createGain();
        const lp = ctx.createBiquadFilter();
        lp.type = 'lowpass';
        lp.frequency.value = 900;
        lp.Q.value = 0.4;
        const f = midi(e.midi);
        lp.connect(g);
        g.connect(bus);
        env(g, 0.05 * e.vel, 0.35, Math.max(0.05, dur - 0.9), 0.7);
        for (const d of [-7, 7]) {
          const o = osc('sawtooth', f, d);
          o.connect(lp);
          o.start(at);
          o.stop(at + dur + 0.5);
        }
        break;
      }
      case 'bass': {
        const g = ctx.createGain();
        const f = midi(e.midi);
        const o1 = osc('sine', f);
        const o2 = osc('triangle', f * 2);
        const g2 = ctx.createGain();
        g2.gain.value = 0.25;
        o1.connect(g);
        o2.connect(g2);
        g2.connect(g);
        g.connect(bus);
        env(g, 0.26 * e.vel, 0.01, 0.05, dur);
        o1.start(at);
        o2.start(at);
        o1.stop(at + dur + 0.1);
        o2.stop(at + dur + 0.1);
        break;
      }
      case 'lead': {
        const g = ctx.createGain();
        const f = midi(e.midi);
        const o1 = osc('triangle', f);
        const o2 = osc('sine', f * 2);
        const g2 = ctx.createGain();
        g2.gain.value = 0.22;
        o1.connect(g);
        o2.connect(g2);
        g2.connect(g);
        g.connect(bus);
        g.connect(this._delay);
        env(g, 0.16 * e.vel, 0.012, Math.max(0.02, dur * 0.4), Math.max(0.12, dur * 0.6));
        o1.start(at);
        o2.start(at);
        o1.stop(at + dur + 0.3);
        o2.stop(at + dur + 0.3);
        break;
      }
      case 'kick': {
        const g = ctx.createGain();
        const o = ctx.createOscillator();
        o.type = 'sine';
        o.frequency.setValueAtTime(130, at);
        o.frequency.exponentialRampToValueAtTime(42, at + 0.16);
        o.connect(g);
        g.connect(bus);
        env(g, 0.5 * e.vel, 0.004, 0.02, 0.2);
        o.start(at);
        o.stop(at + 0.3);
        break;
      }
      case 'snare': {
        const g = ctx.createGain();
        const src = ctx.createBufferSource();
        src.buffer = this._noise;
        const bp = ctx.createBiquadFilter();
        bp.type = 'bandpass';
        bp.frequency.value = 1900;
        bp.Q.value = 0.7;
        src.connect(bp);
        bp.connect(g);
        g.connect(bus);
        env(g, 0.22 * e.vel, 0.003, 0.01, 0.14);
        src.start(at);
        src.stop(at + 0.2);
        break;
      }
      case 'hat': {
        const g = ctx.createGain();
        const src = ctx.createBufferSource();
        src.buffer = this._noise;
        const hp = ctx.createBiquadFilter();
        hp.type = 'highpass';
        hp.frequency.value = 7000;
        src.connect(hp);
        hp.connect(g);
        g.connect(bus);
        env(g, 0.1 * e.vel, 0.002, 0.004, 0.04);
        src.start(at);
        src.stop(at + 0.08);
        break;
      }
      default:
        break;
    }
  }

  dispose() {
    this.stop();
    clearInterval(this._timer);
    try {
      this.ctx?.close();
    } catch (e) {
      /* 忽略 */
    }
    this.ctx = null;
  }
}
