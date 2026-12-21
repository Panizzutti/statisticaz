import { describe, expect, it } from 'vitest'
import { bootstrap, fit, histogram, infer, regress, summary } from './analysis'
import { csv, fromSamples, initialData, numeric, parseTable, pasteTable } from './table'

// Numerical fixtures checked against scipy.stats 1.18 with these arrays.
const x = [5, 4, 8, 7, 9, 11, 8, 7],
  y = [7, 3, 7, 5, 10, 8, 4, 8]
const pairs = x.map((v, row) => ({ x: v, y: y[row], row }))
const s = summary(x)

describe('Sample estimates and fits', () => {
  it('uses the sample divisor, type 7 quartiles, adjusted skew and all bins', () => {
    expect(s.average).toBe(7.375)
    expect(s.q1).toBe(6.5)
    expect(s.q3).toBe(8.25)
    expect(s.variance).toBeCloseTo(4.839285714285714, 12)
    expect(s.skew).toBeCloseTo(0.008387066404016553, 12)
    for (const n of [0, 1, 6, 40]) {
      const bins = histogram(s, n)
      expect(bins.reduce((sum, b) => sum + b.count, 0)).toBe(x.length)
      expect(bins.reduce((sum, b) => sum + (b.x1 - b.x0) * b.density, 0)).toBeCloseTo(1, 12)
    }
  })
  it('uses population variance for a normal MLE and handles tied empirical values', () => {
    const fitted = fit(s, 'normal')
    expect(fitted.params[0]).toBe(7.375)
    expect(fitted.params[1] ** 2).toBeCloseTo(4.234375, 12)
    expect(fitted.gap).toBeCloseTo(0.17769836012456564, 10)
    expect(fit(summary([1, 1]), 'poisson').gap).toBeCloseTo(Math.exp(-1), 10)
    expect(fit(s, 'uniform').params).toEqual([4, 11])
    expect(fit(s, 'exponential').params[0]).toBeCloseTo(8 / 59, 10)
    expect(fit(summary([1, Math.E, Math.E ** 2]), 'lognormal').params[0]).toBeCloseTo(1, 10)
  })
  it('declines impossible samples', () => {
    expect(() => summary([])).toThrow()
    expect(() => fit(summary([-1, 1]), 'lognormal')).toThrow()
    expect(() => fit(summary([1, 1]), 'normal')).toThrow()
    expect(() => fit(summary([1, 1.5]), 'poisson')).toThrow()
  })
})

describe('Regression', () => {
  it('recovers least squares, standard errors and slope significance', () => {
    const r = regress(pairs, 'linear', 0.95)
    expect(r.B).toBeCloseTo(0.6051660516605166, 12)
    expect(r.A).toBeCloseTo(2.03690036900369, 12)
    expect(r.r).toBeCloseTo(0.5713765478635229, 12)
    expect(r.slope!.p).toBeCloseTo(0.13900420330594992, 10)
    expect(r.slope!.se).toBeCloseTo(0.3548580156508135, 12)
    expect(r.residuals.reduce((sum, p) => sum + p.y, 0)).toBeCloseTo(0, 12)
  })
  it('predicts on the original scale for transformed and polynomial models', () => {
    for (const [model, fn] of [
      ['quadratic', (t: number) => 1 + 5 * t - 4 * t * t],
      ['exponential', (t: number) => 2 * Math.exp(0.1 * t)],
      ['power', (t: number) => 3 * t ** 1.5],
      ['logarithmic', (t: number) => 7 - 2 * Math.log(t)],
    ] as const) {
      const r = regress(
        pairs.map((p) => ({ ...p, y: fn(p.x) })),
        model,
        0.95,
      )
      expect(r.r2).toBeCloseTo(1, 12)
      expect(r.predict(6.5).y).toBeCloseTo(fn(6.5), 12)
    }
    expect(() =>
      regress(
        pairs.map((p) => ({ ...p, x: 0 })),
        'linear',
        0.95,
      ),
    ).toThrow()
    expect(() =>
      regress(
        pairs.map((p) => ({ ...p, y: 0 })),
        'power',
        0.95,
      ),
    ).toThrow()
  })
})

