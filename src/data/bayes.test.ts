import { describe, expect, it } from 'vitest'
import { bayesDefaults, updatePosterior } from './bayes'

describe('Conjugate Bayesian inference', () => {
  // SciPy 1.18 posterior distribution witnesses. Intervals are central 95%.
  it.each([
    ['binomial', 2 / 3, 0.09428090415820634, 0.4708083339914934, 0.8362364016250501, 0.5, 0.95343017578125],
    ['poisson', 28 / 9, 0.5879447357921311, 2.0673107395397254, 4.3648424939069, 2, 0.9826823694746679],
    [
      'normal',
      1.1815384615384614,
      0.2480694691784169,
      0.6953312362847953,
      1.6677456867921276,
      1,
      0.7678561814672759,
    ],
  ] as const)(
    'checks the %s posterior, central interval, and upper tail',
    (model, mean, sd, lo, hi, x, tail) => {
      const r = updatePosterior(bayesDefaults(model), [], 0.95)
      expect(r.posterior.mean).toBeCloseTo(mean, 11)
      expect(Math.sqrt(r.posterior.variance)).toBeCloseTo(sd, 11)
      expect(r.low).toBeCloseTo(lo, 10)
      expect(r.high).toBeCloseTo(hi, 10)
      expect(r.posterior.sf(x)).toBeCloseTo(tail, 11)
    },
  )
  it('updates from binary observations and distinguishes a parameter from a future Bernoulli trial', () => {
    const r = updatePosterior({ ...bayesDefaults('binomial'), source: 'table' }, [0, 1, 1, 1, 0, 1], 0.9)
    expect(r.after).toEqual([6, 4])
    expect(r.predictiveSD).toBeCloseTo(Math.sqrt(0.24), 12)
    expect(r.posterior.cdf(r.high) - r.posterior.cdf(r.low)).toBeCloseTo(0.9, 10)
  })
  it('keeps rate and scale separate and includes all exposure intervals', () => {
    const r = updatePosterior(
      { ...bayesDefaults('poisson'), source: 'table', second: '3' },
      [3, 4, 0, 1, 0],
      0.95,
    )
    expect(r.after).toEqual([10, 1 / 8])
    expect(r.prior.mean).toBeCloseTo(2 / 3, 12)
    expect(r.posterior.mean).toBe(10 / 8)
    expect(r.predictiveSD ** 2).toBeCloseTo(10 / 8 + 10 / 64, 12)
  })
  it('weights the prior mean and the raw normal sample mean by precision', () => {
    const r = updatePosterior(
      { ...bayesDefaults('normal'), source: 'table', first: '2', second: '1', sigma: '2' },
      [2, 4, 8, 2],
      0.95,
    )
    expect(r.posterior.mean).toBeCloseTo(3, 12)
    expect(r.posterior.variance).toBeCloseTo(0.5, 12)
    expect(r.predictiveSD ** 2).toBeCloseTo(4.5, 12)
  })
  it('rejects invalid counts, invalid priors, and empty samples', () => {
    expect(() => updatePosterior({ ...bayesDefaults('binomial'), n: '5', value: '6' }, [], 0.95)).toThrow()
    expect(() =>
      updatePosterior({ ...bayesDefaults('binomial'), source: 'table' }, [0.5, 0.4], 0.95),
    ).toThrow()
    expect(() => updatePosterior({ ...bayesDefaults('poisson'), source: 'table' }, [1, -1], 0.95)).toThrow()
    expect(() => updatePosterior({ ...bayesDefaults('poisson'), second: '0' }, [], 0.95)).toThrow()
    expect(() => updatePosterior({ ...bayesDefaults('normal'), sigma: '0' }, [], 0.95)).toThrow()
    expect(() => updatePosterior({ ...bayesDefaults('normal'), source: 'table' }, [], 0.95)).toThrow()
  })
})
