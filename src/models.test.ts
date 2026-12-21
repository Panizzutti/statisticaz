import { describe, expect, it } from 'vitest'
import { simulate } from './models'
import { families } from './laws'

const mean = (v: number[]) => v.reduce((s, x) => s + x, 0) / v.length
function variance(v: number[]) {
  const m = mean(v)
  return mean(v.map((x) => (x - m) ** 2))
}

describe('Model semantics', () => {
  it('accepts all scalar family definitions and the historical spelling of chi-squared', () => {
    const source = families
      .map((f) => f.id + 'Var ~ ' + f.id + '(' + f.params.map((p) => p.initial).join(',') + ')')
      .join('\n')
    const columns = simulate(source + '\nC ~ ChiSquared(1)', 100, 2026)
    expect(columns).toHaveLength(families.length + 1)
    for (const c of columns) {
      expect(c.values.every(Number.isFinite)).toBe(true)
      expect(c.parents).toEqual([])
      expect(c.exact).toBeDefined()
    }
  })
  it('combines Gaussian loadings by independent source before computing variance', () => {
    const [x, y, a, b, c, d, e] = simulate(
      `
      X ~ Normal(1,2)
      Y ~ Normal(1,2)
      A = X + X
      B = X + Y
      C = B - X
      D = 2*X - A
      E = affine(B, -3, 5)
    `,
      30000,
      6,
    )
    expect(a.parents).toEqual(['X'])
    expect(a.values.every((v, i) => v === 2 * x.values[i])).toBe(true)
    expect(a.exact!.variance).toBeCloseTo(16)
    expect(variance(a.values)).toBeCloseTo(16, 0)
    expect(b.parents).toEqual(['X', 'Y'])
    expect(b.exact!.variance).toBeCloseTo(8)
    expect(variance(b.values)).toBeCloseTo(8, 0)
    expect(c.exact!.mean).toBe(1)
    expect(c.exact!.variance).toBe(4)
    expect(c.values[0]).toBeCloseTo(y.values[0])
    expect(d.exact!.variance).toBe(0)
    expect(d.exact!.pdf(0)).toBe(1)
    expect(d.values.every((v) => v === 0)).toBe(true)
    expect(e.exact!.variance).toBeCloseTo(72)
    expect(e.exact!.mean).toBe(-1)
  })
  it('uses both inverse branches and distinguishes noncentral Gaussian squares', () => {
    const [, a, b, c, d] = simulate(
      'Z ~ Normal(0,1)\nA = Z²\nB = Z * Z\nC = (2*Z + 3)^2\nD = exp(Z)',
      1000,
      3,
    )
    expect(a.values).toEqual(b.values)
    expect(a.description).not.toContain('noncentral')
    expect(a.exact!.cdf(1)).toBeCloseTo(0.6826894921370859, 14)
    expect(a.exact!.pdf(1)).toBeCloseTo(0.24197072451914337, 14)
    expect(a.exact!.pdf(0)).toBe(Infinity)
    expect(a.exact!.pdf(-1)).toBe(0)
    expect(a.exact!.quantile(0.95)).toBeCloseTo(3.84145882069412, 10)
    expect(a.exact!.variance).toBeCloseTo(2)
    expect(a.exact!.kurtosis).toBeCloseTo(12)
    expect(c.description).toContain('noncentral')
    expect(c.description).toContain('2.25')
    expect(c.exact!.mean).toBeCloseTo(13)
    expect(c.exact!.variance).toBeCloseTo(176)
    expect(c.exact!.cdf(9)).toBeCloseTo(0.4986501019683699, 13)
    expect(d.exact!.mean).toBeCloseTo(Math.exp(0.5))
  })
  it('preserves independent substreams across unrelated edits and draw counts', () => {
    const a = simulate('X ~ Normal(0,1)\nY ~ Normal(0,1)', 1000, 2)
    const b = simulate('W ~ Beta(1,5)\nY ~ Normal(0,1)\nX ~ Normal(0,1)', 1200, 2)
    expect(a[0].values).toEqual(b[2].values.slice(0, 1000))
    expect(a[1].values).toEqual(b[1].values.slice(0, 1000))
    expect(a[0].values).not.toEqual(a[1].values)
  })
  it('uses the parent draws under an independent mixture selector', () => {
    const [a, b, m, p] = simulate(
      'A ~ PointMass(.5)\nB ~ Normal(2,1)\nM = mixture(A, B, .3)\nP = M == .5',
      15000,
      3,
    )
    expect(a.exact!.cdf(0.4)).toBe(0)
    expect(a.exact!.cdf(0.5)).toBe(1)
    expect(m.values.every((x, i) => x === a.values[i] || x === b.values[i])).toBe(true)
    expect(m.exact).toBeUndefined()
    expect(mean(p.values)).toBeCloseTo(0.3, 1)
  })
  it('flattens overlapping mixtures of compatible measures without assuming independence', () => {
    const [a, b, m, d] = simulate(
      'A ~ Normal(0,1)\nB ~ Normal(2,1)\nM = mixture(A, B, .5)\nD = mixture(A, M, .5)',
      5000,
      3,
    )
    expect(m.exact!.mean).toBe(1)
    expect(m.exact!.variance).toBe(2)
    expect(m.exact!.cdf(1)).toBeCloseTo(0.5)
    expect(d.exact!.mean).toBeCloseTo(0.5)
    expect(d.exact!.pdf(0.7)).toBeCloseTo(0.75 * a.exact!.pdf(0.7) + 0.25 * b.exact!.pdf(0.7), 12)
    expect(d.exact!.cdf(d.exact!.quantile(0.97))).toBeCloseTo(0.97)
    const [, , p] = simulate('A ~ PointMass(0)\nB ~ Poisson(4)\nM = mixture(A,B,0.2)', 5000, 2)
    expect(p.exact!.pdf(0)).toBeCloseTo(0.2 + 0.8 * Math.exp(-4))
    expect(p.exact!.variance).toBeCloseTo(5.76)
  })
  it('normalizes Bernstein coefficients and propagates nonlinear draws', () => {
    const [x, y] = simulate('X ~ Bernstein(-2,2,[1,0,1])\nY = X^2', 15000, 100)
    expect(x.exact!.pdf(-2)).toBeCloseTo(0.375)
    expect(x.exact!.pdf(0)).toBeCloseTo(0.1875)
    expect(x.exact!.cdf(0)).toBeCloseTo(0.5)
    expect(x.exact!.quantile(0.5)).toBeCloseTo(0)
    expect(x.exact!.variance).toBeCloseTo(1.6)
    expect(mean(y.values)).toBeCloseTo(1.6, 1)
    expect(y.exact!.mean).toBeCloseTo(1.6)
    expect(y.exact!.variance).toBeCloseTo(3 * (1 / 5 + 1 / 7) * 4 - 1.6 ** 2)
    expect(y.exact!.cdf(1)).toBeCloseTo(0.40625)
    expect(y.exact!.pdf(1)).toBeCloseTo(0.234375)
    expect(y.exact!.pdf(0)).toBe(Infinity)
    expect(y.values.every((v, i) => v === x.values[i] ** 2)).toBe(true)
  })
  it('accounts for one-sided square branches and their supported endpoints', () => {
    const [, a, , b, , c] = simulate(
      'X ~ Uniform(-3,-1)\nA = X^2\nY ~ Beta(2,1)\nB = Y^2\nZ ~ StudentT(7)\nC = Z^2',
      500,
      99,
    )
    expect(a.exact!.domain).toEqual([1, 9])
    expect(a.exact!.pdf(4)).toBeCloseTo(0.125)
    expect(b.exact!.pdf(0)).toBeCloseTo(1)
    expect(b.exact!.mean).toBeCloseTo(0.5)
    expect(b.exact!.variance).toBeCloseTo(1 / 12)
    expect(b.exact!.skewness).toBeCloseTo(0)
    expect(b.exact!.kurtosis).toBeCloseTo(-1.2)
    expect(c.exact!.mean).toBeCloseTo(7 / 5)
  })
  it('truncates a fresh draw, including right-tail and discrete cases', () => {
    const [x, y, t, , z] = simulate(
      'X ~ Normal(0,1)\nY = truncate(X,0,2)\nT = truncate(X,9,10)\nA ~ Poisson(4)\nZ = truncate(A,2.1,4.7)',
      3000,
      777,
    )
    expect(y.values.every((v, i) => v >= 0 && v <= 2 && v !== x.values[i])).toBe(true)
    expect(mean(y.values)).toBeCloseTo(0.72278975, 1)
    expect(y.exact!.mean).toBeCloseTo(0.72278975, 6)
    expect(y.exact!.variance).toBeCloseTo(0.25131628, 6)
    expect(y.exact!.cdf(y.exact!.quantile(0.5))).toBeCloseTo(0.5, 11)
    expect(t.values.every((v) => v >= 9 && v <= 10)).toBe(true)
    expect(mean(t.values)).toBeCloseTo(9.108, 1)
    expect(z.values.every((v) => v === 3 || v === 4)).toBe(true)
    expect(mean(z.values)).toBeCloseTo(3.5, 1)
    expect(z.exact!.pdf(3)).toBeCloseTo(0.5)
    expect(z.exact!.sf(3)).toBeCloseTo(0.5)
  })
  it('averages independent draws without treating each occurrence as its root', () => {
    const [, a, b, c] = simulate('X ~ Normal(0,2)\nA = avg(X,16)\nB = avg(X,16)\nC = A-B', 20000, 45)
    expect(variance(a.values)).toBeCloseTo(0.25, 1)
    expect(a.values).not.toEqual(b.values)
    expect(c.exact!.variance).toBeCloseTo(0.5)
    expect(variance(c.values)).toBeCloseTo(0.5, 1)
  })
  it('propagates analytic overlays through averages, regions and affine transforms', () => {
    const [, a, , b, c, d, , e] = simulate(
      `
      X ~ Exponential(1)
      A = avg(X,30)
      Y ~ Normal(0,1)
      B = -1 < Y <= 1
      C = 100*exp(Y)
      D = affine(X,-2,7)
      K ~ DiscreteUniform(1,6)
      E = 5 >= K > 2
    `,
      1000,
      123,
    )
    expect(a.exact!.variance).toBeCloseTo(1 / 30, 12)
    expect(b.exact!.mean).toBeCloseTo(0.6826894921370859, 14)
    expect(c.exact!.cdf(100)).toBeCloseTo(0.5)
    expect(d.exact!.cdf(5)).toBeCloseTo(Math.exp(-1))
    expect(e.exact!.mean).toBeCloseTo(0.5)
  })
  it('applies comparisons, chaining, precedence and function composition per row', () => {
    const [x, y, z, t, u] = simulate(
      `
      # Arithmetic
      X ~ Uniform(-2,2)
      Y = indicator(-1 ≤ X < 1)
      Z = min(3, max(-1, -X^2 + 2))
      T = sqrt(abs(X)) / 2 + log(exp(X))
      U = 2 ^ 3 ^ 2
    `,
      100,
      0,
    )
    x.values.forEach((v, i) => {
      expect(y.values[i]).toBe(+(-1 <= v && v < 1))
      expect(z.values[i]).toBe(Math.min(3, Math.max(-1, 2 - v * v)))
      expect(t.values[i]).toBeCloseTo(Math.sqrt(Math.abs(v)) / 2 + v)
      expect(u.values[i]).toBe(512)
    })
  })
})

