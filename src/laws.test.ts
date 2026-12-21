import { describe, expect, it } from 'vitest'
import katex from 'katex'
import { families, lawFor, probability, seeded } from './laws'

// SciPy 1.18 default-parameter witnesses. Each row is
// [id, x, PDF or PMF, CDF, 93rd percentile, mean, variance, skew, excess kurtosis].
// Pareto α=3 has divergent fourth moment, shown explicitly here as +∞.
const fixtures = [
  ['normal', 0.31, 0.380226354751325, 0.621719521822019, 1.47579102817917, 0, 1, 0, 0],
  ['studentt', 0.32, 0.363264312982589, 0.620845977817821, 1.66429527431486, 0, 1.4, 0, 2],
  ['chisquare', 5.3, 0.114636320622506, 0.61962496765653, 10.1910279087885, 5, 10, 1.26491106406735, 2.4],
  [
    'f',
    1.17,
    0.426818304440466,
    0.62138152747805,
    2.75201453090925,
    1.2,
    1.08,
    3.07920143567801,
    24.3333333333333,
  ],
  ['uniform', 0.62, 1, 0.62, 0.93, 0.5, 0.0833333333333333, 0, -1.2],
  ['exponential', 0.97, 0.379083038103399, 0.620916961896601, 2.65926003693278, 1, 1, 2, 6],
  ['gamma', 3.2, 0.208702484369235, 0.620096258921627, 5.82996130932946, 3, 3, 1.15470053837925, 2],
  [
    'beta',
    0.32,
    2.052612096,
    0.62197727232,
    0.548819669062859,
    0.285714285714286,
    0.0255102040816327,
    0.596284793999944,
    -0.12,
  ],
  [
    'lognormal',
    1.17,
    0.649147408884585,
    0.623242327850879,
    2.09152928578431,
    1.13314845306683,
    0.364695854012387,
    1.75018965506972,
    5.89844567378478,
  ],
  [
    'weibull',
    0.98,
    0.750169928518215,
    0.617260240551931,
    1.63072377701828,
    0.886226925452758,
    0.214601836602552,
    0.631110657818934,
    0.245089300687646,
  ],
  ['cauchy', 0.4, 0.274405074296371, 0.621118941590843, 4.47374282921156, NaN, NaN, NaN, NaN],
  ['logistic', 0.49, 0.235574444909815, 0.62010643234309, 2.58668934409794, 0, 3.28986813369645, 0, 1.2],
  ['laplace', 0.27, 0.381689747168427, 0.618310252831573, 1.96611285637283, 0, 2, 0, 3],
  ['pareto', 1.38, 0.827189302073254, 0.619492921046303, 2.42642750320259, 1.5, 0.75, NaN, Infinity],
  [
    'rayleigh',
    1.39,
    0.529010894479127,
    0.619416622676887,
    2.30619168194354,
    1.2533141373155,
    0.429203673205103,
    0.631110657818936,
    0.245089300687638,
  ],
  [
    'triangular',
    0.52,
    1.6,
    0.616,
    0.795060984680808,
    0.466666666666667,
    0.0422222222222222,
    0.191250517543636,
    -0.6,
  ],
  [
    'gumbel',
    0.74,
    0.296083456867639,
    0.620571832503144,
    2.62319411861302,
    0.577215664901533,
    1.64493406684823,
    1.13954709940465,
    2.4,
  ],
  ['bernoulli', 1, 0.5, 1, 1, 0.5, 0.25, 0, -2],
  ['binomial', 7, 0.193359375, 0.80615234375, 9, 6, 3, 0, -0.166666666666667],
  ['poisson', 6, 0.146222808139875, 0.762183462972939, 8, 5, 5, 0.447213595499958, 0.2],
  ['geometric', 2, 0.25, 0.75, 4, 2, 2, 2.12132034355964, 6.5],
  ['negbinomial', 5, 0.123046875, 0.623046875, 10, 5, 10, 0.948683298050514, 1.3],
  [
    'hypergeometric',
    4,
    0.280058603105371,
    0.645026889882208,
    6,
    4,
    1.95918367346939,
    0.08930431353897,
    -0.131621232269504,
  ],
  [
    'discreteuniform',
    4,
    0.166666666666667,
    0.666666666666667,
    6,
    3.5,
    2.91666666666667,
    0,
    -1.26857142857143,
  ],
] as const

