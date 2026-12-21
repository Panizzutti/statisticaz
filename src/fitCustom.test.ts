import { describe, it, expect } from 'vitest'
import { fitCustom } from './fitCustom'
import { makeCustom } from './customLaw'

const beta = (x: number, a: number, b: number) => x ** (a - 1) * (1 - x) ** (b - 1)
const normal = (x: number, a: number, b: number) => Math.exp(-0.5 * ((x - a) / b) ** 2)
const quadratic = (x: number, a: number, b: number) => Math.exp(a * x + b * x * x)
const cmp = (k: number, a: number, b: number) => {
  let w = 1
  for (let i = 1; i <= k; i++) w *= a / i ** b
  return w
}
describe('Two-moment custom fitting', () => {
  it.each([
    [2, 3],
    [0.75, 2.2],
    [4.5, 2.15],
    [1, 1],
    [0.5, 0.5],
    [12, 21],
  ])('recovers beta shapes %d, %d from closed form targets', (a, b) => {
    const m = a / (a + b),
      v = (a * b) / ((a + b) ** 2 * (a + b + 1))
    const result = fitCustom('density', beta, 0, 1, m, v, 1, 1)
    expect(result.a).toBeCloseTo(a, 7)
    expect(result.b).toBeCloseTo(b, 7)
    expect(result.law.mean).toBeCloseTo(m, 9)
    expect(result.law.variance).toBeCloseTo(v, 9)
    expect(result.numerical).toBe(true)
    expect(result.description).toMatch(/^a = .+ · b = .+$/)
  })
  it('handles a truncated Gaussian with a nonzero coordinate origin', () => {
    const source = makeCustom('density', (x) => normal(x, 35, 0.95), 28, 39)
    const result = fitCustom('density', normal, 28, 39, source.law.mean, source.law.variance, 33, 1.4)
    expect(result.a).toBeCloseTo(35, 7)
    expect(result.b).toBeCloseTo(0.95, 7)
    expect(result.law.cdf(34)).toBeCloseTo(source.law.cdf(34), 8)
  })
  it('solves a finite integer kernel with two shape parameters', () => {
    const source = makeCustom('pmf', (k) => cmp(k, 3, 0.7), 0, 40)
    const result = fitCustom('pmf', cmp, 0, 40, source.law.mean, source.law.variance, 1, 1)
    expect(result.a).toBeCloseTo(3, 8)
    expect(result.b).toBeCloseTo(0.7, 8)
    expect(result.law.pdf(2)).toBeCloseTo(source.law.pdf(2), 10)
    expect(result.points).toHaveLength(41)
  })
  it('allows negative fitted parameters and zero starting values', () => {
    const source = makeCustom('pmf', (k) => quadratic(k, -0.4, -0.07), -12, 12)
    const result = fitCustom('pmf', quadratic, -12, 12, source.law.mean, source.law.variance, 0, 0)
    expect(result.a).toBeCloseTo(-0.4, 8)
    expect(result.b).toBeCloseTo(-0.07, 8)
  })
  it('refines a piecewise density against its final adaptive moments', () => {
    const weight = (x: number, a: number, b: number) => (x < 0.231 ? a : x > 0.766 ? b : 1)
    const source = makeCustom('density', (x) => weight(x, 0.7, 1.4), 0, 1)
    const result = fitCustom('density', weight, 0, 1, source.law.mean, source.law.variance, 1, 1)
    expect(result.a).toBeCloseTo(0.7, 7)
    expect(result.b).toBeCloseTo(1.4, 7)
  })
  it('rejects parameters that cannot be separately identified even at a matching start', () => {
    expect(() => fitCustom('density', (x, a, b) => a * Math.exp(b * x), 0, 1, 0.5, 1 / 12, 1, 0)).toThrow(
      'independent',
    )
    expect(() => fitCustom('density', (x, a, b) => Math.exp((a + b) * x), -1, 1, 0.2, 0.3, 0, 0)).toThrow(
      'independent',
    )
    expect(() => fitCustom('pmf', () => 1, 0, 10, 5, 10, 1, 1)).toThrow('independent')
  })
  it('rejects impossible moments, invalid formulas and unbounded work', () => {
    expect(() => fitCustom('density', normal, -Infinity, Infinity, 0, 1, 0, 1)).toThrow('finite')
    expect(() => fitCustom('density', beta, 0, 1, -1, 0.1, 1, 1)).toThrow('mean')
    expect(() => fitCustom('density', beta, 0, 1, 0.5, 0.3, 1, 1)).toThrow('variance')
    expect(() => fitCustom('pmf', cmp, 0, 20, 1.5, 0.2, 1, 1)).toThrow('variance')
    expect(() => fitCustom('pmf', cmp, 0, 5000, 1, 1, 1, 1)).toThrow('4,096')
    expect(() => fitCustom('density', () => -1, 0, 1, 0.3, 0.1, 1, 1)).toThrow('nonnegative')
    expect(() => fitCustom('density', () => NaN, 0, 1, 0.3, 0.1, 1, 1)).toThrow('nonnegative')
    expect(() => fitCustom('density', () => 0, 0, 1, 0.3, 0.1, 1, 1)).toThrow('variance')
  })
})