it('rejects invalid models with actionable line numbers and bounds', () => {
  for (const row of [
    'X ~ Uniform(0,1)',
    'Z = Y + X',
    'A ~ Normal(1,0)',
    'B ~ Bernstein(0,2,[1,-1,1])',
    'C ~ Bernstein(0,2,[0,0])',
    'D = mixture(X,X,1.1)',
    'D = truncate(X,3,2)',
    'Z = sqrt(-1)',
    'W = X / 0',
    'U = 2 3 X',
    'Q = avg(X, 200000)',
    'P = foo(X)',
    'V = X.bad',
    'K = (1 + 2',
    'R = 3; X = 2',
  ])
    expect(() => simulate('X ~ Normal(0,1)\n' + row, 1000, 0)).toThrow('Line 2')
  expect(() => simulate('X ~ Normal(0,1)\nA = avg(X,10000)', 50000, 0)).toThrow('Reduce')
  expect(() => simulate('X ~ Normal(0,1)', 50001, 0)).toThrow('50,000')
  expect(() => simulate('   # no variables', 20, 0)).toThrow('Define')
})

describe('User-defined variables and expression language', () => {
  it('uses physical source lines and named constants in laws, bounds and formulas', () => {
    const [a, b, x, y, z] = simulate(
      `
# Test model
a = 1.2
b = sqrt(4) + 1/2
X ∼ Density(exp(-(x^2-a)^2), -b, b)
Y = 0.6X+1
Z = X^2`,
      4000,
      42,
    )
    expect(a.constant).toBe(1.2)
    expect(a.line).toBe(3)
    expect(b.constant).toBe(2.5)
    expect(x.line).toBe(5)
    expect(x.parents).toEqual(['a', 'b'])
    expect(x.exact!.cdf(0)).toBeCloseTo(0.5, 8)
    expect(x.exact!.pdf(0)).toBeCloseTo(Math.exp(-(1.2 ** 2)) / x.normalizer!, 7)
    expect(x.numerical).toBe(true)
    expect(y.numerical).toBe(true)
    expect(y.parents).toEqual(['X'])
    expect(y.values.every((v, i) => v === 0.6 * x.values[i] + 1)).toBe(true)
    expect(y.exact!.mean).toBeCloseTo(1, 8)
    expect(z.numerical).toBe(true)
    expect(z.exact!.cdf(1)).toBeCloseTo(x.exact!.cdf(1) - x.exact!.cdf(-1), 8)
    expect(z.exact!.mean).toBeCloseTo(x.exact!.variance, 8)
  })
  it('normalizes custom density weights and propagates numerical provenance', () => {
    const [x, y, a, b, c, d] = simulate(
      'X ~ PDF(1 + x**2,-1,1)\nY = sin(X)/2 + 3\nA = X < 0\nB = X + 1\nC = mixture(X,X,0.5)\nD=avg(X,2)',
      3000,
      42,
    )
    expect(x.normalizer).toBeCloseTo(8 / 3, 8)
    expect(x.exact!.variance).toBeCloseTo(0.4, 7)
    expect(x.exact!.pdf(0.5)).toBeCloseTo(15 / 32, 8)
    expect(y.exact).toBeUndefined()
    expect(y.values.every((v, i) => v === Math.sin(x.values[i]) / 2 + 3)).toBe(true)
    expect(a.exact!.mean).toBeCloseTo(0.5, 7)
    for (const child of [y, a, b, c, d]) expect(child.numerical).toBe(true)
  })
  it('accepts CDF, quantile and piecewise definitions, including unbounded support', () => {
    const [a, b, c, d, e] = simulate(
      `
      A ~ CDF(x**2,0,1)
      B ~ Quantile(sqrt(p))
      C ~ Density(if(x>0, 2x, 0), 0,1)
      D ~ PDF(exp(-x^2/2)/sqrt(2π), -∞, inf)
      E ~ Quantile(u^0.5)`,
      500,
      3,
    )
    for (const law of [a, b, c, e]) {
      expect(law.numerical).toBe(true)
      expect(law.exact!.cdf(0.4)).toBeCloseTo(0.16, 5)
      expect(law.exact!.quantile(0.25)).toBeCloseTo(0.5, 5)
      expect(law.exact!.mean).toBeCloseTo(2 / 3, 4)
    }
    expect(d.exact!.cdf(0)).toBeCloseTo(0.5, 7)
    expect(d.exact!.variance).toBeCloseTo(1, 5)
  })
  it('uses the right support for PMFs and arbitrary finite measures', () => {
    const [k, x, a, b, c, d, e, y, z, t, m] = simulate(
      `
      K ~ PMF(k^2,1,6)
      X ~ Discrete([-1.5, 0, 3.2], [1,2,1])
      A = X < 3.2
      B = X >= -1.5
      C = 3.2 > X >= -1.5
      D = 0 < X <= 3.2
      E = X == -1.5
      Y = 2X + 1
      Z = X^2
      T = truncate(X,0,3.2)
      M = mixture(X,X,.5)
    `,
      1000,
      3,
    )
    expect(k.normalizer).toBeCloseTo(91)
    expect(k.exact!.pdf(6)).toBeCloseTo(36 / 91, 10)
    expect(x.points).toEqual([-1.5, 0, 3.2])
    expect(x.exact!.pdf(3.2)).toBeCloseTo(0.25)
    expect(x.exact!.cdf(-1.5)).toBeCloseTo(0.25)
    expect([a, b, c, d, e].map((test) => test.exact!.mean)).toEqual([0.75, 1, 0.75, 0.25, 0.25])
    expect(y.exact!.pdf(-2)).toBe(0.25)
    expect(z.exact!.pdf(2.25)).toBe(0.25)
    expect(t.exact!.pdf(3.2)).toBeCloseTo(1 / 3)
    expect(m.exact!.pdf(-1.5)).toBe(0.25)
  })
  it('handles arithmetic, constants and inactive domains in lazy branches', () => {
    const [a, x, b, c, d, e, f, g, h] = simulate(
      `
      a = if(1, 3! + max(3, 5), log(-1))
      X ~ N(cos(pi/2), sqrt(a-10))
      B = if(X > 0, log(X), log(-X))
      C = 2X + 2(X + 1) - 3 × X
      D = -2**2 + 2**3**2
      E = sin(π / 2) + log(e)
      F = (X+2)(X-2)
      G ~ Bernstein(-a/11, a/11, [1,a/11,1])
      H = logit(sigmoid(X))`,
      200,
      7,
    )
    expect(a.constant).toBe(11)
    expect(d.constant).toBe(508)
    expect(e.constant).toBeCloseTo(2)
    expect(g.exact!.mean).toBeCloseTo(0)
    x.values.forEach((v, i) => {
      expect(b.values[i]).toBeCloseTo(Math.log(Math.abs(v)))
      expect(c.values[i]).toBeCloseTo(v + 2)
      expect(f.values[i]).toBeCloseTo(v * v - 4)
      expect(h.values[i]).toBeCloseTo(v)
    })
  })
  it('retains shared noise when conditioning on an affine Gaussian', () => {
    const [x, y, z, delta] = simulate(
      'X ~ Normal(1,2)\nY ~ Normal(2X+1, 3)\nZ ~ Normal(Y, 1)\nD = Z-2X',
      10000,
      42,
    )
    expect(y.description).toMatch(/Conditional/)
    expect(y.parents).toEqual(['X'])
    expect(y.exact!.mean).toBe(3)
    expect(y.exact!.variance).toBe(25)
    expect(z.exact!.variance).toBeCloseTo(26)
    expect(delta.exact!.variance).toBeCloseTo(10)
    expect(delta.exact!.mean).toBeCloseTo(1)
    expect(variance(delta.values)).toBeCloseTo(10, 0)
    expect(delta.values.every((v, i) => v === z.values[i] - 2 * x.values[i])).toBe(true)
  })
  it('samples random parameters per row with independent noise and validates their domain', () => {
    const [u, b, n, x, a, c, h] = simulate(
      `
      U ~ Uniform(0,1)
      B ~ Bernoulli(U)
      N ~ Normal(U,U+0.1)
      X ~ Uniform(U,U+1)
      A ~ Binomial(5,U)
      C ~ Poisson(1+U)
      H ~ Exponential(1+U)
    `,
      1000,
      17,
    )
    expect(b.exact!.mean).toBeCloseTo(0.5)
    expect(b.values.every((v) => v === 0 || v === 1)).toBe(true)
    expect(n.exact).toBeUndefined()
    expect(x.values.every((v, i) => v >= u.values[i] && v <= u.values[i] + 1)).toBe(true)
    expect(a.values.every((v) => Number.isInteger(v) && v >= 0 && v <= 5)).toBe(true)
    expect(c.values.every((v) => Number.isInteger(v) && v >= 0)).toBe(true)
    expect(h.values.every((v) => v > 0)).toBe(true)
    expect(() => simulate('X ~ Uniform(-3,-1)\nY ~ Bernoulli(X)', 10, 1)).toThrow('Line 2')
    expect(() => simulate('X ~ Uniform(-3,-1)\nY ~ Normal(1,X)', 10, 1)).toThrow('Line 2')
  })
  it('rejects invalid custom inputs with a line number', () => {
    for (const row of [
      'Density(x,0)',
      'Density(1,-X,1)',
      'PMF(-1,1,3)',
      'Discrete([.5],[1,2])',
      'PDF(exp(X),0,1)',
      'Quantile(sin(10p))',
      'CDF(1-x,0,1)',
      'Discrete([3],[-1])',
      'Density(unknown(x),1,2)',
    ]) {
      expect(() => simulate('X ~ Normal(0,1)\nY ~ ' + row, 30, 3)).toThrow('Line 2')
    }
  })
})
it('brackets unbounded tails and preserves valid lazy branches', () => {
  const [, h, t, d, s] = simulate(
    'X ~ Normal(0,1)\nH = truncate(X,0,∞)\nT = truncate(X,9,inf)\nD = if(X<0,-1.5,2)\nS = if(X>0,sqrt(X),-sqrt(-X))',
    400,
    24,
  )
  expect(h.exact!.mean).toBeCloseTo(Math.sqrt(2 / Math.PI), 8)
  expect(t.values.every((v) => Number.isFinite(v) && v >= 9)).toBe(true)
  expect(d.points).toEqual([-1.5, 2])
  expect(d.exact!.mean).toBeCloseTo(0.25)
  expect(s.values.every(Number.isFinite)).toBe(true)
})
describe('Count laws and prescribed moments', () => {
  it('resolves count parameterizations, aliases and prior constants', () => {
    const [, , a, b, c, d, e, f, g] = simulate(
      `
    m = 3
    v = 1.5
    A ~ CMP(m,1)
    B ~ CMPmv(m,v)
    C ~ GammaDifference(m, 1)
    D ~ GammaDifferenceMV(m, v)
    E ~ GDPoisson(m, 1)
    F ~ GDPMV(m, m/2)
    G ~ GDPoissonMV(m, v)
    `,
      1000,
      6,
    )
    expect(b.parents).toEqual(['m', 'v'])
    for (const law of [a, b, c, d, e, f, g]) {
      expect(law.discrete).toBe(true)
      expect(law.exact!.mean).toBeCloseTo(3, 8)
      expect(law.values.every((x) => Number.isSafeInteger(x) && x >= 0)).toBe(true)
    }
    for (const law of [a, c, e]) {
      expect(law.exact!.pdf(0)).toBeCloseTo(Math.exp(-3), 10)
      expect(law.exact!.variance).toBeCloseTo(3, 9)
    }
    for (const law of [b, d, f, g]) expect(law.exact!.variance).toBeCloseTo(1.5, 8)
  })
  it('makes gamma and factorial expressions available inside finite weights and transforms', () => {
    const [a, b, c, d, e] = simulate(
      `
      A = gammaP(2, 3) + gammaQ(2,3)
      B = logGamma(5) - logFactorial(4)
      C ~ PMF(exp(k*log(3) - logFactorial(k)), 0, 30)
      D ~ PMF(3^k / k!, 0, 30)
      E ~ PMF(3^k / factorial(k), 0, 30)
    `,
      100,
      0,
    )
    expect(a.constant).toBeCloseTo(1, 12)
    expect(b.constant).toBeCloseTo(0, 12)
    for (const law of [c, d, e]) expect(law.exact!.mean).toBeCloseTo(3, 10)
    expect(() => simulate('X=logGamma(-1)', 1, 0)).toThrow('Line 1')
  })
  it('rescales rather than redrawing, retaining continuous and discrete dependence', () => {
    const [x, y, z, , w, , f, k, h, a, b, c, d] = simulate(
      `
      X ~ Normal(1,2)
      Y = moments(X, 5, 9)
      Z = Y - 1.5X
      U ~ Uniform(-1,1)
      W = moments(U, 1, 4)
      D ~ Discrete([1, 3],[1,1])
      F = moments(D,3, .25)
      K ~ Poisson(4)
      H = moments(K,1,1)
      A = H >= .5
      B = H > .5
      C = .5 <= H < 1
      T = H == .5
    `,
      1000,
      34,
    )
    expect(y.values.every((v, i) => v === 5 + 1.5 * (x.values[i] - 1))).toBe(true)
    expect(z.exact!.variance).toBe(0)
    expect(z.exact!.mean).toBe(3.5)
    expect(w.exact!.mean).toBeCloseTo(1)
    expect(w.exact!.variance).toBeCloseTo(4)
    expect(f.points).toEqual([2.5, 3.5])
    expect(h.lattice).toEqual({ origin: -1, step: 0.5 })
    expect(h.values.every((v, i) => v === -1 + 0.5 * k.values[i])).toBe(true)
    expect(h.exact!.quantile(1)).toBe(Infinity)
    expect(h.exact!.pdf(0.5)).toBeCloseTo(k.exact!.pdf(3))
    expect(h.exact!.pdf(0.6)).toBe(0)
    expect(h.exact!.cdf(0.5 - Number.EPSILON)).toBeCloseTo(k.exact!.cdf(2))
    expect(a.exact!.mean).toBeCloseTo(k.exact!.sf(2))
    expect(b.exact!.mean).toBeCloseTo(k.exact!.sf(3))
    expect(c.exact!.mean).toBeCloseTo(k.exact!.pdf(3))
    expect(d.exact!.mean).toBeCloseTo(k.exact!.pdf(3))
    expect(() => simulate('X ~ Cauchy(0,1)\nY = moments(X,2,3)', 20, 1)).toThrow('finite mean')
    expect(() => simulate('X ~ Normal(0,1)\nY = moments(sin(X),2,3)', 20, 1)).toThrow('known law')
    expect(() => simulate('X ~ Uniform(0,1)\nY = moments(X,2,-1)', 20, 1)).toThrow('variance')
  })
})
describe('Native mean and variance parameterizations', () => {
  it('recovers all supported population means and variances from fixed expressions', () => {
    for (const family of [
      'Normal',
      'Gamma',
      'Beta',
      'LogNormal',
      'Uniform',
      'Laplace',
      'Logistic',
      'Gumbel',
    ]) {
      const [, , x] = simulate('m = .4\nv = .03\nX ~ ' + family + 'MV(m,v)', 500, 51)
      expect(x.parents).toEqual(['m', 'v'])
      expect(x.exact!.mean, family).toBeCloseTo(0.4, 12)
      expect(x.exact!.variance, family).toBeCloseTo(0.03, 12)
      expect(x.description).toMatch(/target moments/)
    }
  })
  it('retains the native law for sampling, transformations and small coefficients of variation', () => {
    const [x, y, z, g, l] = simulate(
      'X ~ NormalMV(2, 9)\nY = X^2\nZ = 2X\nG ~ GammaMV(4,8)\nL ~ LogNormalMV(100, 1e-10)',
      100,
      8,
    )
    expect(x.exact!.variance).toBe(9)
    expect(y.exact!.mean).toBe(13)
    expect(z.exact!.variance).toBe(36)
    expect(g.exact!.cdf(2)).toBeCloseTo(1 - 2 / Math.E, 11)
    expect(l.exact!.variance / 1e-10).toBeCloseTo(1, 11)
  })
  it('rejects invalid moments without clamping to a different distribution', () => {
    for (const expr of [
      'NormalMV(1,0)',
      'LogNormalMV(0,1)',
      'GammaMV(-1,1)',
      'BetaMV(1, .2)',
      'BetaMV(.5,.25)',
      'UniformMV(1,-2)',
      'LaplaceMV(0,0)',
      'LogisticMV(0,-1)',
      'GumbelMV(0,0)',
    ])
      expect(() => simulate('X ~ ' + expr, 10, 1)).toThrow('Line 1')
  })
})
describe('Partial analysis during editing', () => {
  it('keeps independent variables when a comparison law has infeasible moments', () => {
    const errors: Array<[number, string]> = []
    const source = 'm=1\nv=30\nX ~ GammaDifferenceMV(m, v)\nY ~ CMPmv(m,v)\nZ=Y+1\nW = 2X'
    const rows = simulate(source, 250, 42, (i, error) => errors.push([i, error]))
    expect(rows.map((c) => c.name)).toEqual(['m', 'v', 'X', 'W'])
    expect(rows.map((c) => c.line)).toEqual([1, 2, 3, 6])
    expect(rows[2].exact!.variance).toBeCloseTo(30, 7)
    expect(errors.map(([i]) => i)).toEqual([4, 5])
    expect(errors[0][1]).toMatch(/maximum CMP variance/)
    expect(errors[0][1]).not.toMatch(/Line 4/)
    expect(() => simulate(source, 250, 42)).toThrow('Line 4')
  })
  it('returns an empty model on local errors, but never hides resource failures', () => {
    const errors: number[] = []
    const report = (i: number) => errors.push(i)
    expect(simulate('# a comment\nX ~\n\nD = X + 1', 10, 0, report)).toEqual([])
    expect(errors).toEqual([2, 4])
    expect(simulate('', 10, 0, report)).toEqual([])
    expect(() => simulate('X ~ Normal(0,1)\nA = avg(X,10000)', 50000, 0, report)).toThrow('Reduce')
    expect(() => simulate(' '.repeat(33000), 5, 0, report)).toThrow('32,768')
    expect(errors).toEqual([2, 4])
  })
})
describe('Custom moment-fit notation', () => {
  it('solves local a,b without shadowing constants outside the kernel', () => {
    const [a, b, , , x, y, z] = simulate(
      `
    a = 1
    b = 1
    m = 3
    v = 1.5
    X ~ FitPMF(exp(a*k-b*logFactorial(k)), 0, 40, m, v, a, b)
    Y ~ FitDensity(exp(a*x+b*x^2), -5, 5, m-2, v, 0, -0.5)
    Z = a + b
    `,
      500,
      88,
    )
    expect(a.constant).toBe(1)
    expect(b.constant).toBe(1)
    expect(z.constant).toBe(2)
    expect(x.parents).toEqual(['m', 'v', 'a', 'b'])
    expect(y.parents).toEqual(['m', 'v'])
    expect(x.discrete).toBe(true)
    expect(x.values.every((n) => Number.isInteger(n) && n >= 0 && n <= 40)).toBe(true)
    expect(x.exact!.mean).toBeCloseTo(3, 7)
    expect(y.discrete).toBe(false)
    expect(y.exact!.mean).toBeCloseTo(1, 7)
    expect(y.exact!.pdf(1)).toBeGreaterThan(y.exact!.pdf(-4))
    for (const c of [x, y]) {
      expect(c.numerical).toBe(true)
      expect(c.description).toMatch(/a = .*b = /)
      expect(c.exact!.variance).toBeCloseTo(1.5, 7)
    }
  })
  it('supports independent fitted definitions with the same local names', () => {
    const [x, y] = simulate(
      'X ~ FitDensity(exp(a*x+b*x^2),-5,5,0,1,0,-0.5)\nY ~ FitDensity(exp(a*x+b*x^2),-5,5,2,1,0,-0.5)',
      100,
      12,
    )
    expect(x.parents).toEqual([])
    expect(y.parents).toEqual([])
    expect(x.exact!.pdf(0)).toBeCloseTo(0.39894, 4)
    expect(y.exact!.pdf(2)).toBeGreaterThan(y.exact!.pdf(0))
    expect(x.exact!.pdf(0)).toBeCloseTo(0.39894, 4)
  })
  it('keeps unsolved fits local in partial mode', () => {
    const errors: number[] = []
    const good = simulate(
      'X ~ FitPMF(k^a,0,10,3,2,1,1)\nY ~ Normal(0,1)\nZ ~ FitDensity(exp(a*x),-1,1)',
      100,
      1,
      (i) => errors.push(i),
    )
    expect(errors).toEqual([1, 3])
    expect(good.map((c) => c.name)).toEqual(['Y'])
  })
})
