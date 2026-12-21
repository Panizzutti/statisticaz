import { defineLaw, gammaP, lawFor } from './laws'
import { makeDiscrete, type CustomResult } from './customLaw'

type Result = CustomResult & { theta: number }
const fmt = (x: number) => String(+x.toPrecision(7))
const describe = (mean: number, theta: number) =>
  'λ = ' + fmt(mean) + ' · θ ' + (theta === 0 ? '→ 0 (limit)' : '= ' + fmt(theta))
const square = (x: number) => x * x
const limit = 50000

function checkMean(mean: number) {
  if (!(Number.isFinite(mean) && mean > 0 && mean <= 1e6))
    throw Error('Use a positive GammaDiffPoisson mean up to 1,000,000.')
}
function precisionError(): never {
  throw Error(
    'The GammaDiffPoisson probabilities could not be resolved at this precision. Try a less extreme dispersion or mean.',
  )
}

// Positive Gauss–Legendre nodes and weights for the 10-point rule on [-1,1].
const nodes = [
  0.1488743389816312, 0.4333953941292472, 0.6794095682990244, 0.8650633666889845, 0.9739065285171717,
]
const weights = [
  0.2955242247147529, 0.2692667193099963, 0.219086362515982, 0.1494513491505806, 0.0666713443086881,
]

// For a very large shape, incomplete-gamma series converge slowly near their
// mean. Integrate the positive part directly in standardized coordinates.
// D = E[(Y-λ)₊] for k < λ and E[(λ-Y)₊] otherwise, Y ~ Gamma(k/θ,θ).
function concentratedGap(k: number, mean: number, theta: number) {
  const sd = Math.sqrt(k * theta)
  const d = Math.abs(k - mean) / sd
  if (d > 41) return 0
  const a = k / theta
  const signedScale = (k < mean ? 1 : -1) / Math.sqrt(a)
  const stretch = Math.max(1, d)
  const integrand = (t: number) => {
    const u = (d + t / stretch) * signedScale
    // Compute log(1+u)-u without losing digits at u close to zero.
    let series = -1 / 14
    for (let i = 13; i >= 2; i--) series = (i % 2 ? 1 : -1) / i + u * series
    return (t * Math.exp(a * u * u * series)) / (1 + u)
  }
  // Truncate only the standardized quadrature, beyond 10 standard
  // deviations past the cutoff or a relative tail of order exp(-45).
  const end = Math.min(45, 10 * stretch)
  let sum = 0
  for (let l = 0; l < end; l += 2) {
    const half = Math.min(1, (end - l) / 2),
      mid = l + half
    for (let i = 0; i < nodes.length; i++) {
      const delta = half * nodes[i]
      sum += half * weights[i] * (integrand(mid - delta) + integrand(mid + delta))
    }
  }
  return (sd * Math.exp(-1 / (12 * a)) * sum) / (Math.sqrt(2 * Math.PI) * stretch ** 2)
}

/**
 * S(k) = λ Q(k/θ, λ/θ) + k P(1+k/θ, λ/θ). Work with the gap
 * D(k) = min(k,λ) − S(k) from the shifted Bernoulli limit instead.
 * Subtracting S directly loses small masses in both tails. Choose the
 * incomplete-gamma tail according to the location of k relative to λ.
 */
