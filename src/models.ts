import { makeCMP, fitCMP } from './countLaws'
import { fitCustom } from './fitCustom'
import {
  defineLaw,
  families,
  gammaP,
  lg,
  lawFor,
  normalCDF,
  normalQuantile,
  probability,
  seeded,
  type Law,
} from './laws'
import { makeCustom, makeDiscrete } from './customLaw'
import { makeGammaDifference, fitGammaDifference } from './gammaDifference'
import { definesLaw, lawConstructor, lawMethods } from './families'

type CountParameters = { family: 'GammaDiffPoisson' | 'CMP'; mv: boolean; lambda: number; dispersion: number }
export type Column = {
  parameters?: CountParameters
  name: string
  values: number[]
  parents: string[]
  description: string
  discrete: boolean
  exact?: Law
  numerical?: boolean
  points?: number[]
  lattice?: Lattice
  normalizer?: number
  constant?: number
  line?: number
}

type Lattice = { origin: number; step: number }
type RNG = () => number
type Gaussian = { mean: number; sources: Map<string, number> }
type Moments = [number, number, number, number]
type Expression = {
  namedLaw?: boolean
  parameters?: CountParameters
  at: (row: number) => number
  discrete: boolean
  constant?: number
  gaussian?: Gaussian
  exact?: Law
  description?: string
  numerical?: boolean
  points?: number[]
  lattice?: Lattice
  normalizer?: number
  root?: string
  family?: string
  square?: () => Law
  mixture?: Map<Law, number>
}
type Node = { op: string; args: Node[] }
function fail(message: string): never {
  throw new Error(message)
}
const fmt = (n: number) => String(+n.toPrecision(6))
const finite = (n: number) =>
  Number.isFinite(n) ? n : fail('A calculation is not finite. Check its domain and denominators.')
const identifier = /^[a-zA-Z_][a-zA-Z0-9_]*$/
const operators = new Map([
  ['<', 1],
  ['>', 1],
  ['<=', 1],
  ['>=', 1],
  ['==', 1],
  ['=', 1],
  ['!=', 1],
  ['+', 2],
  ['-', 2],
  ['*', 3],
  ['/', 3],
  ['%', 3],
  ['^', 4],
])

/** Parse a single assignment. Source text is never evaluated by JavaScript. */
function parse(line: string, known: Map<string, Expression>) {
  const clean = line
    .replaceAll('²', '^2')
    .replaceAll('³', '^3')
    .replaceAll('−', '-')
    .replaceAll('≤', '<=')
    .replaceAll('≥', '>=')
    .replaceAll('**', '^')
    .replace(/[∼〜～]/g, '~')
    .replace(/[×·⋅]/g, '*')
    .replaceAll('÷', '/')
    .replaceAll('≠', '!=')
    .replaceAll('∞', ' inf ')
    .replaceAll('ν', ' nu ')
    .replaceAll('π', ' pi ')
    .replaceAll('√', 'sqrt')
    .replaceAll('μ', ' mu ')
    .replaceAll('σ', ' sigma ')
    .replaceAll('λ', ' lambda ')
    .replaceAll('α', ' alpha ')
    .replaceAll('β', ' beta ')
    .replaceAll('θ', ' theta ')
  const tokens =
    clean.match(/(?:\d+\.?\d*|\.\d+)(?:[eE][+-]?\d+)?|[A-Za-z_][A-Za-z_0-9]*|<=|>=|==|!=|\S/g) ?? []
  if (tokens.length > 256) fail('Limit each expression to 256 tokens.')
  const [name, assignment] = tokens
  const constructor = assignment === '=' && lawConstructor.test(tokens[2])
  const root = assignment === '~' || constructor
  const localFit = root && /^fit(?:pmf|density|pdf)$/i.test(tokens[2])
  const variable = (s: string) =>
    (localFit && (s === 'a' || s === 'b')) ||
    known.has(s) ||
    ['pi', 'e', 'inf', 'infinity'].includes(s) ||
    (root && ['x', 'k', 'u', 'p'].includes(s))
  if (!name || name.length > 40 || !identifier.test(name) || !['~', '='].includes(assignment)) {
    fail('Use a name followed by ~ for a distribution or = for a calculation.')
  }
  let i = 2
  const eat = (s: string) => {
    if (tokens[i] !== s) fail('Expected “' + s + '”.')
    i++
  }
  function args(end: string, depth: number) {
    const nodes: Node[] = []
    if (tokens[i] !== end) {
      nodes.push(expression(1, depth + 1))
      while (tokens[i] === ',') {
        i++
        nodes.push(expression(1, depth + 1))
      }
    }
    eat(end)
    return nodes
  }
  function expression(min: number, depth: number): Node {
    if (depth > 32) fail('Simplify the expression or split it into more rows.')
    const s = tokens[i++]
    let n: Node
    if (s === '(') {
      n = expression(1, depth + 1)
      eat(')')
    } else if (s === '[') n = { op: 'list', args: args(']', depth) }
    else if (s === '-' || s === '+') n = { op: s, args: [expression(4, depth + 1)] }
    else if (
      s &&
      identifier.test(s) &&
      (tokens[i] === '.' || (tokens[i] === '(' && known.get(s)?.namedLaw))
    ) {
      let fn = 'pdf'
      if (tokens[i] === '.') {
        i++
        fn = tokens[i++]?.toLowerCase()
        if (!lawMethods.includes(fn)) fail('Choose a distribution method such as .pdf(x) or .cdf(x).')
      }
      eat('(')
      n = { op: '@' + fn, args: [{ op: s, args: [] }, ...args(')', depth)] }
    } else if (s && identifier.test(s) && tokens[i] === '(' && (!variable(s) || (root && i === 3))) {
      i++
      n = { op: '@' + s.toLowerCase(), args: args(')', depth) }
    } else if (s && (identifier.test(s) || Number.isFinite(Number(s)))) n = { op: s, args: [] }
    else return fail(s ? 'Unexpected “' + s + '”.' : 'Complete this expression.')
    while (i < tokens.length) {
      const next = tokens[i]
      if (next === '!') {
        i++
        n = { op: '@factorial', args: [n] }
        continue
      }
      const implicit = next === '(' || identifier.test(next)
      const op = implicit ? '*' : next
      const rank = operators.get(op) ?? 0
      if (rank < min) break
      if (!implicit) i++
      const right = expression(rank + (op === '^' ? 0 : 1), depth + 1)
      if (rank === 1 && (operators.get(tokens[i]) ?? 0) === 1) {
        const second = tokens[i++]
        n = { op: 'chain' + op + ',' + second, args: [n, right, expression(2, depth + 1)] }
        if (operators.get(tokens[i]) === 1) fail('Use at most two comparisons in an interval.')
      } else n = { op, args: [n, right] }
    }
    return n
  }
  const body = expression(1, 0)
  if (i !== tokens.length) fail('Unexpected “' + tokens[i] + '”. Use * for multiplication.')
  // Two arguments in pdf(D, x), cdf(D, x), etc. query a law instead of constructing one.
  const namedLaw = constructor && body.op.startsWith('@') && definesLaw(body.op.slice(1), body.args.length)
  return { name, body, root: assignment === '~' || namedLaw, namedLaw }
}

function arity(op: string, args: unknown[], expected: number) {
  if (args.length !== expected)
    fail(op + ' takes ' + expected + ' argument' + (expected === 1 ? '' : 's') + '.')
}

// The common Law interface uses integer support for discrete distributions.
// A scalar point mass may also be at a non-integral value.
function point(value: number): Law {
  return {
    domain: [value - 1, value + 1],
    mean: value,
    variance: 0,
    skewness: NaN,
    kurtosis: NaN,
    pdf: (x) => Number(x === value),
    cdf: (x) => Number(x >= value),
    sf: (x) => Number(x < value),
    quantile: (p) => (p >= 0 && p <= 1 ? value : NaN),
    sample: () => value,
  }
}

// Combine central moments using a shift to the overall mean. A point mass
// has no standardized skew or kurtosis but contributes zero central moments.
function weightedMoments(weights: Map<Law, number>): Moments {
  const parts = [...weights]
  const sum = (fn: (l: Law) => number) => parts.reduce((s, [law, mass]) => s + mass * fn(law), 0)
  const m = sum((l) => l.mean),
    d = (l: Law) => l.mean - m
  const v = sum((l) => l.variance + d(l) ** 2)
  const third = (l: Law) => (l.variance === 0 ? 0 : l.skewness * l.variance ** 1.5)
  const fourth = (l: Law) => (l.variance === 0 ? 0 : (l.kurtosis + 3) * l.variance ** 2)
  const t = sum((l) => third(l) + 3 * d(l) * l.variance + d(l) ** 3)
  const u = sum((l) => fourth(l) + 4 * d(l) * third(l) + 6 * d(l) ** 2 * l.variance + d(l) ** 4)
  return [m, v, t / v ** 1.5, u / v ** 2 - 3]
}