describe('Distribution registry', () => {
  for (const [id, x, pdf, cdf, q, mean, variance, skew, kurt] of fixtures) {
    const f = families.find((f) => f.id === id)!
    const law = lawFor(
      id,
      f.params.map((p) => p.initial),
    )
    it(id + ' agrees with its independent reference', () => {
      expect(() => katex.renderToString(f.formula, { strict: 'error' })).not.toThrow()
      const observed = [
        law.pdf(x),
        law.cdf(x),
        law.sf(x),
        law.quantile(0.93),
        law.mean,
        law.variance,
        law.skewness,
        law.kurtosis,
      ]
      const expected = [pdf, cdf, 1 - cdf, q, mean, variance, skew, kurt]
      expected.forEach((v, i) => {
        if (Number.isFinite(v)) expect(observed[i]).toBeCloseTo(v, 9)
        else expect(observed[i]).toBe(v)
      })
    })
    it(id + ' has correct boundaries, quantiles and reproducible draws', () => {
      expect(law.domain.every(Number.isFinite)).toBe(true)
      expect(law.cdf(-Infinity)).toBe(0)
      expect(law.sf(Infinity)).toBe(0)
      expect(law.pdf(Infinity)).toBe(0)
      const seedA = seeded(0),
        seedB = seeded(0)
      const draws = Array.from({ length: 5000 }, () => law.sample(seedA))
      expect(
        draws.every((d) => d === law.sample(seedB) && d >= law.quantile(0) && d <= law.quantile(1)),
      ).toBe(true)
      expect(draws.filter((d) => d <= x).length / 5000).toBeCloseTo(cdf, 1)
      for (const p of [1e-8, 0.03, 0.42, 0.5, 0.95, 1 - 1e-8]) {
        const value = law.quantile(p)
        if (f.discrete) {
          expect(Number.isInteger(value)).toBe(true)
          expect(law.cdf(value)).toBeGreaterThanOrEqual(p - 1e-13)
          expect(law.cdf(value - 1)).toBeLessThan(p + 1e-13)
        } else expect(law.cdf(value)).toBeCloseTo(p, 10)
      }
    })
  }
})

it('preserves extreme tails and intervals even when CDF rounds to one', () => {
  const z = lawFor('normal', [0, 1])
  expect(z.sf(10) / 7.61985302416047e-24).toBeCloseTo(1, 12)
  expect(probability(z, false, 'between', 10, 11) / 7.61966195820302e-24).toBeCloseTo(1, 12)
  expect(z.quantile(1e-100)).toBeCloseTo(-21.273453560965326, 12)
  const t = lawFor('studentt', [5])
  expect(t.cdf(t.quantile(1e-50)) / 1e-50).toBeCloseTo(1, 11)
  const g = lawFor('gamma', [0.25, 2])
  expect(g.cdf(g.quantile(1e-12)) / 1e-12).toBeCloseTo(1, 12)
})

it('counts whole outcomes with inclusive endpoints and a strict complement', () => {
  const die = lawFor('discreteuniform', [1, 6])
  expect(probability(die, true, 'between', 2, 5)).toBeCloseTo(4 / 6, 14)
  expect(probability(die, true, 'outside', 2, 5)).toBeCloseTo(2 / 6, 14)
  expect(probability(die, true, 'between', 2.4, 2.7)).toBe(0)
  expect(probability(die, true, 'between', 2.4, 3.7)).toBe(1 / 6)
  expect(probability(die, true, 'right', 2, 3)).toBe(5 / 6)
  expect(probability(die, true, 'left', 1, 3)).toBe(0.5)
  expect(die.pdf(2.5)).toBe(0)
  expect(lawFor('binomial', [11, 0.5]).quantile(0.5)).toBe(5)
})

it('handles densities at singular endpoints and degenerate mass exactly', () => {
  expect(lawFor('beta', [0.5, 0.5]).pdf(0)).toBe(Infinity)
  expect(lawFor('gamma', [1, 2]).pdf(0)).toBe(0.5)
  expect(lawFor('triangular', [0, 0, 1]).pdf(0)).toBe(2)
  expect(lawFor('triangular', [0, 1, 1]).pdf(1)).toBe(2)
  expect(lawFor('geometric', [1]).quantile(0.1)).toBe(1)
  expect(lawFor('poisson', [0]).pdf(0)).toBe(1)
  expect(lawFor('binomial', [7, 1]).pdf(7)).toBe(1)
})

it('validates parameters independently of suggested slider limits', () => {
  expect(lawFor('normal', [40, 15]).mean).toBe(40)
  expect(() => lawFor('normal', [0, 0])).toThrow('positive')
  expect(() => lawFor('beta', [-1, 1])).toThrow()
  expect(() => lawFor('binomial', [5.5, 0.2])).toThrow('whole')
  expect(() => lawFor('geometric', [0])).toThrow()
  expect(() => lawFor('hypergeometric', [10, 20, 5])).toThrow()
  expect(() => lawFor('uniform', [2, 1])).toThrow()
  expect(() => lawFor('normal', [Infinity, 1])).toThrow()
  expect(() => lawFor('unknown', [])).toThrow()
})
