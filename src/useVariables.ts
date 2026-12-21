import { useEffect, useMemo, useRef, useState } from 'react'
import ModelWorker from './simulation.worker?worker&inline'
import type { Incoming, Outgoing, VariableQuery, VariableResult } from './variableModel'
import type { Simulation } from './projects'
import { variableCurves } from './plotVariables'

type Job = Extract<Incoming, { type: 'define' }>
type Snapshot = { job: Job; result: VariableResult }
const blank: VariableResult = { rows: [], scalars: [] }

// Keep a warm worker while sliding. Only the latest pending edit has to run.
// All labels and query responses refer to the same compiled source.
export function useVariables({ source, seed, count, target, shown, region }: Simulation) {
  const [revision, restart] = useState(0)
  const job = useMemo<Job>(() => ({ type: 'define', source, count, seed }), [source, count, seed, revision])
  const [snapshot, commit] = useState<Snapshot>()
  const [value, answer] = useState<{ job: Job; response: VariableQuery }>()
  const [failure, warn] = useState<{ job: Job; message: string }>()
  const running = useRef<Worker | null>(null)
  const pending = useRef<Job | undefined>(undefined)
  const processing = useRef<Job | undefined>(undefined)
  const started = useRef(0)
  const serial = useRef(0)
  const error = failure?.job === job ? failure.message : ''
  const busy = !!source.trim() && snapshot?.job !== job && !error
  const result = source.trim() && !error ? (snapshot?.result ?? blank) : blank
  function stop() {
    running.current?.terminate()
    running.current = null
    processing.current = undefined
    pending.current = undefined
  }
  useEffect(() => stop, [])
  useEffect(() => {
    if (!source.trim()) {
      stop()
      commit(undefined)
      answer(undefined)
      return
    }
    if (processing.current && performance.now() - started.current > 200) stop()
    pending.current = job
    function send() {
      const task = pending.current
      if (!task || processing.current) return
      if (!running.current) {
        const worker = new ModelWorker()
        running.current = worker
        worker.onmessage = ({ data }: MessageEvent<Outgoing & { id: number }>) => {
          if (running.current !== worker || data.id !== serial.current) return
          const completed = processing.current
          if (!completed) return
          processing.current = undefined
          if (data.type === 'model') commit({ job: completed, result: data.data })
          if (!pending.current) {
            if (data.type === 'error') warn({ job: completed, message: data.error })
            if (data.type === 'value') answer({ job: completed, response: data.data })
          }
          send()
        }
        worker.onerror = () => {
          if (running.current !== worker) return
          const job = pending.current ?? processing.current
          stop()
          if (job) warn({ job, message: 'The calculator stopped. Try fewer draws or a smaller support.' })
        }
      }
      processing.current = task
      pending.current = undefined
      started.current = performance.now()
      running.current.postMessage({ ...task, id: ++serial.current })
    }
    const id = window.setTimeout(send, Math.max(0, 32 - (performance.now() - started.current)))
    return () => clearTimeout(id)
  }, [job, source])
  const variables = useMemo(() => {
    const lines = snapshot?.job.source.split('\n') ?? []
    return result.rows.filter((c) => c.constant === undefined || lines[c.line - 1]?.match(/[~∼]/))
  }, [result, snapshot])
  const active = variables.find((t) => t.name === target) ?? variables.at(-1)
  const curves = useMemo(
    () =>
      variableCurves(
        variables,
        variables.filter((c) => c === active || shown?.includes(c.name)).map((t) => t.name),
      ),
    [variables, active, shown],
  )
  const selected = curves.find((c) => c.id === active?.name)
  const query = useMemo<Extract<Incoming, { type: 'query' }> | undefined>(
    () =>
      active
        ? {
            type: 'query',
            target: active.name,
            region,
            shown: curves.filter((c) => c.visible).map((c) => c.id),
          }
        : undefined,
    [region, curves, active],
  )
  useEffect(() => {
    if (!query || busy || error || !running.current) return
    processing.current = job
    started.current = performance.now()
    running.current.postMessage({ ...query, id: ++serial.current })
  }, [query, busy, error, job])
  const response = value?.job === job && value.response.name === active?.name ? value.response : undefined
  return {
    result,
    curves,
    selected,
    active,
    error,
    busy,
    response,
    retry: () => restart((x) => x + 1),
    cancel: () => {
      stop()
      warn({ job, message: 'Calculation stopped. Edit a definition or try again.' })
    },
  }
}
