import { useEffect, useLayoutEffect, useMemo, useRef, useState } from 'react'
import { Minus, Plus, House, SlidersHorizontal, Maximize, Minimize, LocateFixed, Grid2x2 } from 'lucide-react'
import type { GraphState } from './Graph'
import { clamp, distance, landmarks, plane, shape, spacing, ticks, type Point, type Pick } from './geometry'
import { type Result, type View, type Camera, camera, home, pretty } from './engine'
import { Surface } from './Surface'

type Props = {
  value: GraphState
  results: Result[]
  change: (updates: Partial<GraphState>) => void
  expanded: boolean
  expand: () => void
  playing: boolean
}
type Gesture = { start: Point; view: View; cam: Camera; index?: number; distance?: number; moved?: boolean }
function Grid({ g, axes, grid }: { g: ReturnType<typeof plane>; axes: boolean; grid: boolean }) {
  const { w, h, x, y, X, Y, scale, scaleY } = g
  const gapX = spacing(scale),
    gapY = spacing(scaleY)
  const gx = ticks(X(0), X(w), gapX),
    gy = ticks(Y(h), Y(0), gapY)
  const cx = clamp(x(0), 40, w - 9),
    cy = clamp(y(0), 4, h - 23)
  return (
    <>
      <rect width={w} height={h} fill="white" />
      {grid &&
        [5, 1].map((n) => (
          <g key={n} stroke={n === 1 ? '#dce2ed' : '#f0f3f8'} strokeWidth={1}>
            {ticks(X(0), X(w), gapX / n).map((v) => (
              <path key={'x' + v} d={'M' + x(v) + ' 0V' + h} />
            ))}
            {ticks(Y(h), Y(0), gapY / n).map((v) => (
              <path key={'y' + v} d={'M0 ' + y(v) + 'H' + w} />
            ))}
          </g>
        ))}
      {axes && (
        <>
          <path d={'M' + x(0) + ' 0V' + h + ' M0 ' + y(0) + 'H' + w} stroke="#8995aa" strokeWidth="1.25" />
          <g
            fontSize="12"
            fontFamily="Inter Variable, Arial, sans-serif"
            fill="#657189"
            stroke="white"
            paintOrder="stroke"
            strokeWidth="3"
            strokeLinejoin="round"
          >
            {gx.map((v) => (
              <text key={v} x={x(v) - (v === 0 ? 10 : 0)} y={cy + 18} textAnchor="middle">
                {pretty(v, 10).replace('-', '−')}
              </text>
            ))}
            {gy
              .filter((v) => v !== 0)
              .map((v) => (
                <text key={v} x={cx - 9} y={y(v) + 4} textAnchor="end">
                  {pretty(v, 10).replace('-', '−')}
                </text>
              ))}
          </g>
        </>
      )}
    </>
  )
}
function formatPoint(n: number) {
  return Math.abs(n) < 1e-10 ? '0' : pretty(n)
}
function limit(view: View): View {
  return {
    ...view,
    x: clamp(view.x, -1e8, 1e8),
    y: clamp(view.y, -1e8, 1e8),
    span: clamp(view.span, 1e-5, 1e8),
    spanY: view.spanY ? clamp(view.spanY, 1e-5, 1e8) : undefined,
  }
}
export default function Plot({ value, results, change, expanded, expand, playing }: Props) {
  const { mode, view, cam, grid, axes, trace, marks, degrees } = value
  const surface = mode === '3d'
  const rows = surface ? value.surfaces : value.rows
  const area = useRef<HTMLDivElement>(null)
  const [{ w, h }, resize] = useState({ w: 800, h: 600 })
  const [hover, setHover] = useState<Point | null>(null)
  const [pinned, pin] = useState<Point | null>(null)
  const [unpinOnClick, release] = useState(false)
  const [settings, showSettings] = useState(false)
  const [busy, move] = useState(false)
  const gesture = useRef<Gesture | null>(null)
  const pointers = useRef(new Map<number, Point>())
  const g = useMemo(() => plane(view, w, h), [view, w, h])
  const compact = playing || busy
  const shapes = useMemo(
    () => (surface ? [] : results.map((r, i) => shape(g, r, rows[i], compact, degrees))),
    [rows, results, g, surface, compact, degrees],
  )
  const picks = useMemo(
    () => (surface || !marks || compact ? [] : landmarks(g, results, rows)),
    [surface, marks, g, results, rows, compact],
  )
  const scene = useMemo(
    () => ({ rows, results, cam, w, h, grid, axes }),
    [rows, results, cam, w, h, grid, axes],
  )
  useLayoutEffect(() => {
    const size = new ResizeObserver(([e]) => {
      const { width, height } = e.contentRect
      if (width > 0 && height > 0) resize({ w: Math.round(width), h: Math.round(height) })
    })
    size.observe(area.current!)
    return () => size.disconnect()
  }, [])
  useEffect(() => {
    pin(null)
    setHover(null)
  }, [mode, view, trace])
  function zoom(factor: number, p: Point = { x: w / 2, y: h / 2 }, from = view, c = cam) {
    if (surface) {
      change({ cam: { ...c, zoom: clamp(c.zoom / factor, 0.2, 9) } })
      return
    }
    const planeAt = plane(from, w, h)
    const span = clamp(from.span * factor, 1e-5, 1e8)
    const f = span / from.span
    const px = planeAt.X(p.x),
      py = planeAt.Y(p.y)
    change({
      view: limit({
        x: px + (from.x - px) * f,
        y: py + (from.y - py) * f,
        span,
        spanY: from.spanY ? from.spanY * f : undefined,
      }),
    })
  }
  const zoomRef = useRef(zoom)
  useLayoutEffect(() => {
    zoomRef.current = zoom
  })
  useEffect(() => {
    const el = area.current!
    function wheel(event: WheelEvent) {
      event.preventDefault()
      const rect = el.getBoundingClientRect()
      const factor = Math.exp(clamp(event.deltaY * (event.ctrlKey ? 0.009 : 0.002), -0.45, 0.45))
      zoomRef.current(factor, { x: event.clientX - rect.left, y: event.clientY - rect.top })
    }
    el.addEventListener('wheel', wheel, { passive: false })
    return () => el.removeEventListener('wheel', wheel)
  }, [])
  const local = (event: React.PointerEvent) => {
    const rect = area.current!.getBoundingClientRect()
    return { x: event.clientX - rect.left, y: event.clientY - rect.top }
  }
  function pointerDown(event: React.PointerEvent<HTMLDivElement>) {
    if (event.button !== 0) return
    showSettings(false)
    event.currentTarget.setPointerCapture(event.pointerId)
    const start = local(event)
    pointers.current.set(event.pointerId, start)
    const [a, b] = Array.from(pointers.current.values())
    if (b) gesture.current = { start: a, view, cam, distance: Math.max(distance(a, b), 1), moved: true }
    else {
      const index = shapes.findIndex(
        (s, i) => results[i].movable && s.points[0] && distance(s.points[0], start) < 14,
      )
      gesture.current = { start, view, cam, index: index < 0 ? undefined : index }
    }
    release(!!pinned)
    pin(null)
  }
  function pointerMove(event: React.PointerEvent<HTMLDivElement>) {
    const p = local(event)
    const active = gesture.current
    if (!active || !pointers.current.has(event.pointerId)) {
      setHover(p)
      return
    }
    pointers.current.set(event.pointerId, p)
    if (!active.moved && distance(active.start, p) < 3) return
    active.moved = true
    move(true)
    const [a, b] = Array.from(pointers.current.values())
    if (active.distance && b) {
      zoom(
        active.distance / Math.max(1, distance(a, b)),
        { x: (a.x + b.x) / 2, y: (a.y + b.y) / 2 },
        active.view,
        active.cam,
      )
      return
    }
    const dx = p.x - active.start.x,
      dy = p.y - active.start.y
    if (surface) {
      change({
        cam: {
          ...active.cam,
          az: active.cam.az - dx * 0.009,
          el: clamp(active.cam.el + dy * 0.007, 0.04, Math.PI / 2 - 0.01),
        },
      })
    } else if (active.index !== undefined) {
      const expr = '(' + pretty(g.X(p.x), 5) + ', ' + pretty(g.Y(p.y), 5) + ')'
      setHover(p)
      change({ rows: rows.map((r, i) => (i === active.index ? { ...r, expr } : r)) })
    } else
      change({
        view: limit({ ...active.view, x: active.view.x - dx / g.scale, y: active.view.y + dy / g.scaleY }),
      })
  }
  function end(event: React.PointerEvent<HTMLDivElement>) {
    pointers.current.delete(event.pointerId)
    if (!gesture.current?.moved && event.type === 'pointerup') {
      const point = local(event)
      setHover(point)
      pin(unpinOnClick ? null : point)
    } else setHover(null)
    const [remaining] = Array.from(pointers.current.values())
    gesture.current = remaining ? { start: remaining, view, cam, moved: true } : null
    if (!remaining) move(false)
  }
  function reset() {
    change(surface ? { cam: camera } : { view: value.startView ?? home })
  }
  function navigate(e: React.KeyboardEvent) {
    const dir = (
      { ArrowUp: [0, 1], ArrowDown: [0, -1], ArrowLeft: [-1, 0], ArrowRight: [1, 0] } as Record<
        string,
        number[]
      >
    )[e.key]
    if (e.key === 'Escape') {
      showSettings(false)
      pin(null)
      if (expanded) expand()
    }
    if (['+', '='].includes(e.key)) zoom(0.8)
    if (e.key === '-') zoom(1.25)
    if (e.key === 'Home') reset()
    if (dir) {
      e.preventDefault()
      if (surface)
        change({
          cam: {
            ...cam,
            az: cam.az + 0.12 * dir[0],
            el: clamp(cam.el + 0.1 * dir[1], 0.04, Math.PI / 2 - 0.01),
          },
        })
      else
        change({
          view: limit({
            ...view,
            x: view.x + dir[0] * view.span * 0.08,
            y: view.y + dir[1] * (h / g.scaleY) * 0.08,
          }),
        })
    }
  }
  const target = pinned ?? hover
  let nearest: Pick | undefined
  if (!surface && target && (trace || marks)) {
    let best = 19
    const consider = (p: Point, index: number, label: string, bonus = 0) => {
      const d = distance(target, p) - bonus
      if (d < best) {
        best = d
        nearest = { ...p, index, label }
      }
    }
    if (trace)
      shapes.forEach((s, i) => {
        const r = results[i]
        if (r.kind === 'curve' && !rows[i].hidden && !r.discrete) {
          const x = g.X(target.x),
            y = r.evaluate!(x, 0, 0)
          if (!r.mask || r.mask(x, y, 0)) consider({ x: target.x, y: g.y(y) }, i, 'Trace')
        }
        s.points.forEach((p) =>
          consider(p, i, r.kind === 'point' ? 'Point' : r.discrete === 'pdf' ? 'Probability' : 'Trace'),
        )
      })
    picks.forEach((p) => consider(p, p.index, p.label, 7))
  }
  const tip = nearest
  const atPoint = tip && results[tip.index].movable
  return (
    <section className="sg-plot">
      <div
        className="sg-draw"
        ref={area}
        tabIndex={0}
        role="application"
        aria-label={
          surface
            ? '3D plot. Drag or use arrows to rotate.'
            : 'Graph. Drag or use arrows to pan. Plus and minus zoom.'
        }
        onKeyDown={navigate}
        onPointerDown={pointerDown}
        onPointerMove={pointerMove}
        onPointerUp={end}
        onPointerCancel={end}
        onPointerLeave={() => setHover(null)}
        onDoubleClick={() => {
          pin(null)
          reset()
        }}
        style={{ cursor: busy ? 'grabbing' : atPoint ? 'move' : tip ? 'crosshair' : 'grab' }}
      >
        {surface ? (
          <Surface scene={scene} hover={trace && !busy ? target : null} />
        ) : (
          <>
            <svg
              data-export=""
              role="img"
              aria-label="Cartesian plot"
              viewBox={'0 0 ' + w + ' ' + h}
              width={w}
              height={h}
              xmlns="http://www.w3.org/2000/svg"
            >
              <Grid g={g} axes={axes} grid={grid} />
              {shapes.map((s, i) => {
                const r = results[i]
                const color = rows[i].color
                return (
                  <g key={i} fill={color}>
                    {s.fill && <path d={s.fill} fillOpacity=".15" />}
                    {s.line && (
                      <path
                        d={s.line}
                        fill="none"
                        stroke={color}
                        strokeWidth={r.discrete === 'pdf' ? 3 : 2.55}
                        strokeLinecap="round"
                        strokeLinejoin="round"
                        strokeDasharray={
                          rows[i].dashed || ['<', '>'].includes(r.relation ?? '') ? '7 6' : undefined
                        }
                      />
                    )}
                    {(r.kind === 'point' || (r.discrete && g.scale > 6)) &&
                      s.points.map((p, j) => (
                        <circle
                          key={j}
                          cx={p.x}
                          cy={p.y}
                          r={r.discrete ? 3.5 : 6.5}
                          stroke="white"
                          strokeWidth={r.discrete ? 1 : 2}
                        />
                      ))}
                  </g>
                )
              })}
              {picks.map((p, i) => (
                <circle
                  key={i}
                  cx={p.x}
                  cy={p.y}
                  r={4}
                  fill="white"
                  stroke={rows[p.index].color}
                  strokeWidth={2}
                />
              ))}
            </svg>
            {tip && (
              <>
                <span
                  className="sg-bead"
                  style={{ left: tip.x, top: tip.y, background: rows[tip.index].color }}
                />
                <div
                  className="sg-coordinate"
                  style={{ left: clamp(tip.x - 90, 8, w - 205), top: tip.y > 88 ? tip.y - 77 : tip.y + 13 }}
                >
                  <span>
                    {tip.label}
                    {atPoint ? ' · Drag to move' : ''}
                  </span>
                  ({formatPoint(g.X(tip.x))}, {formatPoint(g.Y(tip.y))})
                </div>
              </>
            )}
          </>
        )}
      </div>
      <div className="sg-toolbar">
        <div>
          <button
            title="Graph settings"
            aria-label="Graph settings"
            aria-expanded={settings}
            onClick={() => showSettings(!settings)}
          >
            <SlidersHorizontal size={17} />
          </button>
          <button title="Grid" aria-label="Grid" aria-pressed={grid} onClick={() => change({ grid: !grid })}>
            <Grid2x2 size={17} />
          </button>
          <button
            title="Trace values"
            aria-label="Trace values"
            aria-pressed={trace}
            onClick={() => change({ trace: !trace })}
          >
            <LocateFixed size={18} />
          </button>
        </div>
        <div>
          <button title="Zoom in" aria-label="Zoom in" onClick={() => zoom(0.75)}>
            <Plus size={19} />
          </button>
          <button title="Zoom out" aria-label="Zoom out" onClick={() => zoom(4 / 3)}>
            <Minus size={19} />
          </button>
          <button title="Reset view" aria-label="Reset view" onClick={reset}>
            <House size={17} />
          </button>
        </div>
        <div>
          <button
            title={expanded ? 'Show expressions' : 'Expand graph'}
            aria-label={expanded ? 'Show expressions' : 'Expand graph'}
            onClick={expand}
          >
            {expanded ? <Minimize size={17} /> : <Maximize size={17} />}
          </button>
        </div>
      </div>
      {settings && (
        <div className="sg-options">
          <strong>Graph settings</strong>
          <label>
            Show grid
            <input type="checkbox" checked={grid} onChange={() => change({ grid: !grid })} />
          </label>
          <label>
            Trace values
            <input type="checkbox" checked={trace} onChange={() => change({ trace: !trace })} />
          </label>
          <label>
            Axes
            <input type="checkbox" checked={axes} onChange={() => change({ axes: !axes })} />
          </label>
          {!surface && (
            <>
              <label>
                Show special points
                <input type="checkbox" checked={marks} onChange={() => change({ marks: !marks })} />
              </label>
              <label>
                Equal scales
                <input
                  type="checkbox"
                  checked={!view.spanY}
                  onChange={() => change({ view: { ...view, spanY: view.spanY ? undefined : h / g.scaleY } })}
                />
              </label>
              {(['x', 'y', 'span', ...(view.spanY ? (['spanY'] as const) : [])] as const).map((key) => (
                <label key={key}>
                  {{ x: 'Center x', y: 'Center y', span: 'Width', spanY: 'Height' }[key]}
                  <input
                    type="number"
                    step="any"
                    key={key + view[key]}
                    defaultValue={pretty(view[key]!, 8)}
                    onBlur={(e) => {
                      const n = e.currentTarget.valueAsNumber
                      if (Number.isFinite(n)) change({ view: limit({ ...view, [key]: n }) })
                    }}
                    onKeyDown={(e) => {
                      if (e.key === 'Enter') e.currentTarget.blur()
                    }}
                  />
                </label>
              ))}
            </>
          )}
          {surface && (
            <label>
              Domain ±
              <input
                type="number"
                min=".05"
                max="500"
                step=".5"
                value={cam.span}
                onChange={(e) => change({ cam: { ...cam, span: clamp(Number(e.target.value), 0.05, 500) } })}
              />
            </label>
          )}
        </div>
      )}
      <div className="sg-bottom-info">
        {surface
          ? 'Drag to rotate · z auto-scaled'
          : busy
            ? 'Panning'
            : trace
              ? 'Hover to trace · Click to pin'
              : 'Drag to pan · Scroll to zoom'}
      </div>
    </section>
  )
}
