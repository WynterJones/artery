// The homepage runs its own copy of the 106 KB, zero-import Artery core (SDK 0.8.0).
// Copy studio/assets/artery.wasm here when the engine changes. Resolve everything before Cels swaps out the poster.
const FIRE = 0, WIPE = 1, RADAR = 2
const SPLIT = 0, RECOIL = 1, IMPACT = 2 // One Blood spring per radar lane, from channel 2.
const POP = 0, SETTLE = 1, SNAP = 3
const LIME = '#A3E635', GREEN = '#4ADE80', RED = '#EF4444', WHITE = '#F4F7FB'
const TAU = Math.PI * 2
const clamp = (v, lo, hi) => Math.min(hi, Math.max(lo, v))
const asset = name => new URL(name, import.meta.url)

async function read(name) {
  const response = await fetch(asset(name))
  if (!response.ok) throw new Error('Missing Artery preview asset ' + name)
  return response
}

async function plate(name) {
  const img = new Image()
  img.src = asset(name).href
  await img.decode()
  return img
}

// Matched albedo and rim-lit passes of studio/assets/models/tank.glb. Bake
// visibility once so the interactive LUT needs no second WebGL context.
const [core, unlit, rim] = await Promise.all([
  read('artery.wasm').then(r => r.arrayBuffer()).then(bytes => WebAssembly.compile(bytes)),
  plate('m41-raw.webp'), plate('m41-rim.webp')
])

function surface(width, height) {
  const canvas = document.createElement('canvas')
  canvas.width = width
  canvas.height = height
  return canvas.getContext('2d')
}

const G = {
  text(ctx, str, x, y, size, color = WHITE, align = 'left') {
    ctx.fillStyle = color
    ctx.font = '700 ' + size + 'px "JetBrains Mono", Menlo, monospace'
    ctx.textAlign = align
    ctx.textBaseline = 'middle'
    ctx.fillText(str, x, y)
  },
  line(ctx, x, y, x2, y2, color, width = 1) {
    ctx.strokeStyle = color
    ctx.lineWidth = width
    ctx.beginPath()
    ctx.moveTo(x, y)
    ctx.lineTo(x2, y2)
    ctx.stroke()
  },
  ring(ctx, x, y, r, color, width = 1) {
    ctx.strokeStyle = color
    ctx.lineWidth = width
    ctx.beginPath()
    ctx.arc(x, y, r, 0, TAU)
    ctx.stroke()
  },
  glow(ctx, x, y, r, color) {
    const g = ctx.createRadialGradient(x, y, 0, x, y, r)
    g.addColorStop(0, color)
    g.addColorStop(1, color.slice(0, 7) + '00')
    ctx.fillStyle = g
    ctx.fillRect(x - r, y - r, 2 * r, 2 * r)
  },
  brackets(ctx, x, y, w, h, color) {
    for (let i = 0; i < 4; i++) {
      const a = i & 1 ? x + w : x, b = i & 2 ? y + h : y
      G.line(ctx, a, b, a + (i & 1 ? -12 : 12), b, color, 2)
      G.line(ctx, a, b, a, b + (i & 2 ? -12 : 12), color, 2)
    }
  }
}

// Apply the actual 16³ PS2 Golden table to the lit pass. Artery stores
// red fastest, then green and blue, with four floats per entry.
function golden(e) {
  const ptr = e.blood_alloc(16384 * 4, 4)
  e.artery_fill_lut3d(0, ptr, 16384)
  const lut = new Float32Array(e.memory.buffer, ptr, 16384)
  const ctx = surface(rim.width, rim.height)
  ctx.drawImage(rim, 0, 0)
  const image = ctx.getImageData(0, 0, rim.width, rim.height)
  const pixels = image.data
  for (let i = 0; i < pixels.length; i += 4) {
    if (!pixels[i + 3]) continue
    const r = Math.round(pixels[i] / 17), g = Math.round(pixels[i + 1] / 17)
    const b = Math.round(pixels[i + 2] / 17), k = 4 * (r + g * 16 + b * 256)
    for (let c = 0; c < 3; c++) pixels[i + c] = lut[k + c] * 255
  }
  ctx.putImageData(image, 0, 0)
  return ctx.canvas
}

