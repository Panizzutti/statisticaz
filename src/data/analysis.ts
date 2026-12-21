import { lawFor, seeded, type Law } from '../laws'

export const format = (v: number, digits = 5) => {
  if (!Number.isFinite(v)) return v === Infinity ? '∞' : v === -Infinity ? '−∞' : '—'
  if (v === 0) return '0'
  return (
    Math.abs(v) < 1e-4 || Math.abs(v) >= 1e7
      ? v.toExponential(3).replace(/\.?0+e/, 'e')
      : String(+v.toPrecision(digits))
  ).replace(/^-/, '−')
}

function sum(values: number[]) {
  let total = 0,
    e = 0
  for (const x of values) {
    const y = x - e
    const t = total + y
    e = t - total - y
    total = t
  }
  return total
}

function mean(values: number[]) {
  return sum(values) / values.length
}
const square = (x: number) => x * x
const squares = (v: number[]) => sum(v.map(square))
const dot = (a: number[], b: number[]) => sum(a.map((x, i) => x * b[i]))

// Linear interpolation between order statistics (R quantile type 7).
export function quantile(sorted: number[], p: number) {
  const idx = (sorted.length - 1) * p
  const i = Math.floor(idx)
  return sorted[i] + (idx - i) * (sorted[Math.ceil(idx)] - sorted[i])
}

export function summary(data: number[]) {
  const n = data.length
  if (!n) throw Error('Enter a number in the selected column to begin.')
  const sorted = [...data].sort((a, b) => a - b)
  const average = mean(data)
  const ss = squares(data.map((x) => x - average))
  const variance = ss / (n - 1)
  const sd = Math.sqrt(variance)
  const q1 = quantile(sorted, 0.25),
    median = quantile(sorted, 0.5),
    q3 = quantile(sorted, 0.75)
  const iqr = q3 - q1
  const skew = n > 2 ? (n / (n - 1) / (n - 2)) * sum(data.map((x) => ((x - average) / sd) ** 3)) : NaN
  const lo = sorted.find((x) => x >= q1 - 1.5 * iqr)!
  let i = n - 1
  while (sorted[i] > q3 + 1.5 * iqr) i--
  if (!Number.isFinite(ss)) throw Error('Rescale your values to avoid numerical overflow.')
  return {
    n,
    sorted,
    average,
    ss,
    variance,
    sd,
    q1,
    median,
    q3,
    iqr,
    lo,
    hi: sorted[i],
    min: sorted[0],
    max: sorted[n - 1],
    skew,
  }
}

export type Summary = ReturnType<typeof summary>

export function histogram(s: Summary, requested = 0) {
  const width = (2 * s.iqr) / Math.cbrt(s.n)
  const span = s.max - s.min
  const auto = width > 0 ? Math.ceil(span / width) : Math.ceil(Math.log2(s.n) + 1)
  const k = span === 0 ? 1 : requested || Math.max(5, Math.min(60, auto))
  const step = span === 0 ? Math.max(1, Math.abs(s.min) * 0.05) : span / k
  const origin = span === 0 ? s.min - step / 2 : s.min
  const counts = Array<number>(k).fill(0)
  for (const x of s.sorted) counts[Math.min(k - 1, Math.floor((x - origin) / step))]++
  return counts.map((count, i) => ({
    x0: origin + step * i,
    x1: origin + step * (i + 1),
    count,
    density: count / (s.n * step),
  }))
}

export const fits = {
  normal: 'Normal',
  lognormal: 'Lognormal',
  exponential: 'Exponential',
  uniform: 'Uniform',
  poisson: 'Poisson',
}
export type FitId = keyof typeof fits

