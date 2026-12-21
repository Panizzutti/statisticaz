import { useMemo, useState, useRef, useEffect, type ReactNode } from 'react'
import {
  ArrowUpRight,
  Download,
  ChartNoAxesColumn,
  ChartScatter,
  ChartSpline,
  FlaskConical,
  Info,
  Play,
  Repeat2,
  Table2,
} from 'lucide-react'
import {
  bootstrap,
  bootstrapStats,
  fit,
  fits,
  format,
  infer,
  models,
  quantile,
  regress,
  summary,
  tests,
  type Inference,
  type Point,
} from './analysis'
import { BoxPlot, Empirical, Histogram, QQPlot, Scatter, Significance, PosteriorPlot } from './Charts'
import { Grid } from './Grid'
import { bayesDefaults, bayesEvidence, conjugateModels, updatePosterior, type BayesFields } from './bayes'
import { saveBlob } from '../ui'
import { csv, nameAt, numeric, type GroupFields, type DataState } from './table'
import BootstrapWorker from './bootstrap.worker?worker&inline'
import './data.css'

export { initialData, fromSamples, type DataState } from './table'

type Props = {
  value: DataState
  onChange: (v: DataState) => void
  onFit: (familyId: string, params: number[]) => void
}
type Control = { v: DataState; set: (diff: Partial<DataState>) => void }
const modes = {
  explore: { label: 'Explore', Icon: ChartNoAxesColumn },
  regression: { label: 'Regression', Icon: ChartScatter },
  inference: { label: 'Inference', Icon: FlaskConical },
  bootstrap: { label: 'Bootstrap', Icon: Repeat2 },
  bayes: { label: 'Bayes', Icon: ChartSpline },
}

function Select<T extends string>({
  label,
  value,
  options,
  change,
}: {
  label: string
  value: T
  options: Record<T, string>
  change: (value: T) => void
}) {
  return (
    <label>
      {label}
      <select
        aria-label={label}
        className="field"
        value={value}
        onChange={(e) => change(e.target.value as T)}
      >
        {(Object.keys(options) as T[]).map((k) => (
          <option key={k} value={k}>
            {options[k]}
          </option>
        ))}
      </select>
    </label>
  )
}

function Confidence({ v, set }: Control) {
  return (
    <Select
      label={v.mode === 'bayes' ? 'Credible level' : 'Confidence'}
      value={String(v.confidence)}
      options={{ '0.8': '80%', '0.9': '90%', '0.95': '95%', '0.98': '98%', '0.99': '99%', '0.999': '99.9%' }}
      change={(a) => set({ confidence: +a })}
    />
  )
}
function Column({ v, set, axis, label, both }: { axis: 'x' | 'y'; label: string; both?: boolean } & Control) {
  return (
    <label>
      {label}
      <select
        aria-label={label}
        className="field"
        value={v[axis]}
        onChange={(e) => {
          const col = +e.target.value,
            other = axis === 'x' ? 'y' : 'x'
          set({ [axis]: col, [other]: both && v[other] === col ? v[axis] : v[other] })
        }}
      >
        {v.columns.map((name, i) => (
          <option key={i} value={i}>
            {name || nameAt(i)}
          </option>
        ))}
      </select>
    </label>
  )
}
function intervalText(lo: number, hi: number) {
  let digits = 5
  while (lo !== hi && digits < 15 && Number(lo.toPrecision(digits)) === Number(hi.toPrecision(digits)))
    digits++
  const end = (v: number) => (digits === 5 ? format(v) : String(+v.toPrecision(digits)).replace(/^-/, '−'))
  return '[' + end(lo) + ', ' + end(hi) + ']'
}
const probabilityText = (p: number) => (p === 0 ? '< 1e−300' : format(p))
type Metric = [string, number | string]
function Metrics({ items, secondary = false }: { items: Metric[]; secondary?: boolean }) {
  return (
    <dl className={'dt-metrics' + (secondary ? ' dt-secondary' : '')}>
      {items.map(([name, value]) => (
        <div key={name}>
          <dt>{name}</dt>
          <dd title={String(value)}>{typeof value === 'number' ? format(value) : value}</dd>
        </div>
      ))}
    </dl>
  )
}
function Empty({ children }: { children: ReactNode }) {
  return (
    <div className="dt-empty" role="status">
      <Table2 size={26} />
      <p>{children}</p>
    </div>
  )
}
function Note({ children }: { children: ReactNode }) {
  return (
    <p className="dt-note">
      <Info size={15} />
      <span>{children}</span>
    </p>
  )
}
function Legend({ blue, orange, band }: { blue: string; orange?: string; band?: string }) {
  return (
    <div className="dt-legend">
      <span>
        <i />
        {blue}
      </span>
      {orange && (
        <span>
          <i className="dt-orange" />
          {orange}
        </span>
      )}
      {band && (
        <span>
          <i className="dt-band" />
          {band}
        </span>
      )}
    </div>
  )
}
function attempt<T>(calculate: () => T) {
  try {
    return { data: calculate() }
  } catch (error) {
    return { error: (error as Error).message }
  }
}

