import { describe, expect, it } from 'vitest'
import { fitHCount, makeHCount } from './hCount'
import { fitCMP } from './countLaws'
import { lawFor, seeded } from './laws'

describe('HCount', () => {
  // Independently summed from zero with Python math.fsum and a solve in q=at.
  it.each([
    [15, 2.5129104719387967, 0.3130078579443449, 0.03183378759951351, 3],
    [50, 1.1517867043488106, 0.8042089913000898, 0.14122840695964017, 1],
    [1000, 0.03331583031731751, 29.858268365940354, 0.8504601718672881, 0],
  ])('matches mean 5.4 and variance %d with the expected peak and zero mass', (v, a, t, p0, mode) => {
    const fit = fitHCount(5.4, v)
    expect(fit.a).toBeCloseTo(a, 9)
    expect(fit.t).toBeCloseTo(t, 8)
    expect(fit.law.pdf(0)).toBeCloseTo(p0, 10)
    expect(fit.law.mean).toBeCloseTo(5.4, 9)
    expect(fit.law.variance / v).toBeCloseTo(1, 9)
    for (let i = 1; i < 200; i++) {
      const delta = fit.law.pdf(i) - fit.law.pdf(i - 1)
      if (i <= mode) expect(delta).toBeGreaterThan(0)
      else expect(delta).toBeLessThan(0)
    }
    if (v > 34.56) expect(() => fitCMP(5.4, v)).toThrow('maximum')
    if (v === 1000) expect(fit.law.mean / fit.law.sf(0)).toBeCloseTo(36.1107811038, 7)
  })
  it.each([
    [1.7, -0.9, 1.078616019908564, 0.7209500282722451, 0.04753260631248374],
    [5, -1.4, 1.63353097022508, 0.6973369980703028, 0.12726006433563652],
    [3, 0.22, 5.07735837623597, 9.641500926923772, 0.1405365370516468],
    [0.09, 11, 6.344131639758009, 594.1652626149191, 0.02072628152884591],
    [0.5, 1.999, 218.99710277977374, 390073.4942762906, 0.03636144385757896],
  ])('evaluates a=%d, t=%d and recovers both from moments', (a, t, m, v, p3) => {
    const { law } = makeHCount(a, t)
    expect(law.mean / m).toBeCloseTo(1, 10)
    expect(law.variance / v).toBeCloseTo(1, 10)
    expect(law.pdf(3)).toBeCloseTo(p3, 11)
    const fit = fitHCount(m, v)
    expect(fit.a / a).toBeCloseTo(1, 8)
    expect(fit.t / t).toBeCloseTo(1, 8)
  })
  it.each([
    [5.4, 0.240001],
    [5.4, 1],
    [1, 1e-9],
    [5, 0.001],
    [0.12, 0.11],
    [0.04, 30],
    [2, 1e6],
    [100, 1],
    [500, 800],
    [4, 4.000001],
    [4, 3.999999],
  ])('fits m=%d, v=%d', (m, v) => {
    const { law, t, a } = fitHCount(m, v)
    expect(Math.sign(t)).toBe(Math.sign(v - m))
    expect(a * t).toBeLessThan(1)
    expect(law.mean / m).toBeCloseTo(1, 9)
    expect(law.variance / v).toBeCloseTo(1, 9)
    expect(law.quantile(0)).toBe(0)
    expect(law.quantile(1)).toBe(Infinity)
    expect(law.pdf(0.5)).toBe(0)
    expect(law.cdf(-1)).toBe(0)
    expect(law.sf(Infinity)).toBe(0)
    expect(law.sf(law.quantile(0.999))).toBeLessThanOrEqual(0.001000001)
  })
  it('keeps the infinite tail and its probability identities past the plotted range', () => {
    const law = fitHCount(5.4, 1000).law
    expect(law.sf(15000)).toBeGreaterThan(0)
    for (const k of [0, 1, 11, 127, 128, 129, 300, 2000, 15000]) {
      expect(law.cdf(k) + law.sf(k)).toBeCloseTo(1, 13)
      expect((law.sf(k - 1) - law.sf(k)) / law.pdf(k)).toBeCloseTo(1, 10)
    }
    for (const p of [0.5, 0.99, 0.9999, 1 - 1e-12]) {
      const x = law.quantile(p)
      expect(law.cdf(x)).toBeGreaterThanOrEqual(p)
      expect(law.cdf(x - 1)).toBeLessThan(p)
    }
    const rng = seeded(10),
      again = seeded(10)
    for (let i = 0; i < 1000; i++) expect(law.sample(rng)).toBe(law.sample(again))
  })
  it('reduces to Poisson and handles both minimum-variance limits', () => {
    const poisson = lawFor('poisson', [4])
    for (const x of [0, 1, 4, 10, 40]) {
      expect(makeHCount(4, 0).law.pdf(x)).toBe(poisson.pdf(x))
      expect(fitHCount(4, 4).law.pdf(x)).toBe(poisson.pdf(x))
    }
    expect(fitHCount(0, 0).points).toEqual([0])
    expect(fitHCount(4, 0).points).toEqual([4])
    const limit = fitHCount(5.4, 0.24)
    expect(limit.points).toEqual([5, 6])
    expect(limit.law.pdf(5)).toBeCloseTo(0.6)
    expect(limit.law.pdf(6)).toBeCloseTo(0.4)
  })
  it('rejects invalid native and moment inputs', () => {
    expect(() => makeHCount(0, 0)).toThrow('positive')
    expect(() => makeHCount(2, 0.5)).toThrow('a·t < 1')
    expect(() => makeHCount(2, NaN)).toThrow('finite')
    expect(() => fitHCount(5.4, 0.23)).toThrow('minimum')
    expect(() => fitHCount(0, 1)).toThrow('zero')
    expect(() => fitHCount(5, -1)).toThrow('nonnegative')
  })
})