/** Closed-form maximum likelihood fits, with descriptive (uncalibrated) CDF gap. */
export function fit(s: Summary, family: FitId) {
  let params: number[], names: string[]
  const sigma = Math.sqrt(s.ss / s.n)
  switch (family) {
    case 'normal':
      if (!sigma) throw Error('A normal fit needs at least two distinct values.')
      params = [s.average, sigma]
      names = ['μ', 'σ']
      break
    case 'lognormal': {
      if (s.min <= 0 || !sigma) throw Error('A lognormal fit needs distinct positive values.')
      const logs = summary(s.sorted.map(Math.log))
      params = [logs.average, Math.sqrt(logs.ss / logs.n)]
      names = ['μ log', 'σ log']
      break
    }
    case 'exponential':
      if (s.min < 0 || s.average <= 0)
        throw Error('An exponential fit needs nonnegative data and a positive mean.')
      params = [1 / s.average]
      names = ['Rate λ']
      break
    case 'uniform':
      if (!sigma) throw Error('A uniform fit needs at least two distinct values.')
      params = [s.min, s.max]
      names = ['Min', 'Max']
      break
    case 'poisson':
      if (s.min < 0 || !s.sorted.every(Number.isSafeInteger) || s.average <= 0)
        throw Error('A Poisson fit needs whole counts and a positive mean.')
      params = [s.average]
      names = ['Rate λ']
      break
  }
  const law = lawFor(family, params)
  let gap = 0
  for (let i = 0; i < s.n;) {
    const x = s.sorted[i]
    const before = i / s.n
    while (i < s.n && s.sorted[i] === x) i++
    const F = law.cdf(x)
    const previous = family === 'poisson' ? law.cdf(x - 1) : F
    gap = Math.max(gap, Math.abs(before - previous), Math.abs(i / s.n - F))
  }
  return { family, law, params, names, gap }
}

export type Fitted = ReturnType<typeof fit>
export type Point = { x: number; y: number; row: number }
export const models = {
  linear: 'Linear',
  quadratic: 'Quadratic',
  exponential: 'Exponential',
  logarithmic: 'Logarithmic',
  power: 'Power',
}
export type Model = keyof typeof models

/** Orthogonalize on centered, scaled predictors, then back-transform for display. */
export function regress(points: Point[], model: Model, confidence: number) {
  const n = points.length
  const degree = model === 'quadratic' ? 2 : 1
  const df = n - degree - 1
  const logY = model === 'exponential' || model === 'power'
  const logX = model === 'logarithmic' || model === 'power'
  if (df < 1) throw Error('Enter at least ' + (degree + 2) + ' complete rows for this model.')
  if (logY && points.some((p) => p.y <= 0)) throw Error('This model requires positive y values.')
  if (logX && points.some((p) => p.x <= 0)) throw Error('This model requires positive x values.')
  const tx = (x: number) => (logX ? Math.log(x) : x)
  const xs = points.map((p) => tx(p.x))
  const ys = points.map((p) => (logY ? Math.log(p.y) : p.y))
  const mx = mean(xs),
    my = mean(ys)
  const dx = xs.map((v) => v - mx),
    dy = ys.map((v) => v - my)
  const xx = squares(dx),
    yy = squares(dy)
  if (xx === 0 || new Set(xs).size <= degree)
    throw Error('Use at least ' + (degree + 1) + ' distinct x values.')
  const scale = Math.sqrt(xx / n)
  const z = dx.map((x) => x / scale)
  const zz = squares(z)
  const proj = sum(z.map((v) => v ** 3)) / zz
  const ortho = (u: number) => u * u - zz / n - proj * u
  const q = z.map(ortho)
  const qq = squares(q)
  if (degree === 2 && qq < 1e-22 * n) throw Error('Nearly singular fit. Rescale your x values.')
  const c1 = dot(z, dy) / zz
  const c2 = degree === 2 ? dot(q, dy) / qq : 0
  const C = c2 / (scale * scale)
  const B = (c1 - proj * c2) / scale - 2 * mx * C
  const A = my - (c2 * zz) / n - B * mx - C * mx * mx
  const fitted = (u: number) => my + c1 * u + c2 * ortho(u)
  const rss = squares(z.map((u, i) => ys[i] - fitted(u)))
  const residualSD = Math.sqrt(rss / df)
  const se = residualSD / Math.sqrt(xx)
  const t = lawFor('studentt', [df])
  const critical = t.quantile(0.5 + confidence / 2)
  const unscale = (u: number) => (logY ? Math.exp(u) : u)
  const predict = (x: number) => {
    const u = (tx(x) - mx) / scale
    const y = fitted(u)
    const leverage = 1 / n + (u * u) / zz + (degree === 2 ? square(ortho(u)) / qq : 0)
    const delta = critical * residualSD * Math.sqrt(leverage)
    const pred = critical * residualSD * Math.sqrt(1 + leverage)
    return {
      y: unscale(y),
      lo: unscale(y - delta),
      hi: unscale(y + delta),
      lower: unscale(y - pred),
      upper: unscale(y + pred),
    }
  }
  const residuals = points.map((p) => ({ ...p, y: p.y - predict(p.x).y }))
  const rmse = Math.sqrt(squares(residuals.map((p) => p.y)) / n)
  const p = se === 0 ? NaN : 2 * t.sf(Math.abs(B / se))
  if (![A, B, C, rmse].every(Number.isFinite)) throw Error('Fit overflowed. Try rescaling your data.')
  const signed = (v: number) => (v < 0 ? ' − ' : ' + ') + format(Math.abs(v))
  const equation =
    model === 'exponential'
      ? format(Math.exp(A)) + ' exp(' + format(B) + 'x)'
      : model === 'power'
        ? format(Math.exp(A)) + ' x^(' + format(B) + ')'
        : format(A) + signed(B) + (logX ? ' ln(x)' : 'x') + (degree === 2 ? signed(C) + 'x²' : '')
  return {
    predict,
    A,
    B,
    C,
    equation,
    logX,
    logY,
    df,
    n,
    residualSD,
    residuals,
    rmse,
    r2: yy > 0 ? 1 - rss / yy : NaN,
    r: yy > 0 ? dot(dx, dy) / Math.sqrt(xx) / Math.sqrt(yy) : NaN,
    slope: degree === 1 ? { se, p, lo: B - critical * se, hi: B + critical * se } : null,
  }
}

