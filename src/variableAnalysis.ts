import type { Law } from './laws'
import type { Column } from './models'

type Range = [number, number]
type Atom = { x: number; mass: number }
type Query = { mode: 'left' | 'right' | 'between' | 'outside'; a: number; b: number; p: number }
type Answer = { probability: number; quantile: number; se?: number }
type Moments = Pick<Law, 'mean' | 'variance' | 'skewness' | 'kurtosis'>
type Curve = { domain: Range; x: number[]; pdf: number[]; cdf: number[]; sf: number[] }

/** Pure data suitable for structured cloning between the model worker and renderer.
 * Kurtosis is excess kurtosis. For empirical laws, support means observed range.
 * A mixed PDF integrates to the estimated continuous mass. Its atoms are separate. */
export type VariableAnalysis = Curve &
  Moments & {
    name: string
    parameters?: Column['parameters']
    method: 'analytic' | 'numeric' | 'empirical'
    description: string
    parents: string[]
    line: number
    discrete: boolean
    points?: number[]
    normalizer?: number
    constant?: number
    support: Range
    median: number
    q025: number
    q975: number
    sampleSize: number
    atoms?: Atom[]
  }

const MAX_POINTS = 1480
const GRID = 1080
const clamp = (x: number) => Math.min(1, Math.max(0, x))
const ascending = (a: number, b: number) => a - b
const unique = (values: number[]) => Array.from(new Set(values)).sort(ascending)

// Count values strictly below v (or at/below v if inclusive). Equal floating-point
// values are intentionally never merged with merely close observations.
function countBelow(sorted: number[], v: number, inclusive = false) {
  let lo = 0,
    hi = sorted.length
  while (lo < hi) {
    const mid = (lo + hi) >>> 1
    if (sorted[mid] < v || (inclusive && sorted[mid] === v)) lo = mid + 1
    else hi = mid
  }
  return lo
}

// Inverse empirical CDF: first x with F(x) >= p. Compare probabilities instead
// of ceil(n*p) to avoid advancing one order statistic at a rounded integer.
function empiricalQuantile(sorted: number[], p: number) {
  let lo = 0,
    hi = sorted.length - 1
  while (lo < hi) {
    const i = (lo + hi) >>> 1
    if ((i + 1) / sorted.length < p) lo = i + 1
    else hi = i
  }
  return sorted[lo]
}

function assertFiniteDraws(values: number[]) {
  if (!values.length || !values.every(Number.isFinite))
    throw Error('Empirical analysis needs at least one observation and all draws must be finite.')
}

// Simulation columns are immutable snapshots. Keep the sorted data and the last
// requested quantile here, never in the payload sent to the plotting thread.
type Prepared = {
  law?: Law
  sorted?: number[]
  lattice?: Column['lattice']
  points?: number[]
  constant?: number
  support: Range
  discrete: boolean
  last?: { p: number; value: number }
  analysis?: VariableAnalysis
}
const cache = new WeakMap<Column, Prepared>()

function prepare(c: Column): Prepared {
  const cached = cache.get(c)
  if (cached) return cached
  const law = c.exact
  const sorted = law || c.constant !== undefined ? undefined : c.values.slice()
  if (sorted) {
    assertFiniteDraws(sorted)
    sorted.sort(ascending)
  }
  const support: Range = law
    ? [law.quantile(0), law.quantile(1)]
    : sorted
      ? [sorted[0], sorted[sorted.length - 1]]
      : [c.constant!, c.constant!]
  const constant = c.constant ?? (law && support[0] === support[1] ? support[0] : undefined)
  const points = constant !== undefined ? [constant] : c.points?.length ? unique(c.points) : undefined
  const state = {
    law,
    sorted,
    points,
    constant,
    support,
    lattice: c.lattice,
    discrete: c.discrete || constant !== undefined,
  }
  cache.set(c, state)
  return state
}

