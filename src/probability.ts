import type { Ranges } from './SliderRange'
import { families, lawFor, probability, type Law, type Family } from './laws'

export const colors = ['#315efb', '#e35430', '#079982', '#9151db', '#cc4081', '#be830e']
export type Region = 'between' | 'left' | 'right' | 'outside'
export type Plot = 'density' | 'cdf' | 'sf'
export type Series = { ranges?: Ranges; id: string; values: number[]; color: string; visible: boolean }
export type Curve = Series & { law: Law; f: Family; index: number }
export type PlotCurve = Omit<Curve, 'law' | 'f'> & {
  law: Pick<Law, 'pdf' | 'cdf' | 'sf' | 'mean' | 'domain'> & { quantile?: Law['quantile'] }
  f: Pick<Family, 'discrete'>
  trace?: import('./variableAnalysis').VariableAnalysis
  group?: { count: number; position: number }
}
export type View = { x0: number; x1: number; y0: number; y1: number; logMass?: boolean }
export type DistState = {
  logMass?: boolean
  list: Series[]
  active: number
  mode: Region
  a: number
  b: number
  plot: Plot
  view: View | null
  grid: boolean
  shade: boolean
  labels: boolean
  marks: boolean
}
export const initialDist: DistState = {
  list: [{ id: 'normal', values: [0, 1], color: colors[0], visible: true }],
  active: 0,
  mode: 'between',
  a: -1,
  b: 1,
  plot: 'density',
  view: null,
  grid: true,
  shade: true,
  labels: true,
  marks: false,
}
export function evaluate(s: Series, index: number): Curve {
  const f = families.find((x) => x.id === s.id)!
  return { ...s, law: lawFor(s.id, s.values), f, index }
}
export function bounds(law: Law, mode: Region, p: number) {
  const q = mode === 'between' ? (1 - p) / 2 : mode === 'outside' ? p / 2 : 1 - p
  return { a: law.quantile(q), b: law.quantile(mode === 'left' ? p : 1 - q) }
}
export function newDist(s: DistState, id: string, add = false, values?: number[]): DistState {
  const f = families.find((x) => x.id === id)!
  const active = add ? s.list.length : s.active
  const color = add
    ? (colors.find((c) => !s.list.some((d) => d.color === c)) ?? colors[0])
    : s.list[active].color
  const row = { id, color, values: values ?? f.params.map((p) => p.initial), visible: true }
  const list = s.list.slice()
  list[active] = row
  const law = lawFor(id, row.values)
  // Comparisons refer to the same event, even when the new law has a different support.
  const ab = add ? { a: s.a, b: s.b } : bounds(law, s.mode, 0.6826894921370859)
  return { ...s, list, active, view: null, a: ab.a, b: ab.b }
}
export function included(mode: Region, x: number, a: number, b: number) {
  return mode === 'left'
    ? x <= b
    : mode === 'right'
      ? x >= a
      : mode === 'between'
        ? x >= a && x <= b
        : x < a || x > b
}
export const area = (s: DistState, c: Curve) => probability(c.law, c.f.discrete, s.mode, s.a, s.b)
export function tickStep(span: number, target: number) {
  const raw = span / Math.max(1, target),
    pow = 10 ** Math.floor(Math.log10(raw))
  const n = raw / pow
  return (n < 1.46 ? 1 : n < 3.4 ? 2 : n < 7.4 ? 5 : 10) * pow
}
export function ticks(lo: number, hi: number, step: number) {
  const ns: number[] = []
  if (!Number.isFinite(step) || step <= 0) return ns
  const start = Math.ceil(lo / step - 1e-10)
  for (let i = 0; i < 200 && (start + i) * step <= hi + step * 1e-10; i++)
    ns.push(Number(((start + i) * step).toPrecision(12)))
  return ns
}
export function autoView(curves: PlotCurve[], plot: Plot): View {
  if (!curves.length) return { x0: -4, x1: 4, y0: -0.07, y1: 0.5 }
  let low = Infinity,
    high = -Infinity,
    peak = 0
  for (const { law, f, trace } of curves) {
    let [l, r] = law.domain
    if (!isFinite(l + r) || r <= l) {
      l = -4
      r = 4
    }
    const dx = r - l
    const pad = f.discrete ? Math.max(0.7, dx * 0.06) : dx * 0.035
    low = Math.min(low, l - pad)
    high = Math.max(high, r + pad)
    if (plot !== 'density') continue
    if (trace) {
      const ys = trace.pdf.filter((x) => x > 0 && isFinite(x)).sort((a, b) => b - a)
      const top = ys[0] ?? 0
      peak = Math.max(peak, f.discrete ? top : Math.min(top, 3 * (ys[Math.floor(ys.length * 0.02)] ?? top)))
      continue
    }
    const vals: number[] = []
    for (let i = 0; i <= 200; i++) {
      const x = l + (i / 200) * dx
      const y = law.pdf(f.discrete ? Math.round(x) : x)
      if (isFinite(y) && y > 0) vals.push(y)
    }
    vals.sort((a, b) => b - a)
    const mode = law.pdf(f.discrete ? Math.round(law.quantile!(0.5)) : law.quantile!(0.5))
    peak = Math.max(peak, Math.min(vals[0] ?? 0, 5 * (vals[3] ?? vals[0] ?? 0)), isFinite(mode) ? mode : 0)
  }
  if (!isFinite(peak) || peak <= 0) peak = 1
  if (plot !== 'density') peak = 1
  return { x0: low, x1: high, y0: -peak * 0.2, y1: peak * 1.3 }
}

export function alternate(c: Curve) {
  const [a, b] = c.values
  switch (c.id) {
    case 'normal':
      return {
        name: 'Mean & variance',
        labels: ['Mean μ', 'Variance σ²'],
        numbers: [a, b * b],
        convert: ([m, v]: number[]) => [m, Math.sqrt(v)],
      }
    case 'gamma':
      return {
        name: 'Shape & rate',
        labels: ['Shape k', 'Rate β'],
        numbers: [a, 1 / b],
        convert: ([k, r]: number[]) => [k, 1 / r],
      }
    case 'exponential':
      return {
        name: 'Mean waiting time',
        labels: ['Mean 1/λ'],
        numbers: [1 / a],
        convert: ([m]: number[]) => [1 / m],
      }
    case 'beta':
      return {
        name: 'Mean & concentration',
        labels: ['Mean μ', 'Concentration κ'],
        numbers: [a / (a + b), a + b],
        convert: ([m, k]: number[]) => [m * k, (1 - m) * k],
      }
    case 'lognormal':
      return {
        name: 'Original-scale moments',
        labels: ['Mean', 'Standard deviation'],
        numbers: [c.law.mean, Math.sqrt(c.law.variance)],
        convert: ([m, sd]: number[]) => {
          if (sd <= 0) throw Error('Standard deviation must be positive.')
          const v = Math.log1p((sd / m) ** 2)
          return [Math.log(m) - v / 2, Math.sqrt(v)]
        },
      }
    case 'uniform':
      return {
        name: 'Center & width',
        labels: ['Center', 'Width'],
        numbers: [(a + b) / 2, b - a],
        convert: ([m, w]: number[]) => [m - w / 2, m + w / 2],
      }
  }
}
