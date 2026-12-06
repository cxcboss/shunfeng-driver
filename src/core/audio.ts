/**
 * 纯 Web Audio API 实时合成音效总线（零外部音频依赖，离线秒响）
 * 遵循音频总线结构：Master ← {Engine, SFX, UI}
 */

export class AudioEngine {
  private ctx: AudioContext | null = null;
  private masterGain: GainNode | null = null;
  private engineGain: GainNode | null = null;
  private sfxGain: GainNode | null = null;
  private engineOsc: OscillatorNode | null = null;
  private engineSubOsc: OscillatorNode | null = null;
  private hornNodes: { oscs: OscillatorNode[]; gain: GainNode } | null = null;
  private muted = false;
  private engineRunning = false;

  /** 在用户首次手势交互后唤醒 AudioContext */
  public unlock(): void {
    if (typeof window === 'undefined') return;
    if (!this.ctx) {
      const AudioCtx = window.AudioContext || (window as unknown as { webkitAudioContext: typeof AudioContext }).webkitAudioContext;
      if (!AudioCtx) return;
      this.ctx = new AudioCtx();
      this.masterGain = this.ctx.createGain();
      this.masterGain.gain.value = this.muted ? 0 : 0.72;
      this.masterGain.connect(this.ctx.destination);

      this.engineGain = this.ctx.createGain();
      this.engineGain.gain.value = 0;
      this.engineGain.connect(this.masterGain);

      this.sfxGain = this.ctx.createGain();
      this.sfxGain.gain.value = 0.85;
      this.sfxGain.connect(this.masterGain);
    }
    if (this.ctx.state === 'suspended') {
      void this.ctx.resume();
    }
  }

  public setMuted(muted: boolean): void {
    this.muted = muted;
    if (this.masterGain && this.ctx) {
      this.masterGain.gain.setTargetAtTime(muted ? 0 : 0.72, this.ctx.currentTime, 0.03);
    }
  }

  public isMuted(): boolean {
    return this.muted;
  }

  /** 启动连续引擎声浪 */
  public startEngine(isElectric = false): void {
    this.unlock();
    if (!this.ctx || !this.engineGain || this.engineRunning) return;

    const osc = this.ctx.createOscillator();
    const sub = this.ctx.createOscillator();
    const filter = this.ctx.createBiquadFilter();

    osc.type = isElectric ? 'sine' : 'sawtooth';
    sub.type = 'triangle';
    osc.frequency.value = isElectric ? 110 : 58;
    sub.frequency.value = isElectric ? 220 : 29;

    filter.type = 'lowpass';
    filter.frequency.value = isElectric ? 520 : 210;

    osc.connect(filter);
    sub.connect(filter);
    filter.connect(this.engineGain);

    osc.start();
    sub.start();

    this.engineOsc = osc;
    this.engineSubOsc = sub;
    this.engineRunning = true;
    this.engineGain.gain.setTargetAtTime(0.06, this.ctx.currentTime, 0.12);
  }

  /** 实时根据车速与氮气状态调制引擎转速音调 */
  public updateEngine(speedKmh: number, maxSpeedKmh: number, nitroActive: boolean, isElectric = false): void {
    if (!this.ctx || !this.engineOsc || !this.engineSubOsc || !this.engineGain || !this.engineRunning) return;
    const ratio = Math.max(0, Math.min(1.4, speedKmh / Math.max(60, maxSpeedKmh)));
    const baseFreq = isElectric ? 105 + ratio * 230 : 48 + ratio * 98;
    const nitroBoost = nitroActive ? 1.24 : 1.0;

    this.engineOsc.frequency.setTargetAtTime(baseFreq * nitroBoost, this.ctx.currentTime, 0.06);
    this.engineSubOsc.frequency.setTargetAtTime(baseFreq * (isElectric ? 2.0 : 0.5) * nitroBoost, this.ctx.currentTime, 0.06);
    const vol = (0.035 + ratio * 0.065) * (nitroActive ? 1.35 : 1.0);
    this.engineGain.gain.setTargetAtTime(vol, this.ctx.currentTime, 0.08);
  }

  public stopEngine(): void {
    this.stopHorn();
    if (!this.engineRunning) return;
    try {
      this.engineOsc?.stop();
      this.engineSubOsc?.stop();
      this.engineOsc?.disconnect();
      this.engineSubOsc?.disconnect();
    } catch {
      // 忽略已停止异常
    }
    this.engineOsc = null;
    this.engineSubOsc = null;
    this.engineRunning = false;
  }

