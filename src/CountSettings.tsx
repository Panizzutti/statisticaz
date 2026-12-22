import { useState } from 'react'
import { Modal, Numeric, Tex, display } from './ui'
import type { VariableAnalysis } from './variableAnalysis'

type Props = {
  active: VariableAnalysis
  rows: VariableAnalysis[]
  source: string
  apply: (s: string) => void
  close: () => void
}
export function CountSettings({ active, rows, source, apply, close }: Props) {
  const { family, mv, rate, dispersion } = active.parameters!
  const cmp = family === 'CMP'
  const hCount = family === 'HCount'
  const [moments, set] = useState(mv)
  const [first, one] = useState([rate, active.mean])
  const [second, two] = useState([dispersion, active.variance])
  const lines = source.split('\n'),
    line = lines[active.line - 1]
  const controls = rows.filter((c) => c.line < active.line && c.constant !== undefined)
  const get = (name?: string) => controls.find((c) => c.name === name)?.constant
  const attached = line.match(/MV\(\s*(\w+)\s*,\s*(\w+)\s*\)/i)
  const hasPair = mv && !!attached && get(attached[1]) !== undefined && get(attached[2]) !== undefined
  const [meanName, chooseMean] = useState(
    hasPair ? attached![1] : get('m') !== undefined ? 'm' : controls[0]?.name,
  )
  const [varianceName, chooseVariance] = useState(
    hasPair ? attached![2] : get('v') !== undefined ? 'v' : controls.find((c) => c.name !== meanName)?.name,
  )
  const [link, useShared] = useState(hasPair)
  const m = get(meanName),
    v = get(varianceName)
  const linked = link && moments && m !== undefined && v !== undefined
  const options = controls.map((c) => (
    <option key={c.name} value={c.name}>
      {c.name} = {display(c.constant!, 8)}
    </option>
  ))
  const i = +moments,
    a = linked ? m : first[i],
    b = linked ? v : second[i]
  const min = (a % 1) * (1 - (a % 1)),
    max = a * (1 + a)
  function validate() {
    if (!Number.isFinite(a) || !Number.isFinite(b))
      return 'These native parameters are outside numeric range. Use mean and variance.'
    if (moments) {
      if (a < 0 || (family === 'GammaDiffPoisson' && a === 0)) return 'Enter a positive mean.'
      if (a === 0 && b !== 0) return 'A zero mean count requires zero variance.'
      if (b < 0 || b < min - 1e-13) return 'Count variance must be at least ' + display(min, 8) + '.'
      if (cmp && b > max + 1e-13) return 'CMP variance cannot exceed ' + display(max, 8) + ' at this mean.'
    } else if (hCount) {
      if (a <= 0) return 'Rate a must be positive.'
      if (a * b >= 1) return 'Use a·t < 1. For this rate, t must be below ' + display(1 / a, 8) + '.'
    } else if (cmp) {
      if (a < 0) return 'Rate λ must be nonnegative.'
      if (b < 0 || (b === 0 && a >= 1)) return 'Use ν ≥ 0 and λ < 1 when ν is zero.'
    } else if (a <= 0 || b <= 0) return 'Mean λ and dispersion θ must be positive.'
    return ''
  }
  const problem = validate()
  const labelA = moments ? 'Mean μ' : hCount ? 'Rate a' : cmp ? 'Rate λ' : 'Mean λ'
  const labelB = moments ? 'Variance σ²' : hCount ? 'Dispersion t' : cmp ? 'Exponent ν' : 'Dispersion θ'
  const params = linked ? meanName + ', ' + varianceName : a + ', ' + b
  const sign = /^\s*\w+\s*=/.test(line) ? ' = ' : ' ~ '
  const newLine = active.name + sign + family + (moments ? 'MV' : '') + '(' + params + ')'
  function save() {
    const comment = line.indexOf('#')
    lines[active.line - 1] = newLine + (comment < 0 ? '' : ' ' + line.slice(comment))
    apply(lines.join('\n'))
  }
  return (
    <Modal title={(cmp ? 'Conway–Maxwell–Poisson' : family) + ' · ' + active.name} close={close} width={525}>
      <div className="coords">
        <div className="coord-choice">
          <button aria-pressed={moments} onClick={() => set(true)}>
            Mean &amp; variance
          </button>
          <button aria-pressed={!moments} onClick={() => set(false)}>
            {hCount ? 'Rate & dispersion' : cmp ? 'Rate & exponent' : 'Mean & dispersion'}
          </button>
        </div>
        {moments && m !== undefined && v !== undefined && (
          <label className="coord-check">
            <input type="checkbox" checked={linked} onChange={(e) => useShared(e.target.checked)} />
            Use shared controls {meanName} and {varianceName}
          </label>
        )}
        <div className="calc-fields">
          <label>
            {labelA}
            {linked ? (
              <select
                className="field"
                aria-label="Mean control"
                value={meanName}
                onChange={(e) => chooseMean(e.target.value)}
              >
                {options}
              </select>
            ) : (
              <Numeric
                label={labelA}
                value={a}
                digits={10}
                step={0.1}
                onChange={(x) => one(first.map((t, j) => (i === j ? x : t)))}
              />
            )}
          </label>
          <label>
            {labelB}
            {linked ? (
              <select
                className="field"
                aria-label="Variance control"
                value={varianceName}
                onChange={(e) => chooseVariance(e.target.value)}
              >
                {options}
              </select>
            ) : (
              <Numeric
                label={labelB}
                value={b}
                digits={10}
                step={0.1}
                onChange={(x) => two(second.map((t, j) => (i === j ? x : t)))}
              />
            )}
          </label>
        </div>
        {problem ? <p role="alert">{problem}</p> : <code>{newLine}</code>}
        {hCount ? (
          <>
            <div className="count-law">
              <Tex s="(k+1)p_{k+1}=a H(tk)\,p_k" />
              <Tex s="H(x)=\frac{x}{1-e^{-x}},\quad H(0)=1" />
            </div>
            <p>
              Use a &gt; 0 and a·t &lt; 1. Negative t gives underdispersion, zero gives Poisson and positive t
              gives overdispersion. At a fixed positive mean the law stays unimodal with no upper variance
              bound.
            </p>
          </>
        ) : cmp ? (
          <>
            <div className="count-law">
              <Tex s="p(k)\propto\dfrac{\lambda^k}{(k!)^\nu}" />
            </div>
            <p>
              At ν = 1 the law is Poisson. At ν = 0 it is geometric on the nonnegative integers. Matching two
              moments solves for λ and ν together.
            </p>
          </>
        ) : (
          <>
            <div className="count-law">
              <Tex s={'P(' + active.name.replaceAll('_', '\\_') + '>k)=S_{k+1}-S_k'} />
              <Tex s="S_k=\int_0^\lambda Q(k/\theta, t/\theta)\,dt" />
            </div>
            <p>
              Q is the regularized upper incomplete gamma function. Set S₀ = 0. The mean is λ, and θ = 1 gives
              the Poisson law. Matching a variance solves for θ.
            </p>
          </>
        )}
        <div className="actions">
          <button className="btn" onClick={close}>
            Cancel
          </button>
          <button className="btn fill" disabled={!!problem} onClick={save}>
            Apply to {active.name}
          </button>
        </div>
      </div>
    </Modal>
  )
}
