import { lawFor } from '../laws'
import { numeric } from './table'
import { format, summary } from './analysis'

export const conjugateModels = {
  binomial: 'Beta–binomial',
  poisson: 'Gamma–Poisson',
  normal: 'Normal–normal',
}
export type ConjugateModel = keyof typeof conjugateModels
export type BayesFields = {
  model: ConjugateModel
  source: 'table' | 'summary'
  first: string
  second: string
  sigma: string
  n: string
  value: string
  threshold?: string
}

export function bayesDefaults(model: ConjugateModel): BayesFields {
  const base = { model, source: 'summary' as const, sigma: '1' }
  switch (model) {
    case 'binomial':
      return { ...base, first: '2', second: '2', n: '20', value: '14', threshold: '0.5' }
    case 'poisson':
      return { ...base, first: '2', second: '1', n: '8', value: '26', threshold: '2' }
    case 'normal':
      return { ...base, first: '0', second: '2', n: '16', value: '1.2', threshold: '1' }
  }
}

function read(s: string, name: string) {
  const v = numeric(s)
  if (v === null || !Number.isFinite(v)) throw Error('Enter a finite ' + name + '.')
  return v
}
function positive(s: string, name: string) {
  const v = read(s, name)
  if (v <= 0) throw Error('Use a positive ' + name + '.')
  return v
}

export function bayesEvidence(model: ConjugateModel, data: number[]) {
  if (!data.length) throw Error('Choose a column with at least one observation or enter a summary.')
  if (model === 'binomial' && !data.every((v) => v === 0 || v === 1))
    throw Error('Each row must be 0 or 1. Try the conversion example, or use summary counts.')
  if (model === 'poisson' && !data.every((v) => Number.isSafeInteger(v) && v >= 0))
    throw Error('Enter one nonnegative count per row or use summary counts.')
  return {
    n: data.length,
    value: model === 'normal' ? summary(data).average : data.reduce((a, b) => a + b, 0),
  }
}

/** Conjugate updates. Gamma fields use rate, while the shared law registry uses scale. */
export function updatePosterior(fields: BayesFields, data: number[], level: number) {
  const { model } = fields
  const { n, value } =
    fields.source === 'table'
      ? bayesEvidence(model, data)
      : {
          n: read(fields.n, 'sample size'),
          value: read(fields.value, model === 'normal' ? 'sample mean' : 'count'),
        }
  if (!Number.isSafeInteger(n) || n < 1) throw Error('Sample size must be a positive whole number.')
  if (model !== 'normal' && (!Number.isSafeInteger(value) || value < 0))
    throw Error('Enter a nonnegative whole count.')
  if (model === 'binomial' && value > n) throw Error('Successes cannot exceed trials.')
  if (!(level > 0 && level < 1)) throw Error('Choose a credible level between zero and one.')

  const family = model === 'binomial' ? 'beta' : model === 'poisson' ? 'gamma' : 'normal'
  let before: number[],
    after: number[],
    parameter: string,
    symbol: string,
    description: string,
    posteriorLabel: string
  let sigma = 0
  if (model === 'binomial') {
    const a = positive(fields.first, 'prior shape α')
    const b = positive(fields.second, 'prior shape β')
    before = [a, b]
    after = [a + value, b + (n - value)]
    symbol = 'p'
    parameter = 'Success probability p'
    posteriorLabel = 'Beta(' + format(after[0]) + ', ' + format(after[1]) + ')'
    description =
      'Independent trials share a fixed success probability. Add successes to α and failures to β.'
  } else if (model === 'poisson') {
    const shape = positive(fields.first, 'prior shape')
    const rate = positive(fields.second, 'prior rate')
    before = [shape, 1 / rate]
    after = [shape + value, 1 / (rate + n)]
    symbol = 'λ'
    parameter = 'Mean count per interval λ'
    posteriorLabel = 'Gamma(shape ' + format(shape + value) + ', rate ' + format(rate + n) + ')'
    description =
      'Counts come from independent intervals of equal length. Add the event total to the shape and the interval count to the rate. The distribution explorer uses scale = 1/rate.'
  } else {
    const mean = read(fields.first, 'prior mean')
    const sd = positive(fields.second, 'prior standard deviation')
    sigma = positive(fields.sigma, 'known population standard deviation')
    const se = sigma / Math.sqrt(n)
    const total = Math.hypot(sd, se)
    const wPrior = (se / total) ** 2,
      wData = (sd / total) ** 2
    before = [mean, sd]
    after = [wPrior * mean + wData * value, sd * (se / total)]
    symbol = 'μ'
    parameter = 'Population mean μ'
    posteriorLabel = 'Normal(μ ' + format(after[0]) + ', σ ' + format(after[1]) + ')'
    description =
      'Independent normal observations share a known population standard deviation. Prior and sample means are weighted by their precisions.'
  }
  const prior = lawFor(family, before),
    posterior = lawFor(family, after)
  const low = posterior.quantile((1 - level) / 2),
    high = posterior.quantile(0.5 + level / 2)
  const predictiveSD =
    model === 'binomial'
      ? Math.sqrt(posterior.mean * (1 - posterior.mean))
      : model === 'poisson'
        ? Math.sqrt(posterior.mean + posterior.variance)
        : Math.hypot(Math.sqrt(posterior.variance), sigma)
  const singular =
    (model === 'binomial' && (before[0] < 1 || before[1] < 1)) || (model === 'poisson' && before[0] < 1)
  if (
    ![low, high, prior.mean, posterior.mean, prior.variance, posterior.variance, predictiveSD].every(
      Number.isFinite,
    ) ||
    low >= high
  )
    throw Error('These values exceed the precision available for the interval. Try rescaling the inputs.')
  return {
    family,
    prior,
    posterior,
    after,
    parameter,
    symbol,
    description,
    posteriorLabel,
    predictiveSD,
    low,
    high,
    n,
    value,
    singular,
  }
}
export type BayesResult = ReturnType<typeof updatePosterior>