function Explore({
  v,
  set,
  x,
  label,
  onFit,
}: Control & { x: number[]; label: string; onFit: Props['onFit'] }) {
  const res = useMemo(() => attempt(() => summary(x)), [x])
  const s = res.data
  const fitted = useMemo(() => attempt(() => (s && v.fit !== 'none' ? fit(s, v.fit) : null)), [s, v.fit])
  const model = fitted.data
  const chart = v.chart === 'hist' && v.fit === 'poisson' ? 'ecdf' : v.chart
  const charts = {
    ...(v.fit !== 'poisson' ? { hist: 'Histogram' } : {}),
    ecdf: 'Empirical CDF',
    box: 'Box plot',
    ...(v.fit !== 'none' ? { qq: 'Q–Q plot' } : {}),
  }
  return (
    <>
      <div className="dt-controls">
        <Column axis="x" label="Column" v={v} set={set} />
        <Select
          label="Plot"
          value={chart}
          options={charts as Record<DataState['chart'], string>}
          change={(chart) => set({ chart })}
        />
        {chart === 'hist' && (
          <Select
            label="Bins"
            value={String(v.bins)}
            options={{
              '0': 'Auto',
              '5': '5',
              '8': '8',
              '10': '10',
              '12': '12',
              '15': '15',
              '20': '20',
              '30': '30',
              '40': '40',
              '60': '60',
            }}
            change={(b) => set({ bins: +b })}
          />
        )}
        <Select
          label="Fit distribution"
          value={v.fit}
          options={{ none: 'None', ...fits }}
          change={(id) =>
            set({
              fit: id,
              chart:
                id === 'none' && chart === 'qq' ? 'hist' : id !== 'none' && chart === 'box' ? 'ecdf' : chart,
            })
          }
        />
      </div>
      {!s ? (
        <Empty>{res.error}</Empty>
      ) : (
        <>
          <Metrics
            items={[
              ['Count', s.n],
              ['Mean', s.average],
              ['Median', s.median],
              ['Std. deviation', s.sd],
              ['Variance', s.variance],
            ]}
          />
          {fitted.error && <Note>{fitted.error} Showing the data only.</Note>}
          {model && (
            <div className="dt-fit">
              <b>{fits[model.family]} fit</b>
              {model.params.map((p, i) => (
                <span key={i}>
                  {model.names[i]} = {format(p)}
                </span>
              ))}
              <span>Max CDF gap = {format(model.gap, 4)}</span>
              <button className="btn tint" onClick={() => onFit(model.family, model.params)}>
                Explore fit
                <ArrowUpRight size={15} />
              </button>
            </div>
          )}
          {chart === 'box' ? (
            <Legend blue="Middle 50%" orange="Outliers" />
          ) : (
            <Legend
              blue={chart === 'qq' ? 'Sample quantiles' : 'Observed'}
              orange={model ? (chart === 'qq' ? 'Equality' : fits[model.family] + ' fit') : undefined}
            />
          )}
          {chart === 'box' ? (
            <BoxPlot s={s} label={label} />
          ) : chart === 'ecdf' ? (
            <Empirical s={s} label={label} fit={model ?? undefined} />
          ) : chart === 'qq' && model ? (
            <QQPlot s={s} fit={model} />
          ) : (
            <Histogram s={s} requested={v.bins} label={label} fit={model ?? undefined} />
          )}
          <Metrics
            secondary
            items={[
              ['Minimum', s.min],
              ['Q₁', s.q1],
              ['Q₃', s.q3],
              ['Maximum', s.max],
              ['IQR', s.iqr],
              ['Skewness', s.skew],
            ]}
          />
          <Note>
            {chart === 'box' ? 'Whiskers end at the last observations within 1.5 IQR of each quartile. ' : ''}
            {model
              ? 'Maximum likelihood estimates. The CDF gap compares the fitted and empirical distributions. '
              : ''}
            {chart === 'qq' ? 'Points near the diagonal indicate similar quantiles. ' : ''}
            {s.n > 1 ? 'Sample variance uses n − 1. Quartiles use linear interpolation. ' : ''}
            {v.rows.length > s.n ? v.rows.length - s.n + ' missing or invalid values excluded. ' : ''}
            {(chart === 'box' && s.n > 1500) ||
            (chart === 'ecdf' && s.n > 3000) ||
            (chart === 'qq' && s.n > 320)
              ? 'The plot shows a subset of observations. All valid values enter the estimates.'
              : ''}
          </Note>
        </>
      )}
    </>
  )
}

