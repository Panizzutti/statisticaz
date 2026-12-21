import { useState } from 'react'
import { Calculator, ChevronRight, Copy } from 'lucide-react'
import { display, fmt, Numeric, Modal, copyText, type Notify } from './ui'
import type { RangeQuery, VariableQuery } from './variableModel'
import type { VariableAnalysis } from './variableAnalysis'
import { BellArea } from './Distributions'
import type { PlotCurve } from './probability'

type Props = {
  active: VariableAnalysis
  curves: PlotCurve[]
  region: RangeQuery
  response?: VariableQuery
  change: (r: Partial<RangeQuery>) => void
  select: (id: string) => void
  notify: Notify
}
export function Probability({ active, curves, region, response, change, select, notify }: Props) {
  const [inverse, set] = useState(false)
  const { a, b, p, mode } = region
  const { name, discrete } = active
  const prob = response?.probability
  const step = discrete ? 1 : 0.1
  const inequality = (name: string) =>
    mode === 'left'
      ? name + ' ≤ ' + display(b)
      : mode === 'right'
        ? name + ' ≥ ' + display(a)
        : mode === 'between'
          ? display(a) + ' ≤ ' + name + ' ≤ ' + display(b)
          : name + ' < ' + display(a) + ' or ' + name + ' > ' + display(b)
  return (
    <div className="probability-section">
      <div className="hline">
        <h3>Probability</h3>
        <button className="bounds-link" onClick={() => set(!inverse)}>
          <Calculator size={15} />
          {inverse ? 'Probability' : 'Quantile'}
        </button>
      </div>
      {inverse ? (
        <>
          <div className="interval">
            <span>p =</span>
            <Numeric
              label="Quantile probability"
              value={p}
              step={0.01}
              onChange={(p) => {
                if (p >= 0 && p <= 1) change({ p })
                else notify('Enter a probability from 0 to 1.')
              }}
            />
          </div>
          <div className="result">
            <div className="hline">
              <span>
                Quantile of {name} at {display(p)}
              </span>
            </div>
            <div className="result-num">
              <b>{response ? display(response.quantile, 9) : '…'}</b>
              {response && isFinite(response.quantile) && (
                <button
                  className="bounds-link"
                  onClick={() => {
                    change({ mode: 'left', b: response.quantile })
                    set(false)
                  }}
                >
                  Set upper bound
                  <ChevronRight size={14} />
                </button>
              )}
            </div>
          </div>
        </>
      ) : (
        <>
          <div className="regions">
            {(['left', 'between', 'right', 'outside'] as const).map((m) => (
              <button
                key={m}
                onClick={() => change({ mode: m, a: Math.min(a, b), b: Math.max(a, b) })}
                aria-pressed={mode === m}
              >
                <BellArea mode={m} />
                {m[0].toUpperCase() + m.slice(1)}
              </button>
            ))}
          </div>
          <div className="interval">
            {mode !== 'left' && (
              <Numeric
                label="Lower bound"
                value={a}
                onChange={(x) => change({ a: x, ...(mode !== 'right' && x > b ? { b: x } : {}) })}
                step={step}
              />
            )}
            <span>
              {mode === 'left' ? (
                <>
                  <i>{name}</i> ≤
                </>
              ) : mode === 'right' ? (
                <>
                  ≤ <i>{name}</i>
                </>
              ) : mode === 'between' ? (
                <>
                  ≤ <i>{name}</i> ≤
                </>
              ) : (
                <>
                  &gt; <i>{name}</i> or <i>{name}</i> &gt;
                </>
              )}
            </span>
            {mode !== 'right' && (
              <Numeric
                label="Upper bound"
                value={b}
                onChange={(x) => change({ b: x, ...(mode !== 'left' && x < a ? { a: x } : {}) })}
                step={step}
              />
            )}
          </div>
          <div className="result" aria-live="polite">
            <div className="hline">
              <span>P({inequality(name)})</span>
              <button
                className="ico"
                title="Copy probability"
                disabled={prob === undefined}
                onClick={() => copyText(String(prob), notify)}
              >
                <Copy size={15} />
              </button>
            </div>
            <div className="result-num">
              <b>
                {prob === undefined
                  ? '…'
                  : (response?.se !== undefined ? '≈ ' : '') +
                    (prob !== 0 && prob < 1e-6 ? fmt(prob, 6) : prob.toFixed(6))}
              </b>
              {prob !== undefined && <span>{(100 * prob).toFixed(2)}%</span>}
            </div>
            {response?.se !== undefined && <small>Monte Carlo SE {display(response.se, 7)}</small>}
            {response?.others.map((other) => (
              <button key={other.name} className="compare" onClick={() => select(other.name)}>
                <i style={{ background: curves.find((c) => c.id === other.name)?.color }} />
                P({inequality(other.name)})<strong>{display(other.probability, 6)}</strong>
              </button>
            ))}
          </div>
        </>
      )}
    </div>
  )
}
export function Readout({ active: t, notify }: { active: VariableAnalysis; notify: Notify }) {
  const [details, open] = useState(false)
  const stats = [
    ['Mean', t.mean],
    ['Variance', t.variance],
    ['Std. deviation', Math.sqrt(t.variance)],
    ['Median', t.median],
    ['Skewness', t.skewness],
    ['Excess kurtosis', t.kurtosis],
  ] as const
  return (
    <div className="stats-strip">
      <button className="var-badge" title={'Details for ' + t.name} onClick={() => open(true)}>
        {t.name}
      </button>
      <div className="stat-items">
        {stats.map(([label, n]) => (
          <button
            key={label}
            disabled={!isFinite(n)}
            title={'Copy ' + label.toLowerCase()}
            onClick={() => copyText(String(n), notify)}
          >
            <span>{label}</span>
            <b>{display(n, 4)}</b>
          </button>
        ))}
      </div>
      <button className="ico" title="All statistics" onClick={() => open(true)}>
        <ChevronRight size={17} />
      </button>
      {details && (
        <Modal title={'Distribution of ' + t.name} close={() => open(false)}>
          <p>
            <strong>
              {t.method === 'empirical'
                ? 'Monte Carlo · ' + t.sampleSize.toLocaleString() + ' draws'
                : t.method === 'numeric'
                  ? 'Numerical evaluation'
                  : 'Distribution formula'}
            </strong>
          </p>
          <p>{t.description}</p>
          <p>
            {t.method === 'empirical' ? 'Observed range' : 'Support bounds'} · {display(t.support[0], 8)} to{' '}
            {display(t.support[1], 8)}
          </p>
          {([...stats, ['2.5% quantile', t.q025], ['97.5% quantile', t.q975]] as const).map(([k, v]) => (
            <div key={k} className="hline detail-stat">
              {k}
              <b>{display(v, 10)}</b>
            </div>
          ))}
          {t.atoms?.map((a) => (
            <div className="hline detail-stat" key={a.x}>
              Mass at {display(a.x)}
              <b>{display(a.mass, 7)}</b>
            </div>
          ))}
        </Modal>
      )}
    </div>
  )
}
