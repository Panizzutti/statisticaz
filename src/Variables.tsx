import { withRange } from './SliderRange'
import { ModelEditor } from './ModelEditor'
import { useEffect, useState, type CSSProperties } from 'react'
import {
  ArrowRightLeft,
  BookOpen,
  ChevronDown,
  Code2,
  FilePlus2,
  FlaskConical,
  HelpCircle,
  List,
  Plus,
  Settings,
} from 'lucide-react'
import { initialDist, type DistState } from './probability'
import type { Simulation } from './projects'
import { CountSettings } from './CountSettings'
import { Plot } from './Plot'
import { DefinitionRow } from './DefinitionRow'
import { Readout, Probability } from './VariableReadout'
import { examples, templates, nextNames } from './variableExamples'
import { useVariables } from './useVariables'
import { Modal, Numeric, Tex, type Notify } from './ui'
import type { RangeQuery } from './variableModel'
import './variables.css'

type Props = { value: Simulation; onChange: (s: Simulation, separate?: boolean) => void; notify: Notify }
type Dialog = 'parameters' | 'examples' | 'guide' | 'settings' | 'add' | 'pdf'
const emptyRange: RangeQuery = { mode: 'between', a: 0, b: 1, p: 0.95 }

export default function Variables({ value, onChange, notify }: Props) {
  const { result, curves, selected, active, error, busy, response, cancel, retry } = useVariables(value)
  const [dialog, open] = useState<Dialog>()
  const [editing, edit] = useState(-1)
  const [full, expand] = useState(false)
  const [suggesting, showing] = useState<number>()
  const [code, raw] = useState(false)
  const [options, set] = useState<Partial<DistState>>({})
  const [slow, waiting] = useState(false)
  const [center, reset] = useState('')
  const { source } = value
  const lines = source.split('\n')
  const close = () => open(undefined)
  const region = value.region ?? response?.region ?? emptyRange
  const settings = {
    ...initialDist,
    ...options,
    ...region,
    active: selected?.index ?? 0,
    plot: value.plot ?? 'density',
  }
  const color = selected?.color ?? '#315efb'
  const shown = curves.filter((c) => c.visible).map((c) => c.id)
  const message = error.match(/^Line (\d+) · (.*)/)
  const fault = message ? Number(message[1]) - 1 : -1
  const issues = busy || error ? [] : (result.issues ?? []).filter((i) => i.line !== suggesting)
  useEffect(() => {
    function press(e: KeyboardEvent) {
      if (e.key === 'Escape' && !dialog) expand(false)
    }
    window.addEventListener('keydown', press)
    return () => window.removeEventListener('keydown', press)
  }, [dialog])
  useEffect(() => {
    waiting(false)
    if (busy) {
      const id = window.setTimeout(() => waiting(true), 1100)
      return () => clearTimeout(id)
    }
  }, [busy, source])
  useEffect(() => {
    if (!center || busy) return
    const el = document.querySelector<HTMLElement>('.definition.current')
    if (el && el.parentElement!.getBoundingClientRect().height > 0) el.scrollIntoView({ block: 'nearest' })
    reset('')
  }, [center, busy])
  function patch(p: Partial<Simulation>, separate = false) {
    onChange({ ...value, ...p }, separate)
  }
  function update(p: Partial<DistState>) {
    const { a, b, plot, ...rest } = p
    if (a !== undefined || b !== undefined)
      patch({ region: { ...region, a: a ?? region.a, b: b ?? region.b } })
    if (plot) patch({ plot }, true)
    if (Object.keys(rest).length) set({ ...options, ...rest })
  }
  function switchTo(target: string, next = [target], same = false) {
    set({ ...options, view: null })
    patch({ target, shown: next, region: same ? region : undefined }, true)
  }
  function toggle(name: string) {
    if (shown.includes(name)) {
      const list = shown.filter((n) => n !== name)
      if (!list.length) {
        notify('Keep one variable visible. Select another row to switch.')
        return
      }
      switchTo(active?.name === name ? list[0] : active!.name, list, true)
    } else switchTo(active?.name ?? name, [...shown, name], true)
  }
  function changeLine(i: number, s: string) {
    const next = lines.slice()
    next[i] = s
    const name = next[i].match(/^\s*(\w+)\s*[~∼=]/)?.[1]
    const old = lines[i].match(/^\s*(\w+)\s*[~∼=]/)?.[1]
    if (next.join('\n').length > 32768) {
      notify('Keep the model under 32,768 characters.')
      return
    }
    const select =
      name && old !== name && (!old || value.target === old) && !/^\s*\w+\s*=\s*[-+.\d]+$/.test(s)
    patch({ source: next.join('\n'), ...(select ? { target: name, shown: [name], region: undefined } : {}) })
  }
  function add(text = '', at = lines.length) {
    const next = source.trim() ? lines.slice() : []
    const i = Math.min(at, next.length)
    next.splice(i, 0, text)
    const sourceNext = next.join('\n')
    if (sourceNext.length > 32768) {
      notify('Keep the model under 32,768 characters.')
      return
    }
    const name = text
      .split('\n')
      .at(-1)
      ?.match(/^\s*(\w+)\s*[~∼=]/)?.[1]
    const variable = name && !/^\s*\w+\s*=\s*[-+.\d]+$/.test(text)
    patch(
      { source: sourceNext, ...(variable ? { target: name, shown: [name!], region: undefined } : {}) },
      true,
    )
    if (variable) {
      set({ ...options, view: null })
      reset(name!)
    }
    close()
    raw(false)
    edit(text ? -1 : i)
  }
  function remove(i: number) {
    const row = result.rows.find((t) => t.line === i + 1)
    const ns = lines.filter((_, k) => k !== i)
    edit(-1)
    patch(
      {
        ranges: row ? withRange(value.ranges, row.name) : value.ranges,
        source: ns.join('\n'),
        ...(row?.name === value.target
          ? { target: shown.find((t) => t !== row?.name) ?? '', region: undefined }
          : {}),
        shown: shown.filter((t) => t !== row?.name),
      },
      true,
    )
  }
  function replace(example: (typeof examples)[number]) {
    patch(
      {
        region: 'region' in example ? example.region : undefined,
        plot: 'density',
        source: example.source,
        ranges: undefined,
        target: example.target,
        shown: example.shown ?? [example.target],
      },
      true,
    )
    close()
    edit(-1)
    raw(false)
    set({})
  }
  const mixed = curves.filter((c) => c.visible).some((c) => c.f.discrete !== active?.discrete)
  return (
    <div
      className={'dist-shell variables' + (full ? ' expanded' : '')}
      style={{ '--series': color } as CSSProperties}
    >
      {!full && (
        <aside className="distribution-panel variable-panel">
          <div className="hline dist-heading">
            <h2>Random variables</h2>
            <div className="hline">
              <button className="btn" aria-label="Examples" onClick={() => open('examples')}>
                <BookOpen size={15} />
                Examples
              </button>
              <button className="btn fill" aria-label="Add definition" onClick={() => open('add')}>
                <Plus size={16} />
                Add
                <ChevronDown size={13} />
              </button>
            </div>
          </div>
          <div className="dist-scroll">
            {code ? (
              <div className="code-view">
                <ModelEditor
                  spellCheck={false}
                  aria-label="Model editor"
                  onSuggest={showing}
                  value={source}
                  autoFocus
                  onValue={(source) => {
                    patch({ source, target: '', shown: [], region: undefined })
                    set({ ...options, view: null })
                  }}
                  maxLength={32768}
                  rows={Math.min(17, Math.max(6, lines.length + 1))}
                  placeholder="X ~ Density(x^2, 0, 1)"
                />
                <div className="editor-tip">
                  Type a name followed by <code>.</code> for methods. Press <kbd>Ctrl Space</kbd> for
                  suggestions.
                </div>
                {!busy &&
                  result.scalars.map((q) => (
                    <div key={q.line} className="code-scalar">
                      <code>{lines[q.line - 1]}</code>
                      <strong>
                        {' '}
                        {q.method === 'analytic' ? '=' : '≈'} {Number(q.value.toPrecision(9))}
                      </strong>
                    </div>
                  ))}
                <div className="pick-vars">
                  {curves.map((c) => (
                    <button
                      key={c.id}
                      onClick={() => switchTo(c.id)}
                      className="btn"
                      aria-pressed={c.id === active?.name}
                      style={{ color: c.color }}
                    >
                      {c.id}
                    </button>
                  ))}
                </div>
              </div>
            ) : (
              lines.map((l, i) => {
                const curve = curves.find((c) => c.trace?.line === i + 1)
                return (
                  <DefinitionRow
                    key={i}
                    index={i}
                    onSuggest={showing}
                    line={l}
                    ranges={value.ranges}
                    adjust={(name, limits, definition) => {
                      const next = lines.slice()
                      next[i] = definition
                      patch({ source: next.join('\n'), ranges: withRange(value.ranges, name, limits) }, true)
                    }}
                    source={source}
                    active={!!curve && selected === curve}
                    editing={editing === i}
                    edit={edit}
                    curve={error ? undefined : curve}
                    result={error || busy ? { rows: [], scalars: [] } : result}
                    invalid={i === fault || issues.some((issue) => issue.line === i + 1)}
                    select={() => switchTo(curve!.id)}
                    toggle={() => toggle(curve!.id)}
                    change={(s) => changeLine(i, s)}
                    remove={() => remove(i)}
                    insert={() => add('', i + 1)}
                  />
                )
              })
            )}
            {issues.map((issue) => (
              <div role="alert" key={issue.line} className="dist-error">
                Line {issue.line} · {issue.message}
              </div>
            ))}
            {error && (
              <div className="dist-error" role="alert">
                {error} <button onClick={retry}>Retry</button>
              </div>
            )}
            {slow && busy && (
              <div className="slow">
                Calculating… <button onClick={cancel}>Stop</button>
              </div>
            )}
            <div className="formula-actions hline">
              <button className="bounds-link" onClick={() => (code ? raw(false) : add())}>
                {code ? (
                  <>
                    <List size={15} />
                    Show rows
                  </>
                ) : (
                  <>
                    <Plus size={16} />
                    Expression
                  </>
                )}
              </button>
              <div className="hline">
                {!code && (
                  <button
                    onClick={() => {
                      edit(-1)
                      raw(true)
                    }}
                    title="Edit all definitions"
                  >
                    <Code2 size={16} />
                    Edit all
                  </button>
                )}
                <button onClick={() => open('guide')}>
                  <HelpCircle size={15} />
                  Syntax
                </button>
                <button
                  title="Calculation settings"
                  aria-label="Calculation settings"
                  onClick={() => open('settings')}
                >
                  <Settings size={16} />
                </button>
              </div>
            </div>
            {mixed && settings.plot === 'density' && (
              <div className="mixed-note">
                Bars show mass and curves show density.{' '}
                <button onClick={() => update({ plot: 'cdf', view: null })}>Compare CDFs</button>
              </div>
            )}
            {!error && active && (
              <Probability
                active={active}
                curves={curves}
                response={response}
                region={region}
                change={(p) => {
                  patch({ region: { ...region, ...p } })
                  set({ ...options, shade: true })
                }}
                select={(id) => switchTo(id, shown, true)}
                notify={notify}
              />
            )}
          </div>
        </aside>
      )}
      <div className="chart-space" aria-busy={busy}>
        {selected && active && !error ? (
          <>
            <Plot
              action={
                active.parameters && (
                  <button
                    className="float sample coordinates"
                    title="Parameterization"
                    aria-label="Parameterization"
                    disabled={busy}
                    onClick={() => open('parameters')}
                  >
                    <ArrowRightLeft size={16} />
                    <span>Parameters</span>
                  </button>
                )
              }
              selected={selected}
              curves={curves}
              s={settings}
              full={full}
              expand={() => expand(!full)}
              update={update}
            />
            {!full && <Readout active={active} notify={notify} />}
          </>
        ) : (
          <div className="empty-plot">
            <FlaskConical size={31} />
            <h3>
              {error || issues.length
                ? 'Check your definition'
                : busy
                  ? 'Calculating…'
                  : 'Define a random variable'}
            </h3>
            {error || issues.length ? (
              <p>{error || issues[0]?.message}</p>
            ) : (
              !busy && (
                <button className="btn" onClick={() => open('add')}>
                  <Plus size={16} />
                  Add a law
                </button>
              )
            )}
            {full && (
              <button className="btn" onClick={() => expand(false)}>
                Show controls
              </button>
            )}
          </div>
        )}
      </div>
      {dialog === 'parameters' && active?.parameters && (
        <CountSettings
          active={active}
          rows={result.rows}
          source={source}
          close={close}
          apply={(source) => {
            patch({ source }, true)
            close()
          }}
        />
      )}
      {dialog === 'examples' && (
        <Modal title="Examples" close={close} width={565}>
          <p>Choose an example to replace the current definitions. Undo brings them back.</p>
          <div className="example-list">
            {examples.map((x) => (
              <button key={x.name} onClick={() => replace(x)}>
                <b>{x.name}</b>
                <span>{x.note}</span>
              </button>
            ))}
          </div>
        </Modal>
      )}
      {dialog === 'pdf' && <NamedPDF source={source} close={close} add={add} />}
      {dialog === 'add' && (
        <Modal title="Add a definition" close={close} width={630}>
          <div className="template-list">
            <button onClick={() => add()}>
              <FilePlus2 size={16} />
              <b>Blank expression</b>
            </button>
            <button className="add-pdf" onClick={() => open('pdf')}>
              <b>Named PDF</b>
              <code>Define a density and reuse it by name</code>
            </button>
            {templates(source, active?.name).map(([label, text]) => (
              <button key={label} onClick={() => add(text)}>
                <b>{label}</b>
                <code>{text}</code>
              </button>
            ))}
          </div>
        </Modal>
      )}
      {dialog === 'settings' && (
        <Modal title="Calculation settings" close={close}>
          <p>
            Formulas and numerical integration take priority. Other transformations and conditional queries
            use reproducible joint draws.
          </p>
          <div className="calc-fields">
            <label>
              Draws per variable
              <Numeric
                label="Draws per variable"
                integer
                value={value.count}
                step={1000}
                onChange={(n) =>
                  n >= 1 && n <= 50000 ? patch({ count: n }) : notify('Use 1 to 50,000 draws.')
                }
              />
            </label>
            <label>
              Seed
              <Numeric
                label="Seed"
                integer
                value={value.seed}
                onChange={(n) => Number.isSafeInteger(n) && patch({ seed: n })}
              />
            </label>
          </div>
          <div className="actions">
            <button className="btn fill" onClick={close}>
              Done
            </button>
          </div>
        </Modal>
      )}
      {dialog === 'guide' && (
        <Modal title="Writing definitions" close={close} width={610}>
          <div className="var-guide">
            <p>
              Write one definition per line. Use <code>~</code> for a law and <code>=</code> for a parameter
              or a transformation. Select a row to isolate it. Use the eye to overlay a second law. Click the
              pencil to edit any definition.
            </p>
            <h3>Reuse a PDF</h3>
            <p>
              Enter <code>D = PDF(x^2, 0, 1)</code> or define <code>f(x) = x^2</code> first and use{' '}
              <code>D = PDF(f, 0, 1)</code>. The calculator normalizes your weights. Type <code>D.</code> to
              see available methods. For example, <code>D.cdf(0.5)</code> returns 0.125. You can also use{' '}
              <code>D(x)</code> inside another formula.
            </p>
            <p>
              Use <code>X ~ D</code> and <code>Y ~ D</code> for independent draws. Use <code>Y = X</code> to
              share the same draw. A number like <code>shape = 2</code> creates a slider. Click Min or Max to
              change its range.
            </p>
            <h3>Custom distributions</h3>
            <p>
              <code>X ~ Density(exp(-abs(x)), -inf, inf)</code>
              <br />
              <code>Y ~ PMF(k^2, 1, 6)</code>
              <br />
              <code>Z ~ Discrete([-1, 0.5, 2], [1, 2, 1])</code>
            </p>
            <p>
              Weights are normalized automatically. Use finite integer bounds for a PMF. You can also give a
              continuous <code>CDF(x^2, 0, 1)</code> or <code>Quantile(sqrt(p))</code>. Numerical checks can
              miss very narrow features.
            </p>
            <p>
              To reuse a family, write <code>Power(t) = Density(x^t, 0, 1)</code>, then{' '}
              <code>X ~ Power(2)</code> and <code>Y ~ Power(5)</code>. Parameters are local to the family. You
              can also define helper functions such as <code>g(t) = exp(-t^2)</code> before using them in a
              weight formula.
            </p>
            <h3>Mean and variance</h3>
            <p>
              Define <code>m = 4</code> and <code>v = 10</code> first. Then enter{' '}
              <code>X ~ GammaDiffPoissonMV(m, v)</code> or <code>Y ~ CMPmv(m, v)</code>. Both solve for native
              parameters. Use <code>GammaDiffPoisson(lambda, theta)</code> or <code>CMP(lambda, nu)</code> to
              set them directly.
            </p>
            <p>
              For a count with mean m, the minimum variance is <Tex s="r(1-r)" />, where r is its fractional
              part. CMP reaches its maximum variance <Tex s="m(1+m)" /> at ν = 0.
            </p>
            <p>
              For unimodal counts above the CMP limit, try <code>X ~ HCountMV(5.4, 50)</code>. Use{' '}
              <code>HCount(a, t)</code> with a &gt; 0 and a·t &lt; 1 to set the parameters directly. Negative
              t gives underdispersion, zero gives Poisson and positive t gives overdispersion. You can also
              name the law with <code>D = HCountMV(m, v)</code> and query <code>D.pmf(0)</code>.
            </p>
            <p>
              The suffix <code>MV</code> also works with Normal, Gamma, Beta, LogNormal, Uniform, Laplace,
              Logistic and Gumbel. For example, <code>X ~ GammaMV(4, 10)</code> has mean 4 and variance 10.
            </p>
            <p>
              To fit your own two-parameter formula, use{' '}
              <code>FitDensity(weight, low, high, m, v, a0, b0)</code> or{' '}
              <code>FitPMF(weight, low, high, m, v, a0, b0)</code>. Write the weight in x or k with unknowns a
              and b. The final two arguments are starting guesses for a local numerical solve on finite
              support. Try both under Examples.
            </p>
            <p>
              <code>Z = moments(X, m, v)</code> shifts and scales X, preserving its shape and dependence. This
              can move discrete values off the integers.
            </p>
            <h3>Expressions and queries</h3>
            <p>
              <code>Y = X^2</code> uses the same draw of X each time. New laws have independent randomness.
              For conditional draws try <code>Y ~ Normal(X, 1)</code>. Use <code>if(X &gt; 0, X, 0)</code> for
              branches.
            </p>
            <p>
              <code>P(2 &lt;= X &lt;= 6)</code> · <code>E(X)</code> · <code>Var(X)</code> ·{' '}
              <code>Q(X, 0.95)</code> · <code>pmf(X, 2)</code> · <code>corr(X, Y)</code> ·{' '}
              <code>P(Y &gt; 0 | X &gt; 0)</code>
            </p>
          </div>
        </Modal>
      )}
    </div>
  )
}