// Normalized Bernstein polynomials are finite mixtures of beta densities.
// Every weight is nonnegative, so global nonnegativity follows on [a,b].
function bernstein(a: number, b: number, weights: number[]) {
  if (!(a < b) || !Number.isFinite(b - a)) fail('Bernstein bounds must be finite and increasing.')
  if (!weights.length || weights.length > 32 || weights.some((v) => v < 0))
    fail('Use 1–32 nonnegative Bernstein weights.')
  const total = weights.reduce((s, w) => s + w, 0)
  if (!Number.isFinite(total) || total <= 0) fail('Bernstein weights must have a finite positive sum.')
  const parts = weights
    .map((w, i) => ({
      alpha: i + 1,
      beta: weights.length - i,
      mass: w / total,
      law: lawFor('beta', [i + 1, weights.length - i]),
    }))
    .filter((p) => p.mass > 0)
  const [m, v, t, u] = weightedMoments(new Map(parts.map((p) => [p.law, p.mass])))
  const w = b - a
  // The antiderivative is a degree-elevated Bernstein polynomial whose
  // coefficients are cumulative masses. Evaluate from the nearer endpoint.
  const masses = weights.map((x) => x / total)
  const left = [0],
    right = [0]
  masses.forEach((v, i) => {
    left.push(left[i] + v)
    right.push(right[i] + masses[masses.length - i - 1])
  })
  const evaluate = (cs: number[], p: number, q: number) => {
    const n = cs.length - 1,
      reverse = p > q
    const f = reverse ? q : p,
      g = reverse ? p : q
    let term = g ** n,
      s = 0
    for (let i = 0; i <= n; i++) {
      s += cs[reverse ? n - i : i] * term
      term *= (f * (n - i)) / (g * (i + 1))
    }
    return s
  }
  const exact = defineLaw({
    support: [a, b],
    domain: [a, b],
    moments: [a + m * w, v * w * w, t, u],
    pdf: (x) => (masses.length * evaluate(masses, (x - a) / w, (b - x) / w)) / w,
    cdf: (x) => evaluate(left, (x - a) / w, (b - x) / w),
    sf: (x) => evaluate(right, (b - x) / w, (x - a) / w),
    sample: (rng) => {
      let p = rng(),
        i = 0
      while (i < parts.length - 1 && p > parts[i].mass) p -= parts[i++].mass
      return a + w * parts[i].law.sample(rng)
    },
  })
  return { exact, square: () => squareBeta(exact, a, b, parts) }
}

// Convert population moments to each family's native parameter order. Use
// logs for the log-normal squared coefficient of variation, which can
// overflow or underflow even if both the mean and variance are finite.
const momentFamilies = new Set([
  'normal',
  'gamma',
  'beta',
  'lognormal',
  'uniform',
  'logistic',
  'laplace',
  'gumbel',
])
function nativeParameters(id: string, mean: number, variance: number): number[] {
  if (!Number.isFinite(mean) || !(Number.isFinite(variance) && variance > 0))
    fail('Use a finite mean and a positive finite variance.')
  const sd = Math.sqrt(variance)
  switch (id) {
    case 'normal':
      return [mean, sd]
    case 'uniform': {
      const halfWidth = sd * Math.sqrt(3)
      return [mean - halfWidth, mean + halfWidth]
    }
    case 'laplace':
      return [mean, sd / Math.SQRT2]
    case 'logistic':
      return [mean, sd * (Math.sqrt(3) / Math.PI)]
    case 'gumbel': {
      const scale = sd * (Math.sqrt(6) / Math.PI)
      return [mean - 0.5772156649015329 * scale, scale]
    }
    case 'gamma':
      if (mean <= 0) fail('GammaMV needs a positive mean.')
      return [(mean / sd) ** 2, variance / mean]
    case 'beta': {
      if (!(mean > 0 && mean < 1)) fail('BetaMV needs a mean strictly between 0 and 1.')
      const limit = mean * (1 - mean)
      if (variance >= limit) fail('BetaMV variance must be below m(1 − m).')
      const concentration = (limit - variance) / variance
      return [mean * concentration, (1 - mean) * concentration]
    }
    case 'lognormal': {
      if (mean <= 0) fail('LogNormalMV needs a positive mean.')
      const logMean = Math.log(mean)
      const ratio = Math.log(variance) - 2 * logMean
      const logVariance = Math.max(ratio, 0) + Math.log1p(Math.exp(-Math.abs(ratio)))
      return [logMean - logVariance / 2, Math.sqrt(logVariance)]
    }
    default:
      return fail('This family does not have a mean and variance parameterization.')
  }
}

