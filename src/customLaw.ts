import { defineLaw, type Law } from './laws'

type Formula = (x: number) => number
type Range = [number, number]
type Moments = [number, number, number, number]
type Coordinates = { x: Formula; t: Formula; jacobian: Formula }
export type CustomKind = 'density' | 'pmf' | 'cdf' | 'quantile'
export type CustomResult = {
  law: Law
  description: string
  numerical: boolean
  points?: number[]
  normalizer?: number
}

const { abs, min, max, sqrt, PI } = Math
const countLimit = 50_000
const subdivisions = 2048
const clamp = (p: number) => min(1, max(0, p))
const fmt = (x: number) => String(+x.toPrecision(8))
function fail(message: string): never {
  throw new RangeError(message)
}
function assert(ok: boolean, message: string) {
  if (!ok) fail(message)
}
function evaluate(fn: Formula, x: number) {
  try {
    return fn(x)
  } catch {
    return fail('The formula could not be evaluated at ' + fmt(x) + '.')
  }
}

// Neumaier summation keeps small masses and signed moment contributions.
function sum(n: number, term: (i: number) => number) {
  let total = 0,
    correction = 0
  for (let i = 0; i < n; i++) {
    const x = term(i),
      next = total + x
    correction += abs(total) >= abs(x) ? total - next + x : x - next + total
    total = next
  }
  return total + correction
}

// First index that satisfies a monotone predicate.
function lowerBound(n: number, match: (i: number) => boolean) {
  let lo = 0,
    hi = n
  while (lo < hi) {
    const mid = (lo + hi) >>> 1
    if (match(mid)) hi = mid
    else lo = mid + 1
  }
  return lo
}

// Prefix and suffix are accumulated independently so rare right-tail masses
// remain available when the cumulative probability rounds to exactly one.
function tails(mass: number[]) {
  const n = mass.length
  const forward = (reverse: boolean) => {
    const table = new Float64Array(n + 1)
    let s = 0,
      c = 0
    for (let i = 0; i < n; i++) {
      const term = mass[reverse ? n - 1 - i : i] - c
      const next = s + term
      c = next - s - term
      s = next
      table[reverse ? n - i - 1 : i + 1] = s
    }
    return table
  }
  const left = forward(false),
    right = forward(true),
    total = left[n]
  assert(total > 0 && Number.isFinite(total), 'Total weight must be positive and finite.')
  // Compare in CDF units, not via (1-p)*total, so e.g. Q(.8) selects
  // the first point of weights [4,1] exactly at the jump.
  const index = (p: number) =>
    min(
      n - 1,
      lowerBound(n, (i) => left[i + 1] / total >= p),
    )
  return { left, right, total, index }
}

function moments(xs: number[], weights: number[], total: number, maxOrder = 4): Moments {
  const n = xs.length
  const mean = maxOrder >= 1 ? sum(n, (i) => (weights[i] / total) * xs[i]) : NaN
  const variance = maxOrder >= 2 ? sum(n, (i) => (weights[i] / total) * (xs[i] - mean) ** 2) : NaN
  const sd = sqrt(variance)
  const central = (k: number) =>
    maxOrder >= k && sd > 0 ? sum(n, (i) => (weights[i] / total) * ((xs[i] - mean) / sd) ** k) : NaN
  return [mean, variance, central(3), central(4) - 3]
}