function engine() {
  const e = new WebAssembly.Instance(core, {}).exports
  e.__wasm_call_ctors?.()
  const graded = golden(e)
  const h = e.artery_create(2026, 0)
  const n = e.artery_part_max() * e.artery_part_stride()
  const ptr = e.blood_alloc(n * 4, 4)
  const data = new Float32Array(e.memory.buffer, ptr, n)
  let count = 0, ms = 0, elapsed = 0, ticks = 0
  function ignite() {
    e.artery_vfx_spawn_preset(h, 2, -1, 0, 0)
    e.artery_vfx_spawn_preset(h, 1, -2.5, 0, 0)
    e.artery_vfx_spawn_preset(h, 1, 3.7, 0, 0)
  }
  function step() {
    if (e.artery_tick(h) % 420 === 0) ignite()
    e.artery_step(h)
    e.artery_clear_events(h)
    const start = performance.now()
    e.artery_vfx_step(h, 1 / 60)
    count = e.artery_vfx_pack(h, 0, 3, 12, ptr, n)
    elapsed += performance.now() - start
    if (++ticks === 30) {
      ms = elapsed / ticks
      elapsed = ticks = 0
    }
  }
  e.artery_vfx_set_tunables(h, 1.85, 1.32, 0.85, 1.6)
  for (let i = 0; i < 90; i++) step()
  return {
    data, graded, step,
    get count() { return count },
    get tick() { return e.artery_tick(h) },
    get ms() { return ms },
    salvo() {
      e.artery_vfx_spawn_preset(h, 7, 0, 0, 0)
      for (let i = -1; i <= 1; i++) e.artery_vfx_spawn_preset(h, 0, i * 3.8, 1.3, 0)
      return e.artery_part_count(h)
    }
  }
}

// Tileable turbulence, sampled in two moving octaves to break up the edges
// of the projected particle densities without making a sprite per particle.
function turbulence() {
  const noise = new Float32Array(256 * 256)
  let seed = 71
  for (let size = 64; size >= 2; size >>= 1) {
    const grid = new Float32Array(256 * 256)
    for (let i = 0; i < grid.length; i++) {
      seed = seed * 16807 % 2147483647
      grid[i] = (seed / 2147483647 - .5) * Math.sqrt(size)
    }
    for (let i = 0; i < noise.length; i++) {
      const x = i & 255, y = i >> 8, a = x % size / size, b = y % size / size
      const p = x & -size, q = (p + size) & 255, u = (y & -size) << 8, v = (u + 256 * size) & 65535
      noise[i] += (grid[u + p] * (1 - a) + grid[u + q] * a) * (1 - b)
        + (grid[v + p] * (1 - a) + grid[v + q] * a) * b
    }
  }
  return noise
}

