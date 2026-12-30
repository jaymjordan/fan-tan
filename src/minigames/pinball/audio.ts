/**
 * Procedural WebAudio mechanical solenoid & arcade synthesizer for 516 Fisgard Pinball.
 * Zero external audio assets required.
 */
export class PinballAudio {
  private ctx: AudioContext | null = null
  private muted = false

  setMuted(muted: boolean): void {
    this.muted = muted
  }

  isMuted(): boolean {
    return this.muted
  }

  private ensure(): AudioContext | null {
    if (this.muted) return null
    try {
      if (!this.ctx) this.ctx = new AudioContext()
      if (this.ctx.state === "suspended") void this.ctx.resume()
      return this.ctx
    } catch {
      return null
    }
  }

  private tone(freq: number, endFreq: number, dur: number, type: OscillatorType, vol: number, delay = 0): void {
    const ctx = this.ensure()
    if (!ctx) return
    const t0 = ctx.currentTime + delay
    const osc = ctx.createOscillator()
    const gain = ctx.createGain()
    osc.type = type
    osc.frequency.setValueAtTime(freq, t0)
    if (endFreq !== freq) osc.frequency.exponentialRampToValueAtTime(Math.max(20, endFreq), t0 + dur)
    gain.gain.setValueAtTime(0.0001, t0)
    gain.gain.linearRampToValueAtTime(vol, t0 + 0.006)
    gain.gain.exponentialRampToValueAtTime(0.0001, t0 + dur)
    osc.connect(gain).connect(ctx.destination)
    osc.start(t0)
    osc.stop(t0 + dur + 0.02)
  }

  playFlipper(up: boolean): void {
    this.tone(up ? 145 : 95, up ? 52 : 42, 0.055, "triangle", up ? 0.09 : 0.045)
  }

  playBumper(index = 0): void {
    const base = 360 + (index % 4) * 55
    this.tone(base, base * 0.45, 0.085, "square", 0.04)
    this.tone(base * 2, base * 2.5, 0.1, "sine", 0.04)
  }

  playSling(): void {
    this.tone(240, 110, 0.07, "sawtooth", 0.05)
    this.tone(520, 740, 0.07, "triangle", 0.03)
  }

  playDropTarget(cleared: boolean): void {
    this.tone(620, 320, 0.08, "triangle", 0.05)
    if (cleared) {
      this.tone(523, 523, 0.1, "sine", 0.05, 0.06)
      this.tone(659, 659, 0.1, "sine", 0.05, 0.13)
      this.tone(784, 784, 0.18, "sine", 0.05, 0.2)
    }
  }

  playSpinner(): void {
    this.tone(1100 + Math.random() * 260, 880, 0.032, "triangle", 0.022)
  }

  playRollover(complete: boolean): void {
    this.tone(complete ? 784 : 660, complete ? 1174 : 740, 0.1, "sine", 0.035)
    if (complete) this.tone(1046, 1318, 0.18, "triangle", 0.04, 0.09)
  }

  playPlunger(power: number): void {
    this.tone(160, 90 + power * 180, 0.12, "sawtooth", 0.05)
    this.tone(320, 620, 0.14, "sine", 0.035, 0.03)
  }

  playRamp(combo: number): void {
    const pitch = 440 * Math.pow(1.09, Math.min(8, combo))
    this.tone(pitch * 0.75, pitch, 0.16, "triangle", 0.045)
    this.tone(pitch, pitch * 1.5, 0.22, "sine", 0.045, 0.08)
  }

  playLock(count: number): void {
    const base = 392 + count * 65
    this.tone(base, base, 0.12, "triangle", 0.05)
    this.tone(base * 1.25, base * 1.25, 0.14, "triangle", 0.05, 0.11)
    this.tone(base * 1.5, base * 1.5, 0.24, "sine", 0.055, 0.22)
  }

  playMultiball(): void {
    const notes = [392, 494, 587, 784, 987, 1174]
    notes.forEach((n, i) => {
      this.tone(n, n * 1.04, 0.18, "sawtooth", 0.042, i * 0.075)
    })
  }

  playJackpot(isSuper: boolean): void {
    const notes = isSuper ? [523, 659, 784, 1046, 1318, 1568] : [523, 659, 784, 1046]
    notes.forEach((n, i) => {
      this.tone(n, n, 0.2, "square", 0.04, i * 0.065)
    })
  }

  playSkillShot(): void {
    this.tone(523, 523, 0.1, "sine", 0.05)
    this.tone(659, 659, 0.1, "sine", 0.05, 0.08)
    this.tone(784, 784, 0.1, "sine", 0.05, 0.16)
    this.tone(1046, 1046, 0.22, "triangle", 0.055, 0.24)
  }

  playKickback(): void {
    this.tone(220, 880, 0.14, "sawtooth", 0.06)
  }

  playBallSave(): void {
    this.tone(440, 880, 0.18, "triangle", 0.05)
    this.tone(660, 1100, 0.2, "sine", 0.05, 0.09)
  }

  playTilt(tilted: boolean): void {
    if (tilted) {
      this.tone(180, 85, 0.45, "sawtooth", 0.07)
      this.tone(140, 72, 0.5, "square", 0.05, 0.06)
    } else {
      this.tone(280, 220, 0.16, "sawtooth", 0.05)
    }
  }

  playDrain(): void {
    this.tone(330, 110, 0.36, "triangle", 0.05)
  }

  playMissionComplete(): void {
    [440, 554, 659, 880].forEach((n, i) => {
      this.tone(n, n, 0.18, "triangle", 0.05, i * 0.09)
    })
  }

  dispose(): void {
    if (this.ctx) {
      void this.ctx.close().catch(() => {})
      this.ctx = null
    }
  }
}
