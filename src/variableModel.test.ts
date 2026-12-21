import { describe, it, expect } from 'vitest'
import { buildModel } from './variableModel'
import { examples } from './variableExamples'
import { initialSimulation } from './projects'
const build = (source: string) => buildModel({ source, count: 5000, seed: 42 })

describe('Variable workspace', () => {
  it.each(examples.map((x) => [x.name, x.source, x.target] as const))('computes %s', (_, source, target) => {
    const model = build(source)
    expect(model.data.issues).toEqual([])
    expect(model.data.rows.find((x) => x.name === target)).toBeDefined()
    const q = model.query(target)
    expect(q.probability).toBeGreaterThanOrEqual(0)
    expect(q.probability).toBeLessThanOrEqual(1)
    for (const c of model.data.scalars) expect(isFinite(c.value)).toBe(true)
  })
  it('compares the same event at shared moments', () => {
    const model = buildModel(initialSimulation)
    const result = model.query('X', initialSimulation.region, ['X', 'Y'])
    expect(result.probability).toBeCloseTo(0.554214, 6)
    expect(result.others[0].probability).toBeCloseTo(0.565309, 6)
    for (const c of model.data.rows.slice(2)) {
      expect(c.mean).toBeCloseTo(4, 8)
      expect(c.variance).toBeCloseTo(10, 8)
    }
  })
  it('queries moments, composed variables, weighted events, density and quantiles from their laws', () => {
    const v = build(
      'X ~ Discrete([-2, 0.1, 4], [1, 2, 1])\nP(X = 0.1)\nP(-2 <= X <= 0.1)\nQ(X, 0.75)\nP(X^2 > 3)\nE(X)\nVar(X)\npmf(X, -2)\ncdf(X, -2)\nsf(X, -2)',
    )
    expect(v.data.rows).toHaveLength(1)
    const queries = v.data.scalars
    expect(queries.map((x) => x.line)).toEqual([2, 3, 4, 5, 6, 7, 8, 9, 10])
    const expected = [0.5, 0.75, 0.1, 0.5, 0.55, 4.7025, 0.25, 0.25, 0.75]
    for (const [i, x] of queries.entries()) {
      expect(x.value).toBeCloseTo(expected[i], 7)
      expect(x.method).not.toBe('empirical')
    }
  })
  it('observes shared draws in conditional statistics', () => {
    const v = build('X ~ Normal(0,1)\nY = X + X\nP(Y > 0 | X > 0)\nE(Y-X-X | X>0)\ncorr(X,Y)\nVar(Y)')
    expect(v.data.scalars.map((q) => q.value)).toEqual([1, 0, 1, 4])
    expect(v.data.scalars.map((q) => q.method)).toEqual(['empirical', 'empirical', 'empirical', 'analytic'])
  })
  it('keeps normalized densities and transformed laws independent of draw count', () => {
    const source = 'X ~ Density(3*x^2, 0, 1)\nY = X^2\nP(Y <= 0.25)\npdf(X, 0.5)\nE(Y)'
    const { data } = buildModel({ source, count: 10, seed: 1 })
    expect(data.scalars[0].value).toBeCloseTo(0.125, 7)
    expect(data.scalars[1].value).toBeCloseTo(0.75, 7)
    expect(data.scalars[2].value).toBeCloseTo(0.6, 7)
  })
})
it('fits and inspects a valid Gamma Difference while explaining an infeasible CMP', () => {
  const { data } = build('m=1\nv=30\nX ~ GammaDifferenceMV(m, v)\nY ~ CMPmv(m, v)\nE(X)')
  expect(data.rows.at(-1)?.name).toBe('X')
  expect(data.scalars[0].value).toBeCloseTo(1, 10)
  expect(data.issues).toHaveLength(1)
  expect(data.issues?.[0]).toMatchObject({
    line: 4,
    message: expect.stringMatching(/maximum CMP variance is 2/),
  })
})
it('defines a reusable law, preserving parameter precedence and independent draws', () => {
  const { data } = build('Power(t) = Density(x^t, 0, 1)\nX ~ Power(1+1)\nY ~ Power(3)\nE(X)\nE(Y)\ncorr(X,Y)')
  expect(data.issues).toEqual([])
  expect(data.scalars[0].value).toBeCloseTo(0.75, 8)
  expect(data.scalars[1].value).toBeCloseTo(0.8, 8)
  expect(Math.abs(data.scalars[2].value)).toBeLessThan(0.06)
})
it('locates errors on user query lines even with implicit intermediate columns', () => {
  const { data } = build('X ~ Normal(0,1)\nP(X < B)\nQ(X,1.3)\nY = X^2\nE(Y)')
  expect(data.issues?.map((x) => x.line)).toEqual([2, 3])
  expect(data.scalars[0].value).toBeCloseTo(1)
})
it('builds the same Gamma Difference law from an editable survival formula', () => {
  const { data, query } = build(examples.find((e) => e.name === 'Build Gamma Difference from S')!.source)
  expect(data.issues).toEqual([])
  expect(data.scalars[0].value).toBeCloseTo(2.82499999995, 8)
  expect(data.scalars[1].value).toBeCloseTo(data.scalars[0].value, 9)
  for (const i of [0, 2, 4, 5, 6, 9, 12]) {
    const event = { a: i, b: i, p: 0.5, mode: 'between' } as const
    expect(query('X', event).probability).toBeCloseTo(query('Y', event).probability, 10)
  }
})
it('can reuse scalar helpers in other functions, transforms and probabilities', () => {
  const { data } = build('g(x)=x^2\nh(a)=g(a)+1\nX ~ Discrete([-2, 0, 2])\nY=h(X)\nP(g(X)>3)\nE(h(X))')
  expect(data.issues).toEqual([])
  expect(data.scalars[0].value).toBeCloseTo(2 / 3, 10)
  expect(data.scalars[1].value).toBeCloseTo(11 / 3, 10)
  expect(data.rows[1].mean).toBeCloseTo(11 / 3, 10)
})