function quantile(s: Prepared, p: number): number {
  if (!(p >= 0 && p <= 1)) return NaN
  if (p === 0) return s.support[0]
  if (p === 1) return s.support[1]
  if (s.last?.p === p) return s.last.value
  const value = s.constant ?? (s.law ? s.law.quantile(p) : empiricalQuantile(s.sorted!, p))
  s.last = { p, value }
  return value
}

function knownProbability(s: Prepared, { mode, a, b }: Query) {
  const value = s.constant
  if (value !== undefined) {
    if (mode === 'left') return +(value <= b)
    if (mode === 'right') return +(value >= a)
    const between = value >= a && value <= b
    return +(mode === 'between' ? between : !between)
  }
  const law = s.law!
  if (mode === 'left') return law.cdf(b)
  // Previous atom, not a - epsilon. This works even for adjacent real-valued
  // atoms, irregular spacings, bounds exactly on an atom, and negative values.
  const points = s.discrete ? s.points : undefined
  const first = points ? countBelow(points, a) : 0
  const prev = s.lattice
    ? previousFloat(a)
    : points
      ? first === 0
        ? -Infinity
        : points[first - 1]
      : s.discrete
        ? Math.ceil(a) - 1
        : a
  if (mode === 'right') return law.sf(prev)
  if (b < a) return mode === 'outside' ? 1 : 0
  if (s.lattice) {
    if (mode === 'between' && a === b) return law.pdf(a)
  } else if (s.discrete) {
    const n = points ? countBelow(points, b, true) - first : Math.floor(b) - Math.ceil(a) + 1
    if (n === 0) return mode === 'outside' ? 1 : 0
    // A small isolated point mass can be below the local CDF rounding error.
    if (mode === 'between' && n === 1) return law.pdf(points ? points[first] : Math.ceil(a))
    if (mode === 'between' && points && n <= 16) {
      let sum = 0
      for (let i = 0; i < n; i++) sum += law.pdf(points[first + i])
      return clamp(sum)
    }
  } else if (a === b) return mode === 'outside' ? 1 : 0
  const before = law.cdf(prev)
  if (mode === 'outside') return clamp(before + law.sf(b))
  // Difference the smaller tails. In particular P(9 < Z < 10) is nonzero
  // even when a normal CDF rounds to 1 at both endpoints.
  return clamp(before > 0.5 ? law.sf(prev) - law.sf(b) : law.cdf(b) - before)
}

/** Event bounds are inclusive. Outside means the strict complement of between.
 * Probabilities and quantiles never use interpolation of the display grid. */
export function queryVariable(c: Column, q: Query): Answer {
  const s = prepare(c)
  const z = quantile(s, q.p)
  if ((q.mode !== 'left' && Number.isNaN(q.a)) || (q.mode !== 'right' && Number.isNaN(q.b)))
    return { probability: NaN, quantile: z }
  if (!s.sorted) return { probability: knownProbability(s, q), quantile: z }
  const { sorted } = s
  const n = sorted.length
  const i = q.mode === 'left' ? 0 : countBelow(sorted, q.a)
  const j = q.mode === 'right' ? n : countBelow(sorted, q.b, true)
  const within = Math.max(0, j - i)
  const hits = q.mode === 'outside' ? n - within : within
  return { probability: hits / n, quantile: z, se: Math.sqrt((hits * (n - hits)) / n) / n }
}

function safeDomain(a: number, b: number): Range {
  if (a === b && Number.isFinite(a)) {
    const pad = Math.max(1, Math.abs(a) * 0.05)
    a -= pad
    b += pad
  }
  if (!(b > a && Number.isFinite(b - a)))
    throw Error('The plot exceeds the available numeric range. Try rescaling this variable.')
  return [a, b]
}

function pointDomain(xs: number[]): Range {
  const l = xs[0],
    h = xs[xs.length - 1]
  if (l === h) return safeDomain(l, h)
  const pad = Math.min(
    (h - l) * 0.2,
    Math.max((h - l) * 0.04, Math.min(xs[1] - l, h - xs[xs.length - 2]) * 0.5),
  )
  return safeDomain(l - pad, h + pad)
}