  /** 按下持续鸣笛的双音蜗牛汽车喇叭（长按一直响，松开自然停止） */
  public startHorn(): void {
    this.unlock();
    if (!this.ctx || !this.sfxGain || this.hornNodes) return;
    const now = this.ctx.currentTime;
    const freqs = [392, 493.88]; // G4 + B4 饱满双音喇叭
    const g = this.ctx.createGain();
    const filter = this.ctx.createBiquadFilter();
    filter.type = 'bandpass';
    filter.frequency.value = 920;
    filter.Q.value = 1.4;

    g.gain.setValueAtTime(0.001, now);
    g.gain.linearRampToValueAtTime(0.18, now + 0.025);

    filter.connect(g);
    g.connect(this.sfxGain);

    const oscs = freqs.map((f) => {
      const osc = this.ctx!.createOscillator();
      osc.type = 'sawtooth';
      osc.frequency.setValueAtTime(f, now);
      osc.connect(filter);
      osc.start(now);
      return osc;
    });

    this.hornNodes = { oscs, gain: g };
  }

  /** 松开喇叭自然淡出停鸣 */
  public stopHorn(): void {
    if (!this.hornNodes || !this.ctx) return;
    const { oscs, gain } = this.hornNodes;
    this.hornNodes = null;
    const now = this.ctx.currentTime;
    try {
      gain.gain.cancelScheduledValues(now);
      gain.gain.setValueAtTime(Math.max(0.001, gain.gain.value), now);
      gain.gain.exponentialRampToValueAtTime(0.0001, now + 0.07);
      for (const osc of oscs) {
        osc.stop(now + 0.09);
      }
    } catch {
      // 忽略
    }
  }

  /** 短鸣一声（供单次提示使用） */
  public playHorn(): void {
    this.startHorn();
    window.setTimeout(() => this.stopHorn(), 220);
  }

  /** 顺风车来单提示音 */
  public playOrderPing(): void {
    this.playToneSequence([
      { freq: 880, dur: 0.08, delay: 0, type: 'sine', vol: 0.16 },
      { freq: 1174.66, dur: 0.14, delay: 0.08, type: 'triangle', vol: 0.18 },
    ]);
  }

  /** 抢单成功欢快音效 */
  public playGrabSuccess(): void {
    this.playToneSequence([
      { freq: 523.25, dur: 0.07, delay: 0, type: 'triangle', vol: 0.2 },
      { freq: 659.25, dur: 0.07, delay: 0.06, type: 'triangle', vol: 0.2 },
      { freq: 1046.5, dur: 0.18, delay: 0.12, type: 'triangle', vol: 0.24 },
    ]);
  }

  /** 抢单被卷王截胡的遗憾音 */
  public playGrabFail(): void {
    this.playToneSequence([
      { freq: 330, dur: 0.1, delay: 0, type: 'sawtooth', vol: 0.13 },
      { freq: 246.94, dur: 0.18, delay: 0.1, type: 'sawtooth', vol: 0.14 },
    ]);
  }

  /** 电子狗预警“嘀嘀” */
  public playRadarBeep(): void {
    this.playToneSequence([
      { freq: 1560, dur: 0.055, delay: 0, type: 'square', vol: 0.08 },
      { freq: 1560, dur: 0.055, delay: 0.09, type: 'square', vol: 0.08 },
    ]);
  }

  /** 违章闪光抓拍警报 */
  public playFineAlert(): void {
    this.playToneSequence([
      { freq: 920, dur: 0.08, delay: 0, type: 'sawtooth', vol: 0.18 },
      { freq: 640, dur: 0.1, delay: 0.09, type: 'sawtooth', vol: 0.18 },
      { freq: 920, dur: 0.14, delay: 0.2, type: 'sawtooth', vol: 0.18 },
    ]);
  }

  /** 碰撞撞击闷响 */
  public playCrash(heavy = false): void {
    this.unlock();
    if (!this.ctx || !this.sfxGain) return;
    const now = this.ctx.currentTime;

    // 低频冲击波
    const osc = this.ctx.createOscillator();
    const g = this.ctx.createGain();
    osc.type = 'triangle';
    osc.frequency.setValueAtTime(heavy ? 150 : 200, now);
    osc.frequency.exponentialRampToValueAtTime(32, now + (heavy ? 0.32 : 0.18));

    g.gain.setValueAtTime(heavy ? 0.42 : 0.24, now);
    g.gain.exponentialRampToValueAtTime(0.001, now + (heavy ? 0.34 : 0.2));

    osc.connect(g);
    g.connect(this.sfxGain);
    osc.start(now);
    osc.stop(now + 0.36);

    // 金属噪点
    const bufferSize = Math.floor(this.ctx.sampleRate * (heavy ? 0.22 : 0.12));
    const buffer = this.ctx.createBuffer(1, bufferSize, this.ctx.sampleRate);
    const data = buffer.getChannelData(0);
    for (let i = 0; i < bufferSize; i++) {
      data[i] = (Math.random() * 2 - 1) * Math.exp(-i / (bufferSize * 0.32));
    }
    const noise = this.ctx.createBufferSource();
    noise.buffer = buffer;
    const ng = this.ctx.createGain();
    ng.gain.value = heavy ? 0.25 : 0.13;
    noise.connect(ng);
    ng.connect(this.sfxGain);
    noise.start(now);
  }

