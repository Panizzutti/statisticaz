import { describe, it, expect } from 'vitest'
import { calculate, type Request } from './calculus'
import { row, compile } from './engine'

function solve(source: string, changes: Partial<Request> = {}) {
  const request: Request = {
    source,
    action: 'derivative',
    rows: [row('a=3', 0)],
    degrees: false,
    numeric: false,
    ...changes,
  }
  const answer = calculate(request)
  const evaluate = compile([...request.rows, row('y=' + answer.expression, 1)], false, request.degrees).at(
    -1,
  )!.evaluate!
  return { ...answer, at: (x: number) => evaluate(x, 0, 0) }
}
describe('opt-in calculus', () => {
  it('keeps slider names as constants and respects angle units', () => {
    const derivative = solve('f(x) = a sin(x)')
    expect(derivative.expression).toBe('a*cos(x)')
    expect(derivative.at(0)).toEqual(3)
    expect(solve('sin(x)', { degrees: true }).at(0)).toBeCloseTo(Math.PI / 180, 12)
  })
  it('differentiates elementary, composite and quotient expressions', () => {
    for (const source of [
      'x^4+3*x^2-6',
      'x^x',
      'x*cos(x)',
      '(x-1)*cos(x^2)',
      'exp(-x^2)*sin(2*x)',
      'ln(x)/(x^2 + 1)',
      'sqrt(x+2)',
      '3^(-x)',
      'atan(x)',
      'a^(x^2)',
      'x^(-2)',
      'cos(x^2)',
      '(2*x)^3',
      'abs(x)',
      'sinh(2x)',
      'log(x)',
    ]) {
      const symbolic = solve(source),
        numeric = solve(source, { numeric: true })
      for (const x of [0.25, 0.57, 1.3]) expect(symbolic.at(x), source).toBeCloseTo(numeric.at(x), 5)
    }
  })
  it('integrates polynomial products with exact fractions', () => {
    const symbolic = solve('(x+1)^3 + x/2', { action: 'integral' })
    expect(symbolic.at(0)).toEqual(0)
    expect(symbolic.at(1)).toEqual(4)
    expect(solve('x^2', { action: 'integral' }).expression).toContain('1/3')
    expect(solve('a*x^2', { action: 'integral' }).at(2)).toEqual(8)
  })
  it('refuses unsupported symbolic work and provides numeric syntax', () => {
    expect(() => solve('sin(x)', { action: 'integral' })).toThrow('polynomials')
    expect(() => solve('x^33', { action: 'integral' })).toThrow()
    expect(solve('sin(x)', { action: 'integral', numeric: true }).at(Math.PI)).toBeCloseTo(2, 7)
    expect(() => solve('tanh(x)', { numeric: false })).not.toThrow()
    expect(() => solve('floor(x)')).toThrow()
    expect(() => solve('unknown(x)')).toThrow()
  })
})
