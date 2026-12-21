import { makeDiscrete, type CustomResult } from './customLaw'
import { lawFor, type Law } from './laws'

const { abs, exp, log, log1p, floor, max, min } = Math
const display = (x: number) => String(+x.toPrecision(7))
function fail(message: string): never {
  throw new RangeError(message)
}
const tooWide = () =>
  fail('The count series is too wide to resolve with 50,000 terms. Reduce the mean or dispersion.')

type CMPParameters = { lambda: number; nu: number; logLambda: number; logNormalizer: number }
export type CMPResult = CustomResult & CMPParameters
type Series = {
  offset: number
  weights: number[]
  mean: number
  variance: number
  logNormalizer: number
}

function logFactorial(k: number) {
  if (k < 20) {
    let v = 0
    for (let i = 2; i <= k; i++) v += log(i)
    return v
  }
  const r = 1 / (k * k)
  return (
    (k + 0.5) * log(k) - k + 0.5 * log(2 * Math.PI) + (1 / 12 - r * (1 / 360 - r * (1 / 1260 - r / 1680))) / k
  )
}

// COM-Poisson masses are proportional to λ^k / (k!)^ν. Center at the mode
// so neither λ^k nor k! has to be represented. Successive ratios decrease,
// bounding the unseen upper tail by a geometric series.
function cmpSeries(theta: number, nu: number, full = false): Series {
  if (theta === -Infinity) return { offset: 0, weights: [1], mean: 0, variance: 0, logNormalizer: 0 }
  const mode = theta <= 0 ? 0 : floor(exp(theta / nu))
  if (mode > 1e8) tooWide()
  const weights: number[] = [1]
  let w = 1,
    k = mode
  const stop = full ? 1e-30 : 1e-23
  while (k > 0) {
    w *= exp(nu * log(k) - theta)
    if (w === 0 || (!full && w < stop)) break
    if (weights.length >= 50_000) tooWide()
    weights.push(w)
    k--
  }
  const offset = k
  weights.reverse()
  w = 1
  for (k = mode; ; k++) {
    const ratio = exp(theta - nu * log(k + 1))
    w *= ratio
    if (w === 0) break
    if (weights.length >= 50_000) tooWide()
    weights.push(w)
    if (ratio < 1 && (w * ratio) / (1 - ratio) < stop) break
  }

  // Shift by the mode before summing to preserve the fractional part of a
  // large mean. Form variance in a second pass instead of subtracting E[X]^2.
  let mass = 0,
    shift = 0
  for (let i = 0; i < weights.length; i++) {
    mass += weights[i]
    shift += (i + offset - mode) * weights[i]
  }
  shift /= mass
  let variance = 0
  for (let i = 0; i < weights.length; i++) variance += weights[i] * (i + offset - mode - shift) ** 2
  return {
    offset,
    weights,
    mean: mode + shift,
    variance: variance / mass,
    logNormalizer: log(mass) + mode * theta - nu * logFactorial(mode),
  }
}

function cmpResult(theta: number, nu: number): CMPResult {
  const lambda = exp(theta)
  const rate = Number.isFinite(lambda) ? 'λ = ' + display(lambda) : 'log λ = ' + display(theta)
  const description = rate + ' · ν = ' + display(nu)
  if (nu === 0 && lambda > 0) {
    // The geometric endpoint is available even when a finite table would
    // require millions of terms. This count starts at zero.
    const success = -Math.expm1(theta)
    if (success <= 0) fail('The geometric rate is too close to 1 to resolve.')
    const inverse = (p: number) => {
      if (!(p >= 0 && p <= 1)) return NaN
      if (p === 0) return 0
      if (p === 1) return Infinity
      let k = max(0, Math.ceil(log1p(-p) / theta) - 1)
      if (k > 0 && -Math.expm1(k * theta) >= p) k--
      if (-Math.expm1((k + 1) * theta) < p) k++
      return k
    }
    const law: Law = {
      mean: lambda / success,
      variance: lambda / success ** 2,
      skewness: (1 + lambda) / Math.sqrt(lambda),
      kurtosis: 6 + success ** 2 / lambda,
      pdf: (x) => (Number.isSafeInteger(x) && x >= 0 ? success * exp(x * theta) : 0),
      cdf: (x) => (x < 0 ? 0 : -Math.expm1((floor(x) + 1) * theta)),
      sf: (x) => (x < 0 ? 1 : exp((floor(x) + 1) * theta)),
      quantile: inverse,
      sample: (rng) => inverse(rng()),
      domain: [-0.5, inverse(0.9999) + 0.5],
    }
    return {
      law,
      lambda,
      nu,
      description,
      numerical: false,
      logLambda: theta,
      logNormalizer: -log(success),
      normalizer: 1 / success,
    }
  }
  if (nu === 1 && lambda > 0 && lambda <= 1e6) {
    return {
      law: lawFor('poisson', [lambda]),
      lambda,
      nu,
      description,
      numerical: false,
      logLambda: theta,
      logNormalizer: lambda,
      normalizer: lambda > log(Number.MAX_VALUE) ? undefined : exp(lambda),
    }
  }
  const { offset, weights, logNormalizer } = cmpSeries(theta, nu, true)
  const result = makeDiscrete(
    weights.map((_, i) => offset + i),
    weights,
  )
  // Plot the central range without dropping remote terms from the table.
  const lo = result.law.quantile(0.0001),
    hi = result.law.quantile(0.9999)
  result.law.domain = [lo - 0.5, hi + 0.5]
  if (lambda > 0) {
    delete result.points
    const finiteQuantile = result.law.quantile
    result.law.quantile = (p) => (p === 0 ? 0 : p === 1 ? Infinity : finiteQuantile(p))
    // Remote upper tails can be smaller than the stopping tolerance of
    // the moment sum. Evaluate them by recurrence from the requested k.
    const last = offset + weights.length - 1
    const tablePdf = result.law.pdf,
      tableSf = result.law.sf
    const remote = (k: number) => exp(theta * k - nu * logFactorial(k) - logNormalizer)
    result.law.pdf = (x) => (x > last && Number.isSafeInteger(x) ? remote(x) : tablePdf(x))
    result.law.sf = (x) => {
      if (x < 0 || x < last - 2 || !Number.isFinite(x)) return tableSf(x)
      let k = floor(x) + 1,
        term = remote(k),
        s = term
      for (let i = 0; i < 50_000 && term > 1e-16 * s; i++) {
        term *= exp(theta - nu * log(++k))
        s += term
      }
      return s
    }
  }
  return {
    ...result,
    lambda,
    nu,
    logLambda: theta,
    logNormalizer,
    normalizer: logNormalizer > log(Number.MAX_VALUE) ? undefined : exp(logNormalizer),
    numerical: true,
    description,
  }
}

