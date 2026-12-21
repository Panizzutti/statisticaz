import { SliderRange, bounds, sliderValue, withRange, type Limits } from './SliderRange'
import { useState, useEffect, useRef, useMemo } from 'react'
import {
  Calculator as Calc,
  Plus,
  Ellipsis,
  ChevronDown,
  ChevronRight,
  Copy,
  BookOpen,
  Eye,
  EyeOff,
  RotateCcw,
  Trash2,
  ArrowRightLeft,
  ChartSpline,
  Network,
  Pause,
  Play,
  Check,
  Columns3,
  Info,
} from 'lucide-react'
import { type Param } from './laws'
import {
  alternate,
  colors,
  area,
  autoView,
  evaluate,
  newDist,
  type Region,
  type DistState,
  type Curve,
} from './probability'
import { Plot } from './Plot'
import { Calculator, Coordinates, Catalog, Inverse } from './distributionDialogs'
import { copyText, fmt, display, Modal, Numeric, Tex, Pop, type Notify } from './ui'
import './distributions.css'

export function Bell({ size = 20 }: { size?: number }) {
  return (
    <svg
      viewBox="0 0 24 24"
      fill="none"
      stroke="currentColor"
      height={size}
      width={size}
      strokeWidth="1.85"
      strokeLinecap="round"
    >
      <path d="M1 18C8.5 18 7 5 12 5S15.5 18 23 18" />
      <path d="M2 21H22" />
    </svg>
  )
}
export function BellArea({ mode }: { mode: Region }) {
  const path = 'M2 25C8 25 12 23 16 15C19.5 8 21 3 26 3S32.5 8 36 15C40 23 44 25 50 25'
  return (
    <svg viewBox="0 0 52 28" width="46" height="25" fill="none" aria-hidden="true">
      <defs>
        <clipPath id={mode}>
          <path d={path + 'Z'} />
        </clipPath>
      </defs>
      <g clipPath={'url(#' + mode + ')'} fill="currentColor" fillOpacity=".42">
        {mode === 'left' ? (
          <rect width={22} height={26} />
        ) : mode === 'right' ? (
          <rect width={22} height={26} x={30} />
        ) : mode === 'between' ? (
          <rect width={18} height={26} x={17} />
        ) : (
          <>
            <rect width={18} height={26} />
            <rect width={18} height={26} x={34} />
          </>
        )}
      </g>
      <path d={path} stroke="currentColor" strokeWidth="1.65" strokeLinecap="round" />
      <path d="M2 25H50" stroke="currentColor" strokeWidth="1.1" />
    </svg>
  )
}
type Props = {
  value: DistState
  onChange: (v: DistState) => void
  notify: Notify
  graph: (c: Curve) => void
  model: (c: Curve) => void
}
function Parameter({
  p,
  v,
  set,
  manual,
  adjust,
}: {
  p: Param
  v: number
  set: (v: number) => void
  manual?: Limits
  adjust: (range?: Limits) => void
}) {
  const [playing, play] = useState(false)
  const next = useRef(set)
  next.current = set
  const { lo, hi } = bounds(v, { lo: p.min, hi: p.max }, manual)
  const current = useRef(v)
  current.current = v
  useEffect(() => {
    if (!playing) return
    let dir = 1,
      x = current.current
    const timer = setInterval(() => {
      x += (dir * (hi - lo)) / 150
      if (x >= hi || x <= lo) {
        x = Math.min(hi, Math.max(lo, x))
        dir *= -1
      }
      const value = p.integer ? Math.round(x) : sliderValue(x, lo, hi)
      if (value !== current.current) next.current(value)
    }, 40)
    return () => clearInterval(timer)
  }, [playing, lo, hi, p.integer])
  return (
    <div className="parameter">
      <div className="hline">
        <div className="par-label">
          {p.label} {!p.label.endsWith(' ' + p.symbol) && <i>{p.symbol}</i>}
        </div>
        <Numeric
          label={p.label}
          value={v}
          integer={p.integer}
          step={p.step}
          onChange={(n) => {
            play(false)
            set(n)
          }}
        />
      </div>
      <div className="parameter-slider">
        <SliderRange
          label={p.label}
          lo={lo}
          hi={hi}
          integer={p.integer}
          manual={!!manual}
          change={adjust}
          pause={() => play(false)}
        >
          <div className="track">
            <input
              aria-label={p.label + ' slider'}
              type="range"
              min={lo}
              max={hi}
              step={p.integer ? 1 : 'any'}
              value={v}
              style={{
                background:
                  'linear-gradient(to right, var(--series) ' +
                  ((v - lo) / (hi - lo)) * 100 +
                  '%, #e4e8f0 0%)',
              }}
              onChange={(e) => {
                play(false)
                set(sliderValue(+e.target.value, lo, hi))
              }}
            />
          </div>
        </SliderRange>
        <button
          className="anim"
          aria-label={(playing ? 'Pause ' : 'Animate ') + p.label}
          title={playing ? 'Pause' : 'Animate parameter'}
          onClick={() => play(!playing)}
        >
          {playing ? <Pause size={12} fill="currentColor" /> : <Play size={11} fill="currentColor" />}
        </button>
      </div>
    </div>
  )
}