  /** 惊险擦肩（Near Miss）微响 */
  public playNearMiss(): void {
    this.playToneSequence([
      { freq: 740, dur: 0.05, delay: 0, type: 'sine', vol: 0.1 },
      { freq: 1108.73, dur: 0.09, delay: 0.045, type: 'sine', vol: 0.12 },
    ]);
  }

  /** 乘客上车 / 到达结算收钱音效 */
  public playCashRegister(): void {
    this.playToneSequence([
      { freq: 659.25, dur: 0.07, delay: 0, type: 'triangle', vol: 0.18 },
      { freq: 783.99, dur: 0.07, delay: 0.07, type: 'triangle', vol: 0.18 },
      { freq: 987.77, dur: 0.08, delay: 0.14, type: 'triangle', vol: 0.18 },
      { freq: 1318.5, dur: 0.24, delay: 0.21, type: 'sine', vol: 0.22 },
    ]);
  }

  /** 汽车中控车门开锁 / 落锁“咔哒”清脆机械声 */
  public playDoorLock(locked: boolean): void {
    this.playToneSequence(
      locked
        ? [
            { freq: 620, dur: 0.035, delay: 0, type: 'square', vol: 0.14 },
            { freq: 440, dur: 0.045, delay: 0.055, type: 'triangle', vol: 0.16 },
          ]
        : [
            { freq: 480, dur: 0.035, delay: 0, type: 'square', vol: 0.13 },
            { freq: 760, dur: 0.05, delay: 0.05, type: 'triangle', vol: 0.15 },
          ]
    );
  }

  /** 车门打开 / 厚重关门“砰”音效 */
  public playDoorOpenClose(open: boolean): void {
    this.unlock();
    if (!this.ctx || !this.sfxGain) return;
    const now = this.ctx.currentTime;
    const osc = this.ctx.createOscillator();
    const g = this.ctx.createGain();
    osc.type = 'sine';
    if (open) {
      osc.frequency.setValueAtTime(140, now);
      osc.frequency.exponentialRampToValueAtTime(260, now + 0.14);
      g.gain.setValueAtTime(0.16, now);
      g.gain.exponentialRampToValueAtTime(0.001, now + 0.16);
    } else {
      osc.frequency.setValueAtTime(135, now);
      osc.frequency.exponentialRampToValueAtTime(42, now + 0.18);
      g.gain.setValueAtTime(0.32, now);
      g.gain.exponentialRampToValueAtTime(0.001, now + 0.2);
    }
    osc.connect(g);
    g.connect(this.sfxGain);
    osc.start(now);
    osc.stop(now + 0.22);
  }

  /** P/R/D 换挡清脆机械拨档声 */
  public playGearShift(): void {
    this.playToneSequence([
      { freq: 340, dur: 0.03, delay: 0, type: 'triangle', vol: 0.14 },
      { freq: 580, dur: 0.04, delay: 0.035, type: 'sine', vol: 0.12 },
    ]);
  }

  /** 乘客在锁着的车门外“咚咚咚”拍车窗提醒 */
  public playPassengerKnock(): void {
    this.playToneSequence([
      { freq: 210, dur: 0.045, delay: 0, type: 'triangle', vol: 0.22 },
      { freq: 230, dur: 0.045, delay: 0.12, type: 'triangle', vol: 0.22 },
      { freq: 220, dur: 0.05, delay: 0.24, type: 'triangle', vol: 0.22 },
    ]);
  }

  /** 轮胎轻刹/漂移提示 */
  public playTireScreech(): void {
    this.unlock();
    if (!this.ctx || !this.sfxGain) return;
    const now = this.ctx.currentTime;
    const osc = this.ctx.createOscillator();
    const g = this.ctx.createGain();
    osc.type = 'sawtooth';
    osc.frequency.setValueAtTime(1180 + Math.random() * 140, now);
    osc.frequency.exponentialRampToValueAtTime(760, now + 0.15);

    g.gain.setValueAtTime(0.055, now);
    g.gain.exponentialRampToValueAtTime(0.001, now + 0.16);
    osc.connect(g);
    g.connect(this.sfxGain);
    osc.start(now);
    osc.stop(now + 0.17);
  }

  private playToneSequence(
    notes: Array<{ freq: number; dur: number; delay: number; type: OscillatorType; vol: number }>
  ): void {
    this.unlock();
    if (!this.ctx || !this.sfxGain) return;
    const now = this.ctx.currentTime;
    for (const n of notes) {
      const osc = this.ctx.createOscillator();
      const g = this.ctx.createGain();
      osc.type = n.type;
      osc.frequency.setValueAtTime(n.freq, now + n.delay);
      g.gain.setValueAtTime(0.001, now + n.delay);
      g.gain.linearRampToValueAtTime(n.vol, now + n.delay + 0.012);
      g.gain.exponentialRampToValueAtTime(0.001, now + n.delay + n.dur);
      osc.connect(g);
      g.connect(this.sfxGain);
      osc.start(now + n.delay);
      osc.stop(now + n.delay + n.dur + 0.02);
    }
  }
}

export const audioEngine = new AudioEngine();