function latticeCoordinates(s: Prepared, median: number) {
  if (s.points)
    return s.points.length > MAX_POINTS && s.points.every(Number.isSafeInteger)
      ? thin(s.points, s.law!.pdf)
      : s.points
  const { origin, step } = s.lattice ?? { origin: 0, step: 1 }
  const index = (x: number) => (x - origin) / step
  const toValue = (k: number) => origin + k * step
  const a = Math.round(index(s.support[0])),
    b = Math.round(index(s.support[1]))
  const law = s.law!
  const full = b - a + 1 <= MAX_POINTS
  const first = full ? a : Math.max(a, Math.ceil(index(law.domain[0])))
  const last = full ? b : Math.min(b, Math.floor(index(law.domain[1])))
  // Include nearby endpoints, especially zero for underdispersed counts.
  const pad = Math.max(2, (last - first) * 0.1)
  const l = first - a <= pad ? a : first
  const h = b - last <= pad ? b : last
  const count = h - l + 1
  if (!(count > 0 && Number.isFinite(count))) return [median]
  if (count <= MAX_POINTS) return Array.from({ length: count }, (_, i) => toValue(l + i))
  // Keep the first few counts when a long tail would otherwise hide
  // their peaks. Thinned PMFs show individual masses, never bin totals.
  const head = l === a ? 16 : 0
  const size = MAX_POINTS - 4 - head
  const xs = Array.from({ length: head }, (_, i) => l + i)
  for (let i = 0; i < size; i++) xs.push(l + head + Math.round((h - l - head) * (i / (size - 1))))
  for (const x of [Math.floor(index(law.mean)), Math.ceil(index(law.mean)), Math.round(index(median))])
    if (x >= l && x <= h) xs.push(x)
  return unique(xs.map(toValue))
}

function latticeCurve(s: Prepared, median: number) {
  const xs = latticeCoordinates(s, median)
  let domain = pointDomain(xs)
  // Fit long finite kernels to the central mass and retain every point for pan.
  if (xs.length > 25 && s.points && s.law) {
    const l = s.law.quantile(0.00005),
      h = s.law.quantile(0.99995)
    if (h > l && h - l < (domain[1] - domain[0]) * 0.65)
      domain = pointDomain(unique([l, ...xs.filter((x) => x > l && x < h), h]))
  }
  const pdf = xs.map((x) => (s.constant !== undefined ? 1 : s.law!.pdf(x)))
  const cdf = xs.map((x) => (s.constant !== undefined ? 1 : s.law!.cdf(x)))
  const sf = xs.map((x) => (s.constant !== undefined ? 0 : s.law!.sf(x)))
  const thinned = s.points
    ? xs.length < s.points.length
    : Math.round((xs[xs.length - 1] - xs[0]) / (s.lattice?.step ?? 1)) + 1 > xs.length
  return {
    domain,
    x: xs,
    pdf,
    cdf,
    sf,
    points: Number.isFinite(s.support[1]) ? xs : undefined,
    note: thinned ? 'Only selected masses are drawn.' : '',
  }
}

function continuousDomain(law: Law, support: Range, q025: number, q975: number): Range {
  let [l, h] = law.domain
  const width = q975 - q025
  // A finite support can still be enormous compared with a narrow density.
  // Respect shorter family-specific ranges for heavy-tailed distributions.
  if (width > 0 && Number.isFinite(width)) {
    if (l < q025 - 3 * width) l = q025 - width
    if (h > q975 + 3 * width) h = q975 + width
  }
  const span = h - l
  if (support[0] >= l - span * 0.05) l = support[0]
  if (support[1] <= h + span * 0.05) h = support[1]
  return safeDomain(l, h)
}

type Knot = { x: number; pdf: number; cdf: number; sf: number }

