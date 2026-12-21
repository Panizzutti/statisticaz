import { describe, it, expect, vi } from 'vitest'
import { analyzeVariable, queryVariable } from './variableAnalysis'
import { families, lawFor } from './laws'
import { simulate, type Column } from './models'
import { makeDiscrete, makeCustom } from './customLaw'

const base = { name: 'X', parents: [], description: 'Derived.', discrete: false, line: 7 }
const source = (values: number[]): Column => ({ ...base, values })
function query(c: Column, mode: 'left' | 'right' | 'between' | 'outside', a: number, b = a, p = 0.5) {
  return queryVariable(c, { mode, a, b, p })
}
function area(x: number[], y: number[]) {
  let sum = 0
  for (let i = 1; i < x.length; i++) sum += ((x[i] - x[i - 1]) * (y[i] + y[i - 1])) / 2
  return sum
}
describe('Analytic curves', () => {
  it('keeps distribution metadata, moments and independent upper-tail probabilities', () => {
    const c = { ...base, parents: ['Z'], values: [100, 200], exact: lawFor('normal', [0, 1]) }
    const a = analyzeVariable(c)
    expect(a.method).toBe('analytic')
    expect(a.parents).toEqual(['Z'])
    expect(a.line).toBe(7)
    expect(a.domain).toEqual([-4, 4])
    expect(a.support).toEqual([-Infinity, Infinity])
    expect(a.mean).toBe(0)
    expect(a.median).toBe(0)
    expect(a.variance).toBe(1)
    expect(a.q025).toBeCloseTo(-1.959963984540054, 10)
    expect(a.q975).toBeCloseTo(1.959963984540054, 10)
    expect(a.sampleSize).toBe(2)
    expect(area(a.x, a.pdf)).toBeCloseTo(0.999936657516, 5)
    expect(query(c, 'right', 9).probability / 1.1285884059538324e-19).toBeCloseTo(1, 11)
    expect(query(c, 'between', 9, 10).probability / 1.1285122074235907e-19).toBeCloseTo(1, 11)
    expect(query(c, 'outside', -9, 9).probability / 2.2571768119076648e-19).toBeCloseTo(1, 11)
    expect(query(c, 'between', 0.2, 0.2).probability).toBe(0)
    expect(query(c, 'left', 1, -Infinity, 0).quantile).toBe(-Infinity)
    expect(query(c, 'right', 1, 1, 1).quantile).toBe(Infinity)
    expect(query(c, 'left', 1, 1, 1.1).quantile).toBeNaN()
    expect(structuredClone(a)).toEqual(a)
    expect(analyzeVariable(c)).toBe(a)
  })
  it('samples each supported family on an increasing bounded mesh', () => {
    for (const f of families) {
      const params = f.params.map((p) => p.initial)
      const exact = lawFor(f.id, params)
      const r = analyzeVariable({ ...base, values: [], exact, discrete: f.discrete })
      expect(r.x.length, f.id).toBeLessThanOrEqual(1500)
      if (!f.discrete) expect(r.x.length, f.id).toBeGreaterThanOrEqual(1000)
      expect(
        r.x.every((v, i) => Number.isFinite(v) && (i === 0 || v > r.x[i - 1])),
        f.id,
      ).toBe(true)
      expect(
        r.pdf.every((p) => p >= 0),
        f.id,
      ).toBe(true)
      expect(
        r.cdf.every((v, i) => !i || v >= r.cdf[i - 1] - 1e-12),
        f.id,
      ).toBe(true)
      expect(
        r.cdf.every((v, i) => Math.abs(v + r.sf[i] - 1) < 1e-10),
        f.id,
      ).toBe(true)
    }
  })
  it('represents exact endpoint poles and resolves narrow modes', () => {
    const [_, square] = simulate('X ~ Normal(0, 1)\nY = X^2', 150, 12)
    const result = analyzeVariable(square)
    expect(result.x[0]).toBe(0)
    expect(result.pdf[0]).toBe(Infinity)
    expect(result.support).toEqual([0, Infinity])
    expect(result.mean).toBe(1)
    const c = { ...base, values: [], exact: lawFor('beta', [800000, 900000]) }
    const narrow = analyzeVariable(c)
    expect(narrow.domain[1] - narrow.domain[0]).toBeLessThan(0.02)
    expect(area(narrow.x, narrow.pdf)).toBeCloseTo(1, 4)
  })
})

