/** Scalar probability laws. sf(x) means P(X > x), including for integer X. */
export type Param = {
  key: string
  label: string
  symbol: string
  min: number
  max: number
  step: number
  initial: number
  integer?: boolean
}
export type Family = {
  id: string
  name: string
  discrete: boolean
  params: Param[]
  description: string
  formula: string
  support: string
}
type Numeric = (x: number) => number
type RNG = () => number
type Range = [number, number]
export type Law = {
  pdf: Numeric
  cdf: Numeric
  sf: Numeric
  quantile: Numeric
  sample: (rng: RNG) => number
  mean: number
  variance: number
  skewness: number
  kurtosis: number
  domain: Range
}

function param(
  key: string,
  label: string,
  symbol: string,
  initial: number,
  min: number,
  max: number,
  step = 0.1,
  integer = false,
): Param {
  return { key, label, symbol, initial, min, max, step, integer }
}
function count(key: string, label: string, symbol: string, initial: number, min: number, max: number) {
  return param(key, label, symbol, initial, min, max, 1, true)
}
const df = (initial: number) => param('df', 'Degrees of freedom', 'ν', initial, 1, 50, 1)
const location = param('location', 'Location', 'μ', 0, -5, 5)
const scale = (symbol = 'σ') => param('scale', 'Scale', symbol, 1, 0.1, 5)
const chance = (positive = false) => param('p', 'Success probability', 'p', 0.5, positive ? 0.01 : 0, 1, 0.01)
const lower = param('a', 'Lower bound', 'a', 0, -5, 5)
const upper = param('b', 'Upper bound', 'b', 1, -5, 5)
const shape = (initial: number) => param('shape', 'Shape', 'k', initial, 0.1, 10)

function family(
  id: string,
  name: string,
  params: Param[],
  description: string,
  formula: string,
  support: string,
  discrete = false,
): Family {
  return {
    id,
    name,
    params,
    description,
    formula: (discrete ? 'P(X=k)=' : 'f(x)=') + formula,
    support,
    discrete,
  }
}
const real = 'x ∈ ℝ'
const nonnegative = 'x ≥ 0'
const positive = 'x > 0'
const natural = 'k = 0, 1, 2, …'
const tex = String.raw