// Resolve interval edges and modes by comparing each trapezoid against its
// actual CDF increment. This detects a missed peak even if both endpoints have
// zero density. The work bound is independent of the width of the support.
function densityCurve(law: Law, domain: Range, landmarks: number[]): Curve {
  const [lo, hi] = domain
  const sample = (x: number): Knot => ({ x, pdf: law.pdf(x), cdf: law.cdf(x), sf: law.sf(x) })
  const xs = Array.from({ length: GRID + 1 }, (_, i) => (i === GRID ? hi : lo + (hi - lo) * (i / GRID)))
  for (const x of landmarks) if (x > lo && x < hi) xs.push(x)
  const knots = unique(xs).map(sample)
  function interval(a: Knot, b: Knot) {
    const x = a.x + (b.x - a.x) / 2
    if (!(a.x < x && x < b.x)) return
    const mass = a.cdf > 0.5 ? a.sf - b.sf : b.cdf - a.cdf
    const trapezoid = (b.x - a.x) * (0.5 * a.pdf + 0.5 * b.pdf)
    const error = Math.abs(mass - trapezoid)
    const slope = (b.x - a.x) * Math.abs(a.pdf - b.pdf)
    // Keep an exact pole at its endpoint. Its height must not dictate all of
    // the subsequent subdivisions or manufacture an apparent finite mode.
    const score = Number.isFinite(trapezoid) ? error + 0.01 * slope : 0
    if (score > 1e-8) return { a, b, x, score }
  }
  type Piece = NonNullable<ReturnType<typeof interval>>
  const queue: Piece[] = []
  function insert(a: Knot, b: Knot) {
    const entry = interval(a, b)
    if (entry) queue.push(entry)
  }
  for (let i = 1; i < knots.length; i++) insert(knots[i - 1], knots[i])
  for (let pass = 0; pass < 16 && queue.length && knots.length < MAX_POINTS; pass++) {
    queue.sort((a, b) => a.score - b.score)
    const selected = queue.splice(-Math.min(24, MAX_POINTS - knots.length))
    for (const { a, b, x } of selected) {
      const mid = sample(x)
      knots.push(mid)
      insert(a, mid)
      insert(mid, b)
    }
  }
  knots.sort((a, b) => a.x - b.x)
  return {
    domain,
    x: knots.map((k) => k.x),
    pdf: knots.map((k) => k.pdf),
    cdf: knots.map((k) => k.cdf),
    sf: knots.map((k) => k.sf),
  }
}

// Center first so close values far from zero retain their variance. Scale before
// taking powers so standardized moments remain usable even for broad samples.
function empiricalMoments(xs: number[]): Moments {
  const n = xs.length
  let center = xs[n >> 1]
  let scale = Math.max(center - xs[0], xs[n - 1] - center)
  if (!Number.isFinite(scale)) {
    center = 0
    scale = Math.max(-xs[0], xs[n - 1])
  }
  if (!scale) return { mean: center, variance: 0, skewness: NaN, kurtosis: NaN }
  let total = 0,
    error = 0
  for (const x of xs) {
    const t = (x - center) / scale
    const next = total + t
    error += Math.abs(total) >= Math.abs(t) ? total - next + t : t - next + total
    total = next
  }
  const m = (total + error) / n
  let second = 0,
    third = 0,
    fourth = 0
  for (const x of xs) {
    const z = (x - center) / scale - m
    const z2 = z * z
    second += z2
    third += z2 * z
    fourth += z2 * z2
  }
  const v = second / n
  return {
    mean: center + scale * m,
    variance: (Math.sqrt(v) * scale) ** 2,
    skewness: third / n / v ** 1.5,
    kurtosis: fourth / n / (v * v) - 3,
  }
}

// Select display locations only. Keep the largest atoms when there are more
// distinct observations than can be drawn. Queries still use every draw.
function thin(xs: number[], getMass: (x: number) => number, limit = MAX_POINTS) {
  if (xs.length <= limit) return xs
  const lines = Array.from(
    { length: Math.floor(limit * 0.75) },
    (_, i) => xs[Math.round((i * (xs.length - 1)) / (Math.floor(limit * 0.75) - 1))],
  )
  const keep = new Set(lines)
  const ranked = xs.map((x) => ({ x, mass: getMass(x) })).sort((a, b) => b.mass - a.mass)
  for (const entry of ranked) {
    keep.add(entry.x)
    if (keep.size >= limit) break
  }
  return Array.from(keep).sort(ascending)
}

