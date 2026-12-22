import { families } from './laws'
import { args, countFamily, definesLaw, lawMethods } from './families'

type Entry = { mass?: boolean; name: string; args?: string[]; detail: string }
const entry = (name: string, detail: string, ...args: string[]): Entry => ({ name, args, detail })
const custom = [
  entry('PDF', 'Continuous density · normalized automatically', 'weight in x', 'lower', 'upper'),
  entry('PMF', 'Integer weights', 'weight in k', 'first', 'last'),
  entry('Density', 'Continuous density', 'weight in x', 'lower', 'upper'),
  entry('Discrete', 'Support and relative weights', 'points', 'weights'),
  entry('CDF', 'Cumulative distribution', 'formula in x', 'lower', 'upper'),
  entry('Quantile', 'Inverse cumulative distribution', 'formula in p'),
  ...['FitDensity', 'FitPMF'].map((name, i) =>
    entry(
      name,
      'Fit coefficients a and b',
      i ? 'weight in k' : 'weight in x',
      'lower',
      'upper',
      'mean',
      'variance',
      'a₀',
      'b₀',
    ),
  ),
]
const cases: Record<string, string> = {
  studentt: 'StudentT',
  chisquare: 'ChiSquare',
  lognormal: 'LogNormal',
  negbinomial: 'NegBinomial',
  discreteuniform: 'DiscreteUniform',
}
const distributions = [
  entry('Normal', 'Gaussian', 'mean', 'standard deviation'),
  entry('Poisson', 'Counts', 'mean'),
  entry('CMPmv', 'Match moments', 'mean', 'variance'),
  entry('GammaDiffPoissonMV', 'Match moments', 'mean', 'variance'),
  entry('HCountMV', 'Unimodal counts · no upper variance bound', 'mean', 'variance'),
  entry('CMP', 'Conway–Maxwell–Poisson', 'rate λ', 'exponent ν'),
  entry('GammaDiffPoisson', 'Mean and dispersion', 'mean λ', 'dispersion θ'),
  entry('HCount', 'Unimodal counts · a > 0, a·t < 1', 'rate a', 'dispersion t'),
  ...families
    .filter((f) => !['normal', 'poisson'].includes(f.id))
    .map((f) =>
      entry(cases[f.id] ?? f.id[0].toUpperCase() + f.id.slice(1), f.name, ...f.params.map((p) => p.label)),
    ),
  ...['Normal', 'Gamma', 'Beta', 'Uniform', 'LogNormal', 'Laplace', 'Logistic', 'Gumbel'].map((f) =>
    entry(f + 'MV', 'Match moments', 'mean', 'variance'),
  ),
  entry('PointMass', 'Constant', 'value'),
  entry('Bernstein', 'Beta mixture', 'lower', 'upper', 'weights'),
]
const queries = [
  entry('P', 'Probability', 'event'),
  entry('E', 'Expected value', 'variable'),
  entry('Var', 'Variance', 'variable'),
  entry('sd', 'Standard deviation', 'variable'),
  entry('Q', 'Quantile', 'variable', 'p'),
  entry('median', 'Median', 'variable'),
  entry('pdf', 'Density', 'variable', 'x'),
  entry('pmf', 'Point probability', 'variable', 'k'),
  entry('cdf', 'Cumulative probability', 'variable', 'x'),
  entry('sf', 'Upper tail', 'variable', 'x'),
  entry('corr', 'Correlation', 'X', 'Y'),
  entry('cov', 'Covariance', 'X', 'Y'),
]
const functions = [
  entry('exp', 'Exponential', 'x'),
  entry('sqrt', 'Square root', 'x'),
  entry('log', 'Natural logarithm', 'x'),
  entry('abs', 'Absolute value', 'x'),
  entry('if', 'Choose by condition', 'test', 'yes', 'no'),
  entry('gammaP', 'Regularized lower gamma', 'a', 'x'),
  entry('gammaQ', 'Regularized upper gamma', 'a', 'x'),
  ...[
    'gamma',
    'logGamma',
    'factorial',
    'logFactorial',
    'sin',
    'cos',
    'tan',
    'floor',
    'ceil',
    'round',
    'normalPDF',
    'normalCDF',
    'normalQuantile',
    'log1p',
    'expm1',
    'logit',
    'sigmoid',
    'erf',
  ].map((f) => entry(f, 'Function', 'x')),
  ...['min', 'max', 'choose', 'pow'].map((f) => entry(f, 'Function', 'a', 'b')),
  { name: 'pi', detail: 'π' },
  { name: 'inf', detail: 'Infinity' },
]
const transforms = [
  entry('moments', 'Shift and scale', 'variable', 'mean', 'variance'),
  entry('mixture', 'Mix distributions', 'X', 'Y', 'weight'),
  entry('truncate', 'Restrict support', 'variable', 'lower', 'upper'),
  entry('avg', 'Sample average', 'variable', 'count'),
  entry('affine', 'Scale and shift', 'variable', 'scale', 'shift'),
]
const methods = lawMethods.map((name) => {
  const query = queries.find(
    (q) =>
      q.name === (name === 'quantile' ? 'Q' : name === 'mean' ? 'E' : name === 'variance' ? 'Var' : name),
  )!
  return entry(name, query.detail, ...query.args!.slice(1))
})