function Summary({ c, notify, calculate }: { c: Curve; notify: Notify; calculate: () => void }) {
  const [quantiles, setQ] = useState(false)
  const stats = useMemo(() => {
    const l = c.law
    return quantiles
      ? [0.025, 0.05, 0.25, 0.5, 0.75, 0.95, 0.975].map((p) => [p * 100 + '%', l.quantile(p)] as const)
      : ([
          ['Mean', l.mean],
          ['Median', l.quantile(0.5)],
          ['Std. deviation', Math.sqrt(l.variance)],
          ['Variance', l.variance],
          ['Skewness', l.skewness],
          ['Excess kurtosis', l.kurtosis],
        ] as const)
  }, [c, quantiles])
  return (
    <div className="stats-strip">
      <div className="stat-items">
        {stats.map(([label, n]) => (
          <button
            key={label}
            disabled={!isFinite(n)}
            title={Number.isNaN(n) ? 'Undefined' : 'Copy ' + label.toLowerCase()}
            onClick={() => copyText(String(n), notify)}
          >
            <span>{label}</span>
            <b>{display(n, 4)}</b>
          </button>
        ))}
      </div>
      <Pop place="up" label="Summary options" trigger={<Columns3 size={17} />}>
        <button onClick={calculate}>
          <Calc size={15} />
          Value calculator
        </button>
        <hr />
        <button onClick={() => setQ(false)}>Summary statistics {!quantiles && <Check size={15} />}</button>
        <button onClick={() => setQ(true)}>Quantiles {quantiles && <Check size={15} />}</button>
      </Pop>
    </div>
  )
}
export default function Distributions({ value: s, onChange, graph, model, notify }: Props) {
  const [dialog, open] = useState<
    null | 'calc' | 'params' | 'add' | 'switch' | 'atlas' | 'inverse' | 'colors' | 'formula'
  >(null)
  const [full, expand] = useState(false),
    [error, setError] = useState('')
  const curves = useMemo(() => s.list.map(evaluate), [s.list])
  const c = curves[s.active],
    f = c.f
  const close = () => open(null)
  function update(patch: Partial<DistState>) {
    setError('')
    onChange({ ...s, ...patch })
  }
  useEffect(() => {
    const esc = (e: KeyboardEvent) => {
      if (e.key === 'Escape' && !dialog) expand(false)
    }
    window.addEventListener('keydown', esc)
    return () => window.removeEventListener('keydown', esc)
  }, [dialog])
  function edit(i: number, patch: Partial<DistState['list'][number]>) {
    const list = s.list.slice()
    list[i] = { ...list[i], ...patch }
    try {
      const next = evaluate(list[i], i)
      let view = s.view
      if (patch.values) {
        const was = curves.filter((c) => c.visible)
        const home = autoView(was.length ? was : [c], s.plot)
        const after = autoView(
          list.map(evaluate).filter((c) => c.visible),
          s.plot,
        )
        const ref = view ?? home,
          span = ref.x1 - ref.x0
        const med = next.law.quantile(0.5)
        if (
          med < ref.x0 + span * 0.07 ||
          med > ref.x1 - span * 0.07 ||
          after.y1 > ref.y1 * 1.22 ||
          after.y1 < ref.y1 * 0.27
        )
          view = null
        else view = ref
      }
      update({ list, view })
    } catch (e) {
      setError((e as Error).message)
    }
  }
  function pick(id: string, add: boolean) {
    onChange(newDist(s, id, add))
    close()
    setError('')
  }
  function remove(i: number) {
    const list = s.list.filter((_, k) => k !== i)
    update({
      list,
      active: Math.max(0, Math.min(list.length - 1, s.active - (i < s.active ? 1 : 0))),
      view: null,
    })
  }
  function setMode(mode: Region) {
    if (s.a > s.b) update({ mode, a: s.b, b: s.a })
    else update({ mode })
  }
  function cut(k: 'a' | 'b', v: number) {
    if ((s.mode === 'between' || s.mode === 'outside') && (k === 'a' ? v > s.b : v < s.a)) {
      setError('The lower bound cannot exceed the upper bound.')
      return
    }
    update({ [k]: v })
  }
  const prob = area(s, c)
  const a = display(s.a, 4),
    b = display(s.b, 4)
  const inequality =
    s.mode === 'between'
      ? a + ' ≤ X ≤ ' + b
      : s.mode === 'outside'
        ? 'X < ' + a + ' or X > ' + b
        : s.mode === 'left'
          ? 'X ≤ ' + b
          : 'X ≥ ' + a
  return (
    <div
      className={'dist-shell' + (full ? ' expanded' : '')}
      style={{ '--series': c.color } as React.CSSProperties}
    >
      {!full && (
        <aside className="distribution-panel">
          <div className="dist-heading hline">
            <h2>Distributions</h2>
            <button
              className="btn tint"
              disabled={s.list.length >= colors.length}
              title="Compare distributions"
              onClick={() => open('add')}
            >
              <Plus size={16} />
              Add
            </button>
          </div>
          <div className="dist-scroll">
            {curves.map((d, i) => (
              <div key={i + '-' + d.id} className={'law-section' + (i === s.active ? ' active' : '')}>
                <div className="law-row">
                  <button
                    className="series-color"
                    aria-label={'Color for ' + d.f.name}
                    title="Plot color"
                    style={{ backgroundColor: d.color, opacity: d.visible ? 1 : 0.45 }}
                    onClick={() => {
                      update({ active: i })
                      open('colors')
                    }}
                  >
                    <Bell size={18} />
                  </button>
                  <button
                    className="law-name"
                    title={i === s.active ? 'Change distribution' : 'Edit ' + d.f.name}
                    onClick={() => (i === s.active ? open('switch') : update({ active: i }))}
                  >
                    <span>{d.f.name}</span>{' '}
                    {i === s.active ? (
                      <ChevronDown size={16} />
                    ) : (
                      <small>({d.values.map((x) => fmt(x, 2)).join(', ')})</small>
                    )}
                  </button>
                  <button
                    className="ico"
                    title={d.visible ? 'Hide curve' : 'Show curve'}
                    aria-label={(d.visible ? 'Hide ' : 'Show ') + d.f.name}
                    onClick={() => edit(i, { visible: !d.visible })}
                  >
                    {d.visible ? <Eye size={17} /> : <EyeOff size={17} />}
                  </button>
                  <Pop label={'Options for ' + d.f.name} trigger={<Ellipsis size={19} />}>
                    <button
                      onClick={() => {
                        update({ active: i })
                        open('atlas')
                      }}
                    >
                      <Info size={15} />
                      About this distribution
                    </button>
                    <button
                      onClick={() => {
                        update({ active: i })
                        open('calc')
                      }}
                    >
                      <Calc size={15} />
                      Value calculator
                    </button>
                    {alternate(d) && (
                      <button
                        onClick={() => {
                          update({ active: i })
                          open('params')
                        }}
                      >
                        <ArrowRightLeft size={15} />
                        {alternate(d)!.name}
                      </button>
                    )}
                    <button onClick={() => graph(d)}>
                      <ChartSpline size={15} />
                      Open in Graphing
                    </button>
                    <button onClick={() => model(d)}>
                      <Network size={15} />
                      Add to Variables
                    </button>
                    <hr />
                    <button
                      disabled={s.list.length >= colors.length}
                      onClick={() => onChange(newDist(s, d.id, true, d.values))}
                    >
                      <Copy size={15} />
                      Duplicate
                    </button>
                    <button onClick={() => onChange(newDist({ ...s, active: i }, d.id, false))}>
                      <RotateCcw size={15} />
                      Reset parameters
                    </button>
                    {s.list.length > 1 && (
                      <button className="danger" onClick={() => remove(i)}>
                        <Trash2 size={15} />
                        Remove curve
                      </button>
                    )}
                  </Pop>
                </div>
                {i === s.active && (
                  <>
                    <button
                      className="formula"
                      title="View formula and support"
                      onClick={() => open('formula')}
                    >
                      <Tex s={'\\displaystyle ' + f.formula} />
                    </button>
                    {f.params.map((p, j) => (
                      <Parameter
                        key={p.key}
                        p={p}
                        v={c.values[j]}
                        manual={c.ranges?.[p.key]}
                        adjust={(next) => {
                          const values = c.values.slice()
                          if (next) values[j] = Math.max(next.lo, Math.min(next.hi, values[j]))
                          edit(i, {
                            ranges: withRange(c.ranges, p.key, next),
                            ...(values[j] !== c.values[j] ? { values } : {}),
                          })
                        }}
                        set={(n) => {
                          const values = c.values.slice()
                          values[j] = n
                          edit(i, { values, visible: true })
                        }}
                      />
                    ))}
                  </>
                )}
              </div>
            ))}
            {error && (
              <div className="dist-error" role="alert">
                {error}
              </div>
            )}
            {s.plot === 'density' &&
              curves.some((d) => d.visible && d.f.discrete) &&
              curves.some((d) => d.visible && !d.f.discrete) && (
                <p className="mixed-note">
                  Bars show probability mass. Curves show density.{' '}
                  <button onClick={() => update({ plot: 'cdf', view: null })}>
                    Compare cumulative probabilities
                  </button>
                </p>
              )}
            <div className="probability-section">
              <div className="hline">
                <h3>Probability</h3>
                <button
                  className="bounds-link"
                  title="Find bounds from a target probability"
                  onClick={() => open('inverse')}
                >
                  <ArrowRightLeft size={14} />
                  Find bounds
                </button>
              </div>
              <div className="regions">
                {(['left', 'between', 'right', 'outside'] as const).map((mode) => (
                  <button key={mode} onClick={() => setMode(mode)} aria-pressed={s.mode === mode}>
                    <BellArea mode={mode} />
                    {mode[0].toUpperCase() + mode.slice(1)}
                  </button>
                ))}
              </div>
              <div className="interval">
                {s.mode !== 'left' && (
                  <Numeric
                    label="Lower bound"
                    value={s.a}
                    onChange={(n) => cut('a', n)}
                    step={f.discrete ? 1 : 0.1}
                  />
                )}
                <span>
                  {s.mode === 'left' ? (
                    <>
                      <i>X</i> ≤
                    </>
                  ) : s.mode === 'right' ? (
                    <>
                      ≤ <i>X</i>
                    </>
                  ) : s.mode === 'outside' ? (
                    <>
                      &gt; <i>X</i> or <i>X</i> &gt;
                    </>
                  ) : (
                    <>
                      ≤ <i>X</i> ≤
                    </>
                  )}
                </span>
                {s.mode !== 'right' && (
                  <Numeric
                    label="Upper bound"
                    value={s.b}
                    onChange={(n) => cut('b', n)}
                    step={f.discrete ? 1 : 0.1}
                  />
                )}
              </div>
              <div className="result" aria-live="polite">
                <div className="hline">
                  <span>P({inequality})</span>
                  <button
                    className="ico"
                    title="Copy probability"
                    aria-label="Copy probability"
                    onClick={() => copyText(String(prob), notify)}
                  >
                    <Copy size={15} />
                  </button>
                </div>
                <div className="result-num">
                  <b>{prob !== 0 && prob < 0.000001 ? fmt(prob, 6) : prob.toFixed(6)}</b>
                  <span>{(prob * 100).toFixed(2)}%</span>
                </div>
                {curves
                  .filter((d) => d.index !== s.active && d.visible)
                  .map((d) => (
                    <button className="compare" key={d.index} onClick={() => update({ active: d.index })}>
                      <i style={{ background: d.color }} />
                      {d.f.name}
                      <strong>{fmt(area(s, d), 6)}</strong>
                    </button>
                  ))}
              </div>
            </div>
          </div>
          <button className="atlas-link" onClick={() => open('atlas')}>
            <BookOpen size={17} />
            Distribution atlas
            <ChevronRight size={16} />
          </button>
        </aside>
      )}
      <div className="chart-space">
        <Plot
          s={s}
          curves={curves}
          selected={c}
          update={update}
          action={
            <button className="float sample" title="Add to Variables" onClick={() => model(c)}>
              <Network size={16} />
              <span>Add to Variables</span>
            </button>
          }
          full={full}
          expand={() => expand(!full)}
        />
        {!full && <Summary c={c} notify={notify} calculate={() => open('calc')} />}
      </div>
      {dialog === 'params' && (
        <Coordinates
          c={c}
          close={close}
          apply={(values) => {
            edit(s.active, { values, visible: true })
            close()
          }}
        />
      )}
      {dialog === 'calc' && <Calculator c={c} close={close} notify={notify} />}
      {(dialog === 'switch' || dialog === 'atlas' || dialog === 'add') && (
        <Catalog
          variant={dialog}
          pick={pick}
          active={c.id}
          canAdd={s.list.length < colors.length}
          close={close}
        />
      )}
      {dialog === 'inverse' && (
        <Inverse
          c={c}
          mode={s.mode}
          close={close}
          apply={(a, b) => {
            update({ a, b, shade: true })
            close()
          }}
        />
      )}
      {dialog === 'colors' && (
        <Modal title="Curve color" close={close} width={340}>
          <div className="palette">
            {colors.map((color) => (
              <button
                key={color}
                style={{ background: color }}
                aria-label={color}
                onClick={() => {
                  edit(s.active, { color })
                  close()
                }}
              >
                {color === c.color && <Check size={18} />}
              </button>
            ))}
          </div>
        </Modal>
      )}
      {dialog === 'formula' && (
        <Modal title={c.f.name + ' distribution'} close={close} width={560}>
          <p>{f.description}</p>
          <div className="formula">
            <Tex s={'\\displaystyle ' + f.formula} />
          </div>
          <p>
            {f.support} · {f.discrete ? 'Probability mass function' : 'Probability density function'}
          </p>
          <div className="actions">
            <button className="btn" onClick={() => copyText(f.formula, notify)}>
              <Copy size={15} />
              Copy LaTeX
            </button>
            <button className="btn fill" onClick={() => open('atlas')}>
              <BookOpen size={15} />
              View in atlas
            </button>
          </div>
        </Modal>
      )}
    </div>
  )
}
