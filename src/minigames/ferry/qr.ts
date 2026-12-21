/** Compact QR encoder for short ferry join URLs. Byte mode, versions 2 to 6, ECC M. */

const EXP = new Uint8Array(512)
const LOG = new Uint8Array(256)
;(() => {
  let x = 1
  for (let i = 0; i < 255; i++) {
    EXP[i] = x
    LOG[x] = i
    x <<= 1
    if (x & 0x100) x ^= 0x11d
  }
  for (let i = 255; i < 512; i++) EXP[i] = EXP[i - 255]
})()

function gfMul(a: number, b: number): number {
  if (!a || !b) return 0
  return EXP[LOG[a] + LOG[b]]
}

function rsGenerator(degree: number): number[] {
  let poly = [1]
  for (let i = 0; i < degree; i++) {
    const next = new Array(poly.length + 1).fill(0)
    for (let j = 0; j < poly.length; j++) {
      next[j] ^= poly[j]
      next[j + 1] ^= gfMul(poly[j], EXP[i])
    }
    poly = next
  }
  return poly
}

function rsEncode(data: number[], degree: number): number[] {
  const gen = rsGenerator(degree)
  const ecc = new Array(degree).fill(0)
  for (const value of data) {
    const factor = value ^ ecc[0]
    ecc.shift()
    ecc.push(0)
    if (!factor) continue
    for (let i = 0; i < degree; i++) ecc[i] ^= gfMul(gen[i + 1], factor)
  }
  return ecc
}

const VERSION_INFO: Record<number, { size: number; dataCw: number; eccCw: number; blocks: number }> = {
  2: { size: 25, dataCw: 28, eccCw: 16, blocks: 1 },
  3: { size: 29, dataCw: 44, eccCw: 26, blocks: 1 },
  4: { size: 33, dataCw: 64, eccCw: 18, blocks: 2 },
  5: { size: 37, dataCw: 86, eccCw: 24, blocks: 2 },
  6: { size: 41, dataCw: 108, eccCw: 16, blocks: 4 },
}

function pickVersion(byteLen: number): number {
  if (byteLen + 2 <= 28) return 2
  if (byteLen + 2 <= 44) return 3
  if (byteLen + 2 <= 64) return 4
  if (byteLen + 2 <= 86) return 5
  return 6
}

function bitsToBytes(bits: number[]): number[] {
  const out: number[] = []
  for (let i = 0; i < bits.length; i += 8) {
    let value = 0
    for (let b = 0; b < 8; b++) value = (value << 1) | (bits[i + b] ?? 0)
    out.push(value)
  }
  return out
}

function encodeData(text: string, version: number): number[] {
  const info = VERSION_INFO[version]
  const bytes = Array.from(new TextEncoder().encode(text))
  const bits: number[] = [0, 1, 0, 0]
  const lenBits = version >= 10 ? 16 : 8
  for (let i = lenBits - 1; i >= 0; i--) bits.push((bytes.length >> i) & 1)
  for (const value of bytes) {
    for (let i = 7; i >= 0; i--) bits.push((value >> i) & 1)
  }
  const capacity = info.dataCw * 8
  const term = Math.min(4, capacity - bits.length)
  for (let i = 0; i < term; i++) bits.push(0)
  while (bits.length % 8) bits.push(0)
  const data = bitsToBytes(bits)
  const pads = [0xec, 0x11]
  let p = 0
  while (data.length < info.dataCw) data.push(pads[p++ % 2])
  return data
}

