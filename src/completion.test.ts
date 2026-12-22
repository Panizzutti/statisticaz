import { describe, it, expect } from 'vitest'
import { complete } from './completion'
const previous = 'scale = 2\nf(t) = t^scale\nBase = PDF(f, 0, 1)\nPower(t) = PDF(x^t, 0, 1)\nX ~ Base\n'
const names = (line: string) => complete(previous, line).entries.map((e) => e.name)
describe('Variable editor assistance', () => {
  it('distinguishes law constructors, user families and expression helpers', () => {
    expect(names('Y ~ ')).toEqual(expect.arrayContaining(['Base', 'Power', 'Normal', 'GammaDiffPoisson']))
    expect(names('Y ~ ')).not.toContain('scale')
    expect(names('Y ~ ')).not.toContain('f')
    expect(names('Z = PD')[0]).toBe('PDF')
    expect(names('pdf')[0]).toBe('pdf')
    expect(names('E(sc')).toContain('scale')
    expect(names('Y ~ Base')).toEqual([])
    expect(names('Y ~ Base # G')).toEqual([])
  })
  it('predicts methods and the current argument inside nested expressions', () => {
    expect(names('Base.')).toEqual(expect.arrayContaining(['pdf', 'cdf', 'mean', 'quantile']))
    expect(names('Base.')).not.toContain('pmf')
    expect(names('Base.cd')).toEqual(['cdf'])
    expect(complete(previous, 'D = PDF(max(f(x), 2), ').index).toBe(1)
    expect(complete(previous, 'D = PDF(max(f(x), 2), ').hint?.args?.[1]).toBe('lower')
    expect(complete(previous, 'Base.quantile(').hint?.args).toEqual(['p'])
    expect(complete(previous, 'Y ~ Power(').hint?.args).toEqual(['t'])
    expect(complete(previous, '', true).entries.some((e) => e.name === 'f')).toBe(true)
  })
})

it('offers HCount constructors, parameters and discrete methods on named counts', () => {
  expect(names('X ~ HC')).toEqual(['HCountMV', 'HCount'])
  expect(names('D = HC')).toEqual(['HCountMV', 'HCount'])
  expect(complete('', 'D = HCountMV(5.4, ').hint?.args?.[1]).toBe('variance')
  expect(complete('', 'Y ~ HCount(3, ').hint?.args?.[1]).toBe('dispersion t')
  const methods = complete('D = HCountMV(5.4, 50)', 'D.').entries.map((e) => e.name)
  expect(methods).toContain('pmf')
  expect(methods).not.toContain('pdf')
})