function distribution(body: Node, ctx: Context): Expression {
  const { name, rng } = ctx
  if (!body.args.length && !body.op.startsWith('@')) {
    const source = ctx.expressions.get(body.op)
    const law = source?.exact
    if (!source?.namedLaw || !law)
      fail('Define ' + body.op + ' as a distribution first, for example ' + body.op + ' = PDF(x^2, 0, 1).')
    ctx.parents.add(body.op)
    return {
      ...source,
      namedLaw: false,
      root: name,
      at: () => law.sample(rng),
      description: 'Independent draw from ' + body.op + '.',
    }
  }
  const literal = (n: Node) => finite(scalar(n, ctx, 'fixed').at(0))
  if (!body.op.startsWith('@')) fail('Enter a distribution such as Normal(0, 1).')
  const id = body.op.slice(1).replaceAll('_', '')
  let canonical = id
  const args = body.args
  let exact: Law,
    discrete: boolean,
    description: string,
    gaussian: Gaussian | undefined,
    square: Expression['square']
  const countLaws = new Map<
    string,
    (a: number, b: number) => ReturnType<typeof makeGammaDifference> | ReturnType<typeof makeCMP>
  >([
    ['gammadiffpoisson', makeGammaDifference],
    ['gammadiffpoissonmv', fitGammaDifference],
    ['gammadifference', makeGammaDifference],
    ['gdpoisson', makeGammaDifference],
    ['gammadifferencemv', fitGammaDifference],
    ['gdpmv', fitGammaDifference],
    ['gdpoissonmv', fitGammaDifference],
    ['cmp', makeCMP],
    ['cmpmv', fitCMP],
    ['compoisson', makeCMP],
    ['compoissonmv', fitCMP],
  ])
  const buildCount = countLaws.get(id)
  if (buildCount) {
    arity(id, args, 2)
    const result = buildCount(literal(args[0]), literal(args[1]))
    const { law, points, numerical, description, normalizer } = result
    const mv = id.endsWith('mv')
    return {
      parameters:
        'theta' in result
          ? { family: 'GammaDiffPoisson', mv, lambda: law.mean, dispersion: result.theta }
          : { family: 'CMP', mv, lambda: result.lambda, dispersion: result.nu },
      root: name,
      family: id,
      at: () => law.sample(rng),
      discrete: true,
      exact: law,
      points,
      numerical,
      description,
      normalizer,
    }
  }
  if (id === 'discrete' || id === 'categorical') {
    if (args.length !== 1 && args.length !== 2) fail('Use Discrete([locations], [weights]).')
    if (args.some((n) => n.op !== 'list' || !n.args.length)) fail('Place locations and weights inside [ ].')
    const xs = args[0].args.map(literal)
    const weights = args[1] ? args[1].args.map(literal) : xs.map(() => 1)
    const { law, ...info } = makeDiscrete(xs, weights)
    return { ...info, root: name, family: id, at: () => law.sample(rng), discrete: true, exact: law }
  }
  if (id === 'fitpmf' || id === 'fitdensity' || id === 'fitpdf') {
    const kind = id === 'fitpmf' ? 'pmf' : 'density'
    arity(kind === 'pmf' ? 'FitPMF' : 'FitDensity', args, 7)
    // The local coefficient slots are private to this kernel. Its support,
    // target moments and starting guesses still use the enclosing model.
    const local = { a: 0, b: 0 }
    const evaluate = scalar(args[0], ctx, kind === 'pmf' ? ['k'] : ['x'], local).at
    const weight = (x: number, a: number, b: number) => {
      local.a = a
      local.b = b
      return evaluate(x)
    }
    const [lo, hi, m, v, a0, b0] = args.slice(1).map(literal)
    const { law, numerical, points, normalizer, description } = fitCustom(kind, weight, lo, hi, m, v, a0, b0)
    return {
      root: name,
      family: id,
      at: () => law.sample(rng),
      discrete: kind === 'pmf',
      exact: law,
      points,
      numerical,
      description,
      normalizer,
    }
  }
  const kind = id === 'pdf' ? 'density' : id
  if (kind === 'density' || kind === 'pmf' || kind === 'cdf' || kind === 'quantile') {
    if (kind === 'quantile') arity('Quantile', args, 1)
    else if (kind === 'pmf' || args.length !== 1) arity(kind, args, 3)
    const inputs = kind === 'quantile' ? ['p', 'u'] : kind === 'pmf' ? ['k'] : ['x']
    const fn = scalar(args[0], ctx, inputs).at
    const lo = kind === 'quantile' ? 0 : args[1] ? scalar(args[1], ctx, 'fixed').at(0) : -Infinity
    const hi = kind === 'quantile' ? 1 : args[2] ? scalar(args[2], ctx, 'fixed').at(0) : Infinity
    const { law, ...info } = makeCustom(kind, fn, lo, hi)
    return {
      ...info,
      root: name,
      family: id,
      at: () => law.sample(rng),
      discrete: kind === 'pmf' || !!info.points,
      exact: law,
    }
  }
  if (id === 'pointmass') {
    arity('PointMass', args, 1)
    exact = point(literal(args[0]))
    discrete = true
    description = 'Point mass at ' + fmt(exact.mean) + '.'
  } else if (id === 'bernstein') {
    arity('Bernstein', args, 3)
    if (args[2].op !== 'list' || !args[2].args.length) fail('Place Bernstein weights inside [ ].')
    const custom = bernstein(literal(args[0]), literal(args[1]), args[2].args.map(literal))
    exact = custom.exact
    square = custom.square
    discrete = false
    description = 'Normalized Bernstein density · weighted beta components.'
  } else {
    const aliases = new Map([
      ['chisquared', 'chisquare'],
      ['negativebinomial', 'negbinomial'],
      ['negbin', 'negbinomial'],
      ['gaussian', 'normal'],
      ['n', 'normal'],
      ['unif', 'uniform'],
      ['exp', 'exponential'],
      ['pois', 'poisson'],
      ['binom', 'binomial'],
      ['t', 'studentt'],
    ])
    const mv = id.endsWith('mv') && momentFamilies.has(id.slice(0, -2))
    const familyId = mv ? id.slice(0, -2) : (aliases.get(id) ?? id)
    canonical = familyId
    const f = families.find((f) => f.id === familyId) ?? fail('Unknown distribution “' + id + '”.')
    arity(f.name, args, f.params.length)
    const params = args.map((n) => compile(n, ctx))
    if (params.some((a) => a.constant === undefined)) {
      if (mv) fail('Use constant mean and variance parameters for ' + f.name + 'MV.')
      return conditional(f, params, ctx)
    }
    const input = params.map((a) => a.constant!)
    const values = mv ? nativeParameters(f.id, input[0], input[1]) : input
    exact = lawFor(f.id, values)
    if (
      mv &&
      (!Number.isFinite(exact.mean) ||
        !Number.isFinite(exact.variance) ||
        Math.abs(exact.mean - input[0]) > 1e-10 * Math.max(Math.sqrt(input[1]), Math.abs(input[0])) ||
        Math.abs(exact.variance / input[1] - 1) > 1e-9)
    )
      fail('Cannot resolve these moments at this precision. Rescale the variable.')
    discrete = f.discrete
    description = mv
      ? f.name +
        ' · ' +
        f.params.map((p, i) => p.symbol + ' = ' + fmt(values[i])).join(', ') +
        ' from the target moments.'
      : f.name + ' · independent draws.'
    if (f.id === 'poisson') description = 'λ = ' + fmt(values[0]) + ' · Mean = variance'
    if (f.id === 'normal') gaussian = { mean: values[0], sources: new Map([[name, values[1]]]) }
    if (f.id === 'uniform')
      square = () => squareBeta(exact, values[0], values[1], [{ alpha: 1, beta: 1, mass: 1 }])
    if (f.id === 'beta')
      square = () => squareBeta(exact, 0, 1, [{ alpha: values[0], beta: values[1], mass: 1 }])
    if (f.id === 'studentt') square = () => lawFor('f', [1, values[0]])
    if (f.id === 'exponential') square = () => lawFor('weibull', [0.5, 1 / values[0] ** 2])
    if (f.id === 'lognormal') square = () => lawFor('lognormal', [2 * values[0], 2 * values[1]])
  }
  return {
    at: () => exact.sample(rng),
    discrete,
    description,
    gaussian,
    exact,
    root: name,
    square,
    family: canonical,
    points: id === 'pointmass' ? [exact.mean] : undefined,
  }
}

// A conditional draw has its own noise stream. Retain the parent loadings
// when a normal conditional has a Gaussian mean and fixed standard deviation.
function conditional(f: (typeof families)[number], params: Expression[], ctx: Context): Expression {
  const { rng, name } = ctx
  const [a, b] = params
  const description = 'Conditional ' + f.name + ' · parameters evaluated on each parent draw.'
  const base = { discrete: f.discrete, description, root: name }
  const positive = (v: number) =>
    v > 0 && Number.isFinite(v)
      ? v
      : fail('Conditional ' + f.name + ' needs a finite positive scale or rate on every draw.')
  if (f.id === 'normal' || f.id === 'lognormal') {
    const standard = lawFor('normal', [0, 1])
    const at = (i: number) => a.at(i) + positive(b.at(i)) * standard.sample(rng)
    if (f.id === 'lognormal') return { ...base, at: (i) => Math.exp(at(i)) }
    if (a.gaussian && b.constant !== undefined) {
      const noise = { mean: 0, sources: new Map([[name, positive(b.constant)]]) }
      return {
        ...base,
        ...gaussianExpression(gaussianSum(a.gaussian, noise, 1), at),
        description: description + ' Gaussian marginal.',
      }
    }
    return { ...base, at }
  }
  if (f.id === 'bernoulli') {
    const at = (i: number) => {
      const p = a.at(i)
      if (!(p >= 0 && p <= 1)) fail('Conditional Bernoulli probabilities must be in [0, 1] on every draw.')
      return Number(rng() < p)
    }
    const l = a.exact
    if (l && l.quantile(0) >= 0 && l.quantile(1) <= 1 && l.mean >= 0 && l.mean <= 1) {
      return {
        ...base,
        at,
        exact: lawFor('bernoulli', [l.mean]),
        description: description + ' Marginal success probability E[p].',
      }
    }
    return { ...base, at }
  }
  if (f.id === 'uniform')
    return {
      ...base,
      at: (i) => {
        const lo = a.at(i),
          hi = b.at(i)
        if (!(hi > lo)) fail('Conditional Uniform bounds must be increasing on every draw.')
        return lo + (hi - lo) * rng()
      },
    }
  if (f.id === 'exponential') return { ...base, at: (i) => -Math.log(rng()) / positive(a.at(i)) }
  if (f.id === 'poisson' || f.id === 'binomial') {
    // Reuse a sparse parameter grid without retaining one Law per draw.
    const cache = new Map<string, Law>()
    ctx.reserve(20)
    return {
      ...base,
      at: (i) => {
        const values = params.map((p) => p.at(i)),
          key = values.join(',')
        let law = cache.get(key)
        if (!law) {
          law = lawFor(f.id, values)
          if (cache.size < 128) cache.set(key, law)
        }
        return law.sample(rng)
      },
    }
  }
  return fail(
    f.name +
      ' needs constant parameters. Use Normal, LogNormal, Bernoulli, Uniform, Exponential, Binomial or Poisson for conditional draws.',
  )
}

function variance(g: Gaussian) {
  return [...g.sources.values()].reduce((v, x) => v + x * x, 0)
}
function gaussianSum(a: Gaussian, b: Gaussian, sign: number): Gaussian {
  // Coefficients are combined by the identity of each independent source
  // before squaring. Repeated appearances of X reuse its realization.
  const sources = new Map(a.sources)
  for (const [k, v] of b.sources) sources.set(k, (sources.get(k) ?? 0) + sign * v)
  return { mean: a.mean + sign * b.mean, sources }
}
function scale(g: Gaussian, k: number): Gaussian {
  return { mean: g.mean * k, sources: new Map([...g.sources].map(([key, v]) => [key, k * v])) }
}
function gaussianExpression(g: Gaussian, at: Expression['at']): Expression {
  const v = variance(g)
  const exact = v === 0 ? point(g.mean) : lawFor('normal', [g.mean, Math.sqrt(v)])
  const description =
    v === 0
      ? 'Constant after cancellation of shared sources.'
      : 'Normal(' +
        fmt(g.mean) +
        ', ' +
        fmt(Math.sqrt(v)) +
        ') · shared terms combine before computing variance.'
  return { at, discrete: v === 0, gaussian: g, exact, description }
}