describe('Test statistics and intervals', () => {
  it.each([
    ['one', 6, 1.7678974106583634, 0.12040562648763045, 5.535889695104381, 9.21411030489562],
    ['welch', 0, 0.7723481981143187, 0.4527918176114677, -1.5555985763282063, 3.3055985763282063],
    ['paired', 0, 1.1784158720975104, 0.2771327728290101, -0.8807861100944834, 2.6307861100944834],
  ] as const)('checks %s against SciPy', (test, nullValue, stat, p, lo, hi) => {
    const r = infer(test, x, y, pairs, nullValue, 'both', 0.95)
    expect(r.statistic).toBeCloseTo(stat, 11)
    expect(r.p).toBeCloseTo(p, 10)
    expect(r.interval![0]).toBeCloseTo(lo, 10)
    expect(r.interval![1]).toBeCloseTo(hi, 10)
    expect(infer(test, x, y, pairs, nullValue, 'right', 0.95).p).toBeCloseTo(p / 2, 10)
    expect(infer(test, x, y, pairs, nullValue, 'left', 0.95).p).toBeCloseTo(1 - p / 2, 10)
  })
  it('checks Pearson goodness and contingency tests', () => {
    const g = infer('goodness', x, y, pairs, 0, 'both', 0.95)
    const i = infer('independence', x, y, pairs, 0, 'both', 0.95)
    expect(g.statistic).toBeCloseTo(5.513155770782889, 11)
    expect(g.p).toBeCloseTo(0.5975975129550883, 10)
    expect(i.statistic).toBeCloseTo(2.37049215280705, 11)
    expect(i.p).toBeCloseTo(0.9365294448995355, 10)
    expect(i.df).toBe(7)
  })
  it('handles a small upper tail without subtracting from one', () => {
    const a = Array.from({ length: 200 }, (_, i) => Number(i < 120))
    const b = a.map((v) => 1 - v)
    const p = infer('proportion', a, [], [], 0.4, 'right', 0.95)
    expect(p.p).toBeCloseTo(3.882018268965363e-9, 15)
    const q = infer('twoProportions', a, b, [], 0, 'both', 0.95)
    expect(q.statistic).toBeCloseTo(4, 11)
    expect(q.p).toBeCloseTo(0.00006334248366624, 11)
  })
  it('rejects invalid counts, non-binary data and constant differences', () => {
    expect(() => infer('independence', x, y, [...pairs, { x: 0, y: 0, row: 8 }], 0, 'both', 0.95)).toThrow()
    expect(() => infer('proportion', x, y, pairs, 0.5, 'both', 0.95)).toThrow()
    expect(() =>
      infer(
        'paired',
        x,
        x,
        pairs.map((p) => ({ ...p, y: p.x })),
        0,
        'both',
        0.95,
      ),
    ).toThrow()
  })
  it('resamples reproducibly and limits excessive workloads', () => {
    for (const stat of ['mean', 'median', 'sd'] as const) {
      expect(bootstrap(x, stat, 100, 42)).toEqual(bootstrap(x, stat, 100, 42))
      expect(bootstrap(x, stat, 100, 42)).not.toEqual(bootstrap(x, stat, 100, 43))
    }
    expect(() => bootstrap(new Array(10000).fill(1), 'median', 10000, 42)).toThrow()
  })
})

describe('Data exchange', () => {
  it('supports spreadsheet and CSV input, including quotes and blanks', () => {
    const data = pasteTable(initialData, '"Hours, total",Score\r\n1,2\r\n2,\r\n3,5')
    expect(data.columns).toEqual(['Hours, total', 'Score'])
    expect(data.rows).toEqual([
      ['1', '2'],
      ['2', ''],
      ['3', '5'],
    ])
    expect(pasteTable(data, '8\t3\n9\t4', [1, 0]).rows).toEqual([
      ['1', '2'],
      ['8', '3'],
      ['9', '4'],
    ])
    expect(parseTable('a;b\n1,2;2,3\n2,3;4,5').rows[0]).toEqual(['1.2', '2.3'])
    expect(parseTable('1\n2\n3').rows).toEqual([['1'], ['2'], ['3']])
  })
  it('keeps negative values, protects formulas and rejects non-numeric cells', () => {
    expect(csv([['-2', '=10+2']], ['x', 'y'])).toContain("-2,'=10+2")
    expect(numeric('−2.1e+4')).toBe(-21000)
    expect(numeric('')).toBeNull()
    expect(numeric('NA')).toBeNull()
    expect(numeric('1two')).toBeNaN()
    expect(numeric('0x1f')).toBeNaN()
    expect(fromSamples([{ name: 'z', values: [1, NaN, 2] }]).rows).toEqual([['1'], [''], ['2']])
  })
})

describe('Working from summary statistics', () => {
  const groups = [x, y].map((values) => {
    const s = summary(values)
    return { n: s.n, average: s.average, sd: s.sd, successes: 2 }
  })
  it('reproduces independent sample t tests without the original observations', () => {
    for (const test of ['one', 'welch'] as const) {
      const raw = infer(test, x, y, pairs, 1, 'both', 0.95)
      const computed = infer(test, [], [], [], 1, 'both', 0.95, groups)
      expect(computed.statistic).toBeCloseTo(raw.statistic, 12)
      expect(computed.p).toBeCloseTo(raw.p, 12)
      expect(computed.interval).toEqual(raw.interval)
    }
  })
  it('uses the specified population standard deviations in z tests', () => {
    const r = infer('oneZ', [], [], [], 6, 'both', 0.95, groups, [2])
    expect(r.statistic).toBeCloseTo(1.375 * Math.sqrt(2), 12)
    const s = infer('twoZ', [], [], [], 0, 'both', 0.95, groups, [2, 3])
    expect(s.statistic).toBeCloseTo(0.875 / Math.sqrt(13 / 8), 12)
    expect(() => infer('oneZ', [], [], [], 0, 'both', 0.95, groups, [0])).toThrow()
  })
  it('assesses proportions from integer counts', () => {
    const valid = infer('proportion', [], [], [], 0.5, 'both', 0.95, groups)
    expect(valid.estimate).toBe(0.25)
    expect(valid.statistic).toBeCloseTo(-Math.sqrt(2), 12)
    expect(() =>
      infer('proportion', [], [], [], 0.5, 'both', 0.95, [{ ...groups[0], successes: 9 }]),
    ).toThrow()
  })
  it('distinguishes confidence bands from wider prediction intervals', () => {
    const p = regress(pairs, 'linear', 0.95).predict(5)
    expect(p.lower).toBeLessThan(p.lo)
    expect(p.upper).toBeGreaterThan(p.hi)
  })
  it('replaces every demo observation on a full paste into the first cell', () => {
    const data = pasteTable(initialData, '1\t2\n3\t4', [0, 0])
    expect(data.rows).toEqual([
      ['1', '2'],
      ['3', '4'],
    ])
  })
})
