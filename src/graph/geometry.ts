import type { Result, Row, View } from './engine'
export type Point = { x: number; y: number }
export type Pick = Point & { label: string; index: number }
export const clamp = (n: number, min: number, max: number) => Math.max(min, Math.min(max, n))
export const distance = (a: Point, b: Point) => Math.hypot(a.x - b.x, a.y - b.y)
export function plane(view: View, w: number, h: number) {
  const scale = w / view.span
  const scaleY = view.spanY ? h / view.spanY : scale
  const x = (v: number) => w / 2 + (v - view.x) * scale
  const y = (v: number) => h / 2 - (v - view.y) * scaleY
  const X = (px: number) => view.x + (px - w / 2) / scale
  const Y = (py: number) => view.y - (py - h / 2) / scaleY
  return { x, y, X, Y, w, h, scale, scaleY }
}
type Plane = ReturnType<typeof plane>
export function spacing(scale: number) {
  const unit = Math.pow(10, Math.floor(Math.log10(79 / scale)))
  return [1, 2, 5, 10].find((n) => n * unit * scale >= 79)! * unit
}
export function ticks(start: number, end: number, step: number) {
  const first = Math.ceil(start / step)
  return Array.from(
    { length: clamp(Math.floor(end / step) - first + 1, 0, 500) },
    (_, i) => +((first + i) * step).toPrecision(11),
  )
}
export type Shape = { line: string; fill: string; points: Point[] }
const round = (n: number) => Math.round(n * 100) / 100
const empty = (): Shape => ({ line: '', fill: '', points: [] })
function contour(g: Plane, r: Result, compact: boolean) {
  const out = empty(),
    d = compact ? 8 : 4
  const positive = r.relation?.startsWith('>')
  const shade = !!r.relation && r.relation !== '='
  const { w, h, X, Y } = g
  const value = (i: number, j: number) => {
    const x = X(i),
      y = Y(j)
    if (r.mask && !r.mask(x, y, 0)) return NaN
    return (positive ? 1 : -1) * r.evaluate!(x, y, 0)
  }
  const last = new Float64Array(Math.ceil(w / d) + 1)
  for (let i = 0; i < last.length; i++) last[i] = value(i * d, 0)
  for (let j = 0; j < h; j += d) {
    let a = last[0],
      e = (last[0] = value(0, j + d))
    let band = -1
    for (let i = 0, k = 1; i < w; i += d, k++) {
      const b = last[k],
        c = (last[k] = value(i + d, j + d))
      const valid = Number.isFinite(a + b + c + e)
      const all = valid && a >= 0 && b >= 0 && c >= 0 && e >= 0
      if (all && shade) {
        if (band < 0) band = i
      } else if (band >= 0) {
        out.fill += 'M' + band + ' ' + j + 'H' + i + 'v' + d + 'H' + band + 'Z'
        band = -1
      }
      if (valid && !all && (a >= 0 || b >= 0 || c >= 0 || e >= 0)) {
        const sign = [a, b, c, e]
        const xs = [i, i + d, i + d, i],
          ys = [j, j, j + d, j + d]
        const intersections: Point[] = []
        let polygon = ''
        for (let l = 0; l < 4; l++) {
          const m = (l + 1) % 4
          if (sign[l] >= 0 && shade) polygon += xs[l] + ' ' + ys[l] + ' '
          if (sign[l] >= 0 === sign[m] >= 0) continue
          const t = sign[l] / (sign[l] - sign[m])
          const x = round(xs[l] + t * (xs[m] - xs[l])),
            y = round(ys[l] + t * (ys[m] - ys[l]))
          intersections.push({ x, y })
          if (shade) polygon += x + ' ' + y + ' '
        }
        if (polygon) out.fill += 'M' + polygon + 'Z'
        if (intersections.length === 4 && value(i + d / 2, j + d / 2) >= 0 !== a >= 0)
          intersections.push(intersections.shift()!)
        for (let n = 0; n < intersections.length; n += 2) {
          const p = intersections[n],
            q = intersections[n + 1]
          out.line += 'M' + p.x + ' ' + p.y + 'L' + q.x + ' ' + q.y
          out.points.push(p, q)
        }
      }
      a = b
      e = c
    }
    if (band >= 0) out.fill += 'M' + band + ' ' + j + 'H' + w + 'v' + d + 'H' + band + 'Z'
  }
  return out
}
export function shape(g: Plane, r: Result, row: Row, compact = false, degrees = false): Shape {
  const out = empty()
  const fn = r.evaluate
  if (!fn || row.hidden || r.kind === 'surface') return out
  if (r.kind === 'implicit') return contour(g, r, compact)
  if (r.discrete && r.kind === 'curve') {
    const start = Math.floor(g.X(0)),
      end = Math.ceil(g.X(g.w))
    const step = Math.max(1, Math.floor(0.6 / g.scale))
    for (let i = 0; i < Math.min(8000, (end - start) / step + 1); i++) {
      const n = start + i * step
      const v = fn(n, 0, 0),
        x = round(g.x(n)),
        y = round(g.y(v))
      if (!Number.isFinite(y) || (r.mask && !r.mask(n, v, 0))) continue
      if (r.discrete === 'pdf') {
        if (v === 0) continue
        out.line += 'M' + x + ' ' + round(g.y(0)) + 'V' + y
      } else out.line += 'M' + x + ' ' + y + 'h' + round(g.scale * step)
      out.points.push({ x, y })
    }
    return out
  }
  if (r.kind === 'point') {
    const x = g.x(fn(0, 0, 0)),
      y = g.y(r.other!(0, 0, 0))
    if (Number.isFinite(x + y)) out.points = [{ x, y }]
    return out
  }
  const vert = r.kind === 'vertical'
  const param = r.kind === 'parametric' || r.kind === 'polar'
  const smaller = r.relation?.startsWith('<')
  const border = vert ? (smaller ? -5 : g.w + 5) : smaller ? g.h + 5 : -5
  const shade = !!r.relation && r.relation !== '='
  const limit = vert ? g.h : g.w
  const offscreen = Math.max(g.h, g.w) * 3
  const start = r.slider ? 0 : (row.lo ?? 0),
    end = r.slider ? (degrees ? 360 : 2 * Math.PI) : (row.hi ?? (degrees ? 360 : 2 * Math.PI))
  const count = param ? 1200 : Math.ceil(limit * (compact ? 1 : 1.75))
  let segment = '',
    first = 0,
    last = 0,
    previous = 0
  const finish = () => {
    if (!segment) return
    out.line += segment
    if (shade) out.fill += segment + (vert ? 'H' + border + 'V' : 'V' + border + 'H') + first + 'Z'
    segment = ''
  }
  for (let i = 0; i <= count; i++) {
    const t = start + ((end - start) * i) / count
    const px = (i * limit) / count
    let x, y
    if (r.kind === 'parametric') {
      x = fn(0, 0, t)
      y = r.other!(0, 0, t)
    } else if (r.kind === 'polar') {
      const rad = degrees ? (t * Math.PI) / 180 : t
      const radius = fn(0, 0, t)
      x = radius * Math.cos(rad)
      y = radius * Math.sin(rad)
    } else if (vert) {
      y = g.Y(px)
      x = fn(0, y, 0)
    } else {
      x = g.X(px)
      y = fn(x, 0, 0)
    }
    const a = round(g.x(x)),
      b = round(g.y(y)),
      v = vert ? a : b
    if (
      !Number.isFinite(a + b) ||
      Math.abs(a) > offscreen ||
      Math.abs(b) > offscreen ||
      (r.mask && !r.mask(x, y, t))
    ) {
      finish()
      continue
    }
    if (segment && Math.abs(v - previous) > offscreen / 3) finish()
    if (!segment) first = round(px)
    segment += (segment ? 'L' : 'M') + a + ' ' + b
    previous = v
    if (i === count || px - last >= 2 || param) {
      out.points.push({ x: a, y: b })
      last = px
    }
  }
  finish()
  return out
}
export function landmarks(g: Plane, results: Result[], rows: Row[]) {
  const picks: Pick[] = []
  const visible = results
    .map((r, i) => ({ r, i }))
    .filter(({ r, i }) => r.kind === 'curve' && !r.discrete && !rows[i].hidden)
    .slice(0, 6)
  function find(index: number, fn: (x: number) => number, label: string, other?: Result) {
    const r = results[index]
    const add = (x: number) => {
      const y = r.evaluate!(x, 0, 0)
      const px = g.x(x),
        py = g.y(y)
      if (!Number.isFinite(px + py) || py < 0 || py > g.h || Math.abs(fn(x)) > 1e-6 || picks.length > 80)
        return
      if ((r.mask && !r.mask(x, y, 0)) || (other?.mask && !other.mask(x, y, 0))) return
      if (!picks.some((p) => distance(p, { x: px, y: py }) < 9)) picks.push({ x: px, y: py, index, label })
    }
    let a = g.X(0),
      fa = fn(a)
    for (let i = 1; i <= 180; i++) {
      let b = g.X((g.w * i) / 180)
      const fb = fn(b)
      if (Number.isFinite(fa + fb) && ((fa === 0 && fb !== 0) || Math.sign(fa) !== Math.sign(fb))) {
        if (fa === 0) add(a)
        else {
          for (let k = 0; k < 37; k++) {
            const m = (a + b) / 2
            if (Math.sign(fn(m)) === Math.sign(fa)) a = m
            else b = m
          }
          add(b)
        }
      }
      a = g.X((g.w * i) / 180)
      fa = fb
    }
  }
  for (const [k, { i, r }] of visible.entries()) {
    if (r.estimate) continue
    for (const { r: s } of visible.slice(k + 1)) {
      if (!s.estimate) find(i, (x) => r.evaluate!(x, 0, 0) - s.evaluate!(x, 0, 0), 'Intersection', s)
    }
    find(i, (x) => r.evaluate!(x, 0, 0), 'Root')
    const h = 0.002 / g.scale
    find(i, (x) => (r.evaluate!(x + h, 0, 0) - r.evaluate!(x - h, 0, 0)) / (2 * h), 'Stationary point')
  }
  return picks
}
