/**
 * 程序化音效：全部用 WebAudio 合成，零音频文件。
 * 高频事件（开火/命中）做节流，避免同屏几百次调用把音频线程打爆。
 */
const MUTE_KEY = 'stswarm.muted'

/** 静音开关跨刷新保留；用不了 localStorage 时退回默认值 */
function readMuted(): boolean {
  try {
    return typeof localStorage !== 'undefined' && localStorage.getItem(MUTE_KEY) === '1'
  } catch {
    return false
  }
}

class Sfx {
  private ctx: AudioContext | null = null
  private master: GainNode | null = null
  private noiseBuffer: AudioBuffer | null = null
  private readonly lastPlay: Record<string, number> = {}
  private muted = readMuted()

  private init(): void {
    if (this.ctx) return
    const Ctor =
      window.AudioContext ??
      (window as unknown as { webkitAudioContext?: typeof AudioContext }).webkitAudioContext
    if (!Ctor) return
    this.ctx = new Ctor()
    this.master = this.ctx.createGain()
    this.master.gain.value = this.muted ? 0 : 0.35
    this.master.connect(this.ctx.destination)
  }

  /** 浏览器要求用户手势后才能播放 */
  resume(): void {
    this.init()
    void this.ctx?.resume()
  }

  setMuted(muted: boolean): void {
    this.muted = muted
    if (this.master) this.master.gain.value = muted ? 0 : 0.35
    try {
      localStorage.setItem(MUTE_KEY, muted ? '1' : '0')
    } catch {
      /* 隐私模式下忽略 */
    }
  }

  get isMuted(): boolean {
    return this.muted
  }

  private throttle(key: string, ms: number): boolean {
    const now = performance.now()
    if ((this.lastPlay[key] ?? -Infinity) + ms > now) return false
    this.lastPlay[key] = now
    return true
  }

  private tone(
    type: OscillatorType,
    from: number,
    to: number,
    duration: number,
    gain: number,
  ): void {
    const ctx = this.ctx
    const master = this.master
    if (!ctx || !master || this.muted) return

    const osc = ctx.createOscillator()
    const envelope = ctx.createGain()
    const now = ctx.currentTime

    osc.type = type
    osc.frequency.setValueAtTime(Math.max(1, from), now)
    osc.frequency.exponentialRampToValueAtTime(Math.max(1, to), now + duration)

    envelope.gain.setValueAtTime(Math.max(0.0001, gain), now)
    envelope.gain.exponentialRampToValueAtTime(0.0001, now + duration)

    osc.connect(envelope)
    envelope.connect(master)
    osc.start(now)
    osc.stop(now + duration + 0.02)
  }

  private burst(duration: number, gain: number): void {
    const ctx = this.ctx
    const master = this.master
    if (!ctx || !master || this.muted) return

    if (!this.noiseBuffer) {
      const length = Math.floor(ctx.sampleRate * 0.25)
      const buffer = ctx.createBuffer(1, length, ctx.sampleRate)
      const data = buffer.getChannelData(0)
      for (let i = 0; i < length; i++) data[i] = Math.random() * 2 - 1
      this.noiseBuffer = buffer
    }

    const source = ctx.createBufferSource()
    source.buffer = this.noiseBuffer

    const envelope = ctx.createGain()
    const now = ctx.currentTime
    envelope.gain.setValueAtTime(Math.max(0.0001, gain), now)
    envelope.gain.exponentialRampToValueAtTime(0.0001, now + duration)

    source.connect(envelope)
    envelope.connect(master)
    source.start(now)
    source.stop(now + duration)
  }

  shoot(): void {
    if (!this.throttle('shoot', 60)) return
    this.tone('square', 760, 460, 0.05, 0.018)
  }

  hit(): void {
    if (!this.throttle('hit', 55)) return
    this.burst(0.03, 0.026)
  }

  kill(): void {
    if (!this.throttle('kill', 90)) return
    this.burst(0.05, 0.02)
    this.tone('sawtooth', 300, 110, 0.1, 0.02)
  }

  capture(): void {
    this.tone('sine', 430, 880, 0.22, 0.055)
    this.tone('sine', 650, 1240, 0.18, 0.035)
  }

  ui(): void {
    this.tone('square', 1180, 1180, 0.03, 0.02)
  }

  charge(tier: number): void {
    this.tone('sine', 480 + tier * 200, 520 + tier * 200, 0.07, 0.045)
  }

  defeat(): void {
    this.tone('sine', 320, 90, 0.5, 0.06)
  }
}

export const sfx = new Sfx()