export const families: Family[] = [
  family(
    'normal',
    'Normal',
    [param('mu', 'Mean', 'μ', 0, -5, 5), param('sigma', 'Standard deviation', 'σ', 1, 0.1, 5)],
    'Symmetric fluctuations around a mean, such as measurement errors.',
    tex`\frac{1}{\sigma\sqrt{2\pi}}e^{-\frac{(x-\mu)^2}{2\sigma^2}}`,
    real,
  ),
  family(
    'studentt',
    'Student’s t',
    [df(7)],
    'A standardized sample mean with unknown population variance under normal sampling.',
    tex`\frac{\Gamma((\nu+1)/2)}{\sqrt{\nu\pi}\,\Gamma(\nu/2)}\left(1+\frac{x^2}{\nu}\right)^{-(\nu+1)/2}`,
    real,
  ),
  family(
    'chisquare',
    'Chi-square',
    [df(5)],
    'Sum of squares of independent standard normal variables for integer degrees of freedom.',
    tex`\frac{x^{\nu/2-1}e^{-x/2}}{2^{\nu/2}\Gamma(\nu/2)}`,
    nonnegative,
  ),
  family(
    'f',
    'F',
    [param('d1', 'Numerator df', 'd₁', 5, 1, 50, 1), param('d2', 'Denominator df', 'd₂', 12, 1, 50, 1)],
    'Ratio of two independent chi-square variables, each divided by its degrees of freedom.',
    tex`\frac{(d_1/d_2)^{d_1/2}\,x^{d_1/2-1}}{B(d_1/2,d_2/2)(1+d_1 x/d_2)^{(d_1+d_2)/2}}`,
    nonnegative,
  ),
  family(
    'uniform',
    'Uniform',
    [lower, upper],
    'Equal probability for intervals of the same length inside the bounds.',
    tex`\frac{1}{b-a}`,
    'a ≤ x ≤ b',
  ),
  family(
    'exponential',
    'Exponential',
    [param('rate', 'Rate', 'λ', 1, 0.1, 5)],
    'Waiting time until the next event in a Poisson process with constant rate.',
    tex`\lambda e^{-\lambda x}`,
    nonnegative,
  ),
  family(
    'gamma',
    'Gamma',
    [shape(3), scale('θ')],
    'For integer shape k, the sum of k independent exponential waiting times with mean θ.',
    tex`\frac{x^{k-1}e^{-x/\theta}}{\Gamma(k)\,\theta^k}`,
    nonnegative,
  ),
  family(
    'beta',
    'Beta',
    [param('alpha', 'Shape α', 'α', 2, 0.1, 10), param('beta', 'Shape β', 'β', 5, 0.1, 10)],
    'A flexible model for proportions and a conjugate prior for a binomial probability.',
    tex`\frac{x^{\alpha-1}(1-x)^{\beta-1}}{B(\alpha,\beta)}`,
    '0 ≤ x ≤ 1',
  ),
  family(
    'lognormal',
    'Log-normal',
    [param('mu', 'Log mean', 'μ', 0, -3, 3), param('sigma', 'Log standard deviation', 'σ', 0.5, 0.1, 2)],
    'A positive quantity whose natural logarithm is normally distributed.',
    tex`\frac{1}{x\sigma\sqrt{2\pi}}e^{-\frac{(\ln x-\mu)^2}{2\sigma^2}}`,
    positive,
  ),
  family(
    'weibull',
    'Weibull',
    [shape(2), scale('λ')],
    'Lifetimes with decreasing, constant or increasing failure rates.',
    tex`\frac{k}{\lambda}\left(\frac{x}{\lambda}\right)^{k-1}e^{-(x/\lambda)^k}`,
    nonnegative,
  ),
  family(
    'cauchy',
    'Cauchy',
    [param('location', 'Location', 'x₀', 0, -5, 5), scale('γ')],
    'A symmetric, heavy-tailed law with a finite median but no mean or variance.',
    tex`\frac{\gamma}{\pi[(x-x_0)^2+\gamma^2]}`,
    real,
  ),
  family(
    'logistic',
    'Logistic',
    [location, scale('s')],
    'A symmetric distribution whose cumulative probability follows a logistic curve.',
    tex`\frac{e^{-(x-\mu)/s}}{s(1+e^{-(x-\mu)/s})^2}`,
    real,
  ),
  family(
    'laplace',
    'Laplace',
    [location, scale('b')],
    'A sharp central peak with exponential tails on both sides.',
    tex`\frac{1}{2b}e^{-|x-\mu|/b}`,
    real,
  ),
  family(
    'pareto',
    'Pareto',
    [param('scale', 'Minimum', 'xₘ', 1, 0.1, 5), param('shape', 'Shape', 'α', 3, 0.5, 10)],
    'Power-law behavior above a positive threshold.',
    tex`\frac{\alpha x_m^\alpha}{x^{\alpha+1}}`,
    'x ≥ xₘ',
  ),
  family(
    'rayleigh',
    'Rayleigh',
    [scale()],
    'Distance from the origin for two independent, centered normal coordinates of equal variance.',
    tex`\frac{x}{\sigma^2}e^{-x^2/(2\sigma^2)}`,
    nonnegative,
  ),
  family(
    'triangular',
    'Triangular',
    [lower, param('mode', 'Mode', 'c', 0.4, -5, 5), upper],
    'A piecewise linear density determined by a minimum, a most likely value and a maximum.',
    tex`\begin{cases}\frac{2(x-a)}{(b-a)(c-a)}&x<c\\\frac{2}{b-a}&x=c\\\frac{2(b-x)}{(b-a)(b-c)}&x>c\end{cases}`,
    'a ≤ x ≤ b',
  ),
  family(
    'gumbel',
    'Gumbel',
    [location, scale('β')],
    'A limiting model for maxima, such as annual peak water levels.',
    tex`\frac{1}{\beta}e^{-z-e^{-z}},\quad z=\frac{x-\mu}{\beta}`,
    real,
  ),
  family(
    'bernoulli',
    'Bernoulli',
    [chance()],
    'One binary trial with success probability p.',
    tex`p^k(1-p)^{1-k}`,
    'k = 0, 1',
    true,
  ),
  family(
    'binomial',
    'Binomial',
    [count('n', 'Trials', 'n', 12, 1, 100), chance()],
    'Successes in a fixed number of independent trials with the same success probability.',
    tex`\binom{n}{k}p^k(1-p)^{n-k}`,
    'k = 0, 1, …, n',
    true,
  ),
  family(
    'poisson',
    'Poisson',
    [param('lambda', 'Expected count', 'λ', 5, 0, 50)],
    'Number of events in a fixed interval under a constant rate and independent increments.',
    tex`\frac{e^{-\lambda}\lambda^k}{k!}`,
    natural,
    true,
  ),
  family(
    'geometric',
    'Geometric',
    [chance(true)],
    'Trials up to and including the first success. The smallest possible value is one.',
    tex`p(1-p)^{k-1}`,
    'k = 1, 2, 3, …',
    true,
  ),
  family(
    'negbinomial',
    'Negative binomial',
    [count('r', 'Target successes', 'r', 5, 1, 50), chance(true)],
    'Failures before the rth success in independent Bernoulli trials.',
    tex`\binom{k+r-1}{k}p^r(1-p)^k`,
    natural,
    true,
  ),
  family(
    'hypergeometric',
    'Hypergeometric',
    [
      count('N', 'Population size', 'N', 50, 1, 200),
      count('K', 'Successes in population', 'K', 20, 0, 50),
      count('n', 'Draws', 'n', 10, 0, 50),
    ],
    'Successes in a random sample drawn without replacement from a finite population.',
    tex`\frac{\binom Kk\binom{N-K}{n-k}}{\binom Nn}`,
    'max(0, n + K − N) ≤ k ≤ min(n, K)',
    true,
  ),
  family(
    'discreteuniform',
    'Discrete uniform',
    [count('a', 'Lower bound', 'a', 1, -20, 20), count('b', 'Upper bound', 'b', 6, -20, 20)],
    'Equally likely integers between two inclusive bounds, as on a fair die.',
    tex`\frac{1}{b-a+1}`,
    'k = a, a + 1, …, b',
    true,
  ),
]

// Float64 special functions. Evaluate the smaller tail directly; in particular
// never recover an extreme right tail by subtracting a rounded CDF from 1.
const { PI, exp, expm1, log, log1p, sqrt, abs, floor, ceil, min, max } = Math
const logRootTau = 0.5 * log(2 * PI)
const clamp = (x: number) => min(1, max(0, x))
const timesLog = (k: number, x: number) => (k === 0 ? 0 : k * log(x))

