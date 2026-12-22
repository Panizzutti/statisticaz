import { bounds, SliderRange, sliderValue, type Ranges, type Limits } from './SliderRange'
import { ModelEditor } from './ModelEditor'
import { useLayoutEffect, useRef, useState, type CSSProperties } from 'react'
import { Eye, EyeOff, Pencil, X } from 'lucide-react'
import { parse, tex } from './graph/engine'
import { args, countFamily } from './families'
import { Numeric, Tex, display } from './ui'
import type { PlotCurve } from './probability'
import type { VariableResult } from './variableModel'

type ControlProps = {
  ranges?: Ranges
  adjust: (name: string, limits: Limits | undefined, line: string) => void
}
type Props = ControlProps & {
  onSuggest: (line?: number) => void
  index: number
  line: string
  source: string
  result: VariableResult
  curve?: PlotCurve
  active: boolean
  editing: boolean
  invalid: boolean
  select: () => void
  edit: (at: number) => void
  change: (s: string) => void
  toggle: () => void
  remove: () => void
  insert: () => void
}

const constant = /^\s*([A-Za-z_]\w*)\s*=\s*([+-]?(?:\d+(?:\.\d*)?|\.\d+)(?:e[+-]?\d+)?)\s*(#.*)?$/i
const short = (v: string) => v.replaceAll('_', '\\_')
function math(expr: string) {
  try {
    return tex(parse(expr.trim(), new Map()))
  } catch {
    return ''
  }
}
function InlineMath({ formula, line }: { formula: string; line: string }) {
  const box = useRef<HTMLSpanElement>(null)
  useLayoutEffect(() => {
    const el = box.current!
    const inner = el.firstElementChild as HTMLElement
    // Keep a full-size, invisible measurement of the formula. When the math
    // would need tiny print, display the entire editable source, wrapped.
    const size = () => {
      const ratio = el.clientWidth / Math.max(1, inner.offsetWidth)
      el.classList.toggle('use-source', ratio < 0.83)
      el.style.setProperty('--math-scale', String(Math.min(1, ratio * 0.995)))
    }
    const observer = new ResizeObserver(size)
    observer.observe(inner)
    observer.observe(el)
    size()
    return () => observer.disconnect()
  }, [formula])
  return (
    <span className="math-cell" ref={box}>
      <span className="formula-width" aria-hidden="true">
        <Tex s={formula} />
      </span>
      <span className="formula-view">
        <Tex s={formula} />
      </span>
      <code>{line}</code>
    </span>
  )
}

function Formula({ line }: { line: string }) {
  const s = line.split('#')[0].trim()
  const def = s.match(/^([A-Za-z_]\w*)\s*([~∼=])\s*(.*)$/)
  let formula = ''
  if (def) {
    const [, id, assign, expr] = def
    const named = expr.match(/^(\w+)\s*\((.*)\)$/)
    const count = named && countFamily(named[1])
    const custom = expr.match(/^(Fit)?(Density|PDF|PMF|CDF|Quantile)\((.*)\)$/i)
    if (custom && (assign !== '=' || args(custom[3]).length !== 2)) {
      const kind = custom[2].toLowerCase()
      const op = kind === 'pmf' ? 'p' : kind === 'cdf' ? 'F' : kind === 'quantile' ? 'Q' : 'f'
      const input = kind === 'pmf' ? 'k' : kind === 'quantile' ? 'p' : 'x'
      const body = math(args(custom[3])[0])
      if (body)
        formula =
          (assign === '=' ? short(id) : op + '_{' + short(id) + '}') +
          '(' +
          input +
          ')' +
          (op === 'f' || op === 'p' ? '\\propto ' : '=') +
          body
    } else if (named && count) {
      const sub = /mv$/i.test(named[1]) ? '_{\\mu,\\,\\sigma^2}' : ''
      const arg = math('(' + named[2] + ')')
      if (arg)
        formula = short(id) + (assign === '=' ? '=' : '\\sim') + '\\operatorname{' + count + '}' + sub + arg
    } else {
      const body = math(expr)
      if (body) formula = short(id) + (assign === '=' ? '=' : '\\sim ') + body
    }
  } else if (!line.startsWith('#')) formula = math(s)
  return formula ? <InlineMath formula={formula} line={line} /> : <code>{line || 'Type an expression…'}</code>
}

function Control({
  match,
  ranges,
  adjust,
  source,
  change,
}: ControlProps & {
  match: RegExpMatchArray
  source: string
  change: (v: string) => void
}) {
  const [, name, raw, comment] = match,
    n = Number(raw)
  const lines = source.split('\n')
  const constants = new Map(
    lines
      .map((l) => l.match(constant))
      .filter((d) => !!d)
      .map((d) => [d[1], +d[2]]),
  )
  const val = (s: string) => constants.get(s) ?? Number(s)
  const uses = lines.flatMap<{
    id: string
    m: string
    v: string
    lo?: number
    hi?: number
    rate?: string
    dispersion?: string
  }>((line) => {
    const law = line.split('#')[0].match(/[~∼=]\s*(\w+)\((.*)\)\s*$/)
    if (!law) return []
    const id = law[1].toLowerCase(),
      p = args(law[2])
    if (id.startsWith('fit')) return [{ id, m: p[3], v: p[4], lo: val(p[1]), hi: val(p[2]) }]
    if (id === 'moments') return [{ id, m: p[1], v: p[2] }]
    if (id === 'hcount') return [{ id, m: '', v: '', rate: p[0], dispersion: p[1] }]
    if (id.endsWith('mv')) return [{ id, m: p[0], v: p[1] }]
    if (['gammadiffpoisson', 'gammadifference', 'gdpoisson', 'poisson', 'pois'].includes(id))
      return [{ id, m: p[0], v: '' }]
    return []
  })
  const isMean = uses.some((u) => u.m === name),
    isVariance = uses.some((u) => u.v === name)
  const title = isMean ? 'Mean' : isVariance ? 'Variance' : name
  const positive = /^(theta|lambda|nu)$/i.test(name)
  let lower = positive ? 0.01 : isVariance || name === 'w' ? 0 : -5
  let upper = isMean ? 12 : isVariance ? 30 : positive ? 4 : name === 'w' ? 1 : 5
  for (const u of uses) {
    const m = val(u.m),
      l = u.lo ?? NaN,
      h = u.hi ?? NaN
    const family = countFamily(u.id)
    const integer = !!family || u.id === 'fitpmf'
    if (u.rate === name) {
      lower = 0.001
      const t = val(u.dispersion!)
      if (t > 0) upper = 0.999 / t
    }
    if (u.dispersion === name) {
      const rate = val(u.rate!)
      lower = -5
      if (rate > 0) upper = 0.999 / rate
    }
    if (name === u.m) {
      if (u.id === 'poisson' || u.id === 'pois') lower = Math.max(0, lower)
      if (integer || u.id === 'gammamv' || u.id === 'lognormalmv') lower = 0.01
      if (u.id === 'betamv') {
        lower = 0.001
        upper = 0.999
      }
      if (h > l) {
        lower = l
        upper = h
      }
    }
    if (name !== u.v || !isFinite(m)) continue
    if (integer) lower = (m - Math.floor(m)) * (1 - (m - Math.floor(m)))
    if (family === 'HCount') upper = Math.max(100, 2 * m * (1 + m))
    if (family === 'CMP' && !uses.some((other) => other.v === name && countFamily(other.id) === 'HCount'))
      upper = m * (1 + m)
    if (u.id === 'betamv' && m > 0 && m < 1) upper = m * (1 - m)
    if (m > l && m < h) upper = (h - m) * (m - l)
  }
  const [lock, set] = useState<[number, number]>()
  const manual = ranges && Object.hasOwn(ranges, name) ? ranges[name] : undefined
  const auto = bounds(n, { lo: lower, hi: upper }, manual)
  const [lo, hi] = lock ?? [auto.lo, auto.hi]
  const definition = (x: number) => name + ' = ' + x + (comment ? ' ' + comment : '')
  const update = (x: number) => {
    if (manual && (x < manual.lo || x > manual.hi)) adjust(name, bounds(x, manual), definition(x))
    else change(definition(x))
  }
  const pct = ((n - lo) / (hi - lo)) * 100
  return (
    <>
      <div className="rname">
        {(isMean || isVariance) && <b>{title}</b>}
        <Tex s={math(name) || short(name)} />
      </div>
      <SliderRange
        label={title}
        lo={lo}
        hi={hi}
        manual={!!manual}
        change={(next) => {
          const x = next ? Math.max(next.lo, Math.min(next.hi, n)) : n
          adjust(name, next, x === n ? match[0] : definition(x))
        }}
      >
        <div className="track">
          <input
            type="range"
            min={lo}
            max={hi}
            step="any"
            value={n}
            aria-label={title + ' slider'}
            style={{
              background: 'linear-gradient(to right, var(--series) ' + pct + '%, #e0e5ef ' + pct + '%)',
            }}
            onPointerDown={() => set([lo, hi])}
            onPointerUp={() => set(undefined)}
            onBlur={() => set(undefined)}
            onPointerCancel={() => set(undefined)}
            onChange={(e) => {
              const x = +e.target.value
              update(sliderValue(x, lo, hi))
            }}
          />
        </div>
      </SliderRange>
      <Numeric value={n} label={title} onChange={update} step={0.1} digits={10} />
    </>
  )
}

export function DefinitionRow({
  index,
  onSuggest,
  ranges,
  adjust,
  line,
  source,
  result,
  curve,
  active,
  editing,
  invalid,
  select,
  edit,
  change,
  toggle,
  remove,
  insert,
}: Props) {
  const c = curve?.trace
  const scalar = result.scalars.find((q) => q.line === index + 1)
  const fixed = line.match(constant)
  const isControl = !!fixed && Number.isFinite(+fixed[2])
  const kernel = line.match(/(?:Fit)?(?:Density|PDF|PMF|CDF)\((.*)\)/i)
  const bound = kernel ? args(kernel[1]) : []
  const support = bound.length >= 3 ? ' · [' + bound[1] + ', ' + bound[2] + ']' : ''
  const tag = c?.description.startsWith('Independent draw from ')
    ? c.description
    : c?.method === 'empirical'
      ? 'Estimate · ' + c.sampleSize.toLocaleString() + ' draws'
      : c?.description.match(/^(λ|log λ|ν |logλ|a =|log a|Minimum-variance)/)
        ? c.description.split(' Only ')[0] + support
        : c?.normalizer !== undefined
          ? 'Z = ' +
            display(c.normalizer, 6) +
            (support || (c.discrete ? ' · weighted points' : ' · numerical integral'))
          : c?.method === 'numeric'
            ? 'Numerical' + support
            : 'Distribution formula'
  return (
    <div
      className={
        'definition' +
        (active ? ' current' : '') +
        (editing ? ' editing' : '') +
        (isControl ? ' control' : '') +
        (invalid ? ' invalid' : '')
      }
      style={{ '--row': curve?.color ?? '#6a7589' } as CSSProperties}
    >
      {editing ? (
        <ModelEditor
          rows={1}
          className="row-input field"
          spellCheck={false}
          autoFocus
          aria-label={'Definition ' + (index + 1)}
          value={line}
          onValue={change}
          onSuggest={onSuggest}
          before={index ? source.split('\n').slice(0, index).join('\n') + '\n' : ''}
          onPaste={(e) => {
            const s = e.clipboardData.getData('text')
            if (s.trim().includes('\n')) {
              e.preventDefault()
              change(s.trim().replaceAll('\r', ''))
              edit(-1)
            }
          }}
          onKeyDown={(e) => {
            if (e.key === 'Enter') {
              e.preventDefault()
              insert()
            }
            if (e.key === 'Escape') edit(-1)
          }}
          onFocus={(e) => e.target.select()}
          onBlur={() => edit(-1)}
          placeholder="X ~ Normal(0, 1)"
        />
      ) : isControl ? (
        <Control ranges={ranges} adjust={adjust} match={fixed} source={source} change={change} />
      ) : (
        <>
          {c ? (
            <button
              className="row-eye"
              title={(curve.visible ? 'Hide ' : 'Show ') + c.name}
              aria-label={(curve.visible ? 'Hide ' : 'Show ') + c.name}
              onClick={toggle}
            >
              {curve.visible ? <Eye size={16} /> : <EyeOff size={16} />}
            </button>
          ) : (
            <span className="line-no">{index + 1}</span>
          )}
          <button
            className="expression"
            title={line}
            aria-label={c ? 'Select ' + c.name : 'Edit expression ' + (index + 1)}
            onClick={() => {
              if (c && !active) select()
              else edit(index)
            }}
          >
            <span className="rendered">
              <Formula line={line} />
            </span>
            {c && <small title={c.description}>{tag}</small>}
            {scalar && (
              <small className="scalar">
                <strong>
                  {scalar.method === 'analytic' ? '= ' : '≈ '}
                  {display(scalar.value, 9)}
                </strong>
                {scalar.detail}
              </small>
            )}
          </button>
        </>
      )}
      {!editing && (
        <button
          className="ico edit-line"
          title={'Edit definition ' + (index + 1)}
          onClick={() => edit(index)}
        >
          <Pencil size={14} />
        </button>
      )}
      <button
        className="ico delete-line"
        title={'Remove definition ' + (index + 1)}
        onMouseDown={(e) => e.preventDefault()}
        onClick={remove}
      >
        <X size={15} />
      </button>
    </div>
  )
}
