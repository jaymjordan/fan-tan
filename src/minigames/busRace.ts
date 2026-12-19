export interface BusRaceResult {
  won: boolean
  timeSec: number
  bestSec: number
}

const BEST_KEY = "lantern-days-bus-race-v1"

export function loadBusRaceBest(): number | null {
  try {
    const raw = localStorage.getItem(BEST_KEY)
    const val = raw ? Number(raw) : Number.NaN
    return Number.isFinite(val) && val > 0 ? val : null
  } catch {
    return null
  }
}

function saveBusRaceBest(sec: number): number {
  const prev = loadBusRaceBest()
  const best = prev === null ? sec : Math.min(prev, sec)
  try {
    localStorage.setItem(BEST_KEY, best.toFixed(2))
  } catch {
    /* ignore */
  }
  return best
}

interface TrafficObst {
  lane: number
  dist: number
  speed: number
  colour: string
}

const LANDMARKS = [
  { dist: 250, label: "Chatham & Douglas" },
  { dist: 620, label: "Centennial Square" },
  { dist: 1020, label: "Bay Centre" },
  { dist: 1400, label: "Mayfair" },
  { dist: 1750, label: "Uptown Finish" },
]

const COURSE_LEN = 1750

/**
 * Opens an interactive 60 fps Douglas St double-decker bus race overlay.
 */