// Bernoulli expansion of log Γ(z) after shifting z to [10,∞).
function correction(z: number) {
  const t = 1 / (z * z)
  return (
    (1 / 12 + t * (-1 / 360 + t * (1 / 1260 + t * (-1 / 1680 + t * (1 / 1188 - (t * 691) / 360360))))) / z
  )
}
export function lg(z: number) {
  if (z === 1 || z === 2) return 0
  if (z === 0.5) return log(PI) / 2
  let offset = 0
  while (z < 10) {
    offset -= log(z)
    z++
  }
  return (z - 0.5) * log(z) - z + logRootTau + correction(z) + offset
}
function logBeta(a: number, b: number): number {
  if (a > b) return logBeta(b, a)
  if (a === 1) return -log(b)
  if (b < 10) return lg(a) + lg(b) - lg(a + b)
  // Group large terms before subtracting log gamma values.
  const shift = (a + b - 0.5) * log1p(a / b) + correction(a + b) - correction(b)
  return a < 10
    ? lg(a) - a * log(b) + a - shift
    : a * log(a / b) - 0.5 * log(a) + logRootTau + correction(a) - shift
}

const tiny = (x: number) => (abs(x) < 1e-300 ? 1e-300 : x)
const tail = (logProb: number, invert: boolean) => clamp(invert ? -expm1(logProb) : exp(logProb))

// Lower incomplete gamma power series or upper continued fraction (DLMF 8.9).
export function gammaP(a: number, x: number, upper = false) {
  if (x <= 0) return upper ? 1 : 0
  if (x === Infinity) return upper ? 0 : 1
  const factor =
    a < 10 ? a * log(x) - x - lg(a) : a * log(x / a) + (a - x) + 0.5 * log(a) - logRootTau - correction(a)
  if (x < a + 1) {
    let term = 1,
      sum = 1
    for (let k = 1; k < 15000; k++) {
      term *= x / (a + k)
      sum += term
      if (term <= 2e-16 * sum) return tail(factor + log(sum / a), upper)
    }
  } else {
    let b = x + 1 - a,
      c = 1e300,
      d = 1 / b,
      f = d
    for (let k = 1; k < 2000; k++) {
      b += 2
      const w = k * (a - k)
      c = tiny(b + w / c)
      d = 1 / tiny(b + w * d)
      const delta = c * d
      f *= delta
      if (abs(delta - 1) < 1e-15) return tail(factor + log(f), !upper)
    }
  }
  return NaN
}

// Regularized incomplete beta. Passing 1-x separately preserves both tails of
// Student's t and F even when x rounds to exactly one.
function betaP(a: number, b: number, x: number, upper = false, y = 1 - x): number {
  if (x <= 0) return upper ? 1 : 0
  if (y <= 0) return upper ? 0 : 1
  if (a === b && x === y) return 0.5
  if (a === 1 && b === 1) return upper ? y : x
  if (x > (a + 1) / (a + b + 2)) {
    ;[a, b, x, y] = [b, a, y, x]
    upper = !upper
  }
  const factor =
    a * (x < 0.5 ? log(x) : log1p(-y)) + b * (x < 0.5 ? log1p(-x) : log(y)) - logBeta(a, b) - log(a)
  // Modified Lentz iteration for the denominator in DLMF 8.17.22.
  let f = 1,
    c = 1,
    d = 0
  for (let k = 1; k <= 4000; k++) {
    const m = k >> 1
    const numerator = k % 2 ? -(a + m) * (a + b + m) : m * (b - m)
    const w = (x * numerator) / ((a + k - 1) * (a + k))
    c = tiny(1 + w / c)
    d = 1 / tiny(1 + w * d)
    const delta = c * d
    f *= delta
    if (k % 2 === 0 && abs(delta - 1) < 1e-15) return tail(factor - log(f), upper)
  }
  return NaN
}

function standardDensity(z: number) {
  return exp(-0.5 * z * z - logRootTau)
}
export function normalCDF(z: number) {
  const p = 0.5 * gammaP(0.5, 0.5 * z * z, true)
  return z < 0 ? p : 1 - p
}
export const normalSF = (z: number) => normalCDF(-z)
export function normalQuantile(p: number) {
  if (p < 0 || p > 1 || Number.isNaN(p)) return NaN
  if (p === 0 || p === 1) return p === 0 ? -Infinity : Infinity
  const target = min(p, 1 - p)
  let x = sqrt(-2 * log(2 * target))
  for (let i = 0; i < 10; i++) {
    const s = normalSF(x)
    const step = (log(s) - log(target)) * (s / standardDensity(x))
    if (!Number.isFinite(step)) break
    x += step
    if (abs(step) < 2e-15 * (1 + x)) break
  }
  return p < 0.5 ? -x : x
}

// A seeded permutation of a 32-bit Weyl sequence with midpoint conversion.
// No endpoints at 0 or 1, even when seed = 0.
export function seeded(seed: number): RNG {
  let state = seed >>> 0
  return () => {
    state = (state + 0x9e3779b9) >>> 0
    let x = Math.imul(state ^ (state >>> 16), 0x21f0aaad)
    x = Math.imul(x ^ (x >>> 15), 0x735a2d97)
    return (((x ^ (x >>> 15)) >>> 0) + 0.5) / 4294967296
  }
}