describe('Custom laws and finite masses', () => {
  it('respects fractional atoms, including closest representable neighbors, and strict complements', () => {
    const pair = 1 + Number.EPSILON
    const { law, ...meta } = makeDiscrete([-0.25, 1, pair, 1.5], [1, 1, 3, 5])
    const c = { ...base, ...meta, discrete: true, exact: law, values: [] }
    const v = analyzeVariable(c)
    expect(v.discrete).toBe(true)
    expect(v.x).toEqual([-0.25, 1, pair, 1.5])
    expect(v.pdf).toEqual([0.1, 0.1, 0.3, 0.5])
    expect(v.cdf).toEqual([0.1, 0.2, 0.5, 1])
    expect(v.sf).toEqual([0.9, 0.8, 0.5, 0])
    expect(v.points).toEqual(v.x)
    expect(v.normalizer).toBe(10)
    expect(query(c, 'left', 99, 1).probability).toBe(0.2)
    expect(query(c, 'right', pair).probability).toBe(0.8)
    expect(query(c, 'between', pair).probability).toBe(0.3)
    expect(query(c, 'outside', pair).probability).toBe(0.7)
    expect(query(c, 'between', 1, 1.4).probability).toBe(0.4)
    expect(query(c, 'between', 1.1, 1.2).probability).toBe(0)
    expect(query(c, 'between', -1, 2, 0.5).quantile).toBe(pair)
    expect(query(c, 'outside', -1, 2, 0.51).quantile).toBe(1.5)
  })
  it('never drops a tiny weight between two large atoms', () => {
    const { law, ...meta } = makeDiscrete([0, 0.1, 0.2, 1], [1, 1e-25, 1e-25, 1])
    const c = { ...base, ...meta, discrete: true, exact: law, values: [] }
    expect(query(c, 'between', 0.1, 0.2).probability).toBe(1e-25)
  })
  it('crops wide integer supports without approximating query results', () => {
    const c = { ...base, discrete: true, values: [], exact: lawFor('discreteuniform', [0, 999999]) }
    const a = analyzeVariable(c)
    expect(a.support).toEqual([0, 999999])
    expect(a.x.length).toBeLessThanOrEqual(1500)
    expect(a.pdf[0]).toBe(1e-6)
    expect(query(c, 'between', 30.5, 31).probability).toBe(1e-6)
    expect(query(c, 'right', 999999).probability).toBe(1e-6)
    const points = Array.from({ length: 5000 }, (_, i) => i)
    const { law, ...meta } = makeDiscrete(
      points,
      points.map((x) => (x === 9 ? 1e6 : 1)),
    )
    const b = analyzeVariable({ ...base, ...meta, discrete: true, exact: law, values: [] })
    expect(b.x.length).toBeLessThanOrEqual(1500)
    expect(b.x).toContain(9)
  })
  it('preserves point mass identity even for a fractional constant', () => {
    const c = { ...base, values: [-0.3], constant: -0.3 }
    const a = analyzeVariable(c)
    expect(a.x).toEqual([-0.3])
    expect(a.discrete).toBe(true)
    expect(a.kurtosis).toBeNaN()
    expect(query(c, 'right', -0.3).probability).toBe(1)
    expect(query(c, 'between', -0.3).probability).toBe(1)
    expect(query(c, 'outside', -0.3).probability).toBe(0)
  })
  it('uses the normalized numerical law with discontinuity refinement', () => {
    const { law, ...meta } = makeCustom('density', (x) => (x < 0.31415 ? 1 : 3), 0, 1)
    const c = { ...base, ...meta, values: [0, 0], exact: law }
    const a = analyzeVariable(c)
    expect(a.method).toBe('numeric')
    expect(a.normalizer).toBeCloseTo(2.3717, 7)
    expect(a.x.some((x) => Math.abs(x - 0.31415) < 2e-7)).toBe(true)
    expect(area(a.x, a.pdf)).toBeCloseTo(1, 5)
    expect(query(c, 'between', 0, 0.31415).probability).toBeCloseTo(0.31415 / 2.3717, 7)
    expect(query(c, 'between', 0.2, 0.6).se).toBeUndefined()
  })
  it('does not re-invert an unchanged quantile when a bound moves', () => {
    const law = lawFor('uniform', [2, 4])
    const quantile = vi.fn(law.quantile)
    const c = { ...base, values: [], exact: { ...law, quantile } }
    analyzeVariable(c)
    quantile.mockClear()
    for (let i = 0; i < 100; i++) query(c, 'left', 0, i / 10, 0.41)
    expect(quantile).toHaveBeenCalledTimes(1)
  })
})