function furnace() {
  const w = 320, h = 173
  const ctx = surface(w, h), image = ctx.createImageData(w, h)
  const heat = new Float32Array(w * h), soot = new Float32Array(w * h)
  const noise = turbulence()
  const kernels = Array.from({ length: 21 }, (_, r) => {
    const a = new Float32Array((r * 2 + 1) ** 2)
    for (let y = -r, k = 0; y <= r; y++) for (let x = -r; x <= r; x++) {
      a[k++] = Math.max(0, 1 - (x * x + y * y) / (r * r + .1)) ** 2
    }
    return a
  })

  // A 120 Hz display can present a second frame between simulation ticks.
  let renderedTick = -1
  return (g, sim) => {
    if (renderedTick === sim.tick) return g.drawImage(ctx.canvas, 0, 0, 640, 346)
    renderedTick = sim.tick
    heat.fill(0)
    soot.fill(0)
    const p = sim.data, t = sim.tick
    for (let i = 0; i < sim.count * 12; i += 12) {
      if (p[i + 7] === 2 || p[i + 7] === 3) continue
      const x = Math.round(160 + p[i] * 18), y = Math.round(132 - p[i + 1] * 19 + p[i + 2] * 2)
      const r = clamp(Math.round(p[i + 3] * 11), 2, 20)
      if (x < -r || x > w + r || y < -r || y > h + r) continue
      const k = kernels[r], a = p[i + 9], hot = p[i + 8]
      const field = hot > .15 ? heat : soot
      const strength = a * (hot > .15 ? hot * hot : .42)
      const left = Math.max(x - r, 0), right = Math.min(x + r, w - 1)
      const bottom = Math.min(h - 1, y + r)
      for (let row = Math.max(y - r, 0); row <= bottom; row++) {
        let index = (row - y + r) * (2 * r + 1) + left - x + r
        for (let col = left, j = row * w + left; col <= right; col++) field[j++] += k[index++] * strength
      }
    }
    const rgba = image.data
    for (let y = 0, i = 0; y < h; y++) for (let x = 0; x < w; x++, i++) {
      const a = noise[((y + t) & 255) * 256 + (x & 255)]
      const b = noise[((2 * y + t) & 255) * 256 + ((x * 3 + t) & 255)]
      const d = clamp((x + a * 1.8 + b * .48) | 0, 0, w - 1) + w * clamp((y + b * .8) | 0, 0, h - 1)
      const f = Math.sqrt(heat[d]) * Math.max(.06, .395 + b * .039 + a * .028)
      const s = Math.min(1, soot[d] * .72) * (.68 + a * .05)
      const light = Math.max(0, 20 + a * 4 + b * 2 + s * 17)
      const j = i * 4
      rgba[j] = light + 600 * f
      rgba[j + 1] = light * .98 + 248 * f * f
      rgba[j + 2] = light * 1.13 + 110 * f ** 4
      rgba[j + 3] = (s + f * 3) * 255
    }
    ctx.putImageData(image, 0, 0)
    g.drawImage(ctx.canvas, 0, 0, 640, 346)
  }
}

function overpass() {
  const g = surface(1280, 800)
  g.scale(2, 2)
  g.fillStyle = '#0A0C0E'
  g.fillRect(0, 0, 640, 400)
  G.glow(g, 318, 219, 380, '#8D2A17')
  // Receding industrial skyline, bridge truss and warning beacons.
  for (let i = 0; i < 42; i++) {
    const x = i * 16, y = 128 + Math.sin(i * 33) * 35 + Math.cos(i * 19) * 41
    g.fillStyle = '#0D1017A6'
    g.fillRect(x, y, 25, 240 - y)
    if (i % 3 === 0) {
      G.line(g, x + 7, y, x + 7, y - 24, '#090D12', 2)
      G.glow(g, x + 7, y - 24, 6, '#FF3216')
    }
    g.fillStyle = '#ED6B3C66'
    for (let j = 0; j < 3; j++) g.fillRect(x + j * 4, y + 9, 2, 1)
  }
  for (let i = 0; i < 640; i += 56) {
    G.line(g, i, 254, i + 55, 203, '#090C0F', 6)
    G.line(g, i, 203, i + 55, 254, '#12151A', 5)
  }
  G.line(g, 0, 203, 640, 203, '#080B0F', 7)
  G.line(g, 0, 200, 640, 200, '#574140')
  g.fillStyle = '#11141A'
  g.fillRect(0, 252, 640, 148)
  for (let x = -900; x < 1600; x += 62) G.line(g, 320 + (x - 320) * .26, 252, x, 350, '#FFFFFF12')
  for (let y = 0; y <= 9; y++) G.line(g, 0, 252 + y * y * 1.24, 640, 252 + y * y * 1.24, '#090B10', 2)
  g.save()
  g.translate(310, 265)
  g.scale(1, .25)
  G.glow(g, 0, 0, 390, '#FF5D1488')
  g.restore()
  for (let x = 0; x < 640; x += 24) G.line(g, x, 340, x + 9, 332, '#DF8B5355', 5)
  return g.canvas
}