const drawNormal = (rng: RNG) => sqrt(-2 * log(rng())) * Math.cos(2 * PI * rng())
function drawGamma(a: number, rng: RNG): number {
  if (a < 1) return drawGamma(a + 1, rng) * rng() ** (1 / a)
  // Marsaglia and Tsang's rejection sampler for a unit-scale gamma variable.
  const d = a - 1 / 3,
    c = 1 / sqrt(9 * d)
  for (;;) {
    const x = drawNormal(rng)
    const v = (1 + c * x) ** 3
    if (v > 0 && log(rng()) < 0.5 * x * x + d * (1 - v + log(v))) return d * v
  }
}
function drawBeta(a: number, b: number, rng: RNG) {
  const u = drawGamma(a, rng),
    v = drawGamma(b, rng)
  return u / (u + v)
}
function drawBinomial(n: number, p: number, rng: RNG): number {
  // Condition on the middle order statistic of n uniform draws.
  if (n > 48) {
    const m = floor(n / 2)
    const split = drawBeta(m, n + 1 - m, rng)
    return split > p
      ? drawBinomial(m - 1, p / split, rng)
      : m + drawBinomial(n - m, (p - split) / (1 - split), rng)
  }
  let s = 0
  for (let i = 0; i < n; i++) s += Number(rng() < p)
  return s
}
function drawPoisson(rate: number, rng: RNG): number {
  // Condition on the mth arrival; any earlier arrivals are uniform given t.
  if (rate > 32) {
    const m = floor(rate * 0.8),
      t = drawGamma(m, rng)
    return t > rate ? drawBinomial(m - 1, rate / t, rng) : m + drawPoisson(rate - t, rng)
  }
  const limit = exp(-rate)
  let count = 0,
    u = rng()
  while (u > limit) {
    count++
    u *= rng()
  }
  return count
}

type Kernel = {
  support: Range
  moments: [number, number, number, number]
  pdf: Numeric
  cdf: Numeric
  sf: Numeric
  inverse?: Numeric
  sample?: (rng: RNG) => number
  domain?: Range
}

// Monotone inversion works with integer steps, endpoint singularities and
// infinite support. Use geometric bisection near zero for very small shapes.
function invert(p: number, cdf: Numeric, sf: Numeric, start: number, end: number, discrete: boolean) {
  const below = (x: number) => (p > 0.5 ? sf(x) > 1 - p : cdf(x) < p)
  let lo = start,
    hi = end
  if (start === -Infinity) {
    lo = -1
    while (!below(lo) && Number.isFinite(lo)) lo *= 2
  }
  if (end === Infinity) {
    hi = max(1, lo + 1)
    while (below(hi) && Number.isFinite(hi)) hi *= 2
  }
  if (!Number.isFinite(lo + hi)) return !Number.isFinite(lo) ? lo : hi
  if (discrete) {
    while (lo < hi) {
      const m = floor(lo + (hi - lo) / 2)
      if (m === hi || m + 1 === m) break
      if (below(m)) lo = m + 1
      else hi = m
    }
    return hi
  }
  for (let i = 0; i < 90; i++) {
    const m = lo >= 0 && lo < hi / 16 ? sqrt(max(Number.MIN_VALUE, lo)) * sqrt(hi) : lo + (hi - lo) / 2
    if (m === lo || m === hi) break
    if (below(m)) lo = m
    else hi = m
  }
  return hi
}

export function defineLaw(k: Kernel, discrete = false): Law {
  const [lo, hi] = k.support
  const [mean, variance, skewness, kurtosis] = k.moments
  const pdf = (x: number) =>
    Number.isNaN(x)
      ? NaN
      : !Number.isFinite(x) || x < lo || x > hi || (discrete && !Number.isInteger(x))
        ? 0
        : k.pdf(x)
  const cdf = (x: number) =>
    Number.isNaN(x)
      ? NaN
      : x < lo || x === -Infinity
        ? 0
        : x >= hi
          ? 1
          : clamp(k.cdf(discrete ? floor(x) : x))
  const sf = (x: number) =>
    Number.isNaN(x) ? NaN : x < lo || x === -Infinity ? 1 : x >= hi ? 0 : clamp(k.sf(discrete ? floor(x) : x))
  const quantile = (p: number) =>
    !(p >= 0 && p <= 1)
      ? NaN
      : p === 0
        ? lo
        : p === 1
          ? hi
          : k.inverse
            ? k.inverse(p)
            : invert(p, cdf, sf, lo, hi, discrete)
  const sample = k.sample ?? ((rng: RNG) => quantile(rng()))
  const domain: Range = k.domain ?? [quantile(0.0005), quantile(0.9995)]
  if (discrete) {
    domain[0] -= 0.5
    domain[1] += 0.5
  }
  if (!Number.isFinite(domain[1] - domain[0]) || domain[0] >= domain[1]) {
    throw new Error('These parameters exceed the numerical range of the plot.')
  }
  return { pdf, cdf, sf, quantile, sample, mean, variance, skewness, kurtosis, domain }
}