function Prediction({ r, v, set, points }: Control & { r: ReturnType<typeof regress>; points: Point[] }) {
  const x = numeric(v.predictAt ?? '')
  const valid = x !== null && Number.isFinite(x) && (!r.logX || x > 0)
  const p = valid ? r.predict(x) : null
  const extrapolating = p && (!points.some((a) => a.x <= x!) || !points.some((a) => a.x >= x!))
  return (
    <div className="dt-prediction">
      <label>
        Predict at x
        <input
          className="field"
          placeholder="Value"
          aria-label="Predict at x"
          inputMode="decimal"
          value={v.predictAt ?? ''}
          onChange={(e) => set({ predictAt: e.target.value })}
        />
      </label>
      {p ? (
        <>
          <span>
            ŷ <b>{format(p.y)}</b>
          </span>
          <span>
            {v.confidence * 100}% prediction interval <b>{intervalText(p.lower, p.upper)}</b>
          </span>
          {extrapolating && <span className="danger">Outside observed range</span>}
        </>
      ) : v.predictAt ? (
        <span>Enter a valid {r.logX ? 'positive ' : ''}number.</span>
      ) : null}
      <button
        className="btn"
        onClick={() => {
          const rows = points.map((point, i) => {
            const pred = r.predict(point.x)
            return [point.row + 1, point.x, point.y, pred.y, r.residuals[i].y, pred.lower, pred.upper].map(
              String,
            )
          })
          const headers = [
            'row',
            v.columns[v.x],
            v.columns[v.y],
            'fitted',
            'residual',
            'lower_' + v.confidence,
            'upper_' + v.confidence,
          ]
          saveBlob(
            new Blob([csv(rows, headers)], { type: 'text/csv;charset=utf-8' }),
            'statisticaz-regression.csv',
          )
        }}
      >
        <Download size={14} />
        Fitted values
      </button>
    </div>
  )
}