function observedPoints(sorted: number[], declared?: number[]) {
  const points: number[] = []
  const mass = new Map<number, number>()
  const atoms: Atom[] = []
  const single: number[] = []
  for (let i = 0; i < sorted.length;) {
    const x = sorted[i],
      start = i
    while (i < sorted.length && sorted[i] === x) i++
    const weight = (i - start) / sorted.length
    points.push(x)
    mass.set(x, weight)
    if (i - start > 1) atoms.push({ x, mass: weight })
    else single.push(x)
  }
  return { points: declared ? unique([...declared, ...points]) : points, mass, atoms, single }
}

function empiricalTails(sorted: number[], xs: number[]) {
  const n = sorted.length
  const counts = xs.map((x) => countBelow(sorted, x, true))
  return { cdf: counts.map((v) => v / n), sf: counts.map((v) => (n - v) / n) }
}

function empiricalMass(sorted: number[], observed: ReturnType<typeof observedPoints>) {
  const pdf = (x: number) => observed.mass.get(x) ?? 0
  const x = thin(observed.points, pdf)
  const cropped = observed.points.length > x.length
  return {
    domain: pointDomain(x),
    x,
    pdf: x.map(pdf),
    ...empiricalTails(sorted, x),
    discrete: true,
    points: x,
    note: cropped ? 'Selected observed masses are drawn.' : 'Observed frequencies.',
  }
}

// Gaussian KDE with linear binning on a padded grid. Complexity is linear in
// draw count, plus a bounded convolution. A sample just beyond the frame can
// still contribute density inside it. The denominator includes observed atoms.
function estimateDensity(xs: number[], total: number) {
  const n = xs.length
  const q1 = empiricalQuantile(xs, 0.25),
    q3 = empiricalQuantile(xs, 0.75)
  const iqr = q3 - q1
  const [a, b] = safeDomain(xs[countBelow(xs, q1 - 8 * iqr)], xs[countBelow(xs, q3 + 8 * iqr, true) - 1])
  const sd = Math.sqrt(empiricalMoments(xs).variance)
  const robust = iqr > 0 ? iqr / 1.349 : sd
  const scale = sd > 0 ? Math.min(sd, robust) : robust
  const h = Math.max(0.9 * scale * n ** -0.2, ((b - a) * 1.5) / GRID)
  const [lo, hi] = safeDomain(a - 4 * h, b + 4 * h)
  const step = (hi - lo) / GRID
  if (!(step > 0 && h > 0 && Number.isFinite(h)))
    throw Error('Rescale your observations to estimate a density.')
  const radius = Math.min(GRID, Math.ceil((5 * h) / step))
  const bins = new Float64Array(GRID + 2 * radius + 2)
  for (const x of xs) {
    const pos = (x - lo) / step + radius
    if (!(pos >= 0 && pos < bins.length - 1)) continue
    const i = Math.floor(pos)
    bins[i] += 1 - (pos - i)
    bins[i + 1] += pos - i
  }
  const kernel = Array.from(
    { length: radius + 1 },
    (_, i) => Math.exp(-0.5 * ((i * step) / h) ** 2) / (Math.sqrt(2 * Math.PI) * h * total),
  )
  const ys = Array.from({ length: GRID + 1 }, (_, i) => {
    let density = bins[i + radius] * kernel[0]
    for (let k = 1; k <= radius; k++) density += kernel[k] * (bins[i + radius - k] + bins[i + radius + k])
    return density
  })
  const grid = Array.from({ length: GRID + 1 }, (_, i) => (i === GRID ? hi : lo + i * step))
  const pdf = (x: number) => {
    const pos = (x - lo) / step
    if (pos < 0 || pos > GRID) return 0
    const i = Math.min(GRID - 1, Math.floor(pos))
    return ys[i] + (pos - i) * (ys[i + 1] - ys[i])
  }
  return { grid, pdf, cropped: a > xs[0] || b < xs[n - 1] }
}

