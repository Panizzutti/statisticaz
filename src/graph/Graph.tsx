import { SliderRange, type Limits, type Ranges } from '../SliderRange'
import { useMemo, useRef, useState, useEffect, useLayoutEffect } from 'react'
import {
  Plus,
  X,
  Play,
  Pause,
  Keyboard,
  CircleHelp,
  Shapes,
  Ellipsis,
  Eye,
  EyeOff,
  Check,
  ChevronDown,
  Copy,
  ArrowUp,
  ArrowDown,
  Delete,
  CornerDownLeft,
  Trash2,
} from 'lucide-react'
import katex from 'katex'
import { compile, palette, home, camera, row, pretty, type Row, type View, type Camera } from './engine'
import { clamp } from './geometry'
import { families, lawFor } from '../laws'
import Plot from './Plot'
import Calculus from './CalculusDialog'
import './graph.css'

export type GraphState = {
  mode: '2d' | '3d'
  rows: Row[]
  surfaces: Row[]
  view: View
  cam: Camera
  startView?: View
  grid: boolean
  axes: boolean
  marks: boolean
  degrees: boolean
  trace: boolean
}
const base2 = [
  row('a = 2', 2, { lo: -5, hi: 5, step: 0.1 }),
  row('f(x) = a sin(x)', 0),
  row('g(x) = 0.3x^2 - 2', 1),
]
const base3 = [row('rho = 0.55', 2, { lo: -0.95, hi: 0.95, step: 0.01 }), row('z = bvn(x, y, rho)', 0)]
export const initialGraph: GraphState = {
  mode: '2d',
  rows: base2,
  surfaces: base3,
  view: home,
  cam: camera,
  grid: true,
  axes: true,
  trace: true,
  marks: true,
  degrees: false,
}
export function plotDistribution(
  id: string,
  values: number[],
  domain: [number, number],
  cumulative: boolean | 'sf' = false,
  discrete = false,
  ranges?: Ranges,
): GraphState {
  const law = lawFor(id, values)
  const span = domain[1] - domain[0] || 2
  const fn = cumulative === 'sf' ? 'sf' : cumulative ? 'cdf' : 'pdf'
  const heights = Array.from({ length: 200 }, (_, i) => {
    const x = domain[0] + (span * (i + 0.5)) / 200
    return law[fn](discrete ? Math.round(x) : x)
  }).filter(Number.isFinite)
  const max = cumulative ? 1 : Math.max(...heights, Number.MIN_VALUE)
  const view = { x: (domain[0] + domain[1]) / 2, y: max * 0.4, span: span * 1.25, spanY: max * 1.55 }
  const family = families.find((f) => f.id === id)!
  const sliders = values.map((v, i) => {
    const param = family.params[i]
    return row(['a', 'b', 'c', 'd'][i] + ' = ' + v, i + 2, {
      lo: Math.min(ranges?.[param.key]?.lo ?? param.min, v),
      hi: Math.max(ranges?.[param.key]?.hi ?? param.max, v),
      step: param.step,
    })
  })
  const expr = fn + '(' + id + ', x, ' + sliders.map((r) => r.expr[0]).join(', ') + ')'
  return { ...initialGraph, rows: [...sliders, row(expr, 0)], view, startView: view, marks: false }
}
type Example = { name: string; description: string; rows: Row[]; view?: View; span?: number }
const examples2: Example[] = [
  { name: 'Intersections', description: 'Adjust the sine amplitude to move the intersections.', rows: base2 },
  {
    name: 'Normal mixture',
    description: 'Change the weight of the first component.',
    rows: [
      row('a = 0.35', 2, { lo: 0, hi: 1, step: 0.01 }),
      row('f(x) = normal(x,-2,1)', 1, { dashed: true }),
      row('g(x) = normal(x,2,1.3)', 3, { dashed: true }),
      row('a f(x) + (1-a) g(x)', 0),
    ],
    view: { x: 0, y: 0.18, span: 15, spanY: 0.65 },
  },
  {
    name: 'Derivative & area',
    description: 'Explore slopes and the signed integral.',
    rows: [
      row('a = 2', 2, { lo: -4, hi: 4, step: 0.1 }),
      row('f(x) = x^3/8 - x', 0),
      row("f'(x)", 1),
      row('(a, f(a))', 3),
      row('integral(f(x), 0, a)', 2),
    ],
  },
  {
    name: 'Implicit regions',
    description: 'A disk and a half-plane.',
    rows: [row('x^2 + y^2 <= 9', 0), row('y > x + 1', 1)],
  },
  {
    name: 'Parametric curve',
    description: 'Animate a to move a point along a Lissajous figure.',
    rows: [
      row('a = 0', 2, { lo: 0, hi: 6.283, step: 0.001 }),
      row('(3 sin(2t), 2 sin(3t))', 0),
      row('(3 sin(2a), 2 sin(3a))', 1),
    ],
    view: { x: 0, y: 0, span: 10 },
  },
  {
    name: 'Polar rose',
    description: 'Vary the number of petals.',
    rows: [row('a = 3', 1, { lo: 1, hi: 8, step: 1 }), row('r = 3cos(a theta)', 3)],
    view: { x: 0, y: 0, span: 11 },
  },
  {
    name: 'Sample statistics',
    description: 'Calculate a mean, median and sample standard deviation.',
    rows: [
      row('L = [1,2,3,7,9]', 0),
      row('mean(L)', 2),
      row('stdev(L)', 1),
      row('median(L)', 3),
      row('pdf(normal,x,mean(L),stdev(L))', 0),
    ],
    view: { x: 4, y: 0.055, span: 22, spanY: 0.2 },
  },
]
const examples3: Example[] = [
  {
    name: 'Bivariate normal',
    description: 'Control the correlation of two standard normal variables.',
    rows: base3,
  },
  {
    name: 'Saddle',
    description: 'Vary the curvature of a hyperbolic paraboloid.',
    rows: [row('a = 1', 1, { lo: -2, hi: 2, step: 0.05 }), row('z = x^2 - a y^2', 3)],
  },
  {
    name: 'Ripples',
    description: 'A radial sinc function.',
    rows: [row('a = 3', 1, { lo: 0.5, hi: 6, step: 0.05 }), row('z = sinc(a sqrt(x^2+y^2))', 2)],
  },
  {
    name: 'Two peaks',
    description: 'A mixture of two translated bivariate densities.',
    rows: [
      row('a = 0.55', 2, { lo: 0, hi: 1, step: 0.01 }),
      row('z = a bvn(x-1,y-1,0) + (1-a) bvn(x+1,y+1,0)', 0),
    ],
  },
  {
    name: 'Wave interference',
    description: 'Superpose sine and cosine waves.',
    rows: [row('z = sin(x) + cos(y)', 4)],
    span: 7,
  },
]
const help: [string, string][] = [
  ['a = 2', 'Create a slider. Edit Min and Max directly. Open its menu to adjust the step.'],
  [
    'f(x) = a sin(x)',
    'Use earlier rows in a formula. Multiply with * or juxtaposition. Separate names with a space.',
  ],
  ['(2, 1)', 'Drag a point with numeric coordinates directly on the plane.'],
  ['y = sqrt(x) {x < 3}', 'Restrict the plotted domain with braces.'],
  ['x^2 + y^2 <= 4', 'Graph implicit equations and inequalities numerically.'],
  ['(cos(t), sin(t))', 'Plot a parametric curve. Edit its t range in the row menu.'],
  ['r = 2cos(3theta)', 'Plot a polar curve using theta or θ.'],
  ["f'(x)", 'Estimate a derivative numerically. Also try derivative(sin(x)).'],
  [
    'integral(x^2, 0, 3)',
    'Signed area in x, approximated with 256 Simpson subintervals. Check continuity first.',
  ],
  [
    'mean([1, 2, 3])',
    'Also available: sum, min, max, length, median, var, stdev, varp and stdevp. The p suffix denotes population values.',
  ],
  [
    'pdf(normal, x, 0, 1)',
    'All distributions support pdf, cdf, sf and quantile with parameters in the same order as in Probability.',
  ],
  [
    'z = bvn(x, y, 0.5)',
    'In 3D, enter z as a function of x and y. This is a bivariate standard normal density with correlation 0.5.',
  ],
  ['log(x) + ln(x)', 'log is base 10. ln is natural. Use if(x<0,-x,x) for piecewise functions.'],
]
const keys = [
  'x',
  'y',
  't',
  'π',
  '^2',
  '^',
  '√(',
  '(',
  ')',
  ',',
  '7',
  '8',
  '9',
  '/',
  'sin(',
  '4',
  '5',
  '6',
  '*',
  'cos(',
  '1',
  '2',
  '3',
  '-',
  'ln(',
  '0',
  '.',
  '=',
  '+',
  '←',
]
const maxRows = 32
function Formula({ tex }: { tex: string }) {
  const html = useMemo(
    () =>
      katex.renderToString(tex, {
        throwOnError: false,
        strict: 'ignore',
        trust: false,
        maxExpand: 150,
        output: 'html',
      }),
    [tex],
  )
  return <span aria-hidden className="sg-katex" dangerouslySetInnerHTML={{ __html: html }} />
}
function RangeField({ label, n, onChange }: { label: string; n: number; onChange: (v: number) => void }) {
  return (
    <label>
      {label}
      <input
        type="number"
        step="any"
        key={n}
        defaultValue={n}
        onBlur={(event) => {
          const v = event.target.valueAsNumber
          if (Number.isFinite(v) && Math.abs(v) < 1e10) onChange(v)
          event.currentTarget.value = String(n)
        }}
        onKeyDown={(e) => {
          if (e.key === 'Enter') e.currentTarget.blur()
        }}
      />
    </label>
  )
}
type GraphProps = { value: GraphState; onChange: (next: GraphState) => void }
export default function Graph({ value, onChange }: GraphProps) {
  const [menu, openMenu] = useState<number | null>(null)
  const [focus, setFocus] = useState<number | null>(null)
  const [pad, keypad] = useState(false)
  const [calculus, showCalculus] = useState(false)
  const [expanded, expand] = useState(false)
  const [playing, play] = useState<number | null>(null)
  const [dialog, openDialog] = useState<'examples' | 'guide' | null>(null)
  const dialogRef = useRef<HTMLDialogElement>(null)
  const list = useRef<HTMLDivElement>(null)
  const active = useRef(0)
  const surface = value.mode === '3d'
  const rows = surface ? value.surfaces : value.rows
  const examples = surface ? examples3 : examples2
  const results = useMemo(() => compile(rows, surface, value.degrees), [rows, surface, value.degrees])
  const change = (updates: Partial<GraphState>) => onChange({ ...value, ...updates })
  const replace = (updates: Row[]) => change(surface ? { surfaces: updates } : { rows: updates })
  const update = (index: number, patch: Partial<Row>) =>
    replace(rows.map((r, i) => (i === index ? { ...r, ...patch } : r)))
  const input = (i: number) => list.current?.querySelectorAll<HTMLInputElement>('.sg-expr input')[i]
  const focusRow = (i: number) =>
    requestAnimationFrame(() => {
      const el = input(i)
      el?.focus()
      el?.scrollIntoView({ block: 'nearest' })
      el?.setSelectionRange(el.value.length, el.value.length)
    })
  const stop = () => {
    play(null)
    openMenu(null)
  }
  function add(after = rows.length - 1, source?: Row) {
    stop()
    if (rows.length >= maxRows) return
    const next = rows.slice()
    next.splice(after + 1, 0, source ?? row('', rows.length))
    replace(next)
    focusRow(after + 1)
  }
  function remove(i: number) {
    stop()
    active.current = Math.max(0, i - 1)
    replace(rows.filter((_, idx) => idx !== i))
  }
  function swap(i: number, j: number) {
    stop()
    const next = rows.slice()
    next[i] = rows[j]
    next[j] = rows[i]
    replace(next)
  }
  function insert(text: string) {
    const i = Math.min(active.current, rows.length - 1)
    if (i < 0) {
      add(-1, row(text === '←' ? '' : text, 0))
      return
    }
    const el = input(i)
    if (!el) return
    const a = el.selectionStart ?? el.value.length,
      b = el.selectionEnd ?? a
    const begin = text === '←' && a === b ? Math.max(0, a - 1) : a
    const token = text === '←' ? '' : text
    update(i, { expr: (el.value.slice(0, begin) + token + el.value.slice(b)).slice(0, 400) })
    requestAnimationFrame(() => {
      el.focus()
      el.setSelectionRange(begin + token.length, begin + token.length)
    })
  }
  function range(i: number) {
    const r = rows[i],
      slider = results[i]?.slider
    const n = slider?.n ?? 0
    return slider
      ? { lo: Math.min(r.lo ?? -10, n), hi: Math.max(r.hi ?? 10, n), step: r.step ?? 0.1 }
      : { lo: r.lo ?? 0, hi: r.hi ?? (value.degrees ? 360 : 2 * Math.PI), step: 0 }
  }
  const last = useRef({ rows, results, update, range })
  useLayoutEffect(() => {
    last.current = { rows, results, update, range }
  })
  useEffect(() => {
    if (playing === null) return
    const i = playing
    let frame = 0,
      time = performance.now(),
      dir = 1,
      position = last.current.results[i]?.slider?.n ?? 0
    const next = (now: number) => {
      const state = last.current
      const slider = state.results[i]?.slider
      if (!slider) {
        play(null)
        return
      }
      if (now - time > 31) {
        const { lo, hi, step } = state.range(i)
        position += (dir * (hi - lo) * Math.min(100, now - time)) / 6000
        if (position >= hi || position <= lo) {
          dir *= -1
          position = clamp(position, lo, hi)
        }
        const n = clamp(lo + step * Math.round((position - lo) / step), lo, hi)
        if (n !== slider.n) state.update(i, { expr: slider.name + ' = ' + pretty(n, 10) })
        time = now
      }
      frame = requestAnimationFrame(next)
    }
    frame = requestAnimationFrame(next)
    return () => cancelAnimationFrame(frame)
  }, [playing])
  useEffect(() => {
    stop()
    active.current = 0
    setFocus(null)
  }, [surface])
  useEffect(() => {
    if (dialog) {
      stop()
      dialogRef.current?.showModal()
    } else dialogRef.current?.close()
  }, [dialog])
  useEffect(() => {
    function escape(e: KeyboardEvent) {
      if (e.key === 'Escape') {
        stop()
        keypad(false)
        expand(false)
      }
    }
    const outside = (e: PointerEvent) => {
      if (!(e.target as Element).closest('.sg-entry')) openMenu(null)
    }
    window.addEventListener('keydown', escape)
    window.addEventListener('pointerdown', outside)
    return () => {
      window.removeEventListener('keydown', escape)
      window.removeEventListener('pointerdown', outside)
    }
  }, [])
  function example(ex: Example) {
    const updates = surface
      ? { surfaces: ex.rows, cam: { ...camera, span: ex.span ?? 4 } }
      : { rows: ex.rows, view: ex.view ?? home, startView: ex.view }
    change({ ...updates, degrees: false, marks: true, axes: true, grid: true, trace: true })
    openDialog(null)
    active.current = 0
  }
  return (
    <div className={'sg' + (expanded ? ' sg-expanded' : '')}>
      {!expanded && (
        <aside aria-label="Expressions">
          <div className="sg-head">
            <div className="sg-mode">
              {(['2d', '3d'] as const).map((mode) => (
                <button key={mode} aria-pressed={mode === value.mode} onClick={() => change({ mode })}>
                  {mode.toUpperCase()}
                </button>
              ))}
            </div>
            <button className="subtle" onClick={() => openDialog('examples')}>
              <Shapes size={16} /> Examples <ChevronDown size={14} />
            </button>
            <button
              className="ico"
              aria-label="Graphing guide"
              title="Graphing guide"
              onClick={() => openDialog('guide')}
            >
              <CircleHelp size={17} />
            </button>
          </div>
          <div className="sg-title">
            <h2>Expressions</h2>
            <button
              className="ico"
              title="Clear expressions"
              aria-label="Clear expressions"
              disabled={!rows.length}
              onClick={() => {
                stop()
                replace([])
              }}
            >
              <Trash2 size={16} />
            </button>
          </div>
          <div className="sg-list" ref={list}>
            {rows.map((r, i) => {
              const result = results[i]
              const { slider, kind } = result
              const { lo, hi, step } = range(i)
              const adjustRange = (next?: Limits) => {
                if (!slider) return
                play(null)
                const n = next ? clamp(slider.n, next.lo, next.hi) : slider.n
                update(i, {
                  lo: next?.lo,
                  hi: next?.hi,
                  ...(n !== slider.n ? { expr: slider.name + ' = ' + n } : {}),
                })
              }
              const param = kind === 'parametric' || (kind === 'polar' && !slider)
              const incompatible = surface
                ? !!result.evaluate && !['curve', 'surface'].includes(kind)
                : kind === 'surface'
              const canPlot = !incompatible && !!result.evaluate
              const showTex = !!result.tex && focus !== i
              return (
                <div key={i} className={'sg-entry' + (focus === i ? ' sg-selected' : '')}>
                  <div className="sg-expression">
                    {canPlot ? (
                      <button
                        className="sg-toggle"
                        style={{ color: r.color }}
                        title={r.hidden ? 'Show graph' : 'Hide graph'}
                        aria-label={(r.hidden ? 'Show' : 'Hide') + ' graph ' + (i + 1)}
                        onClick={() => update(i, { hidden: !r.hidden })}
                      >
                        {r.hidden ? <EyeOff size={16} /> : <span />}
                      </button>
                    ) : (
                      <span className="sg-number">{i + 1}</span>
                    )}
                    <label className="sg-expr">
                      {showTex && <Formula tex={result.tex!} />}
                      <input
                        aria-label={'Expression ' + (i + 1)}
                        value={r.expr}
                        spellCheck={false}
                        autoCorrect="off"
                        autoCapitalize="none"
                        maxLength={400}
                        placeholder={surface ? 'z = x² − y²' : 'y = sin(x)'}
                        style={{ opacity: showTex ? 0 : 1 }}
                        onFocus={() => {
                          active.current = i
                          setFocus(i)
                          stop()
                        }}
                        onBlur={() => setFocus(null)}
                        onChange={(event) => update(i, { expr: event.target.value })}
                        onPaste={(event) => {
                          const lines = event.clipboardData
                            .getData('text')
                            .trim()
                            .split(/\r?\n/)
                            .filter(Boolean)
                          if (lines.length < 2) return
                          event.preventDefault()
                          const next = rows.slice()
                          next.splice(
                            i,
                            1,
                            ...lines
                              .slice(0, maxRows - rows.length + 1)
                              .map((text, j) => row(text.slice(0, 400), i + j)),
                          )
                          replace(next)
                        }}
                        onKeyDown={(e) => {
                          if (e.key === 'Enter') {
                            e.preventDefault()
                            add(i)
                          }
                          if (e.key === 'Escape') {
                            e.currentTarget.blur()
                          }
                          if (e.key === 'ArrowDown' && i < rows.length - 1) {
                            e.preventDefault()
                            focusRow(i + 1)
                          }
                          if (e.key === 'ArrowUp' && i > 0) {
                            e.preventDefault()
                            focusRow(i - 1)
                          }
                          if (e.key === 'Backspace' && !r.expr && i > 0) {
                            e.preventDefault()
                            remove(i)
                            focusRow(i - 1)
                          }
                        }}
                      />
                    </label>
                    <button
                      className="ico"
                      title="Expression options"
                      aria-label={'Options for expression ' + (i + 1)}
                      aria-expanded={menu === i}
                      onClick={() => {
                        stop()
                        openMenu(menu === i ? null : i)
                      }}
                    >
                      <Ellipsis size={17} />
                    </button>
                    <button
                      className="ico"
                      title="Remove expression"
                      aria-label={'Remove expression ' + (i + 1)}
                      onClick={() => remove(i)}
                    >
                      <X size={15} />
                    </button>
                  </div>
                  {result.text && (
                    <div className="sg-result">
                      {kind === 'list' ? '' : result.estimate ? '≈ ' : '= '}
                      {result.text}
                    </div>
                  )}
                  {result.error && (
                    <div className="sg-error" role="status">
                      {result.error}
                    </div>
                  )}
                  {incompatible && (
                    <div className="sg-error">Switch to {surface ? '2D' : '3D'} to plot this expression.</div>
                  )}
                  {param && (
                    <button className="sg-interval" onClick={() => openMenu(menu === i ? null : i)}>
                      {pretty(lo, 5)} ≤ {kind === 'polar' ? 'θ' : 't'} ≤ {pretty(hi, 5)}{' '}
                      <ChevronDown size={13} />
                    </button>
                  )}
                  {slider && (
                    <div className="sg-slider">
                      <button
                        className="ico"
                        title={playing === i ? 'Pause' : 'Animate'}
                        aria-label={(playing === i ? 'Pause ' : 'Animate ') + slider.name}
                        onClick={() => play(playing === i ? null : i)}
                      >
                        {playing === i ? <Pause size={15} /> : <Play size={15} />}
                      </button>
                      <SliderRange
                        label={slider.name}
                        lo={lo}
                        hi={hi}
                        manual={r.lo !== undefined || r.hi !== undefined}
                        pause={() => play(null)}
                        change={adjustRange}
                      >
                        <input
                          aria-label={slider.name + ' slider'}
                          type="range"
                          min={lo}
                          max={hi}
                          step={step}
                          value={slider.n}
                          onChange={(e) => {
                            stop()
                            update(i, { expr: slider.name + ' = ' + e.currentTarget.value })
                          }}
                        />
                      </SliderRange>
                    </div>
                  )}
                  {menu === i && (
                    <div className="sg-menu">
                      {canPlot && (
                        <div className="sg-styles">
                          {palette.map((color, n) => (
                            <button
                              key={color}
                              title={'Color ' + (n + 1)}
                              aria-label={'Color ' + (n + 1)}
                              style={{ background: color }}
                              onClick={() => update(i, { color })}
                            >
                              {r.color === color && <Check size={14} />}
                            </button>
                          ))}
                          <button
                            title="Dashed line"
                            aria-label="Dashed line"
                            aria-pressed={!!r.dashed}
                            onClick={() => update(i, { dashed: !r.dashed })}
                          >
                            <span />
                          </button>
                          <button
                            className="ico"
                            title={r.hidden ? 'Show' : 'Hide'}
                            onClick={() => update(i, { hidden: !r.hidden })}
                          >
                            {r.hidden ? <EyeOff size={15} /> : <Eye size={15} />}
                          </button>
                        </div>
                      )}
                      {(slider || param) && (
                        <div className="sg-limits">
                          <RangeField
                            label="Min"
                            n={lo}
                            onChange={(v) => {
                              if (v < hi) slider ? adjustRange({ lo: v, hi }) : update(i, { lo: v })
                            }}
                          />
                          <RangeField
                            label="Max"
                            n={hi}
                            onChange={(v) => {
                              if (v > lo) slider ? adjustRange({ lo, hi: v }) : update(i, { hi: v })
                            }}
                          />
                          {slider && (
                            <RangeField
                              label="Step"
                              n={step}
                              onChange={(v) => {
                                if (v > 0) update(i, { step: v })
                              }}
                            />
                          )}
                        </div>
                      )}
                      <div className="sg-actions">
                        <button
                          className="subtle"
                          disabled={rows.length >= maxRows}
                          onClick={() => add(i, { ...r, color: palette[(i + 1) % palette.length] })}
                        >
                          <Copy size={14} />
                          Duplicate
                        </button>
                        <button
                          className="ico"
                          disabled={!i}
                          aria-label="Move up"
                          title="Move up"
                          onClick={() => swap(i, i - 1)}
                        >
                          <ArrowUp size={15} />
                        </button>
                        <button
                          className="ico"
                          disabled={i === rows.length - 1}
                          aria-label="Move down"
                          title="Move down"
                          onClick={() => swap(i, i + 1)}
                        >
                          <ArrowDown size={15} />
                        </button>
                      </div>
                    </div>
                  )}
                </div>
              )
            })}
            <button className="sg-add" disabled={rows.length >= maxRows} onClick={() => add()}>
              <Plus size={17} /> {rows.length >= maxRows ? '32 expression limit' : 'Add expression'}
            </button>
            {!rows.length && (
              <p className="sg-hint">
                Start with a formula or choose an example. Use Enter to add another row.
              </p>
            )}
          </div>
          {pad && (
            <div className="sg-keyboard">
              {keys.map((token) => (
                <button key={token} onMouseDown={(e) => e.preventDefault()} onClick={() => insert(token)}>
                  {token === '←' ? <Delete size={18} /> : token}
                </button>
              ))}
              <button className="sg-enter" onClick={() => add(active.current)}>
                <CornerDownLeft size={15} /> Enter
              </button>
            </div>
          )}
          <div className="sg-footer">
            <button className="subtle" aria-pressed={pad} onClick={() => keypad(!pad)}>
              <Keyboard size={18} />
              Keypad
            </button>
            {!surface && (
              <button
                className="subtle sg-calculus-open"
                onClick={() => {
                  stop()
                  showCalculus(true)
                }}
              >
                <i aria-hidden>∫</i> Calculus
              </button>
            )}
            <div className="sg-mode">
              {['Rad', 'Deg'].map((unit, i) => (
                <button
                  key={unit}
                  aria-pressed={!!i === value.degrees}
                  onClick={() => change({ degrees: !!i })}
                >
                  {unit}
                </button>
              ))}
            </div>
          </div>
        </aside>
      )}
      {calculus && (
        <Calculus
          rows={rows}
          choices={results.flatMap((r, i) =>
            r.kind === 'curve' && (!r.relation || r.relation === '=') ? [i] : [],
          )}
          degrees={value.degrees}
          close={() => showCalculus(false)}
          full={rows.length >= maxRows}
          plot={(expr) => {
            showCalculus(false)
            replace([...rows, row(expr, rows.length)])
            requestAnimationFrame(() => input(rows.length)?.scrollIntoView({ block: 'nearest' }))
          }}
        />
      )}
      <Plot
        value={value}
        results={results}
        change={change}
        expanded={expanded}
        expand={() => expand(!expanded)}
        playing={playing !== null}
      />
      <dialog
        ref={dialogRef}
        onClose={() => openDialog(null)}
        onClick={(e) => {
          if (e.target === e.currentTarget) openDialog(null)
        }}
      >
        <div className="dhead">
          <h2>{dialog === 'examples' ? value.mode.toUpperCase() + ' examples' : 'Graphing guide'}</h2>
          <button className="ico" aria-label="Close dialog" onClick={() => openDialog(null)}>
            <X size={18} />
          </button>
        </div>
        <div className="dbody">
          {dialog === 'examples' ? (
            <>
              <p>
                Choose an example to replace the current {value.mode.toUpperCase()} expressions. Undo restores
                them.
              </p>
              <div>
                {examples.map((ex) => (
                  <button className="row-select" key={ex.name} onClick={() => example(ex)}>
                    <span>
                      <strong>{ex.name}</strong>
                      <small>{ex.description}</small>
                    </span>
                  </button>
                ))}
              </div>
            </>
          ) : (
            <>
              <p>
                Drag to pan or rotate, scroll to zoom, and double-click to reset. Each view keeps its own
                expressions. The graph estimates roots, stationary points and intersections of explicit
                curves. Narrow features or discontinuities can be missed.
              </p>
              {help.map(([expr, desc]) => (
                <p key={expr}>
                  <code>{expr}</code>
                  <br />
                  {desc}
                </p>
              ))}
              <p>
                <strong>Family IDs</strong>
                <br />
                {families.map((f) => f.id).join(', ')}
              </p>
            </>
          )}
        </div>
      </dialog>
    </div>
  )
}
