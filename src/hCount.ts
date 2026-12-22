import { makeDiscrete, type CustomResult } from './customLaw'
import { lawFor, type Law } from './laws'
import { integrate10 } from './quadrature'

const { abs, exp, expm1, floor, log, log1p, max, min, sqrt } = Math
const fmt = (x: number) => String(+x.toPrecision(8))
type Result = CustomResult & { a: number; t: number }
function unresolved(): never {
  throw new RangeError(
    'HCount could not resolve these parameters at this precision. Try a less extreme mean or variance.',
  )
}

// H(x) = x / (1 - exp(-x)). For x < 0 evaluate H(x) = exp(x) H(-x)
// in log space, since a may be very large for a concentrated count.
function logH(x: number) {
  if (x === -Infinity) return -Infinity
  return x === 0 ? 0 : min(0, x) + log(abs(x) / -expm1(-abs(x)))
}

// For q = a*t in (0,1), the far tail is proportional to q^k/k.
// L(n) = sum_{j>=0} q^j/(n+j) = integral exp(-v)/(n*(1-q*exp(-v/n))) dv.
// Stretch the region near zero as q approaches 1. This keeps the cost of
// both normalization and survival queries independent of the count cutoff.
function logSeries(n: number, logQ: number) {
  const scale = min(1, -n * logQ)
  return integrate10(
    (u) => {
      const v = scale * expm1(u)
      return (exp(-v) * (v + scale)) / (-n * expm1(logQ - v / n))
    },
    log1p(48 / scale),
    0.6,
  )
}

// s = log(a) when t <= 0, log(a/(1-at)) otherwise. This parameterization
// keeps the solver inside the normalizable region even for enormous tails.
function series(s: number, t: number, full = false) {
  const logQ = t > 0 ? -log1p(exp(-s - log(t))) : -Infinity
  const gap = -expm1(logQ)
  const logA = t > 0 ? s + log(gap) : s
  const q = exp(logQ)
  const a = q > 0.5 ? q / t : exp(logA)
  if (t > 0 && (!(gap > 0) || a * t >= 1)) unresolved()
  const ratio = (k: number) => {
    if (k === 0) return a
    if (t <= 0 || t * k < 1e-6) return exp(logA + logH(t * k) - log(k + 1))
    return (q * (k / (k + 1))) / -expm1(-t * k)
  }
  // The sign of a H(tk) - (k+1) changes at most once. Anchor both
  // recurrences at the mode to avoid overflow of unnormalized weights.
  let lo = 0,
    hi = 1
  while (ratio(hi) > 1) {
    hi *= 2
    if (hi > 2 ** 30) unresolved()
  }
  while (lo < hi) {
    const k = floor((lo + hi) / 2)
    if (ratio(k) > 1) lo = k + 1
    else hi = k
  }
  const mode = lo
  const weights = [1]
  let w = 1,
    offset = mode
  const stop = full ? 1e-310 : 1e-27
  while (offset > 0 && w > stop) {
    w /= ratio(--offset)
    weights.push(w)
    if (weights.length >= 50_000) unresolved()
  }
  weights.reverse()
  w = 1
  let n = mode + 1
  // Beyond n the sum of exp(-tk) is below exp(-40). Dropping these
  // corrections changes every subsequent relative weight by less than 1 ulp.
  const tailStart = t > 0 ? max(128, (40 - log(-expm1(-t))) / t) : Infinity
  while (true) {
    w *= ratio(n - 1)
    if (w < stop) {
      w = 0
      break
    }
    if (n >= tailStart) break
    if (weights.length >= 50_000) unresolved()
    weights.push(w)
    n++
  }
  // w is the unnormalized weight at n. The size-biased tail k*w_k is
  // geometric, so the first four moments need only one log-series sum.
  const scale = w * n
  const tailMass = w ? scale * logSeries(n, logQ) : 0
  const first = scale / gap
  let mass = tailMass,
    shift = first - mode * tailMass
  for (let i = 0; i < weights.length; i++) {
    mass += weights[i]
    shift += (offset + i - mode) * weights[i]
  }
  shift /= mass
  const mean = mode + shift
  const d = n - mean + q / gap,
    g = q / gap ** 2
  const second = first * d - mean * (first - mean * tailMass)
  let variance = second
  for (let i = 0; i < weights.length; i++) variance += weights[i] * (offset + i - mode - shift) ** 2
  variance /= mass
  if (!(Number.isFinite(mean) && Number.isFinite(variance) && variance >= 0)) unresolved()
  const tail = { scale, n, logQ, first, second, d, g, tailMass }
  return { a, logA, mean, variance, gap, weights, offset, mass, tail }
}

