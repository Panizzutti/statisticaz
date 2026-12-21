import { describe, it, expect } from 'vitest'
import { makeCMP, fitCMP } from './countLaws'
import { lawFor, seeded } from './laws'

// Independent high precision series evaluation using mpmath (50 decimal digits).
const cases = [
  [3, 2, 7.158996536804385, 1.4535485249622122, 0.8871966855801772, 0.10476328576836876],
  [5, 0.65, 5992.4041733586555, 12.169256650024613, 18.287585929691033, 0.006508945009668498],
  [14.5, 2.3, 150.78746202403082, 2.9035304043070123, 1.3969383245962421, 0.32808841795603544],
  [0.68, 0.03, 2.9751684642039096, 1.8888837433453904, 5.129686792894723, 0.10015453953582898],
  [10000, 8, 1089186.6220682333, 2.7107124648764307, 0.40374857953377047, 0.5466227446262459],
  [4, 2.8, 7.757939180476618, 1.2908840867396263, 0.6029150775416353, 0.05465250873750125],
]
describe('Conway–Maxwell–Poisson', () => {
  it.each(cases)(
    'recovers λ = %d and ν = %d from independent moments',
    (lambda, nu, z, mean, variance, p3) => {
      const dist = makeCMP(lambda, nu)
      expect(dist.normalizer! / z).toBeCloseTo(1, 12)
      expect(dist.law.mean).toBeCloseTo(mean, 11)
      expect(dist.law.variance).toBeCloseTo(variance, 11)
      expect(dist.law.pdf(3)).toBeCloseTo(p3, 13)
      expect(dist.law.pdf(3.1)).toBe(0)
      expect(dist.law.quantile(1)).toBe(Infinity)
      expect(dist.points).toBeUndefined()
      const fitted = fitCMP(mean, variance)
      expect(fitted.lambda / lambda).toBeCloseTo(1, 9)
      expect(fitted.nu).toBeCloseTo(nu, 9)
      expect(fitted.law.mean).toBeCloseTo(mean, 9)
      expect(fitted.law.variance).toBeCloseTo(variance, 9)
      expect(fitted.description).toContain('ν')
    },
  )
  it.each([
    [4, 10],
    [6.1, 8.6],
    [5.4, 0.26],
    [1, 1e-9],
    [1, 0.0001],
    [1, 1.999],
    [0.2, 0.19],
    [0.04, 0.04],
    [4.3, 0.21001],
    [4.3, 20],
    [100, 1],
    [500, 800],
  ])('fits target mean %d and variance %d at varied dispersion', (m, v) => {
    const result = fitCMP(m, v),
      law = result.law
    expect(law.mean / m).toBeCloseTo(1, 9)
    expect(law.variance / v).toBeCloseTo(1, 9)
    expect(law.cdf(law.domain[1]) - law.cdf(law.domain[0])).toBeGreaterThan(0.999)
    expect(law.sf(law.quantile(0.999))).toBeLessThanOrEqual(0.00100000001)
  })
  it('reproduces Poisson and geometric cases and deterministic draws', () => {
    const pois = lawFor('poisson', [8]),
      a = makeCMP(8, 1).law,
      b = fitCMP(2, 6)
    expect(b.nu).toBe(0)
    for (let i = 0; i < 30; i++) {
      expect(a.pdf(i)).toBeCloseTo(pois.pdf(i), 13)
      expect(b.law.pdf(i)).toBeCloseTo((2 / 3) ** i / 3, 13)
    }
    const rng = seeded(10),
      rng2 = seeded(10)
    for (let i = 0; i < 500; i++) expect(a.sample(rng)).toBe(a.sample(rng2))
    expect(makeCMP(0, 0).law.pdf(0)).toBe(1)
    const geometric = fitCMP(5000, 5000 * 5001)
    expect(geometric.law.mean).toBeCloseTo(5000, 8)
    expect(geometric.law.pdf(0)).toBeCloseTo(1 / 5001, 12)
    expect(geometric.law.quantile(1)).toBe(Infinity)
    const far = makeCMP(3, 2).law
    expect(far.pdf(50)).toBeGreaterThan(0)
    expect(far.sf(50)).toBeGreaterThan(0)
  })
  it('labels limiting distributions, including the integer case', () => {
    const limit = fitCMP(5.4, 0.24)
    expect(limit.nu).toBe(Infinity)
    expect(limit.description).toContain('limit')
    expect(limit.points).toEqual([5, 6])
    expect(limit.law.pdf(5)).toBeCloseTo(0.6)
    expect(limit.law.pdf(6)).toBeCloseTo(0.4)
    expect(fitCMP(6, 0).points).toEqual([6])
    expect(fitCMP(0, 0).points).toEqual([0])
  })
  it('explains inadmissible inputs and refuses unresolved wide series', () => {
    expect(() => fitCMP(1, 30)).toThrow('maximum')
    expect(() => fitCMP(5.4, 0.23)).toThrow('at least')
    expect(() => fitCMP(0, 1)).toThrow('zero')
    expect(() => makeCMP(1, 0)).toThrow('λ < 1')
    expect(() => makeCMP(4, -1)).toThrow('nonnegative')
    expect(() => makeCMP(50, 0.01)).toThrow('wide')
    expect(() => makeCMP(NaN, 1)).toThrow('finite')
  })
})
