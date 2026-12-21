import { describe, expect, it } from 'vitest'
import { makeGammaDifference, fitGammaDifference } from './gammaDifference'
import { lawFor, seeded } from './laws'

describe('Gamma Difference Poisson', () => {
  // Independent SciPy regularized gamma evaluations using the integrated survival.
  it.each([
    [
      5.4, 0.5, 2.82499999994798, 0.0001305568218315, 0.237132040665194, 0.00281497281041525,
      0.284319136067856, 0.0826219707518709,
    ],
    [
      6.1, 2, 11.7041027263141, 0.0243841335850002, 0.11822630296884, 0.107640185922353, 0.607314056847701,
      0.363956462077251,
    ],
    [
      1, 8, 4.89593137168241, 0.722594545607919, 0.022450488882682, 0.0090278809495813, 3.09216444972877,
      12.0551233581816,
    ],
    [
      5.4, 0.03, 0.331348669866497, 2.94988659558183e-43, 0.547689176738608, 3.9874770549151e-26,
      0.0858127158197143, -0.468825454105009,
    ],
    [
      0.05, 3.2, 0.0770595266016407, 0.961571354554275, 6.96835652183975e-5, 3.2242213469746e-9,
      7.07010938096047, 63.6632850939456,
    ],
    [
      98, 3, 292.666666666667, 6.85458258066993e-16, 2.88049936518821e-13, 0.999999999965234,
      0.176160564516908, 0.0309073738720751,
    ],
    [
      10, 100, 579.806839869608, 0.726068904707599, 0.00633391445433551, 0.211208511364472, 3.42613357666056,
      14.9031445784895,
    ],
  ])('matches mean %d and dispersion %d', (lambda, theta, variance, p0, p5, sf, skew, excess) => {
    const { law: r } = makeGammaDifference(lambda, theta)
    expect(r.mean).toBe(lambda)
    expect(r.variance / variance).toBeCloseTo(1, 10)
    expect(r.skewness).toBeCloseTo(skew, 9)
    expect(r.kurtosis).toBeCloseTo(excess, 9)
    expect(r.pdf(0) / p0).toBeCloseTo(1, 8)
    expect(r.pdf(5) / p5).toBeCloseTo(1, 9)
    expect(r.sf(10) / sf).toBeCloseTo(1, 9)
    expect(r.quantile(0)).toBe(0)
    expect(r.quantile(1)).toBe(Infinity)
    expect(r.cdf(r.domain[1]) - r.cdf(r.domain[0])).toBeGreaterThanOrEqual(0.999 - 1e-13)
    const weights = Array.from({ length: 3000 }, (_, i) => r.pdf(i))
    expect(weights.every((p) => p >= 0 && p <= 1)).toBe(true)
    expect(weights.reduce((s, p) => s + p, 0)).toBeCloseTo(1, 9)
    expect(weights.reduce((s, p, i) => s + i * p, 0)).toBeCloseTo(lambda, 8)
    for (const p of [0.001, 0.1, 0.5, 0.9, 0.999]) {
      const k = r.quantile(p)
      expect(r.cdf(k)).toBeGreaterThanOrEqual(p - 1e-14)
      expect(r.cdf(k - 1)).toBeLessThan(p + 1e-14)
    }
  })
  it.each([0.01, 0.5, 2.3, 5, 39.8, 100])('obeys the θ=1 and θ=1/2 identities for λ = %d', (mean) => {
    const poisson = lawFor('poisson', [mean])
    const identical = makeGammaDifference(mean, 1).law
    const half = makeGammaDifference(mean, 0.5).law
    for (let i = 0; i < 80; i++) expect(identical.pdf(i)).toBe(poisson.pdf(i))
    expect(half.variance).toBeCloseTo(mean / 2 - Math.expm1(-4 * mean) / 8, 9)
  })
  it.each([
    [6.1, 8.6, 1.4390436539431706],
    [5.4, 1, 0.1550630997413388],
    [1, 30, 75.43123028110159],
    [5.4, 0.26, 0.013972539189851368],
  ])('recovers θ from μ=%d, variance=%d', (mean, variance, theta) => {
    const fitted = fitGammaDifference(mean, variance)
    expect(fitted.law.mean).toBe(mean)
    expect(fitted.theta / theta).toBeCloseTo(1, 9)
    expect(fitted.law.variance).toBeCloseTo(variance, 9)
  })
  it('exposes and approaches the lower variance boundary, including integer means', () => {
    const limit = fitGammaDifference(5.4, 0.24)
    expect(limit.theta).toBe(0)
    expect(limit.law.pdf(5)).toBeCloseTo(0.6, 12)
    expect(limit.law.pdf(6)).toBeCloseTo(0.4, 12)
    expect(fitGammaDifference(3, 0).law.pdf(3)).toBe(1)
    expect(makeGammaDifference(5.4, 1e-8).law.variance).toBeCloseTo(0.24, 12)
    expect(fitGammaDifference(3, 1e-9).law.variance).toBeCloseTo(1e-9, 15)
    expect(() => fitGammaDifference(5.4, 0.23)).toThrow(/minimum/)
    expect(() => makeGammaDifference(5.4, 0)).toThrow()
    expect(() => makeGammaDifference(0, 1)).toThrow()
  })
  it('samples reproducibly on nonnegative integers', () => {
    const law = makeGammaDifference(5.4, 0.3).law
    const draws = () => {
      const rng = seeded(71)
      return Array.from({ length: 1500 }, () => law.sample(rng))
    }
    const a = draws()
    expect(a).toEqual(draws())
    expect(a.every((x) => Number.isSafeInteger(x) && x >= 0)).toBe(true)
  })
})

it('resolves very concentrated gamma laws and decimal variance limits', () => {
  expect(fitGammaDifference(10.7, 0.21).theta).toBe(0)
  expect(fitGammaDifference(100.1, 0.09).theta).toBe(0)
  expect(makeGammaDifference(1000, 0.00001).law.variance).toBeCloseTo(0.07978845601380774, 11)
  expect(makeGammaDifference(10000, 0.00001).law.variance).toBeCloseTo(0.25258259433359015, 11)
  expect(makeGammaDifference(999.8, 0.00001).law.variance).toBeCloseTo(0.16169742069483542, 11)
  expect(makeGammaDifference(10000, 0.001).law.variance).toBeCloseTo(10.1666665, 10)
})