function Regression({
  v,
  set,
  points,
  xLabel,
  yLabel,
  row,
  onRow,
}: Control & {
  points: Point[]
  xLabel: string
  yLabel: string
  row?: number
  onRow: (row: number) => void
}) {
  const result = useMemo(
    () => attempt(() => regress(points, v.model, v.confidence)),
    [points, v.model, v.confidence],
  )
  const r = result.data
  return (
    <>
      <div className="dt-controls">
        <Column axis="x" label="Predictor · x" v={v} set={set} both />
        <Column axis="y" label="Response · y" v={v} set={set} both />
        <Select label="Model" value={v.model} options={models} change={(model) => set({ model })} />
        <Confidence v={v} set={set} />
      </div>
      {v.columns.length < 2 || v.x === v.y ? (
        <Empty>Choose two distinct columns. Add a column with the plus button in the header.</Empty>
      ) : !r ? (
        <Empty>{result.error}</Empty>
      ) : (
        <>
          <div className="dt-heading">
            <h3>ŷ = {r.equation}</h3>
            <div className="dt-toggle">
              <button aria-pressed={!v.residuals} onClick={() => set({ residuals: false })}>
                Fit
              </button>
              <button aria-pressed={v.residuals} onClick={() => set({ residuals: true })}>
                Residuals
              </button>
            </div>
          </div>
          <Legend
            blue={v.residuals ? 'Observed − fitted' : 'Observations'}
            orange={v.residuals ? 'Zero residual' : undefined}
            band={v.residuals ? undefined : v.confidence * 100 + '% confidence band'}
          />
          <Scatter
            points={points}
            fit={r}
            xLabel={xLabel}
            yLabel={yLabel}
            residuals={v.residuals}
            row={row}
            onRow={onRow}
          />
          <Metrics
            items={[
              ['Pairs', r.n],
              [r.logY ? 'R² · log y' : 'R²', r.r2],
              ['RMSE', r.rmse],
              ...(r.slope
                ? ([
                    [r.logY || r.logX ? 'r · transformed' : 'Pearson r', r.r],
                    ['Slope p-value', probabilityText(r.slope.p)],
                  ] as Metric[])
                : [['Residual SD', r.residualSD] as Metric]),
            ]}
          />
          {r.slope && (
            <div className="dt-detail">
              <span>
                Slope <b>{format(r.B)}</b>
              </span>
              <span>
                SE <b>{format(r.slope.se)}</b>
              </span>
              <span>
                {v.confidence * 100}% CI <b>{intervalText(r.slope.lo, r.slope.hi)}</b>
              </span>
            </div>
          )}
          <Prediction r={r} v={v} set={set} points={points} />
          <Note>
            {r.logY
              ? 'Least squares on log y. The curve and pointwise band are back-transformed without a mean correction. '
              : r.logX
                ? 'Least squares on log x. '
                : 'Ordinary least squares. '}
            {r.slope ? 'Two-sided slope test against zero. ' : ''}Intervals assume independent normal errors
            with constant variance.
            {v.rows.length > r.n ? ' ' + (v.rows.length - r.n) + ' incomplete rows excluded.' : ''}
            {r.n > 2500 ? ' Showing 2,500 observations. All pairs enter the fit.' : ''}
          </Note>
        </>
      )}
    </>
  )
}

function InferencePlot({ result: r, confidence }: { result: Inference; confidence: number }) {
  const alpha = +(1 - confidence).toPrecision(8)
  const pText = probabilityText(r.p)
  return (
    <>
      <Metrics
        items={[
          ['p-value', pText],
          [r.symbol + ' statistic', r.statistic],
          ...(r.df !== undefined ? [['df', r.df] as Metric] : []),
          ...(r.estimate !== undefined ? [['Estimate', r.estimate] as Metric] : []),
          ...(r.se !== undefined ? [['SE under H₀', r.se] as Metric] : []),
        ]}
      />
      <div className="dt-detail">
        <span>
          <b>{r.p <= alpha ? 'Reject H₀' : 'Do not reject H₀'}</b> at α = {format(alpha)}
        </span>
        {r.interval && (
          <span>
            {confidence * 100}% two-sided CI <b>{intervalText(r.interval[0], r.interval[1])}</b>
          </span>
        )}
      </div>
      <Legend blue="Null distribution" orange="p-value region" />
      <Significance result={r} />
      <Note>
        {r.note} {r.symbol === 'χ²' && r.df === 1 ? 'The vertical scale clips the peak at zero. ' : ''}
        {r.symbol === 'χ²' ? '' : 'Arrows mark statistics beyond the displayed range.'}
      </Note>
    </>
  )
}

function makeFields(data: number[]): GroupFields {
  if (!data.length) return { n: '', average: '', sd: '', successes: '' }
  const s = attempt(() => summary(data)).data
  return {
    n: String(data.length),
    average: s ? String(s.average) : '',
    sd: s && Number.isFinite(s.sd) ? String(s.sd) : '',
    successes: data.every((v) => v === 0 || v === 1) ? String(data.filter((v) => v === 1).length) : '',
  }
}