function NamedPDF({
  source,
  close,
  add,
}: {
  source: string
  close: () => void
  add: (text: string) => void
}) {
  const { unique, name: draw } = nextNames(source)
  const [name, rename] = useState(unique('D'))
  const [body, edit] = useState('x^2')
  const [lo, lower] = useState('0'),
    [hi, upper] = useState('1')
  const valid =
    /^[A-Za-z_]\w{0,39}$/.test(name) && unique(name) === name && name !== 'x' && name !== '__proto__'
  const formula = name + ' = PDF(' + body.trim() + ', ' + lo.trim() + ', ' + hi.trim() + ')'
  const badBounds = !lo.trim() || !hi.trim() || Number(lo) >= Number(hi)
  const error = !valid
    ? 'Choose an unused name starting with a letter, other than x.'
    : badBounds
      ? 'Enter a lower bound smaller than the upper bound.'
      : !body.trim()
        ? 'Enter a nonnegative weight in x.'
        : ''
  return (
    <Modal title="Define a PDF" close={close} width={510}>
      <div className="named-pdf">
        <label>
          Name
          <input
            className="field"
            value={name}
            onChange={(e) => rename(e.target.value.trim())}
            onFocus={(e) => e.target.select()}
          />
        </label>
        <label>
          Weight in x
          <ModelEditor
            aria-label="Weight in x"
            spellCheck={false}
            rows={2}
            className="field"
            value={body}
            before={source + '\n'}
            onValue={(t) => edit(t.replace(/[\r\n]/g, ' '))}
            onFocus={(e) => e.target.select()}
          />
        </label>
        <p>Enter a nonnegative formula. Statisticaz normalizes it over the interval below.</p>
        <div className="calc-fields">
          <label>
            Lower bound
            <input className="field" value={lo} onChange={(e) => lower(e.target.value)} />
          </label>
          <label>
            Upper bound
            <input className="field" value={hi} onChange={(e) => upper(e.target.value)} />
          </label>
        </div>
        {error ? (
          <p role="alert">{error}</p>
        ) : (
          <div className="pdf-preview">
            <code>{formula}</code>
            <p>
              Use{' '}
              <code>
                {draw === name ? unique('T') : draw} ~ {name}
              </code>{' '}
              to draw from it, or type <code>{name}.</code> to see its methods.
            </p>
          </div>
        )}
        <div className="actions">
          <button className="btn" onClick={close}>
            Cancel
          </button>
          <button className="btn fill" disabled={!!error} onClick={() => add(formula)}>
            Define PDF
          </button>
        </div>
      </div>
    </Modal>
  )
}