// Make an actual vertical step in the displayed ECDF, without shifting the
// numerical value of any later observation or adding any mass to the KDE.
function previousFloat(x: number) {
  if (x === 0) return -Number.MIN_VALUE
  const value = new Float64Array([x])
  new BigUint64Array(value.buffer)[0] += x < 0 ? 1n : -1n
  return value[0]
}

function empiricalCurve(s: Prepared) {
  const sorted = s.sorted!
  const obs = observedPoints(sorted, s.points)
  if (s.discrete || obs.single.length < 2) return empiricalMass(sorted, obs)
  const estimated = estimateDensity(obs.single, sorted.length)
  const { grid, pdf } = estimated
  const atoms = obs.atoms
  // Many identical draws suggest jumps or finite precision. Don't smooth the
  // ties into a fictitious continuous peak, or call them proven point masses.
  const markers =
    atoms.length <= 160
      ? atoms
      : atoms
          .slice()
          .sort((a, b) => b.mass - a.mass)
          .slice(0, 160)
          .sort((a, b) => a.x - b.x)
  for (const { x } of markers) {
    const before = previousFloat(x)
    if (Number.isFinite(before)) grid.push(before)
    grid.push(x)
  }
  const x = unique(grid)
  const domain = safeDomain(x[0], x[x.length - 1])
  const fraction = (sorted.length - obs.single.length) / sorted.length
  const note = atoms.length
    ? 'Repeated values account for ' +
      Number((fraction * 100).toPrecision(4)) +
      '% of draws. The density estimate excludes these possible jumps.' +
      (markers.length < atoms.length ? ' Only the largest jumps are marked.' : '')
    : 'Gaussian kernel density estimate.'
  return {
    x,
    domain,
    pdf: x.map(pdf),
    ...empiricalTails(sorted, x),
    discrete: false,
    atoms: markers.length ? markers : undefined,
    note: note + (estimated.cropped ? ' Extreme draws are outside the plotted range.' : ''),
  }
}

export function analyzeVariable(c: Column): VariableAnalysis {
  const s = prepare(c)
  if (s.analysis) return s.analysis
  const method = s.sorted ? 'empirical' : c.numerical ? 'numeric' : 'analytic'
  const median = quantile(s, 0.5),
    q025 = quantile(s, 0.025),
    q975 = quantile(s, 0.975)
  const { mean, variance, skewness, kurtosis } =
    s.law ??
    (s.sorted ? empiricalMoments(s.sorted) : { mean: s.constant!, variance: 0, skewness: NaN, kurtosis: NaN })
  const base = {
    name: c.name,
    parameters: c.parameters,
    parents: c.parents.slice(),
    description: c.description,
    line: c.line ?? 1,
    support: s.support,
    normalizer: c.normalizer,
    constant: c.constant,
    method,
    sampleSize: c.values.length,
    mean,
    variance,
    skewness,
    kurtosis,
    median,
    q025,
    q975,
  } as const
  if (s.sorted) {
    const { note, ...curve } = empiricalCurve(s)
    s.analysis = { ...base, ...curve, description: [c.description, note].filter(Boolean).join(' ') }
  } else if (s.discrete) {
    const { note, ...curve } = latticeCurve(s, median)
    s.analysis = {
      ...base,
      ...curve,
      discrete: true,
      description: [c.description, note].filter(Boolean).join(' '),
    }
  } else {
    const domain = continuousDomain(s.law!, s.support, q025, q975)
    const curve = densityCurve(s.law!, domain, [mean, median, q025, q975, 0])
    s.analysis = { ...base, ...curve, discrete: false }
  }
  return s.analysis
}