export function makeDiscrete(points: number[], weights: number[]): CustomResult {
  assert(points.length === weights.length, 'Give every support point one weight.')
  assert(points.length >= 1 && points.length <= countLimit, 'Use 1 to 50,000 support points.')
  const grouped = new Map<number, number>()
  for (let i = 0; i < points.length; i++) {
    const x = points[i],
      w = weights[i]
    assert(Number.isFinite(x), 'Support points must be finite.')
    assert(Number.isFinite(w) && w >= 0, 'Weights must be finite and nonnegative. Check x = ' + fmt(x) + '.')
    if (w > 0) grouped.set(x, (grouped.get(x) ?? 0) + w)
  }
  const values = [...grouped.keys()].sort((a, b) => a - b)
  const n = values.length,
    mass = values.map((x) => grouped.get(x)!)
  const { left, right, total, index } = tails(mass)
  const a = values[0],
    b = values[n - 1]
  const pad = a === b ? max(0.5, abs(a) * 0.05) : min((b - a) * 0.15, (b - a) / (2 * (n - 1)))
  const domain: Range = [a - pad, b + pad]
  assert(
    Number.isFinite(domain[1] - domain[0]) && domain[1] > domain[0],
    'Rescale the support to fit the numerical range.',
  )
  const [mean, variance, skewness, kurtosis] = moments(values, mass, total)
  const quantile = (p: number) => (!(p >= 0 && p <= 1) ? NaN : p === 0 ? a : p === 1 ? b : values[index(p)])
  const after = (x: number) => lowerBound(n, (i) => values[i] > x)
  const law: Law = {
    domain,
    mean,
    variance,
    skewness,
    kurtosis,
    quantile,
    pdf: (x) => (Number.isNaN(x) ? NaN : (grouped.get(x) ?? 0) / total),
    cdf: (x) => (Number.isNaN(x) ? NaN : clamp(left[after(x)] / total)),
    sf: (x) => (Number.isNaN(x) ? NaN : clamp(right[after(x)] / total)),
    sample: (rng) => quantile(rng()),
  }
  return {
    law,
    points: values,
    numerical: false,
    normalizer: total,
    description:
      'Discrete · ' +
      n +
      ' distinct ' +
      (n === 1 ? 'point' : 'points') +
      ' · weights normalized by ' +
      fmt(total) +
      '.',
  }
}

// Compactify onto t ∈ [0,1]. Quadratic contact with finite endpoints removes
// inverse-square-root singularities without evaluating an infinite density.
function coordinates(a: number, b: number): Coordinates {
  if (a === -Infinity && b === Infinity)
    return {
      x: (t) =>
        t < 0.25 ? -1 / Math.tan(PI * t) : t > 0.75 ? 1 / Math.tan(PI * (1 - t)) : Math.tan(PI * (t - 0.5)),
      t: (x) => Math.atan2(1, -x) / PI,
      jacobian: (t) => PI / Math.sin(PI * min(t, 1 - t)) ** 2,
    }
  if (b === Infinity)
    return {
      x: (t) => a + (t / (1 - t)) ** 2,
      t: (x) => {
        const r = sqrt(x - a)
        return r < 1 ? r / (1 + r) : 1 - 1 / (1 + r)
      },
      jacobian: (t) => (2 * t) / (1 - t) ** 3,
    }
  if (a === -Infinity)
    return {
      x: (t) => b - ((1 - t) / t) ** 2,
      t: (x) => 1 / (1 + sqrt(b - x)),
      jacobian: (t) => (2 * (1 - t)) / t ** 3,
    }
  const w = b - a
  assert(Number.isFinite(w), 'Rescale these support bounds.')
  return {
    x: (t) => (t <= 0.5 ? a + w * (2 * t * t) : b - w * (2 * (1 - t) ** 2)),
    t: (x) => (x <= a + w / 2 ? sqrt((x - a) / w / 2) : 1 - sqrt((b - x) / w / 2)),
    jacobian: (t) => 4 * w * min(t, 1 - t),
  }
}

// A panel has a monotone conditional CDF. B and C describe the centered
// quadratic density 1 + B z + C(z²−1/3), z = 2r−1, 0 ≤ r ≤ 1.
type Panel = {
  lo: number
  hi: number
  mass: number
  B: number
  C: number
  edge?: 'left' | 'right'
  power?: number
}

function partial(panel: Panel, r: number, reverse = false): number {
  if (r <= 0) return 0
  if (r >= 1) return 1
  if (panel.edge) {
    const power = panel.power!
    return (panel.edge === 'left') !== reverse ? r ** power : -Math.expm1(power * Math.log1p(-r))
  }
  const { B, C } = panel
  return clamp(r * (1 + (r - 1) * ((reverse ? -B : B) + ((4 * r - 2) * C) / 3)))
}

function inversePartial(panel: Panel, p: number, reverse: boolean) {
  if (p <= 0) return 0
  if (p >= 1) return 1
  if (panel.edge) {
    const power = panel.power!
    return (panel.edge === 'left') !== reverse ? p ** (1 / power) : -Math.expm1(Math.log1p(-p) / power)
  }
  let lo = 0,
    hi = 1,
    r = p
  for (let j = 0; j < 35; j++) {
    const error = partial(panel, r, reverse) - p
    if (abs(error) < 2e-15) break
    if (error < 0) lo = r
    else hi = r
    const z = 2 * r - 1
    const d = 1 + (reverse ? -panel.B : panel.B) * z + panel.C * (z * z - 1 / 3)
    const next = r - error / d
    r = next > lo && next < hi ? next : (lo + hi) / 2
  }
  return r
}