function requireParam(condition: boolean, message: string) {
  if (!condition) throw new RangeError(message)
}
function checkPositive(x: number, label: string) {
  requireParam(x > 0, label + ' must be positive.')
}
function checkShape(x: number, label = 'Shape') {
  requireParam(x >= 0.01 && x <= 1e6, label + ' must be between 0.01 and 1,000,000.')
}
function checkCount(n: number) {
  requireParam(n >= 0 && n <= 1e6, 'Use a count between 0 and 1,000,000.')
}
function checkChance(p: number, allowZero = true) {
  requireParam(
    (allowZero ? p >= 0 : p > 0) && p <= 1,
    allowZero
      ? 'Success probability must be between 0 and 1.'
      : 'Success probability must be above 0 and at most 1.',
  )
}

function gammaLaw(a: number, b: number) {
  const normalizer = lg(a) + log(b)
  const mean = a * b
  const law = defineLaw({
    support: [0, Infinity],
    moments: [mean, a * b * b, 2 / sqrt(a), 6 / a],
    pdf: (x) => exp(timesLog(a - 1, x / b) - x / b - normalizer),
    cdf: (x) => gammaP(a, x / b),
    sf: (x) => gammaP(a, x / b, true),
    sample: (rng) => b * drawGamma(a, rng),
  })
  if (a < 18) law.domain[0] = 0
  return law
}

function studentLaw(n: number) {
  checkShape(n, 'Degrees of freedom')
  const normalizer = logBeta(0.5, n / 2) + log(n) / 2
  const cdf = (x: number) => {
    const t = (x * x) / n
    const halfTail = betaP(n / 2, 0.5, 1 / (1 + t), false, t / (1 + t)) * 0.5
    return x < 0 ? halfTail : 1 - halfTail
  }
  const law = defineLaw({
    support: [-Infinity, Infinity],
    moments: [
      n > 1 ? 0 : NaN,
      n > 2 ? n / (n - 2) : n > 1 ? Infinity : NaN,
      n > 3 ? 0 : NaN,
      n > 4 ? 6 / (n - 4) : n > 2 ? Infinity : NaN,
    ],
    pdf: (x) => exp(-normalizer - ((n + 1) * log1p((x * x) / n)) / 2),
    cdf,
    sf: (x) => cdf(-x),
    inverse: (p) =>
      p === 0.5 ? 0 : Math.sign(0.5 - p) * invert(min(p, 1 - p), cdf, (x) => cdf(-x), -Infinity, 0, false),
    sample: (rng) => drawNormal(rng) * sqrt(n / 2 / drawGamma(n / 2, rng)),
    domain: n < 4 ? [-12, 12] : undefined,
  })
  return law
}

function fLaw(d: number, n: number) {
  checkShape(d, 'Numerator df')
  checkShape(n, 'Denominator df')
  const a = d / 2,
    b = n / 2,
    scale = d / n
  const normalizer = log(scale) * a - logBeta(a, b)
  const prob = (x: number, upper: boolean) => {
    const z = x * scale
    return betaP(a, b, 1 / (1 + 1 / z), upper, 1 / (1 + z))
  }
  const law = defineLaw({
    support: [0, Infinity],
    moments: [
      n > 2 ? n / (n - 2) : Infinity,
      n > 4 ? (2 * (d + n - 2) * (n / (n - 2)) ** 2) / (d * (n - 4)) : n > 2 ? Infinity : NaN,
      n > 6 ? ((2 * d + n - 2) * sqrt((8 * (n - 4)) / (d * (d + n - 2)))) / (n - 6) : NaN,
      n > 8
        ? (12 * (d * (5 * n - 22) * (d + n - 2) + (n - 4) * (n - 2) ** 2)) /
          (d * (n - 6) * (n - 8) * (d + n - 2))
        : n > 4
          ? Infinity
          : NaN,
    ],
    pdf: (x) => exp(normalizer + timesLog(a - 1, x) - (a + b) * log1p(x * scale)),
    cdf: (x) => prob(x, false),
    sf: (x) => prob(x, true),
    sample: (rng) => drawGamma(a, rng) / drawGamma(b, rng) / scale,
    domain: n <= 4 ? [0, 15] : undefined,
  })
  if (d < 30) law.domain[0] = 0
  return law
}

function betaLaw(a: number, b: number) {
  checkShape(a, 'Shape α')
  checkShape(b, 'Shape β')
  const c = a + b,
    normalizer = logBeta(a, b)
  return defineLaw({
    support: [0, 1],
    domain: [0, 1],
    moments: [
      a / c,
      (a * b) / (c * c * (c + 1)),
      (2 * (b - a) * sqrt((c + 1) / (a * b))) / (c + 2),
      (6 * ((a - b) ** 2 * (c + 1) - a * b * (c + 2))) / (a * b * (c + 2) * (c + 3)),
    ],
    pdf: (x) => exp(timesLog(a - 1, x) + timesLog(b - 1, 1 - x) - normalizer),
    cdf: (x) => betaP(a, b, x),
    sf: (x) => betaP(a, b, x, true),
    sample: (rng) => drawBeta(a, b, rng),
  })
}