function InferenceView({ v, set, x, y, points }: Control & { x: number[]; y: number[]; points: Point[] }) {
  const { test } = v
  const chi = test === 'goodness' || test === 'independence'
  const proportion = test === 'proportion' || test === 'twoProportions'
  const isZ = test === 'oneZ' || test === 'twoZ'
  const two = test !== 'one' && test !== 'oneZ' && test !== 'proportion'
  const summaryOK = !chi && test !== 'paired'
  const fields = summaryOK ? v.totals : undefined
  const fixZero = test === 'twoProportions' || chi
  const p0 = fixZero ? 0 : (numeric(v.nullValue) ?? NaN)
  const read = (s: string) => numeric(s) ?? NaN
  const result = useMemo(
    () =>
      attempt(() =>
        infer(
          test,
          x,
          y,
          points,
          p0,
          v.tail,
          v.confidence,
          fields?.map((g) => ({
            n: read(g.n),
            average: read(g.average),
            sd: read(g.sd),
            successes: read(g.successes),
          })),
          isZ ? [read(v.sigma?.[0] ?? ''), read(v.sigma?.[1] ?? '')] : undefined,
        ),
      ),
    [test, x, y, points, p0, v.tail, v.confidence, fields, isZ, v.sigma],
  )
  const symbol = two ? (test === 'twoProportions' ? 'p₁ − p₂' : 'μ₁ − μ₂') : test === 'proportion' ? 'p' : 'μ'
  const options = { both: '≠', left: '<', right: '>' }
  const nullText = Number.isFinite(p0) ? format(p0) : '?'
  function group(i: number) {
    const suffix = two ? ' ' + (i + 1) : ''
    function entry(key: keyof GroupFields, label: string) {
      if (!fields) return null
      return (
        <label>
          {label}
          {suffix}
          <input
            className="field"
            type="text"
            inputMode="decimal"
            value={fields[i][key]}
            onChange={(e) =>
              set({ totals: fields!.map((g, j) => (j === i ? { ...g, [key]: e.target.value } : g)) })
            }
            onFocus={(e) => e.target.select()}
          />
        </label>
      )
    }
    return (
      <div className="dt-controls" key={i}>
        {entry('n', 'Sample size')}
        {proportion ? entry('successes', 'Successes') : entry('average', 'Mean')}
        {isZ ? (
          <label>
            Known σ{suffix}
            <input
              className="field"
              type="text"
              inputMode="decimal"
              placeholder="Population SD"
              value={v.sigma?.[i] ?? ''}
              onChange={(e) =>
                set({ sigma: [0, 1].map((j) => (i === j ? e.target.value : (v.sigma?.[j] ?? ''))) })
              }
              onFocus={(e) => e.target.select()}
            />
          </label>
        ) : (
          !proportion && entry('sd', 'Sample SD')
        )}
      </div>
    )
  }
  return (
    <>
      <div className="dt-controls">
        <Select
          label="Test"
          options={tests}
          value={test}
          change={(id) =>
            set({
              test: id,
              nullValue: id === 'proportion' ? '0.5' : '0',
              totals: ['paired', 'independence', 'goodness'].includes(id) ? undefined : fields,
            })
          }
        />
        {!fields && (
          <Column
            axis="x"
            label={test === 'goodness' ? 'Observed counts' : two ? 'Sample 1' : 'Sample'}
            v={v}
            set={set}
            both={two}
          />
        )}
        {two && !fields && (
          <Column
            axis="y"
            label={test === 'goodness' ? 'Expected weights' : 'Sample 2'}
            v={v}
            set={set}
            both
          />
        )}
        <Confidence v={v} set={set} />
      </div>
      {!chi && (
        <div className="dt-null">
          <label>
            H₀ &nbsp; {symbol} ={' '}
            {fixZero ? (
              '0'
            ) : (
              <input
                aria-label="Null value"
                className="field"
                type="text"
                inputMode="decimal"
                value={v.nullValue}
                onChange={(e) => set({ nullValue: e.target.value })}
                onFocus={(e) => e.target.select()}
              />
            )}
          </label>
          <span>Hₐ &nbsp; {symbol}</span>
          <div className="dt-toggle">
            {(['left', 'both', 'right'] as const).map((t) => (
              <button
                key={t}
                aria-label={t === 'both' ? 'Two-sided' : t + ' tail'}
                aria-pressed={v.tail === t}
                onClick={() => set({ tail: t })}
              >
                {options[t]}
              </button>
            ))}
          </div>
          {nullText}
          {summaryOK && (
            <div className="dt-toggle dt-source-switch">
              <button aria-pressed={!fields} onClick={() => set({ totals: undefined })}>
                Table
              </button>
              <button
                aria-pressed={!!fields}
                onClick={() => {
                  if (!fields) set({ totals: [makeFields(x), makeFields(v.x === v.y ? [] : y)] })
                }}
              >
                Summary
              </button>
            </div>
          )}
        </div>
      )}
      {(fields || isZ) && (
        <div className="dt-group-fields">
          {group(0)}
          {two && group(1)}
        </div>
      )}
      {!fields && two && v.x === v.y ? (
        <Empty>Choose distinct samples in two columns.</Empty>
      ) : result.data ? (
        <>
          <InferencePlot result={result.data} confidence={v.confidence} />
          <div className="dt-source">
            {fields ? (
              'Using summary inputs. Changes to the table do not affect this test.'
            ) : (
              <>
                {chi
                  ? v.columns[v.x] + ' · ' + points.length + ' complete categories'
                  : test === 'paired'
                    ? points.length + ' matched pairs'
                    : two
                      ? 'n₁ = ' + x.length + ' · n₂ = ' + y.length
                      : 'n = ' + x.length}{' '}
                · Blank and invalid cells excluded
              </>
            )}
          </div>
        </>
      ) : (
        <Empty>{result.error}</Empty>
      )}
    </>
  )
}