function interpolation(panels: Panel[], map: Coordinates) {
  const n = panels.length
  const { left, right, total, index } = tails(panels.map((c) => c.mass))
  const probability = (x: number, reverse: boolean) => {
    const t = clamp(map.t(x))
    const i = lowerBound(n, (k) => panels[k].hi >= t)
    if (i === n) return reverse ? 0 : 1
    const panel = panels[i]
    const fraction = (reverse ? panel.hi - t : t - panel.lo) / (panel.hi - panel.lo)
    return ((reverse ? right[i + 1] : left[i]) + panel.mass * partial(panel, fraction, reverse)) / total
  }
  const inverse = (p: number) => {
    const i = index(p),
      panel = panels[i]
    const reverse = p > 0.5
    const local = reverse ? (1 - p) * total - right[i + 1] : p * total - left[i]
    const r = inversePartial(panel, local / panel.mass, reverse)
    return map.x(reverse ? panel.hi - (panel.hi - panel.lo) * r : panel.lo + (panel.hi - panel.lo) * r)
  }
  return {
    total,
    inverse,
    cdf: (x: number) => probability(x, false),
    sf: (x: number) => probability(x, true),
  }
}

const G = sqrt(0.6),
  nodes = [-G, 0, G],
  weights = [5 / 18, 4 / 9, 5 / 18]

// A moment cannot be trusted when the contribution from a more remote
// probability shell fails to decrease. Suppress that and all higher moments.
function finiteOrders(support: Range, tail: (d: number, right: boolean) => [x: number, p: number]) {
  let maxOrder = 4
  for (const right of [false, true]) {
    if (Number.isFinite(support[right ? 1 : 0])) continue
    const [x, p] = tail(2 ** -10, right),
      [y, q] = tail(2 ** -15, right)
    if (q <= 0 || p <= 0 || abs(y) <= abs(x)) continue
    const rate = Math.log(p / q) / Math.log(abs(y / x))
    if (rate < 4.05) maxOrder = min(maxOrder, max(0, Math.floor(rate - 0.05)))
  }
  return maxOrder
}

function panelMoments(panels: Panel[], map: Coordinates, total: number, maxOrder: number): Moments {
  const xs: number[] = [],
    ws: number[] = []
  for (const panel of panels) {
    for (let i = 0; i < 3; i++) {
      const z = nodes[i],
        u = (z + 1) / 2
      const r = panel.edge ? inversePartial(panel, u, false) : u
      const weight = panel.edge ? 1 : 1 + panel.B * z + panel.C * (z * z - 1 / 3)
      if (weight <= 0) continue
      xs.push(map.x(panel.lo + (panel.hi - panel.lo) * r))
      ws.push(panel.mass * weights[i] * weight)
    }
  }
  return moments(xs, ws, total, maxOrder)
}

function negativeSlope(B: number, C: number) {
  const z = C > 0 ? max(-1, min(1, -B / (2 * C))) : B > 0 ? -1 : 1
  return 1 + B * z + C * (z * z - 1 / 3) < -1e-10
}