function weibullLaw(k: number, b: number) {
  requireParam(k >= 0.05 && k <= 100, 'Shape must be between 0.05 and 100.')
  checkPositive(b, 'Scale')
  const m = exp(lg(1 + 1 / k)),
    s = exp(lg(1 + 2 / k)),
    t = exp(lg(1 + 3 / k)),
    u = exp(lg(1 + 4 / k))
  const v = s - m * m
  const inverse = (p: number) => b * (-log1p(-p)) ** (1 / k)
  return defineLaw({
    support: [0, Infinity],
    domain: [k <= 10 ? 0 : inverse(0.0005), inverse(k < 0.5 ? 0.95 : 0.9995)],
    moments: [
      m * b,
      v * b * b,
      (t - 3 * m * s + 2 * m ** 3) / v ** 1.5,
      (u - 4 * m * t + 6 * m * m * s - 3 * m ** 4) / (v * v) - 3,
    ],
    pdf: (x) => exp(log(k / b) + timesLog(k - 1, x / b) - (x / b) ** k),
    cdf: (x) => -expm1(-((x / b) ** k)),
    sf: (x) => exp(-((x / b) ** k)),
    inverse,
  })
}

function triangularLaw(a: number, c: number, b: number) {
  requireParam(a < b && a <= c && c <= b, 'The mode must lie between distinct, increasing bounds.')
  const w = b - a,
    r = (c - a) / w,
    v = 1 + r * r - r
  return defineLaw({
    support: [a, b],
    domain: [a, b],
    moments: [
      a + ((1 + r) * w) / 3,
      (w * w * v) / 18,
      (sqrt(2) * (2 - r) * (1 + r) * (1 - 2 * r)) / (5 * v ** 1.5),
      -0.6,
    ],
    pdf: (x) => (2 / w) * (x === c ? 1 : x < c ? (x - a) / (c - a) : (b - x) / (b - c)),
    cdf: (x) => (x === c ? r : x < c ? ((x - a) / w) ** 2 / r : 1 - ((b - x) / w) ** 2 / (1 - r)),
    sf: (x) => (x === c ? 1 - r : x < c ? 1 - ((x - a) / w) ** 2 / r : ((b - x) / w) ** 2 / (1 - r)),
    inverse: (p) => (p < r ? a + w * sqrt(r * p) : b - w * sqrt((1 - r) * (1 - p))),
  })
}

function atom(x: number, domain: Range = [x, x]) {
  return defineLaw(
    {
      support: [x, x],
      domain,
      moments: [x, 0, NaN, NaN],
      pdf: () => 1,
      cdf: () => 1,
      sf: () => 0,
      inverse: () => x,
    },
    true,
  )
}

function binomialLaw(n: number, p: number) {
  checkCount(n)
  checkChance(p)
  if (p === 0 || p === 1 || n === 0) return atom(n * p, n <= 30 ? [0, n] : [n * p, n * p])
  const v = n * p * (1 - p)
  return defineLaw(
    {
      support: [0, n],
      domain: n <= 30 ? [0, n] : undefined,
      moments: [n * p, v, (1 - 2 * p) / sqrt(v), (1 - 6 * p * (1 - p)) / v],
      pdf: (k) => exp(k * log(p) + (n - k) * log1p(-p) - log(n + 1) - logBeta(k + 1, n - k + 1)),
      cdf: (k) => betaP(k + 1, n - k, p, true),
      sf: (k) => betaP(k + 1, n - k, p),
      sample: (rng) => drawBinomial(n, p, rng),
    },
    true,
  )
}

function failuresLaw(r: number, p: number, geometric: boolean) {
  checkCount(r)
  requireParam(r > 0, 'Target successes must be at least one.')
  checkChance(p, false)
  const offset = geometric ? 1 : 0
  if (p === 1) return atom(offset)
  const q = 1 - p
  requireParam(r / p < 1e12, 'Increase the success probability to keep counts in range.')
  return defineLaw(
    {
      support: [offset, Infinity],
      moments: [(r * q) / p + offset, (r * q) / (p * p), (2 - p) / sqrt(r * q), (p * p + 6 * q) / (r * q)],
      pdf: geometric
        ? (k) => p * exp((k - 1) * log1p(-p))
        : (k) => exp(r * log(p) + k * log1p(-p) - log(r + k) - logBeta(r, k + 1)),
      cdf: geometric ? (k) => -expm1(k * log1p(-p)) : (k) => betaP(r, k + 1, p),
      sf: geometric ? (k) => exp(k * log1p(-p)) : (k) => betaP(r, k + 1, p, true),
      sample: geometric
        ? (rng) => 1 + floor(log(rng()) / log1p(-p))
        : (rng) => drawPoisson((drawGamma(r, rng) * q) / p, rng),
    },
    true,
  )
}

function hyperLaw(N: number, K: number, n: number) {
  checkCount(N)
  requireParam(
    N >= 1 && K >= 0 && n >= 0 && K <= N && n <= N,
    'Choose a positive population with successes and draws between zero and its size.',
  )
  const lo = max(0, n + K - N),
    hi = min(n, K),
    size = hi - lo + 1
  if (lo === hi) return atom(lo)
  // Start at the mode and recur outwards. This avoids overflow in the
  // combinatorial factors and preserves the smaller tail at both ends.
  const mode = floor(((n + 1) * (K + 1)) / (N + 2))
  const ratio = (k: number) => ((K - k) * (n - k)) / ((k + 1) * (N - K - n + k + 1))
  const mass = new Float64Array(size),
    left = new Float64Array(size),
    right = new Float64Array(size)
  mass[mode - lo] = 1
  for (let k = mode - 1; k >= lo; k--) mass[k - lo] = mass[k - lo + 1] / ratio(k)
  for (let k = mode; k < hi; k++) mass[k - lo + 1] = mass[k - lo] * ratio(k)
  const total = mass.reduce((a, b) => a + b, 0)
  const m = (n * K) / N
  let v = 0,
    third = 0,
    fourth = 0
  for (let i = 0; i < size; i++) {
    mass[i] /= total
    left[i] = mass[i] + (i ? left[i - 1] : 0)
    const d = lo + i - m,
      w = mass[i] * d * d
    v += w
    third += w * d
    fourth += w * d * d
  }
  for (let i = size - 2; i >= 0; i--) right[i] = right[i + 1] + mass[i + 1]
  return defineLaw(
    {
      support: [lo, hi],
      domain: size <= 30 ? [lo, hi] : undefined,
      moments: [m, v, third / v ** 1.5, fourth / (v * v) - 3],
      pdf: (k) => mass[k - lo],
      cdf: (k) => left[k - lo],
      sf: (k) => right[k - lo],
    },
    true,
  )
}