function Bayes({ v, set, x, onFit }: Control & { x: number[]; onFit: Props['onFit'] }) {
  const fields = v.bayes ?? bayesDefaults('binomial')
  const { model, source } = fields
  const isNormal = model === 'normal'
  const isBeta = model === 'binomial'
  const labels = isBeta
    ? ['Prior α', 'Prior β', 'Trials', 'Successes']
    : isNormal
      ? ['Prior mean', 'Prior SD', 'Sample size', 'Sample mean']
      : ['Prior shape', 'Prior rate', 'Intervals', 'Total count']
  function change(diff: Partial<BayesFields>) {
    set({ bayes: { ...fields, ...diff } })
  }
  function entry(name: 'first' | 'second' | 'sigma' | 'n' | 'value', label: string) {
    return (
      <label>
        {label}
        <input
          className="field"
          inputMode="decimal"
          value={fields[name]}
          onChange={(e) => change({ [name]: e.target.value })}
          onFocus={(e) => e.target.select()}
        />
      </label>
    )
  }
  function switchSource(next: 'table' | 'summary') {
    if (next === 'summary') {
      const fromTable = attempt(() => bayesEvidence(model, x)).data
      if (fromTable) {
        change({ source: next, n: String(fromTable.n), value: String(fromTable.value) })
        return
      }
    }
    change({ source: next })
  }
  const calculation = useMemo(
    () => attempt(() => updatePosterior(fields, x, v.confidence)),
    [fields, x, v.confidence],
  )
  const r = calculation.data
  const target = numeric(fields.threshold ?? '')
  const thresholdValid = target !== null && Number.isFinite(target)
  const evidence = r
    ? isBeta
      ? r.value + ' successes in ' + r.n + ' trials'
      : isNormal
        ? 'n = ' + r.n + ' · sample mean ' + format(r.value)
        : r.value + ' events in ' + r.n + ' intervals'
    : ''
  return (
    <>
      <div className="dt-controls dt-bayes-source">
        <Select
          label="Model"
          options={conjugateModels}
          value={model}
          change={(id) => set({ bayes: { ...bayesDefaults(id), source } })}
        />
        <Select
          label="Observations"
          options={{ summary: 'Summary', table: 'Table' }}
          value={source}
          change={switchSource}
        />
        <Confidence v={v} set={set} />
      </div>
      <div className="dt-controls dt-priors">
        {entry('first', labels[0])}
        {entry('second', labels[1])}
        {isNormal && entry('sigma', 'Known σ')}
        {source === 'table' ? (
          <Column label="Column" axis="x" v={v} set={set} />
        ) : (
          <>
            {entry('n', labels[2])}
            {entry('value', labels[3])}
          </>
        )}
      </div>
      {!r ? (
        <Empty>{calculation.error}</Empty>
      ) : (
        <>
          <div className="dt-fit dt-posterior">
            <b>{r.posteriorLabel}</b>
            <span>
              {v.confidence * 100}% credible interval <strong>{intervalText(r.low, r.high)}</strong>
            </span>
            <button className="btn tint" onClick={() => onFit(r.family, r.after)}>
              Explore posterior
              <ArrowUpRight size={15} />
            </button>
          </div>
          <Legend blue="Posterior" orange="Prior" band="Equal-tailed interval" />
          <PosteriorPlot result={r} />
          <Metrics
            items={[
              ['Prior mean', r.prior.mean],
              ['Posterior mean', r.posterior.mean],
              ['Posterior SD', Math.sqrt(r.posterior.variance)],
              ['Predictive SD', r.predictiveSD],
            ]}
          />
          <div className="dt-threshold">
            <label>
              P({r.symbol} &gt;{' '}
              <input
                className="field"
                aria-label="Posterior threshold"
                value={fields.threshold ?? ''}
                inputMode="decimal"
                aria-invalid={!thresholdValid}
                onChange={(e) => change({ threshold: e.target.value })}
                onFocus={(e) => e.target.select()}
              />
              )
            </label>
            <span>
              ≈ <b>{thresholdValid ? format(r.posterior.sf(target), 7) : '—'}</b>
            </span>
            <small>
              {source === 'summary' ? 'Summary' : 'Table'} · {evidence}
              {source === 'table' && x.length < v.rows.length
                ? ' · ' + (v.rows.length - x.length) + ' excluded'
                : ''}
            </small>
          </div>
          <Note>
            {r.description} Predictive SD measures uncertainty in one new observation.{' '}
            {r.singular ? 'Unbounded density peaks are clipped at the top of the plot.' : ''}
          </Note>
        </>
      )}
    </>
  )
}