function squareNormal(g: Gaussian): Law {
  const m = g.mean,
    v = variance(g)
  if (!v) return point(m * m)
  const s = Math.sqrt(v),
    l = lawFor('normal', [m, s]),
    lambda = (m * m) / v
  const variance2 = 2 * v * (v + 2 * m * m)
  return squareContinuous(l, [
    m * m + v,
    variance2,
    (8 * (1 + 3 * lambda)) / (2 + 4 * lambda) ** 1.5,
    (48 * (1 + 4 * lambda)) / (2 + 4 * lambda) ** 2,
  ])
}

function squareContinuous(l: Law, moments: Moments, atZero = Infinity): Law {
  const image = (a: number, b: number): [number, number] => [Math.max(a, -b, 0) ** 2, Math.max(-a, b) ** 2]
  return defineLaw({
    support: image(l.quantile(0), l.quantile(1)),
    domain: image(...l.domain),
    moments,
    pdf: (y) => {
      const r = Math.sqrt(y)
      return y === 0 ? atZero : (l.pdf(-r) + l.pdf(r)) / (2 * r)
    },
    cdf: (y) => probability(l, false, 'between', -Math.sqrt(y), Math.sqrt(y)),
    sf: (y) => probability(l, false, 'outside', -Math.sqrt(y), Math.sqrt(y)),
    sample: (rng) => l.sample(rng) ** 2,
  })
}

// For R = 2 Beta(α,β) − 1 the integration by parts recurrence is
// (α+β+k) E[R^(k+1)] = (α−β) E[R^k] + k E[R^(k−1)].
// Integrate powers of the centered square as polynomials in R.
function squareBeta(
  source: Law,
  lo: number,
  hi: number,
  parts: { alpha: number; beta: number; mass: number }[],
) {
  const powers = Array<number>(9).fill(0)
  for (const { alpha, beta, mass } of parts) {
    let prev = 0,
      value = 1
    for (let k = 0; k <= 8; k++) {
      powers[k] += mass * value
      const next = ((alpha - beta) * value + k * prev) / (alpha + beta + k)
      prev = value
      value = next
    }
  }
  const half = (hi - lo) / 2,
    center = lo + half
  const s = 2 * center * half,
    t = half * half
  const offset = s * powers[1] + t * powers[2]
  const moments = []
  let coefficients = [1]
  for (let k = 1; k <= 4; k++) {
    coefficients = Array.from(
      { length: 2 * k + 1 },
      (_, i) =>
        -offset * (coefficients[i] ?? 0) + s * (coefficients[i - 1] ?? 0) + t * (coefficients[i - 2] ?? 0),
    )
    moments.push(coefficients.reduce((a, x, i) => a + x * powers[i], 0))
  }
  const [, v, third, fourth] = moments
  const atZero =
    lo !== 0 && hi !== 0
      ? Infinity
      : parts.reduce((total, { alpha, beta, mass }) => {
          const [a, b] = lo === 0 ? [alpha, beta] : [beta, alpha]
          return total + (a < 2 ? Infinity : a > 2 ? 0 : (mass * b * (b + 1)) / (2 * (hi - lo) ** 2))
        }, 0)
  return squareContinuous(
    source,
    [center * center + offset, v, third / v ** 1.5, fourth / (v * v) - 3],
    atZero,
  )
}

function constant(x: number): Expression {
  finite(x)
  return {
    at: () => x,
    constant: x,
    discrete: true,
    gaussian: { mean: x, sources: new Map() },
    exact: point(x),
    description: 'Constant.',
  }
}

type Binary = (x: number, y: number) => number
const binary = new Map<string, Binary>([
  ['+', (x, y) => x + y],
  ['-', (x, y) => x - y],
  ['*', (x, y) => x * y],
  ['/', (x, y) => x / y],
  ['%', (x, y) => x % y],
  ['^', Math.pow],
  ['<', (x, y) => +(x < y)],
  ['<=', (x, y) => +(x <= y)],
  ['>', (x, y) => +(x > y)],
  ['>=', (x, y) => +(x >= y)],
  ['=', (x, y) => +(x === y)],
  ['==', (x, y) => +(x === y)],
  ['!=', (x, y) => +(x !== y)],
])
const unary = new Map<string, (x: number) => number>([
  ['abs', Math.abs],
  ['exp', Math.exp],
  ['log', Math.log],
  ['ln', Math.log],
  ['sqrt', Math.sqrt],
  ['indicator', (x) => +(x !== 0)],
  ['i', (x) => +(x !== 0)],
  ['sin', Math.sin],
  ['tan', Math.tan],
  ['asin', Math.asin],
  ['acos', Math.acos],
  ['atan', Math.atan],
  ['sinh', Math.sinh],
  ['cosh', Math.cosh],
  ['tanh', Math.tanh],
  ['asinh', Math.asinh],
  ['acosh', Math.acosh],
  ['atanh', Math.atanh],
  ['cbrt', Math.cbrt],
  ['log10', Math.log10],
  ['log2', Math.log2],
  ['log1p', Math.log1p],
  ['expm1', Math.expm1],
  ['sigmoid', (x) => 1 / (1 + Math.exp(-x))],
  ['logistic', (x) => 1 / (1 + Math.exp(-x))],
  ['logit', (x) => Math.log(x) - Math.log1p(-x)],
  ['sign', Math.sign],
  ['phi', normalCDF],
  ['normalcdf', normalCDF],
  ['normalpdf', (x) => Math.exp(-0.5 * x * x) / Math.sqrt(2 * Math.PI)],
  ['normalquantile', normalQuantile],
  ['erf', (x) => 2 * normalCDF(Math.SQRT2 * x) - 1],
  ['loggamma', (x) => (Number.isFinite(x) && x > 0 ? lg(x) : NaN)],
  ['gamma', (x) => (Number.isFinite(x) && x > 0 ? Math.exp(lg(x)) : NaN)],
  ['logfactorial', (k) => (Number.isSafeInteger(k) && k >= 0 ? lg(k + 1) : NaN)],
  [
    'factorial',
    (x) => {
      if (!Number.isSafeInteger(x) || x < 0 || x > 170) return NaN
      let y = 1
      for (let i = 2; i <= x; i++) y *= i
      return y
    },
  ],
  ['cos', Math.cos],
  ['floor', Math.floor],
  ['ceil', Math.ceil],
  ['round', Math.round],
])

const constants = new Map([
  ['e', Math.E],
  ['pi', Math.PI],
  ['PI', Math.PI],
  ['inf', Infinity],
  ['Inf', Infinity],
  ['Infinity', Infinity],
  ['infinity', Infinity],
])
const pairFunctions = new Map<string, Binary>([
  ['pow', Math.pow],
  ['hypot', Math.hypot],
  ['atan2', Math.atan2],
  ['mod', (a, b) => a % b],
  ['gammap', (a, x) => (a > 0 && Number.isFinite(a) && x >= 0 ? gammaP(a, x) : NaN)],
  ['gammaq', (a, x) => (a > 0 && Number.isFinite(a) && x >= 0 ? gammaP(a, x, true) : NaN)],
  [
    'choose',
    (n, k) => {
      if (!Number.isSafeInteger(n) || !Number.isSafeInteger(k) || k < 0 || k > n || n > 1000) return NaN
      let x = 1
      for (let i = 1; i <= Math.min(k, n - k); i++) x *= (n - i + 1) / i
      return x
    },
  ],
])

function isLawQuery(op: string) {
  return op.startsWith('@') && lawMethods.includes(op.slice(1))
}

