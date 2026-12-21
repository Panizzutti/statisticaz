import { describe, it, expect } from 'vitest'
import { compile, row, home } from './engine'
import { families } from '../laws'
import { plotDistribution } from './Graph'
import { plane, shape, landmarks } from './geometry'
const run = (expr: string[], surface = false, degrees = false) =>
  compile(
    expr.map((s, i) => row(s, i)),
    surface,
    degrees,
  )
const evaluate = (expr: string[], x = 0, y = 0, t = 0) => run(expr).at(-1)?.evaluate?.(x, y, t)
describe('expression compiler', () => {
  it('uses standard precedence and implicit multiplication', () => {
    expect(evaluate(['a = 3', 'y = -x^2 + 2a(x+1)'], 2)).toBe(14)
    expect(evaluate(['x^-2'], 3)).toBeCloseTo(1 / 9)
    expect(evaluate(['-2^2^3+x'], 0)).toBe(-256)
    expect(evaluate(['x(x+1)'], 4)).toBe(20)
    expect(evaluate(['π x'], 2)).toBeCloseTo(Math.PI * 2)
    expect(evaluate(['a=2', 'f(x)=a sin(x)', 'g(x) = f(2x)', 'g(x)'], Math.PI / 4)).toBeCloseTo(2)
  })
  it('supports lists and statistics without mutation', () => {
    const r = run(['L=[2,4,0]', 'median(L)', 'mean(L)', 'stdev(L)', 'varp(L)', 'sum(1,2,3)'])
    expect(r.map((x) => x.text)).toEqual(['3 values', '2', '2', '2', '2.666666667', '6'])
  })
  it('uses degrees when specified', () => {
    expect(run(['sin(x)'], false, true)[0].evaluate!(90, 0, 0)).toBe(1)
  })
  it('supports numeric calculus with bounds', () => {
    expect(evaluate(['f(x) = x^3', "f'(x)"], 2)).toBeCloseTo(12, 6)
    expect(evaluate(['derivative(sin(x))'], 0)).toBeCloseTo(1, 6)
    expect(run(['integral(x^3, 0, 2)'])[0].text).toBe('4')
    expect(evaluate(['integral(x, 0, x)'], 2)).toBeCloseTo(2)
    expect(run(['integral(integral(x,0,x),0,x)'])[0].kind).toBe('error')
  })
  it('accepts law functions and preserves discrete plotting', () => {
    expect(evaluate(['a=0', 'pdf(normal,x,a,1)'], 0)).toBeCloseTo(0.39894228)
    expect(evaluate(['cdf(normal,x,0,1)'], 0)).toBeCloseTo(0.5)
    expect(evaluate(['quantile(normal,x,0,1)'], 0.5)).toBeCloseTo(0)
    expect(run(['pdf(poisson,x,2)'])[0].discrete).toBe('pdf')
  })
  it('classifies planes, points, relations and polar and parametric curves', () => {
    const r = run([
      '(1, -3)',
      'y = sin(x)',
      'x=0',
      '(2cos(t),sin(t))',
      'r=sin(3theta)',
      'x^2+y^2<=9',
      'z=bvn(x,y,.5)',
    ])
    expect(r.map((x) => x.kind)).toEqual([
      'point',
      'curve',
      'vertical',
      'parametric',
      'polar',
      'implicit',
      'surface',
    ])
    expect(r[0].movable).toBe(true)
    expect(r[6].evaluate!(0, 0, 0)).toBeCloseTo(1 / (Math.sqrt(3) * Math.PI))
    expect(r[5].relation).toBe('<=')
    const mask = run(['sin(x) {-1<x<2}'])[0].mask!
    expect([-1, 0, 1, 2].map((x) => mask(x, 0, 0))).toEqual([0, 1, 1, 0])
  })
  it('respects domain restrictions in derived functions and intervals', () => {
    expect(evaluate(['f(x)=x^2 {x>0}', 'f(x)+1'], -2)).toBeNaN()
    expect(evaluate(['f(x)=x^2 {x>0}', 'f(x)+1'], 2)).toBe(5)
    expect(evaluate(['-2<y<2'], 0, 1)).toBeGreaterThan(0)
    expect(evaluate(['-2<y<2'], 0, 3)).toBeLessThan(0)
    expect(evaluate(['a = 3', 'ax + 2πx'], 1)).toBeCloseTo(3 + 2 * Math.PI)
    expect(run(['1.2.3'])[0].kind).toBe('error')
  })
  it('loads every probability chart and its sliders', () => {
    for (const f of families) {
      const values = f.params.map((p) => p.initial)
      for (const mode of [false, true, 'sf'] as const) {
        const g = plotDistribution(f.id, values, [-4, 4], mode, f.discrete)
        const results = compile(g.rows)
        expect(results.at(-1)?.kind, f.id).toBe('curve')
        expect(results.slice(0, -1).every((r) => r.slider)).toBe(true)
      }
    }
  })
  it('draws discrete stems on the integer lattice', () => {
    const p = row('pdf(binomial, x, 3, 0.5)', 0)
    const s = shape(plane(home, 700, 400), compile([p])[0], p)
    expect(s.points.map((v) => v.x)).toEqual([350, 400, 450, 500])
    expect(s.points[0].y).toBeCloseTo(193.75)
    expect(evaluate(['sf(normal,x,0,1)'], 9)).toBeGreaterThan(0)
  })
  it('reports invalid or unsupported syntax on that line', () => {
    expect(
      run(['', '5+', 'sin()', 'a=x', 'f(x)=g(x)', 'x+', 'pdf(normal,x,0,0)', '[x,1]', 'sqrt(-1)', 'a=2']).map(
        (r) => r.kind,
      ),
    ).toEqual(['empty', ...Array(8).fill('error'), 'constant'])
  })
})
describe('plot geometry', () => {
  const g = plane(home, 700, 400)
  it('splits singularities and shades inequalities', () => {
    const [r] = run(['1/x'])
    expect(shape(g, r, row('', 0)).line.match(/M/g)?.length).toBe(2)
    const contour = shape(g, run(['x^2+y^2<=4'])[0], row('', 0))
    expect(contour.points.length).toBeGreaterThan(200)
    expect(contour.fill.length).toBeGreaterThan(10)
  })
  it('finds roots, extrema and intersections', () => {
    const rows = [row('x^2-1', 0), row('y=2', 1)]
    const marks = landmarks(g, compile(rows), rows)
    expect(marks.map((p) => p.label).sort()).toEqual([
      'Intersection',
      'Intersection',
      'Root',
      'Root',
      'Stationary point',
    ])
    expect(marks.filter((p) => p.label === 'Root').map((p) => Math.round(g.X(p.x)))).toEqual([-1, 1])
  })
})