function tank(g, image, kick, large) {
  g.save()
  g.translate(320 - kick, large ? 198 : 223)
  g.scale(1, .15)
  G.glow(g, -24, large ? 700 : 420, 263, '#000000')
  g.scale(1, 1 / .15)
  const w = large ? 665 : 475
  g.drawImage(image, -w * .458, -w * .27, w, w * 1080 / 2136)
  g.restore()
}

function sparks(g, sim) {
  const p = sim.data
  g.lineWidth = 1.6
  g.strokeStyle = '#FFBB59'
  g.beginPath()
  for (let i = 0; i < sim.count * 12; i += 12) {
    if ((p[i + 7] !== 2 && p[i + 7] !== 3) || p[i + 9] < .24) continue
    const x = 320 + p[i] * 36, y = 265 - p[i + 1] * 38 + p[i + 2] * 4
    if (x < 0 || x > 640 || y < 50 || y > 332) continue
    g.moveTo(x, y)
    g.lineTo(x - p[i + 4] * .42, y + p[i + 5] * .42 + 1)
  }
  g.stroke()
}

function telemetry(g, sim) {
  const tick = sim.tick
  g.fillStyle = '#090C11E8'
  g.fillRect(0, 0, 640, 49)
  g.fillRect(0, 342, 640, 58)
  G.line(g, 0, 342, 640, 342, '#49515A')
  G.glow(g, 23, 25, 15, '#4ADE8099')
  G.ring(g, 23, 25, 3, GREEN, 5)
  G.text(g, 'artery.wasm', 42, 25, 21)
  G.text(g, '106 KB', 205, 25, 20, LIME)
  G.text(g, 'IMPORTS: []', 618, 25, 19, GREEN, 'right')
  G.brackets(g, 14, 62, 612, 266, '#FFFFFF70')
  G.text(g, 'Q16.16', 22, 365, 18, WHITE)
  G.text(g, '60 Hz', 22, 386, 17, GREEN)
  for (let i = 0; i < 60; i++) {
    const k = (i + 60 - tick % 60) % 60
    const h = k === 0 ? 30 : k === 1 || k === 58 ? 17 : k === 57 ? 6 : 2
    G.line(g, 109 + i * 1.4, 372 - h / 2, 109 + i * 1.4, 372 + h / 2, GREEN, 1.5)
  }
  G.text(g, String(sim.count).padStart(4, '0') + ' / 8192', 222, 365, 19)
  G.text(g, 'TICK ' + String(tick % 1000000).padStart(6, '0'), 222, 386, 17, '#B1C2D4')
  G.text(g, sim.ms.toFixed(2) + ' ms', 618, 364, 21, GREEN, 'right')
  G.text(g, '0.30 ms budget', 618, 386, 17, '#CBD5E1', 'right')
}