// A pure scalar evaluator for law formulae, fixed bounds and lazy branches.
// Local arguments range over x, k, p, or u. In a row expression the argument
// is the row index instead, so no draws are regenerated on repeated references.
type Scalar = { at: Expression['at']; discrete: boolean; fixed: boolean }
function scalar(
  n: Node,
  ctx: Context,
  scope: 'row' | 'fixed' | string[],
  fit?: { a: number; b: number },
): Scalar {
  ctx.reserve(1)
  const { op, args } = n
  const literal = (v: number): Scalar => ({ at: () => v, discrete: true, fixed: true })
  if (op === 'list') return fail('Use a scalar in this expression.')
  if (isLawQuery(op)) {
    const fn = op.slice(1)
    const moment = ['mean', 'variance', 'sd', 'median'].includes(fn)
    arity(fn, args, moment ? 1 : 2)
    const name = args[0].op
    const source = ctx.expressions.get(name)
    const law = source?.exact
    if (!source || !law) fail('Use a previously defined distribution with ' + fn + '.')
    ctx.parents.add(name)
    if (fn === 'mean') return literal(law.mean)
    if (fn === 'variance') return literal(law.variance)
    if (fn === 'sd') return literal(Math.sqrt(law.variance))
    if (fn === 'median') return literal(law.quantile(0.5))
    if (fn === 'pmf' && !source.discrete) fail('Use pdf for a density.')
    const param = scalar(args[1], ctx, scope, fit)
    const read = fn === 'cdf' ? law.cdf : fn === 'sf' ? law.sf : fn === 'quantile' ? law.quantile : law.pdf
    return {
      fixed: param.fixed,
      discrete: fn === 'quantile' ? source.discrete : param.discrete,
      at: (i) => {
        const x = param.at(i)
        if (fn === 'quantile' && !(x >= 0 && x <= 1)) fail('A quantile probability must be between 0 and 1.')
        return read(x)
      },
    }
  }
  if (!args.length && !op.startsWith('@')) {
    if (Number.isFinite(Number(op))) return literal(Number(op))
    if (fit && (op === 'a' || op === 'b')) return { at: () => fit[op], fixed: false, discrete: false }
    const ref = ctx.expressions.get(op)
    if (Array.isArray(scope) && (scope.includes(op) || (!ref && ['x', 'k', 'p', 'u'].includes(op))))
      return { at: (z) => z, discrete: scope[0] === 'k', fixed: false }
    if (ref) {
      ctx.parents.add(op)
      if (ref.constant !== undefined) return literal(ref.constant)
      if (scope !== 'row')
        fail('“' + op + '” is random. Custom functions and bounds require fixed parameters.')
      return { at: ref.at, discrete: ref.discrete, fixed: false }
    }
    if (constants.has(op)) return literal(constants.get(op)!)
    return fail('Define “' + op + '” on an earlier line.')
  }
  const parts = args.map((a) => scalar(a, ctx, scope, fit))
  const [a, b, c] = parts
  const fixed = parts.every((p) => p.fixed)
  const result = (at: Expression['at'], discrete = parts.every((p) => p.discrete)) => ({
    at,
    discrete,
    fixed,
  })
  if (binary.has(op)) {
    if (args.length === 1) return op === '-' ? result((i) => -a.at(i)) : a
    const f = binary.get(op)!
    return result((i) => f(a.at(i), b.at(i)), operators.get(op) === 1 || (a.discrete && b.discrete))
  }
  if (op.startsWith('chain')) {
    const [left, right] = op.slice(5).split(',')
    const l = binary.get(left)!,
      r = binary.get(right)!
    return result((i) => {
      const y = b.at(i)
      return l(a.at(i), y) * r(y, c.at(i))
    }, true)
  }
  const fn = op.slice(1)
  if (fn === 'if' || fn === 'where') {
    arity(fn, args, 3)
    return result((i) => (finite(a.at(i)) !== 0 ? b.at(i) : c.at(i)), b.discrete && c.discrete)
  }
  if (fn === 'min' || fn === 'max') {
    if (args.length < 2) fail(fn + ' needs at least two arguments.')
    const f = fn === 'max' ? Math.max : Math.min
    return result((i) => parts.reduce((u, p) => f(u, p.at(i)), fn === 'max' ? -Infinity : Infinity))
  }
  if (pairFunctions.has(fn)) {
    arity(fn, args, 2)
    const f = pairFunctions.get(fn)!
    return result((i) => f(a.at(i), b.at(i)))
  }
  const f = unary.get(fn) ?? fail('Unknown scalar function “' + fn + '”.')
  arity(fn, args, 1)
  return result(
    (i) => f(a.at(i)),
    a.discrete || ['floor', 'ceil', 'round', 'sign', 'indicator', 'i'].includes(fn),
  )
}

function indicator(at: Expression['at'], p?: number): Expression {
  const exact =
    p !== undefined && Number.isFinite(p) ? lawFor('bernoulli', [Math.min(1, Math.max(0, p))]) : undefined
  return { at, discrete: true, exact, description: 'Indicator · 1 when true, 0 otherwise.' }
}

const swapped: Record<string, string> = {
  '>': '<',
  '>=': '<=',
  '<': '>',
  '<=': '>=',
  '=': '=',
  '==': '==',
  '!=': '!=',
}
// Custom discrete supports need not lie on an integer lattice. Sum the
// selected atoms directly (also preserves small mass at a tail boundary).
function eventMass(l: Law, points: number[], include: (value: number) => number) {
  let sum = 0,
    correction = 0
  for (const x of points) {
    if (!include(x)) continue
    const term = l.pdf(x) - correction
    const next = sum + term
    correction = next - sum - term
    sum = next
  }
  return sum
}
function latticeFloor(lattice: Lattice, x: number, strict = false) {
  const { origin, step } = lattice
  if (x === Infinity) return Infinity
  if (x < origin || (strict && x === origin)) return -1
  const k = Math.round((x - origin) / step)
  const point = origin + k * step
  return point > x || (strict && point === x) ? k - 1 : k
}

function compareValue(
  l: Law,
  discrete: boolean,
  op: string,
  x: number,
  points?: number[],
  lattice?: Lattice,
) {
  if (lattice && (op === '<' || op === '>=')) {
    const k = latticeFloor(lattice, x, true)
    const prev = k < 0 ? -Infinity : lattice.origin + k * lattice.step
    return op === '<' ? l.cdf(prev) : l.sf(prev)
  }
  if (points) return eventMass(l, points, (v) => binary.get(op)!(v, x))
  if (l.variance === 0) return binary.get(op)!(l.mean, x)
  switch (op) {
    case '<':
      return l.cdf(discrete ? Math.ceil(x) - 1 : x)
    case '<=':
      return l.cdf(x)
    case '>':
      return l.sf(x)
    case '>=':
      return l.sf(discrete ? Math.ceil(x) - 1 : x)
    case '=':
    case '==':
      return discrete ? l.pdf(x) : 0
    case '!=':
      return discrete ? 1 - l.pdf(x) : 1
  }
}

function interval(a: Expression, b: Expression, c: Expression, op1: string, op2: string): number | undefined {
  if (op1.startsWith('>') && op2.startsWith('>')) return interval(c, b, a, swapped[op2], swapped[op1])
  if (
    !op1.startsWith('<') ||
    !op2.startsWith('<') ||
    !b.exact ||
    a.constant === undefined ||
    c.constant === undefined
  )
    return
  if (b.points)
    return eventMass(
      b.exact,
      b.points,
      (v) => binary.get(op1)!(a.constant!, v) * binary.get(op2)!(v, c.constant!),
    )
  if (b.lattice) {
    const l = b.lattice
    const before = latticeFloor(l, a.constant, op1 === '<='),
      end = latticeFloor(l, c.constant, op2 === '<')
    if (end <= before) return 0
    const lower = before < 0 ? -Infinity : l.origin + before * l.step,
      upper = l.origin + end * l.step
    if (end === before + 1) return b.exact.pdf(upper)
    return b.exact.cdf(lower) > 0.5
      ? b.exact.sf(lower) - b.exact.sf(upper)
      : b.exact.cdf(upper) - b.exact.cdf(lower)
  }
  if (b.exact.variance === 0)
    return binary.get(op1)!(a.constant, b.exact.mean) * binary.get(op2)!(b.exact.mean, c.constant)
  const lo = b.discrete && op1 === '<' ? Math.floor(a.constant) + 1 : a.constant
  const hi = b.discrete && op2 === '<' ? Math.ceil(c.constant) - 1 : c.constant
  return probability(b.exact, b.discrete, 'between', lo, hi)
}

// For y = s*x + t the inverse map changes orientation when s is negative.
function affineContinuous(source: Expression, s: number, t: number, at: Expression['at']): Expression {
  if (s === 0) return constant(t)
  const l = source.exact!
  const y = (x: number) => s * x + t,
    x = (v: number) => (v - t) / s
  const image = (a: number, b: number): [number, number] => (s > 0 ? [y(a), y(b)] : [y(b), y(a)])
  const exact = defineLaw({
    support: image(l.quantile(0), l.quantile(1)),
    domain: image(...l.domain),
    moments: [y(l.mean), s * s * l.variance, Math.sign(s) * l.skewness, l.kurtosis],
    pdf: (v) => l.pdf(x(v)) / Math.abs(s),
    cdf: (v) => (s > 0 ? l.cdf(x(v)) : l.sf(x(v))),
    sf: (v) => (s > 0 ? l.sf(x(v)) : l.cdf(x(v))),
    sample: (r) => y(l.sample(r)),
  })
  return {
    at,
    discrete: false,
    exact,
    description: 'Affine transform · density divided by the absolute scale.',
    numerical: source.numerical,
  }
}