export function lawFor(id: string, values: number[]): Law {
  const descriptor = families.find((f) => f.id === id)
  if (!descriptor) throw new RangeError('Unknown distribution.')
  requireParam(values.length === descriptor.params.length, 'Enter all parameters.')
  descriptor.params.forEach(({ label, integer }, i) => {
    requireParam(Number.isFinite(values[i]), label + ' must be a finite number.')
    if (integer) requireParam(Number.isSafeInteger(values[i]), label + ' must be a whole number.')
  })
  const [a, b, c] = values
  const z = (x: number) => (x - a) / b
  switch (id) {
    case 'normal':
      checkPositive(b, 'Standard deviation')
      return defineLaw({
        support: [-Infinity, Infinity],
        domain: [a - 4 * b, a + 4 * b],
        moments: [a, b * b, 0, 0],
        pdf: (x) => standardDensity(z(x)) / b,
        cdf: (x) => normalCDF(z(x)),
        sf: (x) => normalSF(z(x)),
        inverse: (p) => a + b * normalQuantile(p),
        sample: (rng) => a + b * drawNormal(rng),
      })
    case 'studentt':
      return studentLaw(a)
    case 'chisquare':
      checkShape(a, 'Degrees of freedom')
      return gammaLaw(a / 2, 2)
    case 'f':
      return fLaw(a, b)
    case 'uniform':
      requireParam(b > a, 'Upper bound must exceed lower bound.')
      return defineLaw({
        support: [a, b],
        domain: [a, b],
        moments: [(a + b) / 2, (b - a) ** 2 / 12, 0, -1.2],
        pdf: () => 1 / (b - a),
        cdf: (x) => (x - a) / (b - a),
        sf: (x) => (b - x) / (b - a),
        inverse: (p) => a + (b - a) * p,
      })
    case 'exponential':
      checkPositive(a, 'Rate')
      return defineLaw({
        support: [0, Infinity],
        domain: [0, 7.6 / a],
        moments: [1 / a, 1 / (a * a), 2, 6],
        pdf: (x) => a * exp(-a * x),
        cdf: (x) => -expm1(-a * x),
        sf: (x) => exp(-a * x),
        inverse: (p) => -log1p(-p) / a,
      })
    case 'gamma':
      checkShape(a)
      checkPositive(b, 'Scale')
      return gammaLaw(a, b)
    case 'beta':
      return betaLaw(a, b)
    case 'lognormal': {
      checkPositive(b, 'Log standard deviation')
      const s2 = b * b,
        t = exp(s2)
      return defineLaw({
        support: [0, Infinity],
        domain: [0, exp(a + min(3.29 * b, 2 * b + 0.75))],
        moments: [
          exp(a + s2 / 2),
          expm1(s2) * exp(2 * a + s2),
          (t + 2) * sqrt(expm1(s2)),
          expm1(4 * s2) + 2 * expm1(3 * s2) + 3 * expm1(2 * s2),
        ],
        pdf: (x) => (x === 0 ? 0 : standardDensity(z(log(x))) / (x * b)),
        cdf: (x) => normalCDF(z(log(x))),
        sf: (x) => normalSF(z(log(x))),
        inverse: (p) => exp(a + b * normalQuantile(p)),
        sample: (rng) => exp(a + b * drawNormal(rng)),
      })
    }
    case 'weibull':
      return weibullLaw(a, b)
    case 'cauchy': {
      checkPositive(b, 'Scale')
      const cdf = (t: number) => Math.atan2(1, -t) / PI
      return defineLaw({
        support: [-Infinity, Infinity],
        domain: [a - 12 * b, a + 12 * b],
        moments: [NaN, NaN, NaN, NaN],
        pdf: (x) => 1 / (PI * b * (1 + z(x) ** 2)),
        cdf: (x) => cdf(z(x)),
        sf: (x) => cdf(-z(x)),
        inverse: (p) => a + (b * Math.sign(p - 0.5)) / Math.tan(PI * min(p, 1 - p)),
      })
    }
    case 'logistic': {
      checkPositive(b, 'Scale')
      const cdf = (t: number) => (t > 0 ? 1 / (1 + exp(-t)) : exp(t) / (1 + exp(t)))
      return defineLaw({
        support: [-Infinity, Infinity],
        moments: [a, (b * PI) ** 2 / 3, 0, 1.2],
        pdf: (x) => (cdf(z(x)) * cdf(-z(x))) / b,
        cdf: (x) => cdf(z(x)),
        sf: (x) => cdf(-z(x)),
        inverse: (p) => a + b * (log(p) - log1p(-p)),
      })
    }
    case 'laplace': {
      checkPositive(b, 'Scale')
      const cdf = (t: number) => (t < 0 ? 0.5 * exp(t) : 1 - 0.5 * exp(-t))
      return defineLaw({
        support: [-Infinity, Infinity],
        moments: [a, 2 * b * b, 0, 3],
        pdf: (x) => exp(-abs(z(x))) / (2 * b),
        cdf: (x) => cdf(z(x)),
        sf: (x) => cdf(-z(x)),
        inverse: (p) => a + b * (p < 0.5 ? log(2 * p) : -log(2 * (1 - p))),
      })
    }
    case 'pareto':
      checkPositive(a, 'Minimum')
      checkPositive(b, 'Shape')
      return defineLaw({
        support: [a, Infinity],
        domain: [a, a * exp(min(log(15), 7.6 / b))],
        moments: [
          b > 1 ? (a * b) / (b - 1) : Infinity,
          b > 2 ? (b * (a / (b - 1)) ** 2) / (b - 2) : b > 1 ? Infinity : NaN,
          b > 3 ? (2 * (1 + b) * sqrt((b - 2) / b)) / (b - 3) : NaN,
          b > 4 ? (6 * (b ** 3 + b * b - 6 * b - 2)) / (b * (b - 3) * (b - 4)) : b > 2 ? Infinity : NaN,
        ],
        pdf: (x) => (b / x) * (a / x) ** b,
        cdf: (x) => -expm1(-b * log1p((x - a) / a)),
        sf: (x) => (a / x) ** b,
        inverse: (p) => a * exp(-log1p(-p) / b),
      })
    case 'rayleigh':
      checkPositive(a, 'Scale')
      return defineLaw({
        support: [0, Infinity],
        domain: [0, 4 * a],
        moments: [
          a * sqrt(PI / 2),
          (2 - PI / 2) * a * a,
          (2 * sqrt(PI) * (PI - 3)) / (4 - PI) ** 1.5,
          -(6 * PI * PI - 24 * PI + 16) / (4 - PI) ** 2,
        ],
        pdf: (x) => (x / a / a) * exp(-0.5 * (x / a) ** 2),
        cdf: (x) => -expm1(-0.5 * (x / a) ** 2),
        sf: (x) => exp(-0.5 * (x / a) ** 2),
        inverse: (p) => a * sqrt(-2 * log1p(-p)),
      })
    case 'triangular':
      return triangularLaw(a, b, c)
    case 'gumbel':
      checkPositive(b, 'Scale')
      return defineLaw({
        support: [-Infinity, Infinity],
        moments: [a + 0.5772156649015329 * b, (b * PI) ** 2 / 6, 1.1395470994046486, 2.4],
        pdf: (x) => exp(-z(x) - exp(-z(x))) / b,
        cdf: (x) => exp(-exp(-z(x))),
        sf: (x) => -expm1(-exp(-z(x))),
        inverse: (p) => a - b * log(-log(p)),
      })
    case 'bernoulli':
      return binomialLaw(1, a)
    case 'binomial':
      return binomialLaw(a, b)
    case 'poisson':
      requireParam(a >= 0 && a <= 1e6, 'Expected count must be between 0 and 1,000,000.')
      if (a === 0) return atom(0)
      return defineLaw(
        {
          support: [0, Infinity],
          moments: [a, a, 1 / sqrt(a), 1 / a],
          pdf: (k) => exp(k * log(a) - a - lg(k + 1)),
          cdf: (k) => gammaP(k + 1, a, true),
          sf: (k) => gammaP(k + 1, a),
          sample: (rng) => drawPoisson(a, rng),
        },
        true,
      )
    case 'geometric':
      return failuresLaw(1, a, true)
    case 'negbinomial':
      return failuresLaw(a, b, false)
    case 'hypergeometric':
      return hyperLaw(a, b, c)
    case 'discreteuniform': {
      requireParam(b >= a, 'Upper bound must be at least the lower bound.')
      if (a === b) return atom(a)
      const n = b - a + 1
      checkCount(n)
      return defineLaw(
        {
          support: [a, b],
          domain: [a, b],
          moments: [(a + b) / 2, (n * n - 1) / 12, 0, (-1.2 * (n * n + 1)) / (n * n - 1)],
          pdf: () => 1 / n,
          cdf: (k) => (k - a + 1) / n,
          sf: (k) => (b - k) / n,
        },
        true,
      )
    }
    default:
      throw new Error('Unsupported distribution.')
  }
}

export function probability(
  law: Law,
  discrete: boolean,
  mode: 'between' | 'outside' | 'left' | 'right',
  a: number,
  b: number,
) {
  if (mode === 'left') return law.cdf(b)
  const lower = discrete ? ceil(a) - 1 : a
  if (mode === 'right') return law.sf(lower)
  if (a > b || (discrete && ceil(a) > floor(b))) return mode === 'outside' ? 1 : 0
  if (mode === 'outside') return clamp(law.cdf(lower) + law.sf(b))
  if (discrete && ceil(a) === floor(b)) return law.pdf(floor(b))
  return clamp(law.cdf(lower) > 0.5 ? law.sf(lower) - law.sf(b) : law.cdf(b) - law.cdf(lower))
}