function Bootstrap({ v, set, x }: Control & { x: number[] }) {
  const [run, setRun] = useState<ReturnType<typeof bootstrap>>()
  const [error, setError] = useState('')
  const [progress, setProgress] = useState<number | null>(null)
  const worker = useRef<Worker | null>(null)
  const busy = progress !== null
  useEffect(() => {
    setRun(undefined)
    setProgress(null)
    setError('')
    return () => {
      worker.current?.terminate()
      worker.current = null
    }
  }, [x, v.draws, v.seed, v.statistic])
  const p = (1 - v.confidence) / 2
  const sorted = run?.state.sorted
  const interval: [number, number] = sorted ? [quantile(sorted, p), quantile(sorted, 1 - p)] : [0, 0]
  function stop() {
    worker.current?.terminate()
    worker.current = null
    setProgress(null)
  }
  function simulate() {
    if (busy) {
      stop()
      return
    }
    setProgress(0)
    setError('')
    setRun(undefined)
    try {
      const task = new BootstrapWorker()
      worker.current = task
      task.onmessage = ({ data }) => {
        if (task !== worker.current) return
        if (data.done !== undefined) {
          setProgress(data.done)
          return
        }
        if (data.error) setError(data.error)
        else setRun(data.result)
        stop()
      }
      task.onerror = () => {
        setError('Could not start resampling. Reload the workspace and try again.')
        stop()
      }
      task.postMessage({ data: x, stat: v.statistic, draws: v.draws, seed: v.seed })
    } catch {
      setError('Resampling requires a browser with worker support.')
      stop()
    }
  }
  return (
    <>
      <div className="dt-controls">
        <Column axis="x" label="Column" v={v} set={set} />
        <Select
          label="Statistic"
          value={v.statistic}
          options={bootstrapStats}
          change={(statistic) => set({ statistic })}
        />
        <Select
          label="Resamples"
          value={String(v.draws)}
          options={{
            '100': '100',
            '250': '250',
            '500': '500',
            '1000': '1,000',
            '2000': '2,000',
            '5000': '5,000',
            '10000': '10,000',
          }}
          change={(n) => set({ draws: +n })}
        />
        <Confidence v={v} set={set} />
      </div>
      <div className="dt-run">
        <label>
          Seed
          <input
            className="field"
            type="number"
            step={1}
            min={0}
            max={4294967295}
            value={v.seed}
            onChange={(e) => set({ seed: Math.min(4294967295, Math.abs(Math.trunc(+e.target.value))) })}
          />
        </label>
        <button className="btn fill" disabled={x.length < 2} onClick={simulate}>
          {busy ? (
            <>Cancel · {Math.floor((100 * progress) / v.draws)}%</>
          ) : (
            <>
              <Play size={14} />
              Run bootstrap
            </>
          )}
        </button>
      </div>
      {run ? (
        <>
          <Metrics
            items={[
              ['Observed', run.observed],
              ['Bootstrap mean', run.state.average],
              ['Std. error', run.state.sd],
              ['Bias', run.state.average - run.observed],
            ]}
          />
          <div className="dt-detail">
            <span>
              {v.confidence * 100}% percentile interval <b>{intervalText(interval[0], interval[1])}</b>
            </span>
          </div>
          <Legend blue="Bootstrap estimates" orange="Interval limits" />
          <Histogram s={run.state} requested={30} label={bootstrapStats[v.statistic]} interval={interval} />
        </>
      ) : (
        <Empty>
          {busy
            ? 'Resampling…'
            : error ||
              (x.length < 2
                ? 'Enter at least two observations to resample.'
                : 'Run the bootstrap to estimate sampling uncertainty from ' +
                  x.length.toLocaleString() +
                  ' observations.')}
        </Empty>
      )}
      <Note>
        Each draw samples {x.length.toLocaleString()} values with replacement. This percentile interval
        assumes independent, identically distributed observations. Reuse the seed to reproduce the draws.
      </Note>
    </>
  )
}