export const tests = {
  one: 'One-sample t',
  welch: 'Welch’s two-sample t',
  paired: 'Paired t',
  oneZ: 'One-sample z',
  twoZ: 'Two-sample z',
  proportion: 'One-proportion z',
  twoProportions: 'Two-proportion z',
  goodness: 'χ² goodness of fit',
  independence: 'χ² independence',
}
export type Test = keyof typeof tests
export type Tail = 'left' | 'right' | 'both'
export type Inference = {
  name: string
  law: Law
  statistic: number
  symbol: string
  df?: number
  p: number
  estimate?: number
  se?: number
  interval?: [number, number]
  nullValue: number
  tail: Tail
  note: string
}

export type Group = { n: number; average: number; sd: number; successes: number }
export function infer(
  test: Test,
  x: number[],
  y: number[],
  pairs: Point[],
  nullValue: number,
  tail: Tail,
  confidence: number,
  totals?: Group[],
  sigma = [1, 1],
): Inference {
  if (!Number.isFinite(nullValue)) throw Error('Enter a finite null value.')
  const name = tests[test]
  const z = lawFor('normal', [0, 1])
  const critical = z.quantile(0.5 + confidence / 2)
  function pvalue(law: Law, stat: number) {
    return tail === 'left'
      ? law.cdf(stat)
      : tail === 'right'
        ? law.sf(stat)
        : Math.min(1, 2 * law.sf(Math.abs(stat)))
  }
  if (test === 'goodness' || test === 'independence') {
    if (pairs.length < 2) throw Error('Enter at least two complete rows of counts.')
    if (
      pairs.some(
        (p) =>
          !(Number.isSafeInteger(p.x) && p.x >= 0 && p.y >= 0) ||
          (test === 'independence' && !Number.isSafeInteger(p.y)),
      )
    )
      throw Error('Use nonnegative integer counts and positive expected weights.')
    const sx = sum(pairs.map((p) => p.x)),
      sy = sum(pairs.map((p) => p.y))
    if (sx <= 0 || sy <= 0) throw Error('Both column totals must be positive.')
    let statistic = 0,
      low = false
    function add(observed: number, expected: number) {
      if (expected <= 0) throw Error('Each category must have a positive expected count.')
      if (expected < 5) low = true
      statistic += square(observed - expected) / expected
    }
    for (const row of pairs) {
      if (test === 'goodness') add(row.x, (row.y / sy) * sx)
      else {
        add(row.x, ((row.x + row.y) * sx) / (sx + sy))
        add(row.y, ((row.x + row.y) * sy) / (sx + sy))
      }
    }
    const df = pairs.length - 1
    const law = lawFor('chisquare', [df])
    return {
      name,
      law,
      statistic,
      symbol: 'χ²',
      df,
      p: law.sf(statistic),
      nullValue: 0,
      tail: 'right',
      note:
        (test === 'goodness'
          ? 'H₀ assumes the specified proportions, with no estimated parameters.'
          : 'H₀ assumes independent rows and columns.') +
        (low
          ? ' Some expected counts are below 5. The χ² approximation may be unreliable.'
          : ' Pearson approximation without continuity correction.'),
    }
  }
  if (test === 'proportion' || test === 'twoProportions') {
    const two = test === 'twoProportions'
    if (
      !totals &&
      (x.length === 0 ||
        (two && y.length === 0) ||
        !x.every((v) => v === 0 || v === 1) ||
        (two && !y.every((v) => v === 0 || v === 1)))
    )
      throw Error('Use 0 for each failure and 1 for each success. Try the conversion example.')
    if (!two && !(nullValue > 0 && nullValue < 1))
      throw Error('Choose a null proportion strictly between 0 and 1.')
    const n = totals?.[0].n ?? x.length,
      m = totals?.[1].n ?? y.length
    const k1 = totals?.[0].successes ?? sum(x),
      k2 = totals?.[1].successes ?? sum(y)
    function valid(k: number, n: number) {
      return Number.isSafeInteger(n) && n > 0 && Number.isSafeInteger(k) && k >= 0 && k <= n
    }
    if (!valid(k1, n) || (two && !valid(k2, m)))
      throw Error('Enter whole counts with successes between zero and the sample size.')
    const a = k1 / n,
      b = two ? k2 / m : 0
    const estimate = a - b
    const pooled = two ? (k1 + k2) / (n + m) : nullValue
    const se = Math.sqrt(pooled * (1 - pooled) * (1 / n + (two ? 1 / m : 0)))
    if (se === 0) throw Error('A pooled test needs at least one success and one failure.')
    const statistic = (estimate - (two ? 0 : nullValue)) / se
    const k = (critical * critical) / n
    const mid = two ? estimate : (a + k / 2) / (1 + k)
    const delta =
      critical *
      (two
        ? Math.sqrt((a * (1 - a)) / n + (b * (1 - b)) / m)
        : Math.sqrt((a * (1 - a)) / n + k / (4 * n)) / (1 + k))
    const small = two
      ? Math.min(
          a * n,
          (1 - a) * n,
          b * m,
          (1 - b) * m,
          pooled * Math.min(n, m),
          (1 - pooled) * Math.min(n, m),
        ) < 5
      : Math.min(pooled, 1 - pooled) * n < 5
    return {
      name,
      law: z,
      statistic,
      symbol: 'z',
      p: pvalue(z, statistic),
      estimate,
      se,
      interval: [mid - delta, mid + delta],
      nullValue: two ? 0 : nullValue,
      tail,
      note:
        (two
          ? 'Independent groups. Pooled test with unpooled Wald interval.'
          : 'Independent binary trials. Wilson score interval.') +
        (small ? ' Low counts make normal approximations unreliable.' : ''),
    }
  }
  const a = test === 'paired' ? pairs.map((p) => p.x - p.y) : x
  const isZ = test === 'oneZ' || test === 'twoZ'
  const two = test === 'welch' || test === 'twoZ'
  const sa = totals?.[0] ?? summary(a),
    sb = two ? (totals?.[1] ?? summary(y)) : null
  const valid = (s: Pick<Group, 'n' | 'average' | 'sd'>) =>
    Number.isSafeInteger(s.n) &&
    s.n >= (isZ ? 1 : 2) &&
    Number.isFinite(s.average) &&
    (isZ || (Number.isFinite(s.sd) && s.sd >= 0))
  if (!valid(sa) || (sb && !valid(sb)))
    throw Error(
      test === 'paired'
        ? 'Enter at least two matched rows.'
        : isZ
          ? 'Enter a valid sample size and mean.'
          : 'Enter n ≥ 2, a mean and a nonnegative sample standard deviation.',
    )
  if (
    isZ &&
    (!Number.isFinite(sigma[0]) || sigma[0] <= 0 || (two && (!Number.isFinite(sigma[1]) || sigma[1] <= 0)))
  ) {
    throw Error('Enter a known positive population standard deviation for each sample.')
  }
  const u = square(isZ ? sigma[0] : sa.sd) / sa.n,
    v = sb ? square(isZ ? sigma[1] : sb.sd) / sb.n : 0
  const se = Math.sqrt(u + v)
  if (!(se > 0)) throw Error('The standard error is zero. Check for constant values or differences.')
  if (!Number.isFinite(se)) throw Error('Rescale your observations or standard deviations.')
  const df = sb ? 1 / (square(u / (u + v)) / (sa.n - 1) + square(v / (u + v)) / (sb.n - 1)) : sa.n - 1
  const law = isZ ? z : lawFor('studentt', [df])
  const estimate = sa.average - (sb ? sb.average : 0)
  const statistic = (estimate - nullValue) / se
  const delta = law.quantile(0.5 + confidence / 2) * se
  const note = isZ
    ? 'Known population standard deviation. Independent observations and approximately normal sample means.'
    : sb
      ? 'Independent samples, unequal variances. Welch–Satterthwaite degrees of freedom.'
      : test === 'paired'
        ? 'Matched rows. The paired differences should be independent and approximately normal for small samples.'
        : 'Independent observations. For small samples the population should be approximately normal.'
  return {
    name,
    law,
    statistic,
    symbol: isZ ? 'z' : 't',
    df: isZ ? undefined : df,
    p: pvalue(law, statistic),
    estimate,
    se,
    interval: [estimate - delta, estimate + delta],
    nullValue,
    tail,
    note,
  }
}