function interleave(data: number[], version: number): number[] {
  const info = VERSION_INFO[version]
  const blockData = Math.floor(info.dataCw / info.blocks)
  const shortBlocks = info.blocks - (info.dataCw % info.blocks)
  const blocks: number[][] = []
  const eccs: number[][] = []
  let offset = 0
  for (let i = 0; i < info.blocks; i++) {
    const size = blockData + (i < shortBlocks ? 0 : 1)
    const slice = data.slice(offset, offset + size)
    offset += size
    blocks.push(slice)
    eccs.push(rsEncode(slice, info.eccCw))
  }
  const out: number[] = []
  const maxData = Math.max(...blocks.map((b) => b.length))
  for (let i = 0; i < maxData; i++) {
    for (const block of blocks) if (i < block.length) out.push(block[i])
  }
  for (let i = 0; i < info.eccCw; i++) {
    for (const ecc of eccs) out.push(ecc[i])
  }
  return out
}

function alignmentPositions(version: number): number[] {
  if (version === 1) return []
  const size = VERSION_INFO[version].size
  return [6, size - 7]
}

function makeMatrix(version: number): { modules: (boolean | null)[][]; reserved: boolean[][] } {
  const size = VERSION_INFO[version].size
  const modules: (boolean | null)[][] = Array.from({ length: size }, () => Array<boolean | null>(size).fill(null))
  const reserved: boolean[][] = Array.from({ length: size }, () => Array<boolean>(size).fill(false))

  const placeFinder = (row: number, col: number) => {
    for (let r = -1; r <= 7; r++) {
      for (let c = -1; c <= 7; c++) {
        const rr = row + r
        const cc = col + c
        if (rr < 0 || cc < 0 || rr >= size || cc >= size) continue
        const on = r >= 0 && r <= 6 && c >= 0 && c <= 6 && (r === 0 || r === 6 || c === 0 || c === 6 || (r >= 2 && r <= 4 && c >= 2 && c <= 4))
        modules[rr][cc] = on
        reserved[rr][cc] = true
      }
    }
  }
  placeFinder(0, 0)
  placeFinder(0, size - 7)
  placeFinder(size - 7, 0)

  for (let i = 8; i < size - 8; i++) {
    modules[6][i] = i % 2 === 0
    modules[i][6] = i % 2 === 0
    reserved[6][i] = true
    reserved[i][6] = true
  }

  for (const row of alignmentPositions(version)) {
    for (const col of alignmentPositions(version)) {
      if (reserved[row][col]) continue
      for (let r = -2; r <= 2; r++) {
        for (let c = -2; c <= 2; c++) {
          modules[row + r][col + c] = Math.max(Math.abs(r), Math.abs(c)) !== 1
          reserved[row + r][col + c] = true
        }
      }
    }
  }

  modules[size - 8][8] = true
  reserved[size - 8][8] = true

  for (let i = 0; i < 9; i++) {
    reserved[8][i] = true
    reserved[i][8] = true
  }
  for (let i = 0; i < 8; i++) {
    reserved[8][size - 1 - i] = true
    reserved[size - 1 - i][8] = true
  }
  reserved[8][8] = true
  return { modules, reserved }
}

function maskBit(mask: number, row: number, col: number): boolean {
  switch (mask) {
    case 0: return (row + col) % 2 === 0
    case 1: return row % 2 === 0
    case 2: return col % 3 === 0
    case 3: return (row + col) % 3 === 0
    case 4: return (Math.floor(row / 2) + Math.floor(col / 3)) % 2 === 0
    case 5: return ((row * col) % 2) + ((row * col) % 3) === 0
    case 6: return (((row * col) % 2) + ((row * col) % 3)) % 2 === 0
    default: return (((row + col) % 2) + ((row * col) % 3)) % 2 === 0
  }
}

function placeData(modules: (boolean | null)[][], reserved: boolean[][], bits: number[]): void {
  const size = modules.length
  let bit = 0
  let upward = true
  for (let col = size - 1; col > 0; col -= 2) {
    if (col === 6) col--
    for (let i = 0; i < size; i++) {
      const row = upward ? size - 1 - i : i
      for (const c of [col, col - 1]) {
        if (reserved[row][c]) continue
        modules[row][c] = Boolean(bits[bit++] ?? 0)
      }
    }
    upward = !upward
  }
}

