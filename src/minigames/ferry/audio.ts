export class FerryAudio {
  private ctx: AudioContext | null = null
  private master: GainNode | null = null
  private drone: OscillatorNode | null = null
  private droneGain: GainNode | null = null
  private noise: AudioBufferSourceNode | null = null
  muted = false

  private ensure(): AudioContext | null {
    try {
      if (!this.ctx) {
        this.ctx = new AudioContext()
        this.master = this.ctx.createGain()
        this.master.gain.value = this.muted ? 0 : 0.18
        this.master.connect(this.ctx.destination)
      }
      if (this.ctx.state === "suspended") void this.ctx.resume()
      return this.ctx
    } catch {
      return null
    }
  }

  setMuted(muted: boolean): void {
    this.muted = muted
    if (this.master) this.master.gain.value = muted ? 0 : 0.18
  }

  startBed(): void {
    const ctx = this.ensure()
    if (!ctx || !this.master || this.drone) return
    this.drone = ctx.createOscillator()
    this.drone.type = "sine"
    this.drone.frequency.value = 62
    this.droneGain = ctx.createGain()
    this.droneGain.gain.value = 0.05
    this.drone.connect(this.droneGain).connect(this.master)
    this.drone.start()

    const buffer = ctx.createBuffer(1, ctx.sampleRate * 2, ctx.sampleRate)
    const data = buffer.getChannelData(0)
    for (let i = 0; i < data.length; i++) data[i] = (Math.random() * 2 - 1) * 0.18
    this.noise = ctx.createBufferSource()
    this.noise.buffer = buffer
    this.noise.loop = true
    const filter = ctx.createBiquadFilter()
    filter.type = "lowpass"
    filter.frequency.value = 420
    const noiseGain = ctx.createGain()
    noiseGain.gain.value = 0.04
    this.noise.connect(filter).connect(noiseGain).connect(this.master)
    this.noise.start()
  }

  tone(freq: number, dur: number, type: OscillatorType, vol: number): void {
    const ctx = this.ensure()
    if (!ctx || !this.master || this.muted) return
    const osc = ctx.createOscillator()
    const gain = ctx.createGain()
    osc.type = type
    osc.frequency.value = freq
    gain.gain.setValueAtTime(vol, ctx.currentTime)
    gain.gain.exponentialRampToValueAtTime(0.0001, ctx.currentTime + dur)
    osc.connect(gain).connect(this.master)
    osc.start()
    osc.stop(ctx.currentTime + dur)
  }

  foghorn(): void {
    this.tone(92, 0.9, "sawtooth", 0.12)
    this.tone(138, 0.9, "triangle", 0.08)
  }

  bell(): void {
    this.tone(880, 0.35, "sine", 0.08)
    this.tone(1320, 0.28, "triangle", 0.04)
  }

  klaxon(): void {
    this.tone(240, 0.22, "square", 0.07)
    this.tone(180, 0.28, "square", 0.06)
  }

  squelch(): void {
    this.tone(1400, 0.08, "sawtooth", 0.04)
    this.tone(420, 0.12, "square", 0.03)
  }

  click(): void {
    this.tone(520, 0.06, "triangle", 0.04)
  }

  success(): void {
    this.tone(660, 0.1, "sine", 0.05)
    this.tone(880, 0.14, "sine", 0.04)
  }

  miss(): void {
    this.tone(140, 0.18, "sawtooth", 0.05)
  }

  dispose(): void {
    try {
      this.drone?.stop()
      this.noise?.stop()
    } catch {
      /* already stopped */
    }
    this.drone?.disconnect()
    this.droneGain?.disconnect()
    this.noise?.disconnect()
    this.master?.disconnect()
    this.drone = null
    this.droneGain = null
    this.noise = null
    this.master = null
    if (this.ctx) void this.ctx.close().catch(() => {})
    this.ctx = null
  }
}