function shader(g, sim, split, backdrop) {
  g.fillStyle = '#18222E'
  g.fillRect(0, 0, 640, 400)
  for (let j = 0; j < 640; j += 32) {
    G.line(g, j, 0, j, 400, '#8BB5D224')
    G.line(g, 0, j, 640, j, '#8BB5D224')
  }
  tank(g, unlit, 0, true)
  g.save()
  g.beginPath()
  g.rect(split, 0, 640 - split, 400)
  g.clip()
  g.drawImage(backdrop, 0, 0, 640, 400)
  G.glow(g, 401, 163, 260, '#FFA527A6')
  tank(g, sim.graded, 0, true)
  sparks(g, sim)
  g.restore()

  g.fillStyle = '#080B0FDD'
  g.fillRect(0, 0, 640, 52)
  g.fillRect(0, 346, 640, 54)
  G.text(g, 'RAW UNLIT', 20, 27, 21)
  G.text(g, 'PS2 GOLDEN', 620, 27, 21, '#FFCE7A', 'right')
  G.text(g, 'Drag to compare', 20, 374, 19)
  G.text(g, '16×16×16 LUT + RIM', 620, 374, 18, LIME, 'right')
  G.line(g, split, 52, split, 346, '#080D10BB', 7)
  G.line(g, split, 52, split, 346, LIME, 3)
  g.fillStyle = LIME
  g.beginPath()
  g.arc(split, 200, 26, 0, TAU)
  g.fill()
  for (const dir of [-1, 1]) {
    G.line(g, split + dir * 6, 192, split + dir * 14, 200, '#0A0C0E', 3)
    G.line(g, split + dir * 6, 208, split + dir * 14, 200, '#0A0C0E', 3)
  }
}

const laneAt = y => y >= 48 && y < 352 ? Math.floor((y - 48) / 76) : -1
const center = lane => 86 + lane * 76

function radar(g, api, tick, hovered, age, selected) {
  g.fillStyle = '#071113'
  g.fillRect(0, 0, 640, 400)
  for (let i = 0; i < 640; i += 16) {
    G.line(g, i, 48, i, 352, '#76FCCD16')
    if (i < 304) G.line(g, 0, i + 48, 640, i + 48, '#76FCCD16')
  }
  for (let r = 60; r <= 180; r += 60) G.ring(g, 320, 200, r, '#66D69E30')
  G.text(g, 'SECTOR 04 / OVERPASS', 18, 25, 20)
  G.text(g, 'AN/PEQ', 622, 25, 19, '#FF7979', 'right')
  G.text(g, 'Tap a lane to fire', 18, 378, 19)
  G.text(g, '3× HE SALVO', 622, 378, 19, LIME, 'right')
  const scan = tick * 2 % 740
  for (let i = 0; i < 96; i++) {
    g.globalAlpha = (96 - i) / 740
    G.line(g, scan - i, 48, scan - i, 352, GREEN)
  }
  g.globalAlpha = 1
  G.line(g, scan, 48, scan, 352, '#9BF8B579')
  for (let lane = 0; lane < 4; lane++) {
    const y = center(lane), targeted = lane === selected && age < 106
    const tx = 458 + (lane * 43) % 91
    const sx = 101 + (lane * 41) % 67, hit = api.ch(IMPACT + lane)
    const aim = targeted ? y : y + Math.sin(tick * .037 + lane * 1.8) * 27
    if (lane === hovered || targeted) {
      g.fillStyle = targeted ? '#FF4A311E' : '#A3E63518'
      g.fillRect(0, y - 38, 640, 76)
      G.brackets(g, 6, y - 34, 628, 68, targeted ? '#FF8B66' : LIME)
    }
    G.line(g, 0, y - 38, 640, y - 38, '#4E726B')
    G.text(g, '0' + (lane + 1), 25, y, 21, lane === hovered ? LIME : '#D2E3EB')
    for (let x = 75; x < 610; x += 30) G.line(g, x, y, x + 14, y, '#AACCDD66')
    // Allied tracks, turret and rangefinder.
    g.fillStyle = GREEN
    g.fillRect(sx - 21, y - 15, 39, 5)
    g.fillRect(sx - 21, y + 10, 39, 5)
    g.fillRect(sx - 17, y - 8, 31, 16)
    g.fillRect(sx + 14, y - 2, 21, 4)
    G.ring(g, sx, y, 5, '#152B25', 3)
    G.line(g, sx + 35, y, tx, aim, '#EF44443C', 6)
    G.line(g, sx + 35, y, tx, aim, RED, 1.6)
    G.glow(g, tx, aim, 14, '#FF3939')
    for (let j = -1; j <= 1; j++) {
      const x = tx + j * (46 + hit * 13), ty = y + (j ? -9 : 6)
      g.save()
      g.translate(x, ty)
      g.rotate(Math.PI / 4)
      g.fillStyle = RED
      g.fillRect(-8, -8, 16, 16)
      g.fillStyle = '#390D10'
      g.fillRect(-4, -4, 8, 8)
      g.restore()
      if (!targeted) continue
      const t = age - 7 * (j + 1)
      if (t < 0) continue
      if (t < 23) {
        const u = t / 23, px = sx + (x - sx) * u
        const py = y + (ty - y) * u - 82 * Math.sin(Math.PI * u)
        G.line(g, px - 22, py + Math.cos(Math.PI * u) * 15, px, py, '#FFC762', 3)
        G.glow(g, px, py, 14, '#FFF7A8')
      } else {
        const u = Math.min(1, (t - 23) / 54)
        g.globalAlpha = 1 - u
        G.glow(g, x, ty, 49 + hit * 14, '#FF9424')
        G.ring(g, x, ty, 7 + u * 48 + Math.abs(hit) * 14, '#FFDA83', 3)
        G.ring(g, x, ty, 3 + u * 37, WHITE, 1.5)
        g.globalAlpha = 1
      }
    }
  }
  G.line(g, 0, 352, 640, 352, '#4E726B')
}