function densityPanels(fn: Formula, map: Coordinates, support: Range) {
  function density(x: number, allowBoundary = false) {
    const f = evaluate(fn, x)
    if (f < 0 || (!Number.isFinite(f) && !(allowBoundary && f === Infinity))) {
      fail('Use a nonnegative density, finite inside its support. Check x = ' + fmt(x) + '.')
    }
    return f
  }
  for (const x of support) if (Number.isFinite(x)) density(x, true)
  let calls = 0
  function integrand(t: number) {
    if (++calls > 120_000)
      fail('The density is too irregular for this grid. Try a simpler formula or narrower bounds.')
    const x = map.x(t),
      y = density(x) * map.jacobian(t)
    if (!Number.isFinite(y)) fail('Rescale this density to prevent numerical overflow.')
    return y
  }
  const h = 1 / subdivisions
  const pilot = Array.from({ length: subdivisions }, (_, i) => integrand((i + 0.5) * h))
  // Check knots too: a singularity at the center would otherwise lie exactly
  // between the two panels and never be observed directly.
  const knots = Array.from({ length: subdivisions + 1 }, (_, i) =>
    i === 0 || i === subdivisions ? NaN : integrand(i * h),
  )
  const scale = max(
    sum(subdivisions, (i) => pilot[i] * h),
    sum(subdivisions - 1, (i) => knots[i + 1] * h),
  )
  const panels: Panel[] = []
  function append(lo: number, hi: number, depth: number, start: number, end: number, center?: number) {
    const width = hi - lo,
      mid = (lo + hi) / 2
    const edge = lo === 0 ? 'left' : hi === 1 ? 'right' : undefined
    if (edge && depth === 4) {
      // Below this distance finite endpoint subtraction may round to zero.
      // Continue a locally verified integrable power law on the last panel.
      const probe = (d: number) => integrand(edge === 'left' ? d : 1 - d)
      const u = probe(width),
        v = probe(width / 2),
        w = probe(width / 4)
      if (u > 0 && v > 0 && w > 0) {
        const p = 1 + Math.log2(u / v),
          p2 = 1 + Math.log2(v / w)
        if (p2 <= 1e-5 && p <= 1e-5) fail('The density appears nonintegrable at the ' + edge + ' endpoint.')
        if (p > 0 && p < 1.6 && abs(p - p2) < 0.0005) {
          const power = (p + p2) / 2
          panels.push({ lo, hi, B: 0, C: 0, mass: (width * u) / power, edge, power })
          return
        }
      }
    }
    const l = integrand(mid - (width * G) / 2),
      m = center ?? integrand(mid),
      r = integrand(mid + (width * G) / 2)
    const average = (5 / 18) * l + (4 / 9) * m + (5 / 18) * r
    const mass = width * average
    const offset = width / (2 * sqrt(3))
    const alternate = width * (0.5 * integrand(mid - offset) + 0.5 * integrand(mid + offset))
    // Both interior rules can miss a piecewise jump close to a panel edge.
    // Check the interpolated limits against shared knot values as well.
    const linear = (r - l) / (2 * G),
      quad = ((l - m) / 2 + (r - m) / 2) / 0.6
    const missed =
      (Number.isFinite(start) && abs(start - (m - linear + quad)) * width > mass * 1e-5 + scale * 1e-14) ||
      (Number.isFinite(end) && abs(end - (m + linear + quad)) * width > mass * 1e-5 + scale * 1e-14)
    if (mass === 0 && alternate === 0 && !missed) return
    const B = (r - l) / (2 * G * average),
      C = ((l - m) / 2 + (r - m) / 2) / (0.6 * average)
    const oscillating = negativeSlope(B, C)
    const tolerance = scale * 2e-14 + mass * 1e-10
    if ((missed || abs(alternate - mass) > tolerance || (oscillating && mass > tolerance)) && depth < 30) {
      append(lo, mid, depth + 1, start, m)
      append(mid, hi, depth + 1, m, end)
      return
    }
    if (depth === 30 && abs(alternate - mass) > max(1e-8 * scale, 1e-3 * mass)) {
      fail('The integral did not converge. Check for an interior singularity.')
    }
    if (mass > 0) panels.push({ lo, hi, mass, B: oscillating ? 0 : B, C: oscillating ? 0 : C })
  }
  for (let i = 0; i < subdivisions; i++) append(i * h, (i + 1) * h, 0, knots[i], knots[i + 1], pilot[i])
  return { panels, density }
}