export const bootstrapStats = { mean: 'Mean', median: 'Median', sd: 'Std. deviation' }
export type BootstrapStat = keyof typeof bootstrapStats
export function bootstrap(
  data: number[],
  stat: BootstrapStat,
  draws: number,
  seed: number,
  progress?: (done: number) => void,
) {
  if (data.length < 2) throw Error('Enter at least two observations to resample.')
  if (
    !Number.isInteger(draws) ||
    draws < 100 ||
    draws > 10000 ||
    data.length * draws > (stat === 'median' ? 12_000_000 : 250_000_000)
  )
    throw Error('Reduce the resamples or sample size for this calculation.')
  const rng = seeded(seed)
  const sample = new Array<number>(data.length)
  function estimate(v: number[]) {
    if (stat === 'median')
      return quantile(
        [...v].sort((a, b) => a - b),
        0.5,
      )
    const m = mean(v)
    if (stat === 'mean') return m
    let variance = 0
    for (const x of v) variance += square(x - m)
    return Math.sqrt(variance / (v.length - 1))
  }
  const values = Array.from({ length: draws }, (_, b) => {
    if (b % Math.ceil(draws / 100) === 0) progress?.(b)
    for (let i = 0; i < sample.length; i++) sample[i] = data[Math.floor(rng() * data.length)]
    return estimate(sample)
  })
  return { state: summary(values), observed: estimate(data) }
}