export function createApp(scene, api) {
  const host = document.getElementById(scene.id)
  const shell = host.closest('.stage-shell')
  const modes = Array.from(shell.querySelectorAll('[data-mode]'))
  const action = shell.querySelector('[data-trigger]')
  const pause = shell.querySelector('[data-pause]')
  const launch = shell.querySelector('#stage-launch-btn')
  const status = shell.querySelector('[role="status"]')
  const sim = engine(), drawFire = furnace(), background = overpass()
  const RUN = 0, PAUSE = 1, STILL = 2
  let playback = api.reducedMotion ? STILL : RUN
  let mode = FIRE, pointer = null, hovered = -1, selected = -1, start = -Infinity
  let accumulator = 0, target = 320, flash = -Infinity

  // Cels owns visibility, frame scheduling and all springs. Only advance the
  // deterministic simulation in fixed 60 Hz steps, including on 120 Hz panels.
  api.setPlaying(false)
  api.snap(SPLIT, target)
  function advance() {
    sim.step()
    const age = sim.tick - start
    if (mode === RADAR && (age === 23 || age === 30 || age === 37)) {
      api.set(IMPACT + selected, 0, POP)
      api.kick(IMPACT + selected, 31)
    }
  }

  function splitAt(x, velocity = 0) {
    target = clamp(Math.round(x), 32, 608)
    if (playback !== RUN) api.snap(SPLIT, target)
    else {
      api.set(SPLIT, target, SNAP)
      if (velocity) api.kick(SPLIT, clamp(velocity, -1800, 1800))
    }
    api.wake()
  }

  function strike(lane) {
    selected = lane
    start = sim.tick - (playback === RUN ? 0 : 39)
    status.textContent = 'Lane ' + (lane + 1) + ' targeted with three HE shells.'
    api.emit('radar-salvo', 'HE salvo', lane + 1)
    api.wake()
  }

  function trigger() {
    if (mode === WIPE) return splitAt(target >= 320 ? 128 : 512)
    if (mode === RADAR) return strike((selected + 1) % 4)
    const spawned = sim.salvo()
    flash = sim.tick
    if (playback === RUN) {
      api.set(RECOIL, 0, SETTLE)
      api.kick(RECOIL, 310)
    } else {
      for (let i = 0; i < 14; i++) advance()
    }
    const count = playback === RUN ? spawned : sim.count
    status.textContent = 'Salvo fired. ' + count + ' particles in the solver.'
    api.emit('fire-salvo', 'Trigger Salvo', count)
    api.wake()
  }

  function controls() {
    modes.forEach((button, i) => button.setAttribute('aria-pressed', String(i === mode)))
    action.textContent = ['Trigger Salvo', 'Flip Wipe', 'Fire Next Lane'][mode]
    pause.textContent = ['Pause', 'Resume', 'Step'][playback]
    launch.href = modes[mode].dataset.studio
    api.setCursor(['pointer', 'ew-resize', 'crosshair'][mode])
    // The player positions these native focusable buttons over the canvas.
    // The action row already covers the fire gesture, so don't duplicate it.
    if (mode === WIPE) {
      api.syncControls([{
        id: 'wipe', x: 320, y: 200, w: 606, h: 284,
        label: 'Shader split. Arrow keys move the divider. Enter flips sides.',
        onStep: dir => {
          splitAt(target + dir * 32)
          status.textContent = Math.round(target / 6.4) + '% raw geometry.'
        },
        onActivate: trigger
      }])
    } else if (mode === RADAR) {
      api.syncControls(Array.from({ length: 4 }, (_, i) => ({
        id: 'lane-' + i, x: 320, y: center(i), w: 612, h: 67,
        label: 'Fire HE salvo at lane ' + (i + 1), onActivate: () => strike(i)
      })))
    } else api.syncControls([])
    api.wake()
  }

  function freeze() {
    api.snap(SPLIT, target)
    api.snap(RECOIL, 0)
    for (let i = 0; i < 4; i++) api.snap(IMPACT + i, 0)
  }

  modes.forEach((button, i) => {
    button.onclick = () => {
      if (i === mode) return
      pointer = null
      hovered = selected = -1
      start = -Infinity
      mode = i
      freeze()
      controls()
      status.textContent = button.dataset.description
      api.emit('mode', button.textContent, mode)
    }
  })
  action.onclick = trigger
  pause.onclick = () => {
    if (playback === STILL) advance()
    else playback = playback === RUN ? PAUSE : RUN
    if (playback !== RUN) freeze()
    controls()
  }
  controls()
  shell.dataset.ready = 'true'

  return {
    step(ms) {
      if (playback !== RUN) return false
      accumulator += ms * 60
      while (accumulator >= 1000) {
        accumulator -= 1000
        advance()
      }
      return true
    },
    draw(g) {
      if (mode === RADAR) return radar(g, api, sim.tick, hovered, sim.tick - start, selected)
      if (mode === WIPE) return shader(g, sim, clamp(api.ch(SPLIT), 30, 610), background)
      g.drawImage(background, 0, 0, 640, 400)
      drawFire(g, sim)
      tank(g, sim.graded, api.ch(RECOIL), false)
      sparks(g, sim)
      if (sim.tick - flash < 16) {
        g.globalAlpha = 1 - (sim.tick - flash) / 16
        G.glow(g, 500, 200, 95, '#FFDD75')
        G.glow(g, 500, 200, 44, '#FFFFFF')
        g.globalAlpha = 1
      }
      telemetry(g, sim)
    },
    onDown(x, y, ev) {
      if (ev.button !== 0 || pointer !== null) return false
      pointer = ev.pointerId
      if (mode === WIPE) splitAt(x)
      return true
    },
    onMove(x, y, vx, vy, ev) {
      if (mode === WIPE && ev.pointerId === pointer) splitAt(x)
      if (mode === RADAR) hovered = laneAt(y)
    },
    onUp(x, y, vx, vy, ev) {
      if (ev.pointerId !== pointer) return
      pointer = null
      if (mode === WIPE) splitAt(x, vx * .65)
      else if (x >= 0 && x < 640 && y >= 0 && y < 400) {
        if (mode === FIRE) trigger()
        else if (laneAt(y) !== -1) strike(laneAt(y))
      }
    },
    onCancel() {
      pointer = null
      hovered = -1
    }
  }
}