export default function Data({ value: v, onChange, onFit }: Props) {
  const [selected, selectRow] = useState<number>()
  const mapped = useMemo(() => {
    const x: number[] = [],
      y: number[] = [],
      points: Point[] = []
    let invalid = 0
    v.rows.forEach((row, i) => {
      row.forEach((cell) => {
        const a = numeric(cell)
        if (a !== null && !Number.isFinite(a)) invalid++
      })
      const a = numeric(row[v.x]),
        b = numeric(row[v.y])
      if (a !== null && Number.isFinite(a)) {
        x.push(a)
        if (b !== null && Number.isFinite(b)) points.push({ x: a, y: b, row: i })
      }
      if (b !== null && Number.isFinite(b)) y.push(b)
    })
    return { x, y, points, invalid }
  }, [v.rows, v.x, v.y])
  function set(diff: Partial<DataState>) {
    const next = { ...v, ...diff }
    const both =
      next.mode === 'regression' ||
      (next.mode === 'inference' && next.test !== 'one' && next.test !== 'oneZ' && next.test !== 'proportion')
    if (both && next.x === next.y && next.columns.length > 1) next.y = (next.x + 1) % next.columns.length
    onChange(next)
  }
  const xlabel = v.columns[v.x] || nameAt(v.x)
  return (
    <div className="dt-root">
      <Grid
        value={v}
        onChange={onChange}
        selected={selected}
        selectRow={selectRow}
        invalid={mapped.invalid}
      />
      <section className="dt-main" aria-label="Data analysis">
        <div className="dt-tabs" role="group" aria-label="Analysis">
          {(Object.keys(modes) as DataState['mode'][]).map((mode) => {
            const { Icon, label } = modes[mode]
            return (
              <button key={mode} aria-pressed={v.mode === mode} onClick={() => set({ mode })}>
                <Icon size={16} />
                {label}
              </button>
            )
          })}
        </div>
        <div className="dt-body">
          {v.mode === 'explore' && <Explore v={v} set={set} x={mapped.x} label={xlabel} onFit={onFit} />}
          {v.mode === 'regression' && (
            <Regression
              v={v}
              set={set}
              points={mapped.points}
              xLabel={xlabel}
              yLabel={v.columns[v.y] || nameAt(v.y)}
              row={selected}
              onRow={selectRow}
            />
          )}
          {v.mode === 'inference' && (
            <InferenceView v={v} set={set} x={mapped.x} y={mapped.y} points={mapped.points} />
          )}
          {v.mode === 'bootstrap' && <Bootstrap v={v} set={set} x={mapped.x} />}
          {v.mode === 'bayes' && <Bayes v={v} set={set} x={mapped.x} onFit={onFit} />}
        </div>
      </section>
    </div>
  )
}