function cdfPanels(fn: Formula, map: Coordinates, support: Range) {
  function value(x: number) {
    const p = evaluate(fn, x)
    if (!Number.isFinite(p) || p < -1e-13 || p > 1 + 1e-13)
      fail('CDF values must lie between 0 and 1. Check x = ' + fmt(x) + '.')
    return clamp(p)
  }
  const [a, b] = support
  const left = Number.isFinite(a) ? a : map.x(2 ** -30)
  const right = Number.isFinite(b) ? b : map.x(1 - 2 ** -30)
  if (value(left) > (a === -Infinity ? 1e-7 : 1e-11) || value(right) < 1 - (b === Infinity ? 1e-7 : 1e-11)) {
    fail('The continuous CDF must start at 0 and end at 1 on these bounds.')
  }
  let calls = 0
  const read = (t: number) => {
    if (++calls > 100_000) fail('This CDF is too irregular for the numerical grid.')
    return value(map.x(t))
  }
  const panels: Panel[] = []
  const h = 1 / subdivisions
  function append(lo: number, hi: number, start: number, end: number, depth: number) {
    const width = hi - lo,
      mid = (lo + hi) / 2
    const x = read(lo + width / 3),
      m = read(mid),
      y = read(hi - width / 3)
    const eps = 2e-14
    if (start > x + eps || x > m + eps || m > y + eps || y > end + eps)
      fail('The CDF must be nondecreasing. Check near x = ' + fmt(map.x(mid)) + '.')
    const mass = end - start
    if (!(mass > 0)) return
    const l = (x - start) / mass,
      r = (y - start) / mass
    // Cubic through the endpoints and both trisection points. Its
    // derivative is integrated exactly by the three-point quadrature rule.
    const C = ((27 * l - 27 * r + 9) * 3) / 8,
      B = (9 - 9 * l - 9 * r) / 4
    const panel = { lo, hi, mass, B, C }
    const edge = lo === 0 ? 'left' : hi === 1 ? 'right' : undefined
    if (edge && depth === 4 && mass > 1e-10) {
      const t = edge === 'left' ? (m - start) / mass : (end - m) / mass
      const power = -Math.log2(t)
      if (
        power > 1e-6 &&
        power < 1.5 &&
        abs((edge === 'left' ? l : 1 - r) - Math.pow(1 / 3, power)) < 0.00001
      ) {
        panels.push({ ...panel, B: 0, C: 0, edge, power })
        return
      }
    }
    const bad = negativeSlope(B, C)
    const discrepancy = abs(m - start - partial(panel, 0.5) * mass)
    if ((bad || discrepancy > 1e-13) && mass > 1e-13) {
      if (depth < 28) {
        append(lo, mid, start, m, depth + 1)
        append(mid, hi, m, end, depth + 1)
        return
      }
      if (mass > 1e-7) fail('A jump was detected. Use a PMF or a list of point masses for a discrete law.')
    }
    panels.push(bad ? { lo, hi, mass, B: 0, C: 0 } : panel)
  }
  let start = 0
  for (let i = 0; i < subdivisions; i++) {
    const end = i === subdivisions - 1 ? 1 : read((i + 1) * h)
    append(i * h, (i + 1) * h, start, end, 0)
    start = end
  }
  return { panels, value }
}

// Five-point central differences away from endpoints. At a finite endpoint
// switch to a one-sided stencil and never evaluate outside the stated domain.
function derivative(fn: Formula, x: number, [a, b]: Range) {
  const scale = Number.isFinite(b - a) ? b - a : max(1, abs(x))
  const h = max(Number.EPSILON * max(1, abs(x)) * 4, min(scale * 1e-4, min(x - a, b - x) / 8))
  let slope: number
  if (x - 2 * h >= a && x + 2 * h <= b) {
    slope = (8 * (fn(x + h) - fn(x - h)) - (fn(x + 2 * h) - fn(x - 2 * h))) / (12 * h)
  } else {
    const step = (x - a < b - x ? 1 : -1) * scale * 1e-6
    slope = (4 * (fn(x + step) - fn(x)) - (fn(x + 2 * step) - fn(x))) / (2 * step)
  }
  return max(0, slope)
}

function displayRange(support: Range, inverse: Formula): Range {
  let [lo, hi] = support
  if (!Number.isFinite(lo)) lo = inverse(0.0005)
  if (!Number.isFinite(hi)) hi = inverse(0.9995)
  return [lo, hi]
}

function numericalLaw(kind: 'cdf' | 'density', fn: Formula, support: Range): CustomResult {
  const map = coordinates(...support)
  const density = kind === 'density' ? densityPanels(fn, map, support) : undefined
  const cdf = kind === 'cdf' ? cdfPanels(fn, map, support) : undefined
  const panels = (density ?? cdf)!.panels
  if (!panels.length) fail('No positive probability was found on the chosen support.')
  const grid = interpolation(panels, map)
  const maxOrder = finiteOrders(support, (d, right) => {
    const x = map.x(right ? 1 - d : d)
    return [x, right ? grid.sf(x) : grid.cdf(x)]
  })
  const stats = panelMoments(panels, map, grid.total, maxOrder)
  const law = defineLaw({
    support,
    domain: displayRange(support, grid.inverse),
    moments: stats,
    pdf: density
      ? (x) => density.density(x, x === support[0] || x === support[1]) / grid.total
      : (x) => derivative(cdf!.value, x, support),
    cdf: cdf ? cdf.value : grid.cdf,
    sf: cdf ? (x) => 1 - cdf.value(x) : grid.sf,
    inverse: grid.inverse,
  })
  const description = density
    ? 'Numerical normalization · Z ≈ ' + fmt(grid.total) + ' · adaptive quadrature and inverse sampling.'
    : 'Continuous CDF · numerical density, inverse and moments.'
  return {
    law,
    numerical: true,
    normalizer: density ? grid.total : undefined,
    description: description + (maxOrder < 4 ? ' Unresolved tail moments are omitted.' : ''),
  }
}