function finiteImage(source: Expression, fn: (x: number) => number, at: Expression['at']): Expression {
  const { law, points } = makeDiscrete(source.points!.map(fn), source.points!.map(source.exact!.pdf))
  return {
    at,
    discrete: true,
    exact: law,
    points,
    description: 'Finite transform · equal outputs share their combined mass.',
  }
}

// Change location and scale without drawing a fresh random variable. In
// particular, the noise terms in a Gaussian must keep their original keys.
function matchMoments(source: Expression, m: number, v: number): Expression {
  const law =
    source.exact ?? fail('moments needs a known law. A sample estimate cannot fix population moments.')
  if (!Number.isFinite(law.mean) || !Number.isFinite(law.variance) || law.variance <= 0)
    fail('moments needs a finite mean and a positive finite variance.')
  if (!Number.isFinite(m) || !Number.isFinite(v) || v < 0)
    fail('Use a finite target mean and nonnegative finite variance.')
  if (v === 0) return constant(m)
  const s = Math.sqrt(v) / Math.sqrt(law.variance)
  if (!(s > 0 && Number.isFinite(s))) fail('The requested scale exceeds numerical limits.')
  const y = (x: number) => m + s * (x - law.mean)
  const at = (i: number) => y(source.at(i))
  const description = 'Affine transform with mean ' + fmt(m) + ' and variance ' + fmt(v) + '.'
  if (source.gaussian) {
    const g = scale(source.gaussian, s)
    g.mean = m
    return { ...gaussianExpression(g, at), description }
  }
  if (!source.discrete) {
    const result = affineContinuous(source, s, m - s * law.mean, at)
    return { ...result, description }
  }
  if (source.points) {
    const result = finiteImage(source, y, at)
    if (result.points?.length !== source.points.length)
      fail('Some transformed points coincide at this precision.')
    return { ...result, description: description + ' The support points shift and scale with the draws.' }
  }
  // An unbounded lattice cannot be represented by an enumerated list or
  // rounded to integers. Use index arithmetic for its exact scaled atoms.
  const input = source.lattice ?? { origin: law.quantile(0), step: 1 }
  const lattice = { origin: y(input.origin), step: s * input.step }
  const { origin, step } = lattice
  if (!Number.isFinite(origin + step) || origin + step <= origin)
    fail('The transformed lattice is too fine to represent.')
  const convert = (x: number) => origin + step * Math.round((x - input.origin) / input.step)
  const sourceAt = (k: number) => (k < 0 ? -Infinity : input.origin + k * input.step)
  const inverse = (x: number) => sourceAt(latticeFloor(lattice, x))
  const exact = defineLaw({
    support: [origin, convert(law.quantile(1))],
    domain: [y(law.domain[0]), y(law.domain[1])],
    moments: [m, v, law.skewness, law.kurtosis],
    pdf: (x) => {
      const k = Math.round((x - origin) / step)
      return origin + step * k === x ? law.pdf(sourceAt(k)) : 0
    },
    cdf: (x) => law.cdf(inverse(x)),
    sf: (x) => law.sf(inverse(x)),
    inverse: (p) => convert(law.quantile(p)),
    sample: (r) => convert(law.sample(r)),
  })
  return {
    at: (i) => convert(source.at(i)),
    exact,
    lattice,
    discrete: true,
    description: description + ' The support starts at ' + fmt(origin) + ' with spacing ' + fmt(step) + '.',
  }
}

function combine(op: string, a: Expression, b: Expression): Expression {
  const fn = binary.get(op)!
  const at = (i: number) => finite(fn(a.at(i), b.at(i)))
  if (a.constant !== undefined && b.constant !== undefined) return constant(at(0))
  if (operators.get(op) === 1) {
    if (a.exact && b.constant !== undefined)
      return indicator(at, compareValue(a.exact, a.discrete, op, b.constant, a.points, a.lattice))
    if (b.exact && a.constant !== undefined)
      return indicator(at, compareValue(b.exact, b.discrete, swapped[op], a.constant, b.points, b.lattice))
    if (a.gaussian && b.gaussian) {
      const diff = gaussianExpression(gaussianSum(a.gaussian, b.gaussian, -1), () => 0)
      return indicator(at, compareValue(diff.exact!, diff.discrete, op, 0))
    }
    return indicator(at)
  }
  if (a.gaussian && b.gaussian) {
    if (op === '+' || op === '-')
      return gaussianExpression(gaussianSum(a.gaussian, b.gaussian, op === '+' ? 1 : -1), at)
    if (op === '*' && a.constant !== undefined) return gaussianExpression(scale(b.gaussian, a.constant), at)
    if ((op === '*' || op === '/') && b.constant !== undefined) {
      return gaussianExpression(scale(a.gaussian, op === '*' ? b.constant : finite(1 / b.constant)), at)
    }
    if ((op === '^' && b.constant === 2) || (op === '*' && a.gaussian === b.gaussian)) {
      const v = variance(a.gaussian)
      if (v === 0) return constant(a.gaussian.mean ** 2)
      const lambda = a.gaussian.mean ** 2 / v
      const scaleText = v === 1 ? '' : fmt(v) + ' × '
      const density = lambda === 0 ? 'χ²(1)' : 'noncentral χ²(1, λ = ' + fmt(lambda) + ')'
      return {
        at,
        discrete: false,
        exact: squareNormal(a.gaussian),
        description: scaleText + density + ' · both inverse branches ±√y contribute.',
      }
    }
  }
  if (a.points && a.exact && (b.constant !== undefined || a === b))
    return finiteImage(a, (v) => fn(v, b.constant ?? v), at)
  if (b.points && b.exact && a.constant !== undefined) return finiteImage(b, (v) => fn(a.constant!, v), at)
  if (a.square && ((op === '^' && b.constant === 2) || (op === '*' && a === b))) {
    return {
      at,
      discrete: false,
      exact: a.square(),
      description: 'Square · sum over the supported inverse branches ±√y.',
    }
  }
  if (
    a.exact &&
    !a.discrete &&
    a.numerical &&
    ((op === '^' && b.constant === 2) || (op === '*' && a === b))
  ) {
    // E[X²] and Var[X²] from the first four central moments. The third
    // and fourth moments of X² need higher orders and stay unavailable.
    const l = a.exact,
      m = l.mean,
      v = l.variance
    const w = 4 * m * m * v + 4 * m * l.skewness * v ** 1.5 + (l.kurtosis + 2) * v * v
    const exact = squareContinuous(l, [m * m + v, w >= 0 ? w : NaN, NaN, NaN], l.pdf(0) > 0 ? Infinity : NaN)
    return {
      at,
      discrete: false,
      exact,
      numerical: true,
      description: 'Square · numerical probabilities from both inverse branches.',
    }
  }
  if (a.exact && !a.discrete && b.constant !== undefined) {
    const k = b.constant
    if (op === '+' || op === '-') return affineContinuous(a, 1, op === '+' ? k : -k, at)
    if (op === '*' || op === '/') return affineContinuous(a, op === '*' ? k : finite(1 / k), 0, at)
  }
  if (b.exact && !b.discrete && a.constant !== undefined) {
    if (op === '+' || op === '-') return affineContinuous(b, op === '+' ? 1 : -1, a.constant, at)
    if (op === '*') return affineContinuous(b, a.constant, 0, at)
  }
  return { at, discrete: a.discrete && b.discrete }
}