export function makeCMP(lambda: number, nu: number): CMPResult {
  if (!Number.isFinite(lambda) || lambda < 0) fail('CMP rate λ must be finite and nonnegative.')
  if (!Number.isFinite(nu) || nu < 0) fail('CMP dispersion ν must be finite and nonnegative.')
  if (nu === 0 && lambda >= 1) fail('At ν = 0 the geometric series converges only for λ < 1.')
  return { ...cmpResult(log(lambda), nu), lambda }
}

// Solve the fixed-ν mean equation by safeguarded Newton steps in θ = log λ.
// For this exponential family, dE[X]/dθ = Var(X). A geometric law gives
// the lower bracket. At the upper bracket the modes lie above the target.
function fixedMean(mu: number, nu: number) {
  const integral = floor(mu),
    f = mu - integral
  const geometric = log(mu) - log1p(mu)
  let lo = geometric,
    hi = nu * log(integral + 2)
  let theta = nu <= 1 ? geometric + nu * log1p(mu) : nu * log(mu + (1 - 1 / nu) / 2)
  if (nu > 4 * (mu + 1)) {
    theta = f === 0 ? (nu * (log(mu) + log(mu + 1))) / 2 : nu * log(integral + 1) + log(f) - log1p(-f)
  }
  theta = min(hi, max(lo, theta))
  for (let step = 0; step < 80; step++) {
    const { mean, variance } = cmpSeries(theta, nu)
    const error = mean - mu
    if (abs(error) <= 3e-13 * mu) return { theta, variance }
    if (error > 0) hi = theta
    else lo = theta
    const next = theta - error / variance
    const updated = next > lo && next < hi && next !== theta ? next : (lo + hi) / 2
    if (updated === theta) break
    theta = updated
  }
  return fail('Could not resolve λ for this mean at the required precision. Try a less extreme variance.')
}

export function fitCMP(mean: number, variance: number): CMPResult {
  if (!Number.isFinite(mean) || mean < 0) fail('The mean must be finite and nonnegative.')
  if (!Number.isFinite(variance) || variance < 0) fail('The variance must be finite and nonnegative.')
  if (mean === 0) {
    if (variance !== 0) fail('A nonnegative count with zero mean must have zero variance.')
    return cmpResult(-Infinity, 1)
  }
  if (mean > 1e8) tooWide()
  const f = mean - floor(mean),
    lower = f * (1 - f),
    upper = mean * (1 + mean)
  const tol = Number.EPSILON * max(f === 0 ? 0 : mean, variance) * 4
  if (variance < lower - tol)
    fail('For mean ' + display(mean) + ', count variance must be at least ' + display(lower) + ' (minimum).')
  if (variance === mean) return cmpResult(log(mean), 1)
  if (abs(variance - lower) <= tol) {
    const lo = floor(mean),
      lambda = lo === 0 ? f / (1 - f) : Infinity
    const finite = makeDiscrete([lo, lo + 1], [1 - f, f])
    return {
      ...finite,
      lambda,
      nu: Infinity,
      logLambda: log(lambda),
      logNormalizer: NaN,
      description: 'Minimum-variance limit · ν → ∞',
    }
  }
  if (variance > upper * (1 + 1e-14))
    fail('At this mean the maximum CMP variance is ' + display(upper) + ' (geometric, ν = 0).')
  if (abs(variance - upper) <= upper * 1e-14) return cmpResult(-log1p(1 / mean), 0)

  // At fixed mean, increasing ν concentrates the mass. Bracket from the
  // Poisson case. Avoid first evaluating the full, potentially broad geometric law.
  let low = 0,
    high = 1
  if (variance < mean) {
    low = 1
    high = 2
    while (fixedMean(mean, high).variance > variance) {
      low = high
      high *= 2
      if (high > 2 ** 30) fail('Variance is too close to the minimum to fit a finite dispersion.')
    }
  }
  for (let iter = 0; iter < 70; iter++) {
    const nu = (low + high) / 2
    const trial = fixedMean(mean, nu)
    if (abs(trial.variance - variance) <= 2e-12 * variance) {
      const result = cmpResult(trial.theta, nu)
      if (
        abs(result.law.mean - mean) <= 2e-10 * mean &&
        abs(result.law.variance - variance) <= 2e-10 * variance
      )
        return result
      break
    }
    if (trial.variance > variance) low = nu
    else high = nu
  }
  return fail('CMP moment fit did not converge to both targets. Try a variance farther from the boundary.')
}
