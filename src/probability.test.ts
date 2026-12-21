import { describe, it, expect } from 'vitest'
import { families } from './laws'
import {
  alternate,
  area,
  autoView,
  bounds,
  evaluate,
  initialDist,
  newDist,
  ticks,
  tickStep,
} from './probability'
import katex from 'katex'
describe('Probability workspace', () => {
  for (const f of families)
    it('draws and evaluates ' + f.name, () => {
      expect(katex.renderToString(f.formula)).toContain('katex')
      const s = newDist(initialDist, f.id)
      const c = evaluate(s.list[0], 0),
        v = autoView([c], 'density')
      expect(v.x0).toBeLessThan(v.x1)
      expect(v.y1).toBeGreaterThan(0)
      expect(ticks(v.x0, v.x1, tickStep(v.x1 - v.x0, 8)).length).toBeGreaterThan(1)
      const props = alternate(c)
      if (props)
        props.convert(props.numbers).forEach((value, i) => expect(value).toBeCloseTo(c.values[i], 11))
      for (const mode of ['left', 'right', 'outside', 'between'] as const) {
        const cuts = bounds(c.law, mode, 0.9)
        const p = area({ ...s, mode, ...cuts }, c)
        expect(p).toBeGreaterThanOrEqual(0)
        expect(p).toBeLessThanOrEqual(1)
        if (!f.discrete) expect(p).toBeCloseTo(0.9, 9)
      }
    })
  it('keeps divergent continuous moments visible as undefined', () => {
    const state = newDist(initialDist, 'cauchy')
    const c = evaluate(state.list[0], 0)
    expect(Number.isNaN(c.law.mean)).toBe(true)
    expect(c.law.quantile(0.5)).toBe(0)
  })
})
it('holds cutoffs fixed while comparing laws', () => {
  const s = { ...initialDist, a: -1.96, b: 1.96 }
  const changed = newDist(s, 'studentt', true)
  expect(changed.a).toEqual(s.a)
  expect(changed.b).toEqual(s.b)
  expect(area(changed, evaluate(changed.list[0], 0))).toBeCloseTo(0.95, 4)
  expect(area(changed, evaluate(changed.list[1], 1))).toBeLessThan(0.95)
})