function mixture(a: Expression, b: Expression, w: number, rng: RNG): Expression {
  if (w < 0 || w > 1) return fail('Mixture weight must be between 0 and 1.')
  if (w === 0 || w === 1)
    return { ...(w === 1 ? a : b), description: 'Only the branch with weight 1 contributes.' }
  const discrete = a.discrete && b.discrete
  const expr: Expression = {
    at: (i) => (rng() < w ? a.at(i) : b.at(i)),
    discrete,
    description:
      'Independent selector · first branch with probability ' + fmt(w) + ', second with ' + fmt(1 - w) + '.',
  }
  // A single ordinate cannot represent both an atom and a density. Keep
  // that combination as samples rather than putting the measures on one axis.
  if (!a.exact || !b.exact || a.discrete !== b.discrete) return expr
  if (a.lattice || b.lattice) return expr
  if (a.points && b.points) {
    if (a.points.length + b.points.length > 50000) return expr
    const { law, points } = makeDiscrete(
      [...a.points, ...b.points],
      [...a.points.map((x) => w * a.exact!.pdf(x)), ...b.points.map((x) => (1 - w) * b.exact!.pdf(x))],
    )
    return { ...expr, exact: law, points }
  }
  if (a.points?.some((x) => !Number.isSafeInteger(x)) || b.points?.some((x) => !Number.isSafeInteger(x)))
    return expr
  // Flatten mixtures of roots. Do not expand an unbounded analytical tree
  // through nested transforms of mixtures.
  if ((!a.root && !a.mixture) || (!b.root && !b.mixture)) return expr
  const weights = new Map<Law, number>()
  for (const [component, weight] of [
    [a, w],
    [b, 1 - w],
  ] as const) {
    const branches = component.mixture ?? new Map([[component.exact!, 1]])
    for (const [law, p] of branches) weights.set(law, (weights.get(law) ?? 0) + weight * p)
  }
  const parts = [...weights],
    laws = [...weights.keys()]
  if (discrete && laws.some((l) => !Number.isSafeInteger(l.quantile(0)))) return expr
  const sum = (f: (l: Law) => number) => parts.reduce((s, [law, p]) => s + p * f(law), 0)
  const low = Math.min(...laws.map((l) => l.quantile(0))),
    high = Math.max(...laws.map((l) => l.quantile(1)))
  const margin = discrete ? 0.5 : 0
  const domain: [number, number] = [
    Math.min(...laws.map((l) => l.domain[0])) + margin,
    Math.max(...laws.map((l) => l.domain[1])) - margin,
  ]
  const exact = defineLaw(
    {
      support: [low, high],
      domain,
      moments: weightedMoments(weights),
      pdf: (x) => sum((l) => l.pdf(x)),
      cdf: (x) => sum((l) => l.cdf(x)),
      sf: (x) => sum((l) => l.sf(x)),
      sample: (r) => {
        let u = r(),
          i = 0
        while (i < parts.length - 1 && u > parts[i][1]) u -= parts[i++][1]
        return parts[i][0].sample(r)
      },
    },
    discrete,
  )
  return { ...expr, exact, mixture: weights }
}

function restrictedMoments(source: Expression, low: number, high: number, mass: number): Moments | undefined {
  const law = source.exact!
  if (source.discrete && high - low < 1024) {
    const weights = new Map<Law, number>()
    for (let k = 0; k <= high - low; k++) weights.set(point(low + k), law.pdf(low + k) / mass)
    return weightedMoments(weights)
  }
  if (source.family === 'uniform') return [(low + high) / 2, (high - low) ** 2 / 12, 0, -1.2]
  if (source.family !== 'normal') return
  const s = Math.sqrt(law.variance)
  const l = (low - law.mean) / s,
    h = (high - law.mean) / s
  // The raw-moment recurrence loses accuracy for very narrow windows and
  // very remote tails. Keep those cases on the conditional sampler alone.
  if (h - l < 0.1 || l > 10 || h < -10) return
  const edge = (x: number, k: number) =>
    Math.abs(x) > 39 ? 0 : (x ** k * Math.exp((-x * x) / 2)) / Math.sqrt(2 * Math.PI)
  const adjustment = (k: number) => (edge(l, k) - edge(h, k)) / mass
  const m = adjustment(0),
    second = 1 + adjustment(1),
    third = 2 * m + adjustment(2),
    fourth = 3 * second + adjustment(3)
  const variance = second - m * m
  if (variance < 1e-3) return
  return [
    law.mean + s * m,
    variance * s * s,
    (third - 3 * m * second + 2 * m ** 3) / variance ** 1.5,
    (fourth - 4 * m * third + 6 * m * m * second - 3 * m ** 4) / variance ** 2 - 3,
  ]
}

function truncated(source: Expression, a: number, b: number, rng: RNG): Expression {
  if (!source.root || !source.exact) return fail('truncate needs a distribution defined with ~.')
  const law = source.exact
  if (b < a) return fail('The truncation interval must be increasing.')
  if (source.points) {
    const retained = source.points.filter((v) => v >= a && v <= b)
    if (!retained.length) return fail('No probability in the truncation interval.')
    const { law: exact, points, normalizer } = makeDiscrete(retained, retained.map(law.pdf))
    return {
      at: () => exact.sample(rng),
      discrete: true,
      exact,
      points,
      description: 'Fresh draw from ' + source.root + ' · retained mass ' + fmt(normalizer!) + '.',
    }
  }
  if (law.variance === 0) {
    if (law.mean < a || law.mean > b) fail('No probability in the truncation interval.')
    return constant(law.mean)
  }
  const discrete = source.discrete,
    left = discrete ? Math.ceil(a) - 1 : a
  const mass = probability(law, discrete, 'between', a, b)
  if (!(mass > 0)) return fail('The truncation interval has zero or unresolved probability.')
  const base = law.cdf(left)
  const low = Math.max(discrete ? Math.ceil(a) : a, law.quantile(0))
  const high = Math.min(discrete ? Math.floor(b) : b, law.quantile(1))
  if (low === high) return constant(low)
  const inverse = (u: number) => {
    const p = base + u * mass
    if (p > base && p < 1 - 1e-8 && mass > 1e-10 * base) {
      const q = law.quantile(p)
      if (q >= low && q <= high) return q
    }
    // Fall back to the conditional quantile directly in the right tail.
    let lo = low,
      hi = high
    const target = u * mass
    // Infinite endpoints still require a finite bisection bracket.
    const below = (x: number) => probability(law, discrete, 'between', low, x) < target
    if (!Number.isFinite(lo)) {
      lo = Math.min(-1, hi - 1)
      while (Number.isFinite(lo) && !below(lo)) lo *= 2
    }
    if (!Number.isFinite(hi)) {
      hi = Math.max(1, lo + 1)
      while (Number.isFinite(hi) && below(hi)) hi *= 2
    }
    if (!Number.isFinite(lo + hi)) fail('The requested tail quantile exceeds the available precision.')
    for (let k = 0; k < 110 && lo < hi; k++) {
      const mid = discrete ? Math.floor(lo + (hi - lo) / 2) : lo + (hi - lo) / 2
      if (mid === hi || (!discrete && mid === lo)) break
      if (below(mid)) lo = discrete ? mid + 1 : mid
      else hi = mid
    }
    return hi
  }
  const moments = restrictedMoments(source, low, high, mass)
  const exact =
    moments &&
    defineLaw(
      {
        support: [low, high],
        domain: Number.isFinite(low + high) ? [low, high] : undefined,
        moments,
        inverse,
        pdf: (x) => law.pdf(x) / mass,
        cdf: (x) => probability(law, discrete, 'between', low, x) / mass,
        sf: (x) => probability(law, discrete, 'between', discrete ? x + 1 : x, high) / mass,
      },
      discrete,
    )
  return {
    at: () => inverse(rng()),
    discrete,
    exact,
    description:
      'Fresh draw from ' +
      source.root +
      ' restricted to [' +
      fmt(a) +
      ', ' +
      fmt(b) +
      '] · retained mass ' +
      fmt(mass) +
      '.',
  }
}

type Context = {
  expressions: Map<string, Expression>
  parents: Set<string>
  rng: RNG
  reserve: (ops: number) => void
  serial: number
  name: string
}

