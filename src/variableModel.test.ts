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
  it('compares Poisson, CMP and GammaDiffPoisson over the same initial interval', () => {
    const { source, target, region, shown } = initialSimulation
    expect(source.split('\n')).toEqual([
      'm = 4',
      'v = 10',
      'X ~ Poisson(m)',
      'Y ~ CMPmv(m, v)',
      'Z ~ GammaDiffPoissonMV(m, v)',
    ])
    expect(target).toBe('X')
    expect(shown).toEqual(['X', 'Y', 'Z'])
    expect(region).toMatchObject({ mode: 'between', a: 2, b: 6 })
    const model = buildModel(initialSimulation)
    const result = model.query(target, region, shown)
    expect(result.probability).toBeCloseTo(0.7977478271537553, 10)
    expect(result.others.map((c) => c.name)).toEqual(['Y', 'Z'])
    expect(result.others[0].probability).toBeCloseTo(0.565309, 6)
    expect(result.others[1].probability).toBeCloseTo(0.554214, 6)
    expect(model.data.rows.slice(2).map((c) => c.name)).toEqual(shown)
    for (const c of model.data.rows.slice(2)) {
      expect(c.mean).toBeCloseTo(4, 8)
      expect(c.variance).toBeCloseTo(c.name === 'X' ? 4 : 10, 8)
    }
  })
  it('changes the two fitted variances while preserving the Poisson baseline', () => {
    const { source, target, region, shown } = initialSimulation
    const before = buildModel(initialSimulation)
    const after = buildModel({ ...initialSimulation, source: source.replace('v = 10', 'v = 4') })
    expect(after.data.issues).toEqual([])
    expect(after.data.rows[2]).toEqual(before.data.rows[2])
    const baseline = before.query(target, region, shown).probability
    const result = after.query(target, region, shown)
    expect(result.probability).toBe(baseline)
    expect(result.others).toHaveLength(2)
    for (const c of result.others) expect(c.probability).toBeCloseTo(baseline, 8)
    for (const c of after.data.rows.slice(3)) expect(c.variance).toBeCloseTo(4, 8)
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
it('fits and inspects a valid GammaDiffPoisson while explaining an infeasible CMP', () => {
  const { data } = build('m=1\nv=30\nX ~ Poisson(m)\nY ~ CMPmv(m, v)\nZ ~ GammaDiffPoissonMV(m, v)\nE(Z)')
  expect(data.rows.slice(2).map((c) => c.name)).toEqual(['X', 'Z'])
  expect(data.rows[2].variance).toBe(1)
  expect(data.rows[3].variance).toBeCloseTo(30, 8)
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
it('builds the same GammaDiffPoisson law from an editable survival formula', () => {
  const { data, query } = build(examples.find((e) => e.name === 'Build GammaDiffPoisson from S')!.source)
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

it('normalizes a named PDF once, draws independently and reuses the law in expressions', () => {
  const { data } = build(`shape = 2
weight(t) = t^shape
D = PDF(weight, 0, 1)
X ~ D
Y ~ D
D(0.5)
D.pdf(0.5)
D.cdf(0.5)
D.quantile(0.125)
D.mean()
D.variance()
E(X)
P(Y <= 0.5)
corr(X,Y)
Z = D.cdf(X)
E(Z)
B = PDF(D(x)^2, 0, 1)
E(B)
w = D.pdf(0.5) + D.cdf(0.5)
E(w)`)
  expect(data.issues).toEqual([])
  const values = data.scalars.map((q) => q.value)
  expect(values).toHaveLength(12)
  for (const [i, n] of [0.75, 0.75, 0.125, 0.5, 0.75, 0.0375, 0.75, 0.125].entries())
    expect(values[i]).toBeCloseTo(n, 6)
  expect(Math.abs(values[8])).toBeLessThan(0.06)
  expect(values[9]).toBeCloseTo(0.5, 1)
  expect(values[10]).toBeCloseTo(5 / 6, 6)
  expect(values[11]).toBeCloseTo(0.875, 6)
})
it('uses parameterized and discrete law objects with separate streams', () => {
  const { data } = build(
    'Power(t) = PDF(x^t, 0, 1)\nD = Power(2)\nX ~ D\nW = PMF(k, 1, 3)\nK ~ W\nW.pmf(3)\nE(K)\nE(X)',
  )
  expect(data.issues).toEqual([])
  expect(data.scalars[0].value).toBeCloseTo(0.5)
  expect(data.scalars[1].value).toBeCloseTo(14 / 6)
  expect(data.scalars[2].value).toBeCloseTo(0.75)
})

it('reports bad law references at their lines and keeps independent calculations', () => {
  const { data } = build(
    'Bad = PDF(-1, 0, 1)\nX ~ Bad\nGood = PDF(1, 0, 1)\nGood.quantile(2)\nGood.cdf(0.25)',
  )
  expect(data.issues?.map((i) => i.line)).toEqual([1, 2, 4])
  expect(data.scalars[0].value).toBeCloseTo(0.25)
})

it('reuses an HCount object and evaluates it above the CMP limit', () => {
  const { data } = build(
    'm=5.4\nv=50\nD = HCountMV(m, v)\nX ~ D\nY ~ D\nZ ~ CMPmv(m,v)\nD.pmf(0)\nX.cdf(0)\nVar(Y)\ncorr(X,Y)',
  )
  expect(data.issues).toEqual([{ line: 6, message: expect.stringMatching(/maximum CMP variance is 34.56/) }])
  expect(data.rows[2].parameters).toMatchObject({ family: 'HCount', mv: true })
  expect(data.rows[3].parameters).toBeUndefined()
  expect(data.scalars[0].value).toBeCloseTo(0.14122840696, 9)
  expect(data.scalars[1].value).toBe(data.scalars[0].value)
  expect(data.scalars[2].value).toBeCloseTo(50, 8)
  expect(Math.abs(data.scalars[3].value)).toBeLessThan(0.06)
})
it('keeps the comparison usable at variance 1,000', () => {
  const example = examples.find((e) => e.name.startsWith('HCount'))!
  const { data, query } = build(example.source.replace('v = 50', 'v = 1000'))
  expect(data.issues).toEqual([])
  const q = query('X', { mode: 'left', a: 0, b: 0, p: 0.95 }, ['X', 'Y'])
  expect(q.probability).toBeCloseTo(0.85046, 5)
  expect(q.others[0].probability).toBeCloseTo(0.945, 3)
})