function formatBits(mask: number): number[] {
  let data = (0b00 << 3) | mask
  let bits = data << 10
  const gen = 0b10100110111
  for (let i = 14; i >= 10; i--) {
    if ((bits >> i) & 1) bits ^= gen << (i - 10)
  }
  const full = ((data << 10) | bits) ^ 0b101010000010010
  const out: number[] = []
  for (let i = 14; i >= 0; i--) out.push((full >> i) & 1)
  return out
}

function placeFormat(modules: (boolean | null)[][], mask: number): void {
  const size = modules.length
  const bits = formatBits(mask)
  const coordsA: Array<[number, number]> = [
    [8, 0], [8, 1], [8, 2], [8, 3], [8, 4], [8, 5], [8, 7], [8, 8],
    [7, 8], [5, 8], [4, 8], [3, 8], [2, 8], [1, 8], [0, 8],
  ]
  const coordsB: Array<[number, number]> = [
    [size - 1, 8], [size - 2, 8], [size - 3, 8], [size - 4, 8], [size - 5, 8], [size - 6, 8], [size - 7, 8],
    [8, size - 8], [8, size - 7], [8, size - 6], [8, size - 5], [8, size - 4], [8, size - 3], [8, size - 2], [8, size - 1],
  ]
  for (let i = 0; i < 15; i++) {
    modules[coordsA[i][0]][coordsA[i][1]] = bits[i] === 1
    modules[coordsB[i][0]][coordsB[i][1]] = bits[i] === 1
  }
}

function penalty(modules: boolean[][]): number {
  const size = modules.length
  let score = 0
  for (let r = 0; r < size; r++) {
    let run = 1
    for (let c = 1; c < size; c++) {
      if (modules[r][c] === modules[r][c - 1]) run++
      else {
        if (run >= 5) score += run - 2
        run = 1
      }
    }
    if (run >= 5) score += run - 2
  }
  for (let c = 0; c < size; c++) {
    let run = 1
    for (let r = 1; r < size; r++) {
      if (modules[r][c] === modules[r - 1][c]) run++
      else {
        if (run >= 5) score += run - 2
        run = 1
      }
    }
    if (run >= 5) score += run - 2
  }
  return score
}

export function qrModules(text: string): boolean[][] {
  const version = pickVersion(new TextEncoder().encode(text).length)
  const data = encodeData(text, version)
  const codewords = interleave(data, version)
  const bits: number[] = []
  for (const word of codewords) {
    for (let i = 7; i >= 0; i--) bits.push((word >> i) & 1)
  }
  let best: boolean[][] | null = null
  let bestScore = Infinity
  for (let mask = 0; mask < 8; mask++) {
    const { modules, reserved } = makeMatrix(version)
    placeData(modules, reserved, bits)
    const filled = modules.map((row, r) =>
      row.map((value, c) => {
        const bit = value === true
        if (reserved[r][c]) return bit
        return maskBit(mask, r, c) ? !bit : bit
      }),
    )
    placeFormat(filled, mask)
    const score = penalty(filled)
    if (score < bestScore) {
      bestScore = score
      best = filled
    }
  }
  return best ?? []
}

export function drawQr(canvas: HTMLCanvasElement, text: string, sizePx = 196): void {
  const modules = qrModules(text)
  const n = modules.length
  const quiet = 2
  const dim = n + quiet * 2
  canvas.width = sizePx
  canvas.height = sizePx
  const ctx = canvas.getContext("2d")
  if (!ctx) return
  ctx.fillStyle = "#ffffff"
  ctx.fillRect(0, 0, sizePx, sizePx)
  const cell = sizePx / dim
  ctx.fillStyle = "#111111"
  for (let r = 0; r < n; r++) {
    for (let c = 0; c < n; c++) {
      if (modules[r][c]) ctx.fillRect((c + quiet) * cell, (r + quiet) * cell, cell + 0.4, cell + 0.4)
    }
  }
}
