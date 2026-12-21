import { useEffect, useRef, useState } from 'react'
import { ChartSpline, Check, Copy, Square, Timer } from 'lucide-react'
import { Modal, Tex } from '../ui'
import type { Row } from './engine'
import type { Answer, Request } from './calculus'
import CalculusWorker from './calculus.worker?worker&inline'

type Props = {
  rows: Row[]
  choices: number[]
  degrees: boolean
  close: () => void
  plot: (expression: string) => void
  full: boolean
}
export default function Calculus({ rows, choices, degrees, close, plot, full }: Props) {
  const [source, edit] = useState(rows[choices[0]]?.expr ?? 'x^2 sin(x)')
  const [action, select] = useState<Request['action']>('derivative')
  const [numeric, toggle] = useState(false)
  const [answer, set] = useState<Answer>()
  const [error, warn] = useState('')
  const [started, start] = useState<number>()
  const [elapsed, time] = useState<number>()
  const [copied, mark] = useState('')
  const running = started !== undefined
  const worker = useRef<Worker | null>(null)
  useEffect(
    () => () => {
      worker.current?.terminate()
      worker.current = null
    },
    [],
  )
  useEffect(() => {
    if (started === undefined) return
    const id = window.setInterval(() => time(performance.now() - started), 100)
    return () => window.clearInterval(id)
  }, [started])
  function clear() {
    set(undefined)
    warn('')
    mark('')
    time(undefined)
  }
  function stop() {
    worker.current?.terminate()
    worker.current = null
    if (started !== undefined) time(performance.now() - started)
    start(undefined)
    warn('Stopped.')
  }
  function request() {
    clear()
    const begin = performance.now()
    const finish = (answer?: Answer, error?: string) => {
      time(performance.now() - begin)
      start(undefined)
      set(answer)
      warn(error ?? '')
      worker.current?.terminate()
      worker.current = null
    }
    start(begin)
    try {
      const task = new CalculusWorker()
      worker.current = task
      task.onmessage = ({ data }) => {
        if (worker.current === task) finish(data.answer, data.error)
      }
      task.onerror = () => {
        if (worker.current === task) finish(undefined, 'The calculation worker could not start.')
      }
      task.postMessage({ rows, source, action, degrees, numeric } satisfies Request)
    } catch {
      finish(undefined, 'The calculation worker could not start.')
    }
  }
  function useNumeric() {
    stop()
    clear()
    toggle(true)
  }
  async function copy() {
    if (!answer) return
    try {
      await navigator.clipboard.writeText(answer.expression)
      mark('Copied')
    } catch {
      mark('Select the formula below to copy it.')
    }
  }
  return (
    <Modal title="Calculus" close={close} width={500}>
      <div className="sg-calculus">
        <div className="sg-mode">
          <button
            disabled={running}
            aria-pressed={action === 'derivative'}
            onClick={() => {
              clear()
              select('derivative')
            }}
          >
            Derivative
          </button>
          <button
            disabled={running}
            aria-pressed={action === 'integral'}
            onClick={() => {
              clear()
              select('integral')
            }}
          >
            Antiderivative
          </button>
        </div>
        {choices.length > 0 && (
          <label>
            Use a graph expression
            <select
              className="field"
              disabled={running}
              value={choices.find((i) => rows[i].expr === source) ?? ''}
              onChange={(e) => {
                clear()
                edit(rows[Number(e.target.value)].expr)
              }}
            >
              <option value="" disabled>
                Custom formula
              </option>
              {choices.map((i) => (
                <option key={i} value={i}>
                  {i + 1}. {rows[i].expr}
                </option>
              ))}
            </select>
          </label>
        )}
        <label>
          Formula in x
          <input
            className="field"
            type="text"
            spellCheck={false}
            autoCorrect="off"
            autoCapitalize="none"
            maxLength={398}
            value={source}
            disabled={running}
            onChange={(e) => {
              clear()
              edit(e.target.value)
            }}
          />
        </label>
        <label className="sg-numeric">
          <input
            type="checkbox"
            checked={numeric}
            disabled={running}
            onChange={(e) => {
              clear()
              toggle(e.target.checked)
            }}
          />{' '}
          Numerical only
        </label>
        <p>
          {numeric
            ? action === 'derivative'
              ? 'Estimate the slope by central differences. Avoid corners and discontinuities.'
              : 'Integrate from 0 to x with 256 Simpson subintervals. Check continuity along the interval.'
            : action === 'derivative'
              ? 'Supports elementary real functions. Simplifications assume the original expression and its derivative exist.'
              : 'Supports polynomials through degree 32. The integration constant sets F(0) = 0.'}{' '}
          Sliders stay linked and count as constants. Angles use {degrees ? 'degrees' : 'radians'}.
        </p>
        <div className="sg-run">
          {running ? (
            <button className="btn" onClick={stop}>
              <Square size={13} />
              Stop
            </button>
          ) : (
            <button className="btn fill" disabled={!source.trim()} onClick={request}>
              Calculate
            </button>
          )}
          {elapsed !== undefined && (
            <span>
              <Timer size={14} />
              {elapsed < 1000 && !running ? Math.round(elapsed) + ' ms' : (elapsed / 1000).toFixed(1) + ' s'}
            </span>
          )}
        </div>
        {running && !numeric && (elapsed ?? 0) >= 60000 && (
          <p role="status">
            This may be too complex for symbolic evaluation. It is still running.{' '}
            <button onClick={useNumeric}>Stop and switch to numerical mode</button>
          </p>
        )}
        {error && (
          <p role="alert">
            {error} {!numeric && <button onClick={useNumeric}>Use numerical mode</button>}
          </p>
        )}
        {answer && (
          <section aria-live="polite">
            <strong>{answer.method}</strong>
            <div className="sg-answer">
              <Tex
                s={
                  (action === 'derivative' ? "f'(x)" : 'F(x)') + (numeric ? '\\approx ' : '=') + answer.latex
                }
              />
            </div>
            <code>{answer.expression}</code>
            <div className="sg-run">
              <button
                className="btn"
                onClick={() => plot('y = ' + answer.expression)}
                disabled={full || answer.expression.length > 396}
              >
                <ChartSpline size={15} />
                Plot result
              </button>
              <button className="subtle" onClick={copy}>
                {copied === 'Copied' ? <Check size={15} /> : <Copy size={15} />}
                {copied === 'Copied' ? 'Copied' : 'Copy'}
              </button>
            </div>
            {full && <p>Remove an expression to make room for this result.</p>}
            {answer.expression.length > 396 && <p>The result exceeds the plot row length.</p>}
            {copied && copied !== 'Copied' && <p>{copied}</p>}
          </section>
        )}
      </div>
    </Modal>
  )
}