export function symbols(source: string) {
  const values: Entry[] = [],
    laws: Entry[] = [],
    helpers: Entry[] = []
  for (const line of source.split('\n')) {
    const def = line.split('#')[0].match(/^\s*([A-Za-z_]\w*)\s*(?:\(([^()]*)\))?\s*([=~∼])\s*(.+)$/)
    if (!def) continue
    const [, name, params, sign, body] = def
    const call = body.match(/^(\w+)\s*\((.*)\)\s*$/)
    const fn = call?.[1] ?? ''
    const law =
      sign === '=' &&
      ((call && definesLaw(fn, args(call[2]).length)) || laws.some((l) => l.name === fn && l.args))
    if (law)
      laws.push({
        name,
        mass:
          !!countFamily(fn) || /^(fitpmf|pmf|discrete)$/i.test(fn) || laws.find((l) => l.name === fn)?.mass,
        detail: params ? 'Your family' : 'Your distribution',
        args: params?.split(',').map((p) => p.trim()),
      })
    else if (params) helpers.push(entry(name, 'Your function', ...params.split(',').map((p) => p.trim())))
    else values.push({ name, detail: sign === '=' ? 'Your definition' : 'Random variable' })
  }
  return { values, laws, helpers }
}

function callContext(line: string) {
  const stack: { name: string; index: number; start: number }[] = []
  for (let i = 0; i < line.length; i++) {
    const c = line[i]
    if (c === '(' || c === '[') {
      const name = c === '(' ? (line.slice(0, i).match(/(?:^|[^\w.])(\w+(?:\.\w+)?)\s*$/)?.[1] ?? '') : ''
      stack.push({ name, index: 0, start: i - name.length })
    } else if (c === ')' || c === ']') stack.pop()
    else if (c === ',' && stack.length) stack[stack.length - 1].index++
  }
  return stack.reverse().find((x) => x.name)
}

// Only names defined before the cursor are available to the model.
export function complete(previous: string, line: string, force = false) {
  const { values, laws, helpers } = symbols(previous)
  const member = line.match(/\b([A-Za-z_]\w*)\.(\w*)$/)
  const word = member?.[2] ?? line.match(/[A-Za-z_]\w*$/)?.[0] ?? ''
  const start = line.length - word.length
  const prefix = line.slice(0, start)
  const assign = /=\s*$/.test(prefix)
  const root = /[~∼]\s*$/.test(prefix)
  const context = callContext(line)
  const inside = context && /[~=∼]\s*$/.test(line.slice(0, context.start))
  const candidates = context?.name.includes('.')
    ? methods
    : inside
      ? [...custom, ...distributions, ...laws, ...transforms, ...functions, ...helpers]
      : [...queries, ...functions, ...helpers, ...laws, ...transforms]
  const fn = context?.name.split('.').at(-1)
  const hint =
    context &&
    (candidates.find((e) => e.name === fn) ??
      candidates.find((e) => e.name.toLowerCase() === fn?.toLowerCase()))
  const empty = { entries: [] as Entry[], word, hint: undefined, index: 0 }
  if (line.includes('#')) return empty
  const object = laws.find((v) => v.name === member?.[1])
  const available = member
    ? object
      ? methods.filter((e) => e.name !== (object.mass ? 'pdf' : 'pmf'))
      : values.some((v) => v.name === member[1])
        ? methods
        : []
    : root
      ? [...laws, ...custom, ...distributions]
      : assign
        ? [
            ...custom,
            ...values,
            ...laws,
            ...transforms,
            ...functions,
            ...helpers,
            ...distributions.filter((d) => countFamily(d.name)),
          ]
        : context
          ? [...laws, ...values, ...helpers, ...functions]
          : [...laws, ...values, ...queries, ...helpers, ...functions, ...transforms]
  const show =
    !!word || force || root || !!member || assign || !!(context && /[(,]\s*$/.test(prefix) && !inside)
  const key = word.toLowerCase()
  const exact = available.some((e) => !e.args && e.name === word)
  const entries =
    show && (force || !exact)
      ? available
          .filter((e) => e.name.toLowerCase().startsWith(key) && (force || e.name !== word || e.args))
          .sort((a, b) => Number(b.name.startsWith(word)) - Number(a.name.startsWith(word)))
      : []
  return { entries, word, hint, index: context?.index ?? 0 }
}