export function openBusRaceOverlay(
  host: HTMLElement,
  onFinish: (result: BusRaceResult) => void,
  onClose: () => void,
): () => void {
  const overlay = document.createElement("div")
  overlay.className = "minigame-overlay"
  overlay.style.cssText =
    "position:absolute;inset:0;z-index:20;background:rgba(12,15,22,0.92);display:flex;align-items:center;justify-content:center;padding:12px;"

  const card = document.createElement("div")
  card.style.cssText =
    "width:min(760px,100%);background:#1a1e28;border:1px solid #3a4458;border-radius:14px;padding:14px;color:#f7eedb;font-family:system-ui,sans-serif;box-shadow:0 18px 50px rgba(0,0,0,0.6);"
  card.innerHTML = `
    <div style="display:flex;justify-content:space-between;align-items:center;margin-bottom:8px;">
      <div>
        <strong style="font-size:1.05rem;">Route 30 · After-Hours Douglas Run</strong>
        <div style="font-size:0.78rem;color:#b7c0cc;">W/Up accelerate · S/Down brake · A/D steer · Space boost</div>
      </div>
      <button type="button" class="mini" data-race-close>Close</button>
    </div>
    <canvas width="720" height="440" style="width:100%;height:auto;border-radius:10px;background:#10151f;display:block;"></canvas>
    <div style="display:flex;justify-content:space-between;align-items:center;margin-top:8px;font-size:0.84rem;" data-race-status></div>
  `
  overlay.appendChild(card)
  host.appendChild(overlay)

  const canvas = card.querySelector("canvas")!
  const ctx = canvas.getContext("2d")!
  const statusEl = card.querySelector<HTMLElement>("[data-race-status]")!

  let playerDist = 0
  let playerX = 0.66 // lane position in [-1, 1]
  let playerSpeed = 0
  let rivalDist = 0
  let rivalX = -0.35
  let rivalSpeed = 24
  let boost = 1.0
  let elapsed = 0
  let countdown = 2.4
  let finished = false
  let raf = 0
  let lastT = performance.now()
  const bestBefore = loadBusRaceBest()

  const obstacles: TrafficObst[] = []
  for (let d = 160; d < COURSE_LEN - 90; d += 95) {
    const lane = ((d * 17) % 3) - 1
    obstacles.push({
      lane,
      dist: d,
      speed: 12 + ((d * 7) % 6),
      colour: d % 2 === 0 ? "#475970" : "#78423d",
    })
  }

  const keys = new Set<string>()
  const onKeyDown = (e: KeyboardEvent) => {
    if (e.code === "Escape") {
      cleanup()
      onClose()
      return
    }
    keys.add(e.code)
    if (["ArrowUp", "ArrowDown", "ArrowLeft", "ArrowRight", "Space"].includes(e.code)) {
      e.preventDefault()
    }
  }
  const onKeyUp = (e: KeyboardEvent) => keys.delete(e.code)
  window.addEventListener("keydown", onKeyDown)
  window.addEventListener("keyup", onKeyUp)

  card.querySelector("[data-race-close]")?.addEventListener("click", () => {
    cleanup()
    onClose()
  })

  function drawBus(cx: number, cy: number, colourTop: string, colourSide: string, label: string): void {
    ctx.save()
    ctx.translate(cx, cy)
    // Wet reflection
    ctx.fillStyle = "rgba(255,210,130,0.18)"
    ctx.fillRect(-16, 28, 32, 26)
    // Body
    ctx.fillStyle = colourSide
    ctx.fillRect(-18, -32, 36, 64)
    ctx.fillStyle = colourTop
    ctx.fillRect(-15, -28, 30, 54)
    // Headlights
    ctx.fillStyle = "#fff5d1"
    ctx.fillRect(-14, -34, 8, 4)
    ctx.fillRect(6, -34, 8, 4)
    // Taillights
    ctx.fillStyle = "#ff453a"
    ctx.fillRect(-14, 30, 8, 4)
    ctx.fillRect(6, 30, 8, 4)
    // Label
    ctx.fillStyle = "#141820"
    ctx.font = "bold 10px system-ui, sans-serif"
    ctx.textAlign = "center"
    ctx.fillText(label, 0, 4)
    ctx.restore()
  }

  function frame(now: number): void {
    const dt = Math.min(0.05, (now - lastT) / 1000)
    lastT = now

    if (!finished) {
      if (countdown > 0) {
        countdown = Math.max(0, countdown - dt)
      } else {
        elapsed += dt
        const accel = keys.has("KeyW") || keys.has("ArrowUp")
        const brake = keys.has("KeyS") || keys.has("ArrowDown")
        const left = keys.has("KeyA") || keys.has("ArrowLeft")
        const right = keys.has("KeyD") || keys.has("ArrowRight")
        const boosting = keys.has("Space") && boost > 0.05

        if (boosting) boost = Math.max(0, boost - dt * 0.48)
        else boost = Math.min(1, boost + dt * 0.14)

        const topSpeed = boosting ? 43 : 33
        if (accel) playerSpeed = Math.min(topSpeed, playerSpeed + (boosting ? 32 : 20) * dt)
        else if (brake) playerSpeed = Math.max(0, playerSpeed - 34 * dt)
        else playerSpeed = Math.max(0, playerSpeed - 8 * dt)

        const steerRate = 1.9 * Math.min(1, playerSpeed / 10 + 0.35)
        if (left) playerX = Math.max(-0.82, playerX - steerRate * dt)
        if (right) playerX = Math.min(0.82, playerX + steerRate * dt)

        playerDist += playerSpeed * dt

        // Rival AI bus
        const targetRivalSpeed = 29.5 + Math.sin(elapsed * 0.9) * 3.2
        rivalSpeed += (targetRivalSpeed - rivalSpeed) * Math.min(1, dt * 3)
        rivalDist += rivalSpeed * dt
        rivalX += (-0.35 + Math.sin(elapsed * 0.7) * 0.25 - rivalX) * Math.min(1, dt * 2)

        // Traffic movement & collision
        for (const o of obstacles) {
          o.dist += o.speed * dt
          const ox = o.lane * 0.55
          if (Math.abs(o.dist - playerDist) < 11 && Math.abs(ox - playerX) < 0.34) {
            playerSpeed = Math.max(6, playerSpeed * 0.45)
            playerDist += 12
          }
        }

        if (playerDist >= COURSE_LEN) {
          finished = true
          const won = playerDist >= rivalDist
          const best = saveBusRaceBest(elapsed)
          onFinish({ won, timeSec: elapsed, bestSec: best })
          statusEl.innerHTML = `<span style="color:${won ? "#7dcea0" : "#f0d78a"};">${
            won ? "You beat Denise to Uptown!" : "Denise edged ahead at Uptown!"
          } Time: ${elapsed.toFixed(2)}s · Best: ${best.toFixed(2)}s</span>
          <button type="button" class="mini" data-race-again>Race again</button>`
          statusEl.querySelector("[data-race-again]")?.addEventListener("click", () => {
            playerDist = 0
            rivalDist = 0
            playerSpeed = 0
            boost = 1
            elapsed = 0
            countdown = 2.0
            finished = false
          })
        }
      }
    }

    // Draw road & rain
    const W = canvas.width
    const H = canvas.height
    ctx.fillStyle = "#0e141f"
    ctx.fillRect(0, 0, W, H)

    const roadLeft = W * 0.22
    const roadW = W * 0.56
    ctx.fillStyle = "#1d232e"
    ctx.fillRect(roadLeft, 0, roadW, H)

    // Sidewalks & streetlamps
    ctx.fillStyle = "#2b323f"
    ctx.fillRect(roadLeft - 32, 0, 32, H)
    ctx.fillRect(roadLeft + roadW, 0, 32, H)

    const pxPerM = 7
    const scrollPx = (playerDist * pxPerM) % 90
    ctx.strokeStyle = "rgba(240, 215, 138, 0.45)"
    ctx.lineWidth = 3
    ctx.setLineDash([28, 32])
    for (const frac of [0.33, 0.67]) {
      ctx.beginPath()
      ctx.moveTo(roadLeft + roadW * frac, -90 + scrollPx)
      ctx.lineTo(roadLeft + roadW * frac, H + 90)
      ctx.stroke()
    }
    ctx.setLineDash([])

    // Lamp glows scrolling along curbs
    const lampScroll = (playerDist * pxPerM) % 160
    for (let y = -160 + lampScroll; y < H + 160; y += 160) {
      for (const lx of [roadLeft - 14, roadLeft + roadW + 14]) {
        const grad = ctx.createRadialGradient(lx, y, 2, lx, y, 36)
        grad.addColorStop(0, "rgba(255, 200, 120, 0.75)")
        grad.addColorStop(1, "rgba(255, 200, 120, 0)")
        ctx.fillStyle = grad
        ctx.beginPath()
        ctx.arc(lx, y, 36, 0, Math.PI * 2)
        ctx.fill()
      }
    }

    // Finish line
    const finishY = H * 0.74 - (COURSE_LEN - playerDist) * pxPerM
    if (finishY > -40 && finishY < H + 40) {
      ctx.fillStyle = "#f7eedb"
      ctx.fillRect(roadLeft, finishY, roadW, 10)
      ctx.fillStyle = "#181c24"
      for (let x = roadLeft; x < roadLeft + roadW; x += 24) {
        ctx.fillRect(x, finishY, 12, 10)
      }
    }

    // Landmarks
    for (const lm of LANDMARKS) {
      const ly = H * 0.74 - (lm.dist - playerDist) * pxPerM
      if (ly > 20 && ly < H - 20) {
        ctx.fillStyle = "rgba(247, 238, 219, 0.68)"
        ctx.font = "600 12px system-ui, sans-serif"
        ctx.textAlign = "right"
        ctx.fillText(lm.label, roadLeft - 42, ly)
      }
    }

    // Traffic cars
    for (const o of obstacles) {
      const oy = H * 0.74 - (o.dist - playerDist) * pxPerM
      if (oy < -50 || oy > H + 50) continue
      const ox = roadLeft + roadW * (0.5 + o.lane * 0.28)
      ctx.fillStyle = o.colour
      ctx.fillRect(ox - 13, oy - 20, 26, 40)
      ctx.fillStyle = "#ff453a"
      ctx.fillRect(ox - 10, oy + 17, 6, 3)
      ctx.fillRect(ox + 4, oy + 17, 6, 3)
    }

    // Rival bus
    const rivalY = H * 0.74 - (rivalDist - playerDist) * pxPerM
    if (rivalY > -80 && rivalY < H + 80) {
      drawBus(roadLeft + roadW * (0.5 + rivalX * 0.38), rivalY, "#8fd15a", "#3d6b35", "DENISE")
    }

    // Player bus
    drawBus(roadLeft + roadW * (0.5 + playerX * 0.38), H * 0.74, "#f0d78a", "#2c6f91", "30")

    // Rain streaks
    ctx.strokeStyle = "rgba(200, 225, 255, 0.22)"
    ctx.lineWidth = 1
    for (let i = 0; i < 28; i++) {
      const rx = ((i * 97 + now * 0.25) % W)
      const ry = ((i * 53 + now * 0.85) % H)
      ctx.beginPath()
      ctx.moveTo(rx, ry)
      ctx.lineTo(rx - 3, ry + 14)
      ctx.stroke()
    }

    // Countdown banner
    if (countdown > 0) {
      ctx.fillStyle = "rgba(12,15,22,0.65)"
      ctx.fillRect(0, H * 0.4, W, 64)
      ctx.fillStyle = "#f0d78a"
      ctx.font = "700 30px system-ui, sans-serif"
      ctx.textAlign = "center"
      ctx.fillText(countdown > 0.6 ? `${Math.ceil(countdown - 0.4)}` : "GO!", W / 2, H * 0.4 + 42)
    }

    if (!finished) {
      const pct = Math.min(100, Math.round((playerDist / COURSE_LEN) * 100))
      const bestText = bestBefore !== null ? ` · Best: ${bestBefore.toFixed(2)}s` : ""
      statusEl.textContent = `Speed: ${Math.round(playerSpeed * 2.2)} km/h · Boost: ${Math.round(boost * 100)}% · Distance: ${pct}% · Time: ${elapsed.toFixed(1)}s${bestText}`
    }

    raf = requestAnimationFrame(frame)
  }

  function cleanup(): void {
    cancelAnimationFrame(raf)
    window.removeEventListener("keydown", onKeyDown)
    window.removeEventListener("keyup", onKeyUp)
    overlay.remove()
  }

  raf = requestAnimationFrame(frame)
  return cleanup
}
