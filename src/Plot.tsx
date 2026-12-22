import { useEffect, useMemo, useRef, useState, type PointerEvent as Pointer } from 'react'
import { Plus, Minus, House, Maximize2, Minimize2, SlidersHorizontal, Check, ScanLine } from 'lucide-react'
import {
  autoView,
  ticks,
  tickStep,
  included,
  type PlotCurve as Curve,
  type DistState,
  type View,
  type Plot as PlotKind,
} from './probability'
import { display, useSize, Pop } from './ui'

type Update = (patch: Partial<DistState>) => void
type Props = {
  s: DistState
  curves: Curve[]
  selected: Curve
  update: Update
  action?: React.ReactNode
  full: boolean
  expand: () => void
}
const clamp = (x: number, l: number, r: number) => Math.min(r, Math.max(x, l))
const pos = (x: number) => +x.toFixed(2)
function snap(xs: number[] | undefined, x: number, dir = 0) {
  if (!xs) return Math.round(x) + dir
  let i = xs.findIndex((t) => t >= x)
  if (i < 0) i = xs.length - 1
  if (i > 0 && x - xs[i - 1] < xs[i] - x) i--
  return xs[clamp(i + dir, 0, xs.length - 1)]
}
const read = (c: Curve, kind: PlotKind, x: number) => (kind === 'density' ? c.law.pdf(x) : c.law[kind](x))
function Scales(v: View, w: number, h: number) {
  const dx = v.x1 - v.x0,
    dy = v.y1 - v.y0
  const axisY = (y: number) => pos(clamp(((v.y1 - y) / dy) * h, -h * 2, h * 3))
  return {
    px: (x: number) => pos(((x - v.x0) / dx) * w),
    axisY,
    py: (y: number) => (v.logMass ? (y > 0 ? axisY(Math.log10(y)) : h - 46) : axisY(y)),
    ux: (i: number) => v.x0 + (i / w) * dx,
    uy: (j: number) => v.y1 - (j / h) * dy,
    dx,
    dy,
    w,
    h,
    v,
  }
}
type Scale = ReturnType<typeof Scales>
function Grid({
  scale,
  grid,
  labels,
  discrete,
  avoid,
}: {
  scale: Scale
  grid: boolean
  labels: boolean
  discrete: boolean
  avoid: number[]
}) {
  const { w, h, v, dx, dy, px, axisY: py } = scale,
    xAxis = clamp(scale.py(0), 16, h - 28),
    yAxis = discrete
      ? v.x0 < 0 && v.x1 >= 0
        ? Math.max(41, px(0) - Math.min(32, (w / dx) * 0.43))
        : 54
      : clamp(px(0), 42, w - 10)
  const sx = Math.max(discrete ? 1 : 0, tickStep(dx, w / 103)),
    sy = v.logMass ? Math.max(1, Math.ceil(dy / (h / 53))) : tickStep(dy, h / 104)
  const xt = ticks(v.x0, v.x1, sx),
    yt = ticks(v.y0, v.logMass ? Math.min(0, v.y1) : v.y1, sy)
  const vertical = (x: number) => <line key={x} x1={px(x)} x2={px(x)} y2={h} />
  const horizontal = (y: number) => <line key={y} y1={py(y)} y2={py(y)} x2={w} />
  return (
    <>
      {grid && (
        <g shapeRendering="crispEdges">
          <g stroke="#eef1f6">
            {ticks(v.x0, v.x1, sx / 5).map(vertical)}
            {ticks(v.y0, v.y1, sy / 5).map(horizontal)}
          </g>
          <g stroke="#dce2ec">
            {xt.map(vertical)}
            {yt.map(horizontal)}
          </g>
        </g>
      )}
      <g stroke="#8995aa" strokeWidth="1.15">
        {px(0) >= 0 && px(0) <= w && vertical(0)}
        {v.logMass ? <line y1={xAxis} y2={xAxis} x2={w} /> : py(0) >= 0 && py(0) <= h && horizontal(0)}
      </g>
      {labels && (
        <g
          fontFamily="Inter Variable, Inter, Arial, sans-serif"
          fontSize={w < 520 ? 11 : 12.5}
          fontWeight="450"
          fill="#58667c"
          stroke="white"
          strokeWidth="3"
          paintOrder="stroke"
          strokeLinejoin="round"
        >
          {xt.map(
            (x) =>
              px(x) > 12 &&
              px(x) < w - 12 &&
              avoid.every((a) => Math.abs(a - px(x)) > 34) && (
                <text key={'t' + x} x={px(x) - (x === 0 ? 12 : 0)} y={xAxis + 23} textAnchor="middle">
                  {display(x, 7)}
                </text>
              ),
          )}
          {yt.map(
            (y) =>
              (v.logMass || y !== 0) &&
              py(y) > (yAxis < 285 || yAxis > w - 132 ? (w < 520 ? 50 : 65) : 14) &&
              py(y) < (v.logMass ? xAxis : h - 10) &&
              Math.abs(py(y) - xAxis) > 29 && (
                <text key={'y' + y} x={yAxis - 10} y={py(y) + 4} textAnchor="end">
                  {v.logMass ? (
                    y === 0 ? (
                      '1'
                    ) : (
                      <>
                        10
                        <tspan dy="-4" fontSize="0.76em">
                          {y}
                        </tspan>
                      </>
                    )
                  ) : (
                    display(y, 7)
                  )}
                </text>
              ),
          )}
        </g>
      )}
    </>
  )
}
function SeriesPlot({ c, s, scale, current }: { c: Curve; s: DistState; scale: Scale; current: boolean }) {
  const { v, w, px, py, ux, dx } = scale,
    zero = py(0),
    { a, b, plot, mode } = s
  const shade = current && s.shade && plot === 'density',
    mass = c.f.discrete && plot === 'density'
  const ranges =
    mode === 'left'
      ? [[0, px(b)]]
      : mode === 'right'
        ? [[px(a), w]]
        : mode === 'between'
          ? [[px(a), px(b)]]
          : [
              [0, px(a)],
              [px(b), w],
            ]
  const path = useMemo(() => {
    if (mass) return ''
    let d = ''
    const t = c.trace
    if (t) {
      const { x } = t
      const ys = t[plot === 'density' ? 'pdf' : plot]
      const jump = t.discrete || (t.method === 'empirical' && plot !== 'density')
      const first = t.discrete ? (plot === 'sf' ? t.sf[0] + t.pdf[0] : t.cdf[0] - t.pdf[0]) : ys[0]
      d = 'M' + px(Math.min(v.x0, x[0])) + ' ' + py(plot === 'density' ? 0 : clamp(first, 0, 1))
      for (let i = 0; i < x.length; i++) {
        const X = px(x[i]),
          Y = py(ys[i])
        if (Number.isNaN(Y)) {
          d += 'H' + X
          continue
        }
        d += jump || !i ? 'H' + X + 'V' + Y : 'L' + X + ' ' + Y
      }
      if (plot === 'density') d += 'V' + zero
      return d + 'H' + px(Math.max(v.x1, x[x.length - 1]))
    }
    const n = Math.max(300, Math.round(w * 1.35)),
      step = c.f.discrete && dx <= n
    if (step) {
      for (let i = Math.floor(v.x0); i <= Math.floor(v.x1) && i - Math.floor(v.x0) < n + 2; i++) {
        d += (d ? 'V' : 'M' + px(i) + ' ') + py(read(c, plot, i)) + 'H' + px(i + 1)
        if (i + 1 === i) break
      }
    } else {
      const points = Array.from({ length: n + 1 }, (_, i) => ux((i * w) / n))
      for (const x of [0, ...c.values, 1, ...c.law.domain, c.law.quantile!(0.5)])
        if (x > v.x0 && x < v.x1) points.push(x - dx * 1e-8, x, x + dx * 1e-8)
      points.sort((a, b) => a - b)
      for (const x of points) {
        const y = read(c, plot, x)
        if (!Number.isNaN(y)) d += (d ? 'L' : 'M') + px(x) + ' ' + py(y)
      }
    }
    return d
  }, [c, scale, plot, mass])
  if (mass) {
    if (c.trace) {
      const { x, pdf } = c.trace
      const { position, count } = c.group ?? { position: 0, count: 1 }
      const span = x.length > 1 ? Math.min(...x.slice(1).map((a, i) => a - x[i])) : 1
      const width = clamp(((w / dx) * span * (count > 1 ? 0.8 : 0.64)) / count, 1.3, 52)
      const offset = (position - (count - 1) / 2) * width
      return (
        <g>
          {x.map((a, i) => {
            if (pdf[i] <= 0 || px(a) < -100 || px(a) > w + 100) return null
            const yes = s.shade && included(mode, a, s.a, s.b)
            // A log axis has no zero baseline. Use points at the true
            // count coordinates, preserving tiny probabilities in the tail.
            if (v.logMass) {
              const y = py(pdf[i])
              if (y >= zero) return null
              return (
                <circle
                  key={i}
                  cx={px(a)}
                  cy={y}
                  r={yes ? 4.5 : clamp((w / dx) * 0.28, 1.25, 3.3)}
                  fill={c.color}
                  opacity={current || yes ? 1 : 0.78}
                />
              )
            }
            const height = Math.max(0.4, zero - py(pdf[i]))
            return (
              <rect
                key={i}
                x={px(a) + offset - width * 0.45}
                y={zero - height}
                width={width * 0.9}
                height={height}
                rx={Math.min(width * 0.12, 3.5)}
                fill={c.color}
                fillOpacity={yes ? (current ? 0.86 : 0.72) : current ? 0.23 : 0.18}
                stroke={c.color}
                strokeWidth={width < 4 ? 0.5 : 1.4}
              />
            )
          })}
        </g>
      )
    }
    const stride = Math.max(1, Math.ceil(dx / (w / 2))),
      width = Math.max(1.3, Math.min((w / dx) * 0.7, 50)),
      bars = []
    const start = Math.floor(v.x0)
    for (let i = 0; i < Math.min(1800, dx / stride + 2); i++) {
      const x = start + i * stride,
        m = c.law.pdf(x)
      if (m <= 0 || !isFinite(m)) continue
      const yes = shade && included(mode, x, a, b)
      const height = Math.max(0.6, zero - py(m))
      bars.push(
        <rect
          key={i}
          x={px(x) - width / 2}
          width={width}
          y={zero - height}
          height={height}
          rx={Math.min(width / 5, 3)}
          fill={c.color}
          fillOpacity={yes ? 0.76 : 0.16}
          stroke={c.color}
          strokeWidth={current ? 1.7 : 1.35}
        />,
      )
    }
    return <g>{bars}</g>
  }
  const poly = path + 'L' + w + ' ' + zero + 'H0Z'
  return (
    <g>
      {plot === 'density' &&
        c.trace?.atoms?.map(({ x, mass }, i) => (
          <g key={i} fill={c.color}>
            <circle cx={px(x)} cy={zero} r={5} />
            <text x={px(x) + 6} y={zero - 12} fontSize={12}>
              {display(mass * 100, 3)}%
            </text>
          </g>
        ))}
      {current &&
        s.shade &&
        plot !== 'density' &&
        ranges.map(([l, r], i) => (
          <rect
            key={i}
            x={Math.max(l, 0)}
            width={Math.max(0, Math.min(r, w) - Math.max(l, 0))}
            y={py(1)}
            height={Math.max(0, zero - py(1))}
            fill={c.color}
            opacity={0.075}
          />
        ))}
      {shade && (
        <>
          <defs>
            <clipPath id="pick">
              {ranges.map(([l, r], i) => (
                <rect
                  key={i}
                  x={Math.max(l, 0)}
                  width={Math.max(0, Math.min(r, w) - Math.max(l, 0))}
                  height={scale.h}
                />
              ))}
            </clipPath>
            <linearGradient id="wash" x1="0" y1="0" x2="0" y2="1">
              <stop offset="0%" stopColor={c.color} stopOpacity=".33" />
              <stop offset="100%" stopColor={c.color} stopOpacity=".13" />
            </linearGradient>
            <pattern
              id="lines"
              width="8"
              height="8"
              patternUnits="userSpaceOnUse"
              patternTransform="rotate(32)"
            >
              <path d="M0 0V8" stroke={c.color} strokeOpacity=".17" strokeWidth="2" />
            </pattern>
          </defs>
          <g clipPath="url(#pick)">
            <path d={poly} fill="url(#wash)" />
            <path d={poly} fill="url(#lines)" />
          </g>
        </>
      )}
      <path
        d={path}
        fill="none"
        stroke={c.color}
        strokeWidth={current ? 3.2 : 2.6}
        strokeLinejoin="round"
        strokeLinecap="round"
      />
    </g>
  )
}
export function Plot({ s, curves, selected, update, action, full, expand }: Props) {
  const [ref, { w, h }] = useSize<HTMLDivElement>(),
    [hover, setHover] = useState<number | null>(null)
  const [pinned, pin] = useState<number | null>(null)
  const visible = useMemo(
    () => curves.filter((c) => c.visible).sort((a, b) => +(a.index === s.active) - +(b.index === s.active)),
    [curves, s.active],
  )
  // An event applies to the whole comparison, including tails beyond the selected series.
  const cutoffs = useMemo(() => {
    if (!selected.group || selected.group.count < 2) return selected.trace?.x
    const xs = visible.flatMap((c) => (c.trace?.discrete ? c.trace.x : []))
    return [...new Set(xs)].sort((a, b) => a - b)
  }, [selected, visible])
  const canLog = s.plot === 'density' && !!selected.trace && visible.every((c) => c.trace?.discrete)
  const logMass =
    canLog && (s.logMass ?? visible.some((c) => c.trace!.x.length > 120 && c.trace!.pdf.some((p) => p > 0.5)))
  const v = useMemo(() => {
    if (s.view && !!s.view.logMass === logMass) return s.view
    const box = autoView(visible.length ? visible : [selected], s.plot)
    if (logMass) {
      let floor = -3
      for (const c of visible)
        for (const p of c.trace!.pdf) if (p > 0) floor = Math.min(floor, Math.floor(Math.log10(p)))
      // Reserve space for the toolbar and cutoff handles. Pan to see
      // probabilities below the initial nine-decade window.
      const span = -Math.max(floor, -9)
      const unit = span / Math.max(1, h * 0.5, h - 165)
      box.y0 = -span - 84 * unit
      box.y1 = 81 * unit
      box.logMass = true
    }
    if (selected.trace?.discrete && box.x0 < 0 && box.x1 > 0 && w > 120) {
      const left = (-box.x0 * w) / (box.x1 - box.x0)
      const gap = w < 520 ? 51 : 72
      if (left < gap) box.x0 = (-gap * box.x1) / (w - gap)
    }
    return box
  }, [visible, selected, s.plot, s.view, w, h, logMass])
  const sc = useMemo(() => Scales(v, w, h), [v, w, h])
  const { px, py, ux, uy, dx, dy } = sc
  const allowed = s.shade && selected.visible
  const keys = (['a', 'b'] as const).filter(
    (k) => allowed && (k === 'b' ? s.mode !== 'right' : s.mode !== 'left'),
  )
  const drag = useRef<{ kind: 'a' | 'b' | 'pan'; x: number; y: number; v: View; moved: boolean } | null>(null)
  const [dragging, setDragging] = useState(false)
  const zoom = (factor: number, x = w / 2, y = py(0)) => {
    if ((factor < 1 && dx < 1e-8) || (factor > 1 && dx > 1e12)) return
    const mx = ux(x),
      my = uy(clamp(y, 0, h))
    update({
      view: {
        ...v,
        x0: mx + (v.x0 - mx) * factor,
        x1: mx + (v.x1 - mx) * factor,
        y0: my + (v.y0 - my) * factor,
        y1: my + (v.y1 - my) * factor,
      },
    })
  }
  const wheel = useRef(zoom)
  wheel.current = zoom
  useEffect(() => {
    const el = ref.current!
    function handle(e: WheelEvent) {
      if ((e.target as Element).closest('.pop')) return
      if (!e.ctrlKey && window.innerWidth <= 760) return
      e.preventDefault()
      const r = el.getBoundingClientRect()
      wheel.current(Math.exp(clamp(e.deltaY * 0.002, -0.5, 0.5)), e.clientX - r.left, e.clientY - r.top)
    }
    el.addEventListener('wheel', handle, { passive: false })
    return () => el.removeEventListener('wheel', handle)
  }, [])
  function start(e: Pointer<SVGElement>, kind: 'a' | 'b' | 'pan') {
    if (e.button !== 0) return
    e.stopPropagation()
    e.currentTarget.setPointerCapture(e.pointerId)
    drag.current = { kind, x: e.clientX, y: e.clientY, v, moved: false }
    setDragging(true)
    pin(null)
    setHover(null)
  }
  function moveBound(k: 'a' | 'b', x: number) {
    const cut = selected.f.discrete
      ? snap(cutoffs, x)
      : Number(x.toFixed(Math.max(2, Math.min(12, Math.ceil(-Math.log10(dx / w))))))
    update({
      [k]:
        s.mode === 'left' || s.mode === 'right' ? cut : k === 'a' ? Math.min(cut, s.b) : Math.max(s.a, cut),
    })
  }
  function move(e: Pointer<SVGSVGElement>) {
    const rect = e.currentTarget.getBoundingClientRect(),
      x = e.clientX - rect.left
    const d = drag.current
    if (!d) {
      setHover(e.pointerType === 'touch' || (e.target as Element).closest('[role=slider]') ? null : ux(x))
      return
    }
    if (Math.abs(e.clientX - d.x) + Math.abs(e.clientY - d.y) > 3) d.moved = true
    if (d.kind !== 'pan') moveBound(d.kind, ux(clamp(x, 0, w)))
    else if (d.moved) {
      const mx = ((d.x - e.clientX) / w) * dx,
        my = ((e.clientY - d.y) / h) * dy
      update({ view: { ...d.v, x0: d.v.x0 + mx, x1: d.v.x1 + mx, y0: d.v.y0 + my, y1: d.v.y1 + my } })
    }
  }
  const trace = pinned ?? hover,
    tx = trace === null ? null : selected.f.discrete ? snap(selected.trace?.x, trace) : trace
  const ty = tx === null ? null : read(selected, s.plot, tx)
  const traceOn =
    tx !== null &&
    ty !== null &&
    Number.isFinite(ty) &&
    px(tx) >= 0 &&
    px(tx) <= w &&
    selected.visible &&
    !dragging
  const textC =
    s.plot === 'density' ? (selected.f.discrete ? 'PMF' : 'PDF') : s.plot === 'cdf' ? 'CDF' : 'Survival'
  const overlap = keys.length === 2 && px(s.b) - px(s.a) < 54
  return (
    <div className="plot" ref={ref}>
      <svg
        data-export=""
        role="group"
        aria-label="Interactive distribution graph"
        viewBox={'0 0 ' + w + ' ' + h}
        width={w}
        height={h}
        style={{
          touchAction: 'none',
          display: 'block',
          cursor: dragging ? 'grabbing' : 'crosshair',
          userSelect: 'none',
        }}
        onPointerDown={(e) => start(e, 'pan')}
        onPointerMove={move}
        onPointerLeave={() => setHover(null)}
        onPointerUp={(e) => {
          const d = drag.current
          if (d?.kind === 'pan' && !d.moved) pin(ux(e.clientX - e.currentTarget.getBoundingClientRect().left))
          drag.current = null
          setDragging(false)
        }}
        onPointerCancel={() => {
          drag.current = null
          setDragging(false)
        }}
        onDoubleClick={() => {
          update({ view: null })
          pin(null)
        }}
      >
        <rect fill="white" width={w} height={h} />
        <Grid
          scale={sc}
          grid={s.grid}
          labels={s.labels}
          discrete={selected.f.discrete && !selected.trace?.x.some((v) => !Number.isInteger(v))}
          avoid={keys.map((k) => px(s[k]))}
        />
        {visible.map((c) => (
          <SeriesPlot key={c.index} c={c} s={s} scale={sc} current={c.index === s.active} />
        ))}
        {s.marks &&
          visible.map(
            (c) =>
              isFinite(c.law.mean) && (
                <g key={c.index} stroke={c.color}>
                  <line
                    x1={px(c.law.mean)}
                    x2={px(c.law.mean)}
                    y1={65}
                    y2={py(0)}
                    strokeDasharray="3 5"
                    strokeWidth="1.5"
                  />
                  <text stroke="none" fill={c.color} x={px(c.law.mean) + 6} y={80} fontSize={13}>
                    μ
                  </text>
                </g>
              ),
          )}
        {keys.map((k) => {
          const x = s[k],
            cx = px(x),
            cy = clamp(py(0), 12, h - 40),
            top = py(read(selected, s.plot, x) || 0),
            col = selected.color
          const label = display(x, 4),
            width = Math.max(35, label.length * 8.2 + 16),
            shift = overlap ? (k === 'a' ? -width * 0.52 : width * 0.52) : 0
          if (cx < 0 || cx > w) return null
          return (
            <g
              key={k}
              transform={'translate(' + cx + ' 0)'}
              style={{ cursor: 'ew-resize' }}
              role="slider"
              aria-label={k === 'a' ? 'Lower cutoff' : 'Upper cutoff'}
              aria-valuenow={x}
              aria-valuemin={Math.min(v.x0, x)}
              aria-valuemax={Math.max(v.x1, x)}
              tabIndex={0}
              onPointerDown={(e) => start(e, k)}
              onKeyDown={(e) => {
                if (['ArrowLeft', 'ArrowRight'].includes(e.key)) {
                  e.preventDefault()
                  moveBound(
                    k,
                    selected.f.discrete
                      ? snap(cutoffs, x, (e.key === 'ArrowLeft' ? -1 : 1) * (e.shiftKey ? 10 : 1))
                      : x +
                          (e.key === 'ArrowLeft' ? -1 : 1) * (tickStep(dx, 8) * 0.01) * (e.shiftKey ? 10 : 1),
                  )
                }
              }}
            >
              {s.plot !== 'density' && (
                <>
                  <line
                    x1={clamp(px(0), 0, w) - cx}
                    x2="0"
                    y1={top}
                    y2={top}
                    stroke={col}
                    strokeDasharray="4 4"
                  />
                  <circle cy={top} r={4.5} fill={col} stroke="#fff" strokeWidth="1.5" />
                </>
              )}
              <line y1={top} y2={cy} stroke={col} strokeWidth="1.9" strokeDasharray="5 4" />
              <line y1={Math.min(top, cy - 24)} y2={cy + 29} stroke="transparent" strokeWidth="25" />
              <circle cy={cy} r="12" fill={col} fillOpacity=".15" />
              <circle cy={cy} r="7" fill="#fff" stroke={col} strokeWidth="3" />
              <g transform={'translate(' + shift + ' ' + (cy + 15) + ')'}>
                <rect rx={6} width={width} x={-width / 2} height="24" fill={col} />
                <text
                  y={16}
                  fill="#fff"
                  textAnchor="middle"
                  fontSize={12.5}
                  fontWeight="600"
                  fontFamily="Inter Variable, Arial, sans-serif"
                >
                  {label}
                </text>
              </g>
            </g>
          )
        })}
        {traceOn && (
          <g data-omit="" pointerEvents="none">
            <line x1={px(tx)} x2={px(tx)} y1={py(ty)} y2={py(0)} stroke="#7c89a1" strokeDasharray="4 4" />
            <circle cx={px(tx)} cy={py(ty)} r={5} fill={selected.color} stroke="white" strokeWidth="2" />
          </g>
        )}
      </svg>
      {traceOn && (
        <div
          className="trace-card"
          style={{
            left: clamp(px(tx) + (px(tx) > w - 175 ? -163 : 15), 5, w - 156),
            top: clamp(py(ty) - 65, 64, h - 99),
            pointerEvents: pinned === null ? 'none' : 'auto',
          }}
          onClick={() => {
            pin(null)
            setHover(null)
          }}
        >
          <div>
            x <b>{display(tx, 4)}</b>
          </div>
          <div>
            {selected.trace ? selected.id + ' ' + textC : textC}
            <b>{display(ty, 6)}</b>
          </div>
          {visible
            .filter((c) => c !== selected && c.trace && c.f.discrete === selected.f.discrete)
            .map((c) => (
              <div key={c.id} style={{ color: c.color }}>
                {c.id}
                <b>{display(read(c, s.plot, tx), 6)}</b>
              </div>
            ))}
          {s.plot === 'density' && (
            <div>
              CDF<b>{display(selected.law.cdf(tx), 6)}</b>
            </div>
          )}
        </div>
      )}
      <div className="plot-tools" onPointerEnter={() => setHover(null)}>
        <div className="float switches">
          {(['density', 'cdf', 'sf'] as const).map((p, i) => (
            <button
              key={p}
              aria-pressed={s.plot === p}
              onClick={() => {
                pin(null)
                update({ plot: p, view: null })
              }}
            >
              {[selected.f.discrete ? 'Mass' : 'Density', 'Cumulative', 'Survival'][i]}
            </button>
          ))}
        </div>
        <div className="plot-actions">
          {action}
          <div className="float">
            <Pop label="Plot settings" trigger={<SlidersHorizontal size={17} />} keep>
              <small>Plot settings</small>
              {(['grid', 'labels', 'marks', 'shade'] as const).map((k, i) => (
                <button key={k} aria-pressed={s[k]} onClick={() => update({ [k]: !s[k] })}>
                  {['Grid lines', 'Axis labels', 'Mean line', 'Probability region'][i]}
                  {s[k] && <Check size={15} style={{ marginLeft: 'auto', color: 'var(--blue)' }} />}
                </button>
              ))}
              <hr />
              <button onClick={() => update({ view: null })}>
                <ScanLine size={15} />
                Fit to curves
              </button>
            </Pop>
            <div className="divider" />
            <button className="ico" title={full ? 'Show controls' : 'Expand plot'} onClick={expand}>
              {full ? <Minimize2 size={17} /> : <Maximize2 size={17} />}
            </button>
          </div>
        </div>
      </div>
      <div className="zoom-stack" onPointerEnter={() => setHover(null)}>
        {canLog && (
          <button
            className="float ico log-mass"
            aria-label="Log probability scale"
            title="Log probability scale"
            aria-pressed={logMass}
            onClick={() => update({ logMass: !logMass, view: null })}
          >
            Log
          </button>
        )}
        <div className="float">
          <button className="ico" aria-label="Zoom in" onClick={() => zoom(0.78)}>
            <Plus size={19} />
          </button>
          <button aria-label="Zoom out" className="ico" onClick={() => zoom(1 / 0.78)}>
            <Minus size={19} />
          </button>
        </div>
        <button
          aria-label="Reset view"
          title="Reset view"
          className="float ico"
          onClick={() => {
            pin(null)
            update({ view: null })
          }}
        >
          <House size={17} />
        </button>
      </div>
    </div>
  )
}
