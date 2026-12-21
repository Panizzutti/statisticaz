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
  const { family, mv, lambda, dispersion } = active.parameters!
  const cmp = family === 'CMP'
  const [moments, set] = useState(mv)
  const [first, one] = useState([lambda, active.mean])
  const [second, two] = useState([dispersion, active.variance])
  const lines = source.split('\n'),
    line = lines[active.line - 1]
  const find = (id: string) =>
    rows.find((c) => c.name === id && c.line < active.line && c.constant !== undefined)?.constant
  const m = find('m'),
    v = find('v')
  const [link, useShared] = useState(mv && /MV\(\s*m\s*,\s*v\s*\)/i.test(line))
  const linked = link && moments && m !== undefined && v !== undefined
  const i = +moments,
    a = linked ? m : first[i],
    b = linked ? v : second[i]
  const min = (a % 1) * (1 - (a % 1)),
    max = a * (1 + a)
  const problem = !Number.isFinite(a + b)
    ? 'This limit has no finite native parameters. Use mean and variance.'
    : a < 0 || (!cmp && a === 0)
      ? 'Enter a valid nonnegative rate or positive mean.'
      : moments
        ? b < min - 1e-13
          ? 'Count variance must be at least ' + display(min, 8) + '.'
          : cmp && b > max + 1e-13
            ? 'CMP variance cannot exceed ' + display(max, 8) + ' at this mean.'
            : ''
        : cmp
          ? b < 0 || (b === 0 && a >= 1)
            ? 'Use ν ≥ 0 and λ < 1 when ν is zero.'
            : ''
          : b <= 0
            ? 'Dispersion θ must be positive.'
            : ''
  const labelA = moments ? 'Mean μ' : cmp ? 'Rate λ' : 'Mean λ'
  const labelB = moments ? 'Variance σ²' : cmp ? 'Exponent ν' : 'Dispersion θ'
  const params = linked ? 'm, v' : a + ', ' + b
  const newLine = active.name + ' ~ ' + family + (moments ? 'MV' : '') + '(' + params + ')'
  function save() {
    const comment = line.indexOf('#')
    lines[active.line - 1] = newLine + (comment < 0 ? '' : ' ' + line.slice(comment))
    apply(lines.join('\n'))
  }
  return (
    <Modal
      title={(cmp ? 'Conway–Maxwell–Poisson' : 'Gamma Difference Poisson') + ' · ' + active.name}
      close={close}
      width={525}
    >
      <div className="coords">
        <div className="coord-choice">
          <button aria-pressed={moments} onClick={() => set(true)}>
            Mean &amp; variance
          </button>
          <button aria-pressed={!moments} onClick={() => set(false)}>
            {cmp ? 'Rate & exponent' : 'Mean & dispersion'}
          </button>
        </div>
        {moments && m !== undefined && v !== undefined && (
          <label className="coord-check">
            <input type="checkbox" checked={linked} onChange={(e) => useShared(e.target.checked)} />
            Use shared controls m and v
          </label>
        )}
        <div className="calc-fields">
          <label>
            {labelA}
            {linked ? (
              <b>{display(a, 8)}</b>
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
              <b>{display(b, 8)}</b>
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
        {cmp ? (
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