function quantileLaw(fn: Formula): CustomResult {
  const support: Range = [evaluate(fn, 0), evaluate(fn, 1)]
  assert(support[0] < support[1], 'Q(0) and Q(1) must give increasing bounds. Infinite limits are allowed.')
  const read = (p: number) => {
    const x = evaluate(fn, p)
    if (!Number.isFinite(x)) fail('Quantiles must be finite for 0 < p < 1. Check p = ' + fmt(p) + '.')
    return x
  }
  const xs: number[] = [],
    ps: number[] = [],
    ws: number[] = []
  const map = coordinates(0, 1)
  function integrate(lo: number, hi: number, depth: number) {
    if ((lo === 0 || hi === 1) && depth < 10) {
      const mid = (lo + hi) / 2
      integrate(lo, mid, depth + 1)
      integrate(mid, hi, depth + 1)
      return
    }
    for (let i = 0; i < 3; i++) {
      const t = lo + ((hi - lo) * (nodes[i] + 1)) / 2
      const p = map.x(t),
        x = read(p)
      if (x < support[0] || x > support[1] || x < (xs.at(-1) ?? -Infinity))
        fail('The quantile function must increase with p. Check p = ' + fmt(p) + '.')
      if (x === xs.at(-1) && p - ps.at(-1)! > 1e-9)
        fail('Flat quantile intervals create point masses. Use a PMF or a list of support points.')
      xs.push(x)
      ps.push(p)
      ws.push((hi - lo) * weights[i] * map.jacobian(t))
    }
  }
  for (let i = 0; i < subdivisions; i++) integrate(i / subdivisions, (i + 1) / subdivisions, 0)
  const maxOrder = finiteOrders(support, (d, right) => [read(right ? 1 - d : d), d])
  const invert = (x: number) => {
    if (x <= support[0]) return 0
    if (x >= support[1]) return 1
    const j = lowerBound(xs.length, (i) => xs[i] >= x)
    let lo = ps[j - 1] ?? 0,
      hi = ps[j] ?? 1
    for (let i = 0; i < 52; i++) {
      const mid = (lo + hi) / 2
      if (mid === lo || mid === hi) break
      if (read(mid) <= x) lo = mid
      else hi = mid
    }
    return (lo + hi) / 2
  }
  // The graph inspector requests density, CDF and survival at the same x.
  let lastX = NaN,
    lastP = NaN
  const cdf = (x: number) => {
    if (x !== lastX) {
      lastP = invert(x)
      lastX = x
    }
    return lastP
  }
  const law = defineLaw({
    support,
    domain: displayRange(support, read),
    moments: moments(xs, ws, 1, maxOrder),
    inverse: read,
    cdf,
    sf: (x) => 1 - cdf(x),
    pdf: (x) => {
      const p = cdf(x)
      if (p > 0 && p < 1 && abs(read(p) - x) > 1e-7 * max(1, abs(x))) return 0
      return 1 / derivative(fn, p, [0, 1])
    },
  })
  return {
    law,
    numerical: true,
    description:
      'Quantile sampling · numerical CDF, density and moments.' +
      (maxOrder < 4 ? ' Unresolved tail moments are omitted.' : ''),
  }
}

export function makeCustom(kind: CustomKind, fn: Formula, lo: number, hi: number): CustomResult {
  if (typeof fn !== 'function') fail('Provide a function of one variable.')
  if (kind === 'quantile') {
    assert(lo === 0 && hi === 1, 'The quantile input domain must be [0, 1].')
    return quantileLaw(fn)
  }
  if (kind === 'pmf') {
    assert(
      Number.isSafeInteger(lo) && Number.isSafeInteger(hi) && lo <= hi,
      'Use finite increasing integer bounds for the PMF.',
    )
    assert(hi - lo + 1 <= countLimit, 'Limit the PMF to 50,000 integers.')
    const points = Array.from({ length: hi - lo + 1 }, (_, i) => lo + i)
    return makeDiscrete(
      points,
      points.map((x) => evaluate(fn, x)),
    )
  }
  assert(lo < hi, 'Choose a lower bound strictly below the upper bound.')
  if (kind !== 'density' && kind !== 'cdf') fail('Unknown custom distribution type.')
  return numericalLaw(kind, fn, [lo, hi])
}