function kernel(mean: number, theta: number) {
  const n = Math.floor(mean),
    f = mean - n
  const z = mean / theta
  if (!Number.isFinite(z) || !z) precisionError()
  function gap(k: number) {
    if (k <= 0) return 0
    const a = k / theta
    if (!Number.isFinite(a) || a === 0) precisionError()
    if (k === mean && a >= 10) {
      // At the center D = θ exp(a log(a) − a) / Γ(a). The Stirling
      // correction stays accurate even as θ tends to zero.
      const u = 1 / (a * a)
      const correction = (1 / 12 + u * (-1 / 360 + u * (1 / 1260 + u * (-1 / 1680 + u / 1188)))) / a
      return Math.sqrt((mean * theta) / (2 * Math.PI)) * Math.exp(-correction)
    }
    if (a >= 1e6) return concentratedGap(k, mean, theta)
    const d =
      k < mean
        ? k * gammaP(a + 1, z, true) - mean * gammaP(a, z, true)
        : mean * gammaP(a, z) - k * gammaP(a + 1, z)
    if (!Number.isFinite(d) || d < -1e-12 * Math.min(k, mean)) precisionError()
    return Math.max(0, d)
  }
  // Discrete summation by parts: second differences of the centered
  // powers 2, 3 and 4 are 2, 6x and 12x² + 2. Hence each correction
  // is a sum of gaps. This avoids differencing two large raw moments.
  const table = new Map<number, number>()
  let variance = f * (1 - f),
    third = variance * (1 - 2 * f),
    fourth = variance * (1 - 3 * variance)
  for (const direction of [-1, 1]) {
    let k = direction === 1 ? n + 1 : n
    for (; k > 0; k += direction) {
      if (table.size >= limit)
        throw Error('The GammaDiffPoisson moment sum exceeds 50,000 counts. Reduce the dispersion or mean.')
      const d = gap(k),
        x = k - mean
      table.set(k, d)
      variance += 2 * d
      third += 6 * x * d
      fourth += (12 * square(x) + 2) * d
      if (Math.abs(x) > 1 && d * (1 + square(x)) < 1e-22 * Math.min(1, mean)) break
    }
  }
  if (!(variance > 0 && Number.isFinite(variance))) precisionError()
  // Inverse-CDF sampling repeatedly visits the same bracket endpoints,
  // often well outside the central range used for moments.
  const at = (k: number) => {
    const known = table.get(k)
    if (known !== undefined) return known
    const d = gap(k)
    if (table.size < limit) table.set(k, d)
    return d
  }
  const sf = (k: number) => (k < n ? 1 : k === n ? f : 0) + (at(k) - at(k + 1))
  const cdf = (k: number) => (k < n ? 0 : k === n ? 1 - f : 1) + (at(k + 1) - at(k))
  const pdf = (k: number) => {
    const mass = (k === n ? 1 - f : k === n + 1 ? f : 0) + (at(k - 1) - at(k)) + (at(k + 1) - at(k))
    if (mass < -1e-11 || mass > 1 + 1e-11) precisionError()
    return Math.min(1, Math.max(0, mass))
  }
  return { variance, third, fourth, pdf, cdf, sf }
}

export function makeGammaDifference(mean: number, theta: number): Result {
  checkMean(mean)
  if (!(Number.isFinite(theta) && theta > 0)) throw Error('GammaDiffPoisson dispersion θ must be positive.')
  const description = describe(mean, theta)
  if (theta === 1) return { description, theta, law: lawFor('poisson', [mean]), numerical: false }
  const { variance, third, fourth, pdf, cdf, sf } = kernel(mean, theta)
  // Only the moment sum is truncated. Probabilities remain available on
  // the entire countable support, including beyond the visible plot.
  const law = defineLaw(
    {
      support: [0, Infinity],
      pdf,
      cdf,
      sf,
      moments: [mean, variance, third / variance ** 1.5, fourth / square(variance) - 3],
    },
    true,
  )
  return { law, theta, description, numerical: true }
}

export function fitGammaDifference(mean: number, variance: number): Result {
  checkMean(mean)
  const n = Math.floor(mean),
    f = mean - n,
    floor = f * (1 - f)
  if (variance === mean) return makeGammaDifference(mean, 1)
  // Subtracting the integer part of a decimal mean leaves uncertainty
  // on the scale of that mean, even when the fractional part is tiny.
  const roundoff = Number.EPSILON * Math.max(floor, Math.abs(variance), f === 0 ? 0 : mean)
  if (!Number.isFinite(variance) || variance < 0 || variance < floor - roundoff)
    throw Error('For this mean the minimum possible count variance is ' + fmt(floor) + '.')
  if (Math.abs(variance - floor) <= roundoff) {
    const limitLaw = makeDiscrete([n, n + 1], [1 - f, f])
    return { ...limitLaw, theta: 0, description: describe(mean, 0) }
  }
  // At fixed λ, increasing the scale of a gamma at fixed mean increases
  // its expected positive part, hence each gap and their variance sum.
  let lo = 0,
    hi = 1
  if (variance > mean) {
    for (let i = 0; i < 60; i++) {
      lo = hi
      hi *= 2
      if (kernel(mean, hi).variance >= variance) break
      if (i === 59) precisionError()
    }
  } else if (f === 0 && variance < 0.01) {
    // For integral λ near the limit only D(λ) is appreciable.
    hi = Math.min(1, (Math.PI * variance ** 2) / mean)
  }
  const tolerance = 2e-12 * Math.max(variance - floor, variance * 1e-4)
  for (let i = 0; i < 80; i++) {
    const theta = (lo + hi) / 2
    if (theta === 0 || theta === lo || theta === hi) break
    const actual = kernel(mean, theta).variance
    if (Math.abs(actual - variance) <= tolerance) return makeGammaDifference(mean, theta)
    if (actual < variance) lo = theta
    else hi = theta
  }
  const result = makeGammaDifference(mean, (lo + hi) / 2)
  if (Math.abs(result.law.variance - variance) > 2e-9 * variance) precisionError()
  return result
}