describe('Monte Carlo estimates', () => {
  it('uses the inverse empirical CDF and population moments without mutating draws', () => {
    const c = { ...source([4, 1, 1, 2]), discrete: true }
    const v = analyzeVariable(c)
    expect(v.method).toBe('empirical')
    expect(v.x).toEqual([1, 2, 4])
    expect(v.pdf).toEqual([0.5, 0.25, 0.25])
    expect(v.cdf).toEqual([0.5, 0.75, 1])
    expect(v.sf).toEqual([0.5, 0.25, 0])
    expect(v.mean).toBe(2)
    expect(v.variance).toBeCloseTo(1.5, 12)
    expect(v.median).toBe(1)
    expect(query(c, 'between', 1, 2)).toEqual({
      probability: 0.75,
      quantile: 1,
      se: Math.sqrt((0.75 * 0.25) / 4),
    })
    expect(query(c, 'right', 2).probability).toBe(0.5)
    expect(query(c, 'outside', 1, 2).probability).toBe(0.25)
    expect(query(c, 'between', 2, 1).probability).toBe(0)
    expect(c.values).toEqual([4, 1, 1, 2])
    const hundred = source(Array.from({ length: 100 }, (_, i) => i + 1))
    expect(query(hundred, 'left', 0, 1, 0.14).quantile).toBe(14)
  })
  it('estimates a smooth density without inventing point masses', () => {
    const [x] = simulate('X ~ Normal(0,1)', 30000, 18)
    const c = { ...x, exact: undefined }
    const a = analyzeVariable(c)
    expect(a.method).toBe('empirical')
    expect(a.atoms).toBeUndefined()
    expect(a.discrete).toBe(false)
    expect(area(a.x, a.pdf)).toBeCloseTo(1, 4)
    expect(Math.max(...a.pdf)).toBeCloseTo(0.4, 1)
    expect(a.mean).toBeCloseTo(0, 1)
    expect(a.skewness).toBeCloseTo(0, 1)
    expect(a.kurtosis).toBeCloseTo(0, 1)
  })
  it('preserves exact observed jumps and excludes ties from the density estimate', () => {
    const c = source([...Array(300).fill(0), ...Array.from({ length: 700 }, (_, i) => (i + 1) / 700)])
    const v = analyzeVariable(c)
    expect(v.atoms).toEqual([{ x: 0, mass: 0.3 }])
    const i = v.x.indexOf(0)
    expect(v.cdf[i]).toBe(0.3)
    expect(v.cdf[i - 1]).toBe(0)
    expect(v.sf[i]).toBe(0.7)
    expect(v.description).toMatch(/possible jumps/)
    expect(area(v.x, v.pdf)).toBeCloseTo(0.7, 4)
    expect(query(c, 'between', 0).probability).toBe(0.3)
  })
  it('crops extreme tails only in the display and retains estimated event mass', () => {
    const c = source([1e15, ...Array.from({ length: 999 }, (_, i) => i / 1000)])
    const a = analyzeVariable(c)
    expect(a.domain[1]).toBeLessThan(3)
    expect(a.support[1]).toBe(1e15)
    expect(query(c, 'right', 200).probability).toBe(0.001)
  })
})

it('respects scaled count lattices, including inclusive boundaries at nonintegers', () => {
  const [x, y] = simulate('X ~ Poisson(4)\nY = moments(X,1,1)', 100, 7)
  const a = analyzeVariable(y)
  expect(a.x[0]).toBe(-1)
  expect(a.x[1]).toBe(-0.5)
  expect(a.pdf[3]).toBeCloseTo(x.exact!.pdf(3), 12)
  expect(query(y, 'right', 0.5).probability).toBeCloseTo(x.exact!.sf(2), 12)
  expect(query(y, 'between', 0.5, 0.5).probability).toBeCloseTo(x.exact!.pdf(3), 12)
  expect(query(y, 'between', 0.5, 0.99).probability).toBeCloseTo(x.exact!.pdf(3), 12)
  expect(query(y, 'outside', 0.5, 0.99).probability).toBeCloseTo(1 - x.exact!.pdf(3), 12)
  expect(query(y, 'right', 0.50000000001).probability).toBeCloseTo(x.exact!.sf(3), 12)
})