function compile(n: Node, ctx: Context): Expression {
  const { op, args } = n
  ctx.reserve(1)
  if (op === 'list') return fail('Use lists with Discrete or Bernstein.')
  if (op === '@if' || op === '@where') {
    arity('if', args, 3)
    const test = compile(args[0], ctx)
    // Select before evaluating the branch. Domain checks in inactive regions
    // (for example log(x) for x < 0) must never fail an otherwise valid row.
    if (test.constant !== undefined) return compile(args[test.constant ? 1 : 2], ctx)
    const yes = scalar(args[1], ctx, 'row'),
      no = scalar(args[2], ctx, 'row')
    const at = (i: number) => finite(test.at(i) ? yes.at(i) : no.at(i))
    if (yes.fixed && no.fixed && test.exact) {
      const p = compareValue(test.exact, test.discrete, '!=', 0, test.points, test.lattice)!
      const q = compareValue(test.exact, test.discrete, '=', 0, test.points, test.lattice)!
      if (Number.isFinite(p + q)) {
        const { law, points } = makeDiscrete([p ? yes.at(0) : 0, q ? no.at(0) : 0], [p, q])
        return {
          at,
          discrete: true,
          exact: law,
          points,
          description: 'Piecewise variable · mass at each branch value.',
        }
      }
    }
    return { at, discrete: yes.discrete && no.discrete }
  }
  if (isLawQuery(op) || (op.startsWith('@') && pairFunctions.has(op.slice(1)))) {
    const value = scalar(n, ctx, 'row')
    if (value.fixed) return constant(value.at(0))
    return { at: (i) => finite(value.at(i)), discrete: value.discrete }
  }
  if (!args.length && !op.startsWith('@')) {
    if (Number.isFinite(Number(op))) return constant(Number(op))
    const ref = ctx.expressions.get(op)
    if (!ref && constants.has(op)) {
      const value = constants.get(op)!
      return Number.isFinite(value) ? constant(value) : { at: () => value, constant: value, discrete: true }
    }
    if (!ref) return fail('Define “' + op + '” on an earlier line.')
    ctx.parents.add(op)
    return ref
  }
  const parts = args.map((a) => compile(a, ctx))
  const [a, b, c] = parts
  if (binary.has(op)) {
    if (parts.length === 1 && op === '-' && a.constant === Infinity)
      return { at: () => -Infinity, constant: -Infinity, discrete: true }
    if (parts.length === 1) return op === '-' ? combine('*', constant(-1), a) : a
    return combine(op, a, b)
  }
  if (op.startsWith('chain')) {
    const [left, right] = op.slice(5).split(',')
    const l = binary.get(left)!,
      r = binary.get(right)!
    if (a.constant !== undefined && b.constant !== undefined && c.constant !== undefined)
      return constant(l(a.constant, b.constant) * r(b.constant, c.constant))
    return indicator(
      (i) => {
        const x = a.at(i),
          y = b.at(i),
          z = c.at(i)
        return l(x, y) * r(y, z)
      },
      interval(a, b, c, left, right),
    )
  }
  const fn = op.slice(1)
  const numeric = (e: Expression) => e.constant ?? fail(fn + ' needs constant parameters.')
  if (fn === 'moments') {
    arity(fn, parts, 3)
    return matchMoments(a, numeric(b), numeric(c))
  }
  if (fn === 'affine') {
    arity(fn, parts, 3)
    return combine('+', combine('*', a, constant(numeric(b))), constant(numeric(c)))
  }
  if (fn === 'mixture') {
    arity(fn, parts, 3)
    return mixture(a, b, numeric(c), ctx.rng)
  }
  if (fn === 'truncate') {
    arity(fn, parts, 3)
    ctx.reserve(60)
    return truncated(a, numeric(b), numeric(c), ctx.rng)
  }
  if (fn === 'avg') {
    arity(fn, parts, 2)
    if (!a.root || !a.exact) return fail('avg needs a distribution defined with ~.')
    const k = numeric(b),
      law = a.exact
    if (!Number.isInteger(k) || k < 1 || k > 100000)
      return fail('Use a positive whole sample size up to 100,000.')
    ctx.reserve(k)
    const at = () => {
      let m = 0
      for (let j = 1; j <= k; j++) m += (law.sample(ctx.rng) - m) / j
      return m
    }
    const description = 'Mean of ' + k + ' fresh independent draws from ' + a.root + '.'
    if (a.gaussian) {
      const key = ctx.name + '#' + ctx.serial++
      const g = { mean: law.mean, sources: new Map([[key, Math.sqrt(law.variance / k)]]) }
      return { ...gaussianExpression(g, at), description }
    }
    let exact = k === 1 ? law : undefined
    if (
      a.family === 'exponential' ||
      a.family === 'gamma' ||
      a.family === 'chisquare' ||
      a.family === 'chisquared'
    ) {
      const shape = (k * law.mean ** 2) / law.variance,
        scale = law.variance / (k * law.mean)
      if (shape >= 0.01 && shape <= 1e6 && scale > 0 && Number.isFinite(scale))
        exact = lawFor('gamma', [shape, scale])
    }
    return { at, discrete: a.discrete, description, exact, points: k === 1 ? a.points : undefined }
  }
  if (fn === 'min' || fn === 'max') {
    if (parts.length < 2) return fail(fn + ' needs at least two arguments.')
    const f = fn === 'min' ? Math.min : Math.max
    if (parts.every((v) => v.constant !== undefined)) return constant(f(...parts.map((v) => v.constant!)))
    return {
      at: (i) => parts.reduce((m, p) => f(m, p.at(i)), fn === 'min' ? Infinity : -Infinity),
      discrete: parts.every((p) => p.discrete),
    }
  }
  const apply = unary.get(fn) ?? fail('Unknown function “' + fn + '”.')
  arity(fn, parts, 1)
  const at = (i: number) => finite(apply(a.at(i)))
  if (a.constant !== undefined) return constant(at(0))
  if (fn === 'indicator' || fn === 'i')
    return indicator(
      at,
      a.exact ? compareValue(a.exact, a.discrete, '!=', 0, a.points, a.lattice) : undefined,
    )
  if (a.points && a.exact) return finiteImage(a, apply, at)
  if (fn === 'exp' && a.gaussian && variance(a.gaussian) > 0) {
    const exact = lawFor('lognormal', [a.gaussian.mean, Math.sqrt(variance(a.gaussian))])
    return { at, discrete: false, exact, description: 'Log-normal · exponential of a normal variable.' }
  }
  return { at, discrete: a.discrete || ['indicator', 'i', 'round', 'ceil', 'floor', 'sign'].includes(fn) }
}

// Key each stream by column name. Adding an unrelated variable or requesting
// more rows leaves the earlier draws of existing columns unchanged.
function stream(seed: number, name: string) {
  let key = seed >>> 0
  for (const char of name) key = Math.imul(key ^ char.charCodeAt(0), 0x01000193)
  return seeded(key)
}

class ModelLimit extends Error {}

// In live editing mode, failed rows leave no definition or stream state
// behind. Budget errors still stop the entire request, including later rows.
export function simulate(
  source: string,
  count: number,
  seed: number,
  onError?: (line: number, message: string) => void,
): Column[] {
  if (!Number.isInteger(count) || count < 1 || count > 50000)
    fail('Use a whole number of draws from 1 to 50,000.')
  if (!Number.isSafeInteger(seed)) fail('Use a whole-number seed.')
  if (source.length > 32768) fail('Keep the model under 32,768 characters.')
  const columns: Column[] = []
  const expressions = new Map<string, Expression>()
  let budget = 10000000
  function reserve(ops: number) {
    budget -= ops * count
    if (budget < 0) throw new ModelLimit('Reduce the draw count or sample size for this model.')
  }
  const lines = source.split(/\r?\n/)
  for (let line = 0; line < lines.length; line++) {
    const text = lines[line].split('#')[0].trim()
    if (!text) continue
    try {
      if (text.length > 1024) fail('Limit each line to 1,024 characters.')
      if (columns.length >= 64 || (columns.length + 1) * count > 2000000)
        throw new ModelLimit('Reduce the number of columns or draws.')
      const { name, body, root, namedLaw } = parse(text, expressions)
      if (expressions.has(name)) fail('“' + name + '” is already defined.')
      const parents = new Set<string>(),
        rng = stream(seed, name)
      reserve(1)
      const ctx = { expressions, parents, rng, reserve, name, serial: 0 }
      const plan = root ? distribution(body, ctx) : compile(body, ctx)
      const numerical = plan.numerical || [...parents].some((id) => expressions.get(id)?.numerical)
      const values = Array.from({ length: count }, (_, i) => finite(plan.at(i)))
      const description = plan.description ?? 'Computed from the same draw of each parent.'
      columns.push({
        name,
        values,
        parents: [...parents],
        description,
        discrete: plan.discrete,
        exact: plan.exact,
        constant: plan.constant,
        line: line + 1,
        numerical,
        points: plan.points,
        lattice: plan.lattice,
        parameters: root ? plan.parameters : undefined,
        normalizer: plan.normalizer,
      })
      expressions.set(name, {
        ...plan,
        namedLaw,
        numerical,
        root: root ? name : undefined,
        at: (i) => values[i],
      })
    } catch (e) {
      const message = e instanceof Error ? e.message : 'Invalid expression.'
      if (!onError || e instanceof ModelLimit) throw new Error('Line ' + (line + 1) + ' · ' + message)
      onError(line + 1, message)
    }
  }
  if (!columns.length && !onError) fail('Define a variable such as X ~ Normal(0, 1).')
  return columns
}