function result(s: number, t: number): Result {
  const { a, logA, mean, variance, gap, weights, offset, mass, tail } = series(s, t, true)
  const { scale, n, logQ, first, second, d, g, tailMass } = tail
  const prefix = makeDiscrete(
    weights.map((_, i) => offset + i),
    weights,
  ).law
  const fraction = 1 - tailMass / mass
  const third = first * (d * d + g) - mean * second
  let m3 = third,
    m4 = first * (d ** 3 + 3 * d * g + (g * (2 - gap)) / gap) - mean * third
  for (let i = 0; i < weights.length; i++) {
    const x = offset + i - mean
    m3 += weights[i] * x ** 3
    m4 += weights[i] * x ** 4
  }
  const coefficient = (k: number) => (scale ? (scale / mass) * exp((k - n) * logQ) : 0)
  const cache = new Map<number, number>()
  function sf(x: number): number {
    if (x < n) return fraction * prefix.sf(x) + tailMass / mass
    const k = floor(x) + 1
    const b = coefficient(k)
    if (!b) return b
    const saved = cache.get(k)
    if (saved !== undefined) return saved
    const p = b * logSeries(k, logQ)
    if (cache.size < 4096) cache.set(k, p)
    return p
  }
  function quantile(p: number) {
    if (!(p >= 0 && p <= 1)) return NaN
    if (p === 0) return 0
    if (p === 1) return Infinity
    if (p <= fraction) {
      const k = prefix.quantile(p / fraction)
      return k > 0 && fraction * prefix.cdf(k - 1) >= p ? k - 1 : k
    }
    let l = n,
      h = n
    while (1 - sf(h) < p) {
      h *= 2
      if (!Number.isSafeInteger(h)) unresolved()
    }
    while (l < h) {
      const k = floor((l + h) / 2)
      if (1 - sf(k) < p) l = k + 1
      else h = k
    }
    return l
  }
  // Keep the positive part visible even when zero alone covers 99.99%.
  const high = max(quantile(0.9999), min(256, Math.ceil(1 / gap)))
  const law: Law = {
    mean,
    variance,
    skewness: m3 / mass / variance / sqrt(variance),
    kurtosis: m4 / mass / variance ** 2 - 3,
    pdf: (k) => (k < n ? fraction * prefix.pdf(k) : Number.isSafeInteger(k) ? coefficient(k) / k : 0),
    cdf: (x) => (x < n ? fraction * prefix.cdf(x) : 1 - sf(x)),
    sf,
    quantile,
    sample: (rng) => quantile(rng()),
    domain: [quantile(0.0001) - 0.5, high + 0.5],
  }
  const rate = Number.isFinite(a) ? 'a = ' + fmt(a) : 'log a = ' + fmt(logA)
  return { law, a, t, numerical: true, description: rate + ' · t = ' + fmt(t) }
}

export function makeHCount(a: number, t: number): Result {
  if (!(Number.isFinite(a) && a > 0)) throw new RangeError('HCount requires a positive finite rate a.')
  if (!Number.isFinite(t) || a * t >= 1) throw new RangeError('HCount requires finite t with a·t < 1.')
  if (t === 0)
    return {
      a,
      t,
      numerical: false,
      law: lawFor('poisson', [a]),
      description: 'a = ' + fmt(a) + ' · t = 0 (Poisson)',
    }
  return { ...result(t > 0 ? log(a) - log1p(-a * t) : log(a), t), a }
}

// At fixed t, d mean / d log(a) = variance. In s coordinates this
// derivative picks up a factor of 1-at on the overdispersed side.
function atMean(mu: number, t: number) {
  const n = floor(mu),
    f = mu - n
  let low = log(mu),
    high = Infinity
  let s = low
  if (t < 0) {
    const threshold = (k: number) => log(k + 1) - logH(k * t)
    high = threshold(n + 1) + log(2)
    s =
      t > -2
        ? low - logH(mu * t)
        : f
          ? threshold(n) + log(f / (1 - f))
          : (threshold(n - 1) + threshold(n)) / 2
    s = max(low, min(high, s))
  }
  for (let i = 0; i < 80; i++) {
    const { mean, variance, gap } = series(s, t)
    const error = mean - mu
    if (abs(error) <= 3e-13 * min(mu, max(1e-6, variance)) || abs(error) <= 4 * Number.EPSILON * mu)
      return { s, variance }
    if (error > 0) high = s
    else low = s
    const next = s - error / (variance * gap)
    if (!isFinite(high)) s = min(s + 2, next)
    else s = next > low && next < high ? next : (low + high) / 2
  }
  return unresolved()
}

export function fitHCount(mean: number, variance: number): Result {
  if (!(Number.isFinite(mean) && mean >= 0 && Number.isFinite(variance) && variance >= 0))
    throw new RangeError('Use a finite nonnegative mean and variance for HCount.')
  if (mean === 0 && variance > 0) throw new RangeError('A zero mean count requires zero variance.')
  const n = floor(mean),
    f = mean - n,
    lower = f * (1 - f)
  const tol = 4 * Number.EPSILON * max(variance, f === 0 ? 0 : mean)
  if (variance < lower - tol)
    throw new RangeError('For this mean the minimum count variance is ' + fmt(lower) + '.')
  if (variance === mean && mean > 0) return makeHCount(mean, 0)
  if (abs(variance - lower) <= tol) {
    return {
      ...makeDiscrete([n, n + 1], [1 - f, f]),
      a: n === 0 ? f / (1 - f) : Infinity,
      t: -Infinity,
      description: 'Minimum-variance limit · t → −∞',
    }
  }
  const sign = variance > mean ? 1 : -1
  let low = 0,
    high = 1 / max(1, mean)
  for (let i = 0; i < 80; i++) {
    const trial = atMean(mean, sign * high)
    if (sign * (trial.variance - variance) >= 0) break
    low = high
    high *= 2
    if (i === 79) unresolved()
  }
  for (let i = 0; i < 70; i++) {
    const u = (low + high) / 2,
      t = sign * u
    const trial = atMean(mean, t)
    if (abs(trial.variance - variance) <= 2e-12 * variance) {
      const match = result(trial.s, t)
      if (
        abs(match.law.mean - mean) <= 2e-10 * mean &&
        abs(match.law.variance - variance) <= 2e-10 * variance
      )
        return match
      break
    }
    if (sign * (trial.variance - variance) > 0) high = u
    else low = u
  }
  return unresolved()
}
