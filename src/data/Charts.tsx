import { useId, useLayoutEffect, useRef, useState, type ReactNode } from 'react'
import {
  format,
  histogram,
  type Point,
  type Summary,
  type Fitted,
  type Inference,
  type regress,
} from './analysis'

const blue = '#315efb',
  orange = '#e36b32',
  ink = '#23314e',
  muted = '#67758d',
  grid = '#e9edf4'
type Pair = [number, number]
type Scale = (v: number) => number
type Axes = { x: Scale; y: Scale; L: number; R: number; T: number; B: number }
type Hover = { x: number; y: number; text: string; row?: number }
type Highlight = { row?: number; onRow?: (i: number) => void }
const sequence = (lo: number, hi: number, n = 300) =>
  Array.from({ length: n + 1 }, (_, i) => lo + ((hi - lo) * i) / n)
function extent(values: number[], pct = 0.08): Pair {
  let lo = Infinity,
    hi = -Infinity
  for (const x of values)
    if (Number.isFinite(x)) {
      lo = Math.min(lo, x)
      hi = Math.max(hi, x)
    }
  if (lo > hi) return [0, 1]
  const pad = lo < hi ? (hi - lo) * pct : Math.max(1, Math.abs(lo) * 0.1)
  return [lo - pad, hi + pad]
}
function ticks([lo, hi]: Pair, count: number) {
  const step = (hi - lo) / Math.max(count, 2)
  const base = 10 ** Math.floor(Math.log10(step))
  const inc = ([1, 2, 2.5, 5, 10].find((v) => v * base >= step) ?? 10) * base
  const out = []
  const first = Math.ceil(lo / inc)
  for (let i = 0; i < 80; i++) {
    const v = (first + i) * inc
    if (v > hi || !Number.isFinite(v)) break
    out.push(v)
  }
  return out
}
function line(values: number[], x: Scale, y: Scale, f: Scale) {
  let drawing = false
  return values
    .map((v) => {
      const yy = y(f(v))
      if (!Number.isFinite(yy)) {
        drawing = false
        return ''
      }
      const segment = (drawing ? 'L' : 'M') + x(v).toFixed(2) + ' ' + yy.toFixed(2)
      drawing = true
      return segment
    })
    .join('')
}

type FrameProps = Highlight & {
  title: string
  xDomain: Pair
  yDomain: Pair
  xLabel: string
  yLabel?: string
  hover?: Hover[]
  short?: boolean
  exportPlot?: boolean
  children: (a: Axes) => ReactNode
}

function Frame({
  title,
  xDomain,
  yDomain,
  xLabel,
  yLabel,
  hover = [],
  row,
  onRow,
  short = false,
  exportPlot = true,
  children,
}: FrameProps) {
  const ref = useRef<HTMLDivElement>(null)
  const clip = useId()
  const [size, resize] = useState({ w: 760, h: short ? 200 : 330 })
  const [cursor, move] = useState<Pair | null>(null)
  useLayoutEffect(() => {
    const el = ref.current!
    const observer = new ResizeObserver(([e]) => {
      const { width: w, height: h } = e.contentRect
      if (w > 0 && h > 0) resize({ w, h })
    })
    observer.observe(el)
    return () => observer.disconnect()
  }, [])
  const { w, h } = size
  const yt = yLabel ? ticks(yDomain, Math.floor((h - 58) / 42)) : []
  const L = yLabel ? Math.max(...yt.map((t) => format(t, 4).length * 7.4 + 16), 36) : 14,
    R = w - 18,
    T = yLabel ? 36 : 14,
    B = h - 46
  const x: Scale = (v) => L + ((R - L) * (v - xDomain[0])) / (xDomain[1] - xDomain[0])
  const y: Scale = (v) => B + ((T - B) * (v - yDomain[0])) / (yDomain[1] - yDomain[0])
  const focus =
    cursor && hover.length
      ? hover.reduce((a, b) => {
          const d = (p: Hover) => Math.hypot(x(p.x) - cursor[0], y(p.y) - cursor[1])
          return d(a) < d(b) ? a : b
        })
      : row == null
        ? undefined
        : hover.find((p) => p.row === row)
  const tx = focus
    ? Math.max(4, Math.min(w - 20 - focus.text.length * 7, x(focus.x) - 9 - focus.text.length * 3.5))
    : 0
  const ty = focus ? Math.max(4, y(focus.y) - 42) : 0
  return (
    <div ref={ref} className={'dt-frame' + (short ? ' dt-short' : '')}>
      <svg
        data-export={exportPlot ? '' : undefined}
        role="img"
        aria-label={title}
        viewBox={'0 0 ' + w + ' ' + h}
        width={w}
        height={h}
        fontFamily="Inter Variable, Arial, sans-serif"
        fontSize="11.5"
        fill={muted}
        onMouseMove={(e) => {
          if (hover.length) {
            const r = e.currentTarget.getBoundingClientRect()
            move([e.clientX - r.left, e.clientY - r.top])
          }
        }}
        onMouseLeave={() => move(null)}
        onClick={() => {
          if (focus?.row != null) onRow?.(focus.row)
        }}
      >
        <title>{title}</title>
        <rect width={w} height={h} fill="white" />
        <defs>
          <clipPath id={clip}>
            <rect x={L} y={T} width={R - L} height={B - T} />
          </clipPath>
        </defs>
        {yLabel && (
          <text x={L} y={15} fill={ink} fontWeight="550">
            {yLabel.slice(0, 32)}
          </text>
        )}
        {yt.map((v) => (
          <g key={v}>
            <path d={'M' + L + ' ' + y(v) + 'H' + R} stroke={v === 0 ? '#c3cddc' : grid} />
            <text x={L - 10} y={y(v) + 4} textAnchor="end">
              {format(v, 4)}
            </text>
          </g>
        ))}
        {ticks(xDomain, Math.floor((R - L) / 72)).map((v) => (
          <g key={v}>
            <path d={'M' + x(v) + ' ' + T + 'V' + B} stroke={grid} />
            <text x={x(v)} y={B + 19} textAnchor="middle">
              {format(v, 5)}
            </text>
          </g>
        ))}
        <path d={'M' + L + ' ' + B + 'H' + R} stroke="#c3cddc" />
        <text x={(L + R) / 2} y={h - 4} textAnchor="middle" fill={ink} fontWeight="550">
          {xLabel.slice(0, 42)}
        </text>
        <g clipPath={'url(#' + clip + ')'}>{children({ x, y, L, R, T, B })}</g>
        {focus && (
          <g data-omit="" style={{ pointerEvents: 'none' }}>
            <circle cx={x(focus.x)} cy={y(focus.y)} r="5" stroke="white" fill={orange} strokeWidth="1.5" />
            <rect x={tx} y={ty} width={focus.text.length * 7 + 18} height="26" fill={ink} rx="6" />
            <text x={tx + 9} y={ty + 17} fill="white" fontFamily="monospace" fontSize="11.5">
              {focus.text}
            </text>
          </g>
        )}
      </svg>
    </div>
  )
}

type HistProps = { s: Summary; requested: number; label: string; fit?: Fitted; interval?: Pair }
export function Histogram({ s, requested, label, fit, interval }: HistProps) {
  const bins = histogram(s, requested)
  const domain = extent([bins[0].x0, bins.at(-1)!.x1], 0.04)
  const curve = sequence(...domain)
  const height = (bin: (typeof bins)[number]) => (fit ? bin.density : bin.count)
  const maxY = Math.max(...bins.map(height), ...(fit ? curve.map(fit.law.pdf) : []))
  const hover = bins.map((b) => ({
    x: (b.x0 + b.x1) / 2,
    y: height(b),
    text: format(b.x0, 4) + ' to ' + format(b.x1, 4) + ' · ' + b.count,
  }))
  return (
    <Frame
      title={label + ' histogram'}
      xDomain={domain}
      yDomain={[0, maxY * 1.12]}
      xLabel={label}
      yLabel={fit ? 'Density' : 'Count'}
      hover={hover}
    >
      {({ x, y, B, T }) => (
        <>
          {bins.map((b, i) => (
            <rect
              key={i}
              x={x(b.x0) + 0.7}
              width={Math.max(0.5, x(b.x1) - x(b.x0) - 1.4)}
              y={y(height(b))}
              height={B - y(height(b))}
              rx="2"
              fill={blue}
              fillOpacity={interval && (b.x1 < interval[0] || b.x0 > interval[1]) ? 0.26 : fit ? 0.48 : 0.78}
            />
          ))}
          {fit && <path d={line(curve, x, y, fit.law.pdf)} fill="none" stroke={orange} strokeWidth="2.5" />}
          {interval &&
            interval.map((v, i) => (
              <path
                key={i}
                d={'M' + x(v) + ' ' + T + 'V' + B}
                stroke={orange}
                strokeDasharray="5 3"
                strokeWidth="2"
              />
            ))}
        </>
      )}
    </Frame>
  )
}

function sampleIndexes(n: number, cap: number) {
  if (n <= cap) return Array.from({ length: n }, (_, i) => i)
  return sequence(0, n - 1, cap - 1).map(Math.round)
}
export function BoxPlot({ s, label }: { s: Summary; label: string }) {
  const pts = sampleIndexes(s.n, 1500).map((i) => ({
    x: s.sorted[i],
    y: 0.25 + Math.sin(17 * i + 1) * 0.08,
    text: format(s.sorted[i]),
  }))
  return (
    <Frame title={label + ' box plot'} xDomain={extent(s.sorted)} yDomain={[0, 1]} xLabel={label} hover={pts}>
      {({ x, y }) => (
        <>
          <line x1={x(s.lo)} x2={x(s.hi)} y1={y(0.64)} y2={y(0.64)} stroke={blue} strokeWidth={2} />
          {[s.lo, s.hi].map((v, i) => (
            <line key={i} x1={x(v)} x2={x(v)} y1={y(0.72)} y2={y(0.56)} stroke={blue} strokeWidth="2" />
          ))}
          <rect
            x={x(s.q1)}
            y={y(0.78)}
            width={x(s.q3) - x(s.q1)}
            height={y(0.5) - y(0.78)}
            strokeWidth={2}
            fill="#e1e9ff"
            stroke={blue}
            rx={4}
          />
          <line x1={x(s.median)} x2={x(s.median)} y1={y(0.78)} y2={y(0.5)} stroke={blue} strokeWidth={3} />
          <text x={x(s.median)} y={y(0.78) - 14} textAnchor="middle" fill={blue}>
            Median {format(s.median)}
          </text>
          {pts.map((p, i) => (
            <circle
              key={i}
              cx={x(p.x)}
              cy={y(p.y)}
              r={s.n > 300 ? 2 : 4}
              fill={p.x < s.lo || p.x > s.hi ? orange : blue}
              opacity=".6"
            />
          ))}
        </>
      )}
    </Frame>
  )
}
export function Empirical({ s, label, fit }: { s: Summary; label: string; fit?: Fitted }) {
  const domain = extent(s.sorted)
  const pts = sampleIndexes(s.n, 3000).map((i) => ({
    x: s.sorted[i],
    y: (i + 1) / s.n,
    text: format(s.sorted[i]) + ' · ' + format((i + 1) / s.n),
  }))
  return (
    <Frame
      title={label + ' empirical distribution'}
      xDomain={domain}
      yDomain={[0, 1.05]}
      xLabel={label}
      yLabel="Cumulative probability"
      hover={pts}
    >
      {({ x, y, L, R }) => {
        const d = 'M' + L + ' ' + y(0) + pts.map((p) => 'H' + x(p.x) + 'V' + y(p.y)).join('') + 'H' + R
        function fittedPath(f: Fitted) {
          if (f.family !== 'poisson' || domain[1] - domain[0] > 1000)
            return line(sequence(...domain), x, y, f.law.cdf)
          let path = 'M' + L + ' ' + y(f.law.cdf(domain[0]))
          for (let i = Math.ceil(domain[0]); i < domain[1]; i++) path += 'H' + x(i) + 'V' + y(f.law.cdf(i))
          return path + 'H' + R
        }
        return (
          <>
            <path d={d + 'V' + y(0) + 'Z'} fill={blue} fillOpacity=".08" />
            <path d={d} stroke={blue} strokeWidth="2" fill="none" />
            {fit && <path d={fittedPath(fit)} stroke={orange} strokeWidth="2" fill="none" />}
          </>
        )
      }}
    </Frame>
  )
}
export function QQPlot({ s, fit }: { s: Summary; fit: Fitted }) {
  const pts = sampleIndexes(s.n, 320).map((i) => {
    const x = fit.law.quantile((i + 0.5) / s.n),
      y = s.sorted[i]
    return { x, y, text: format(x) + ' · ' + format(y) }
  })
  const domain = extent(pts.flatMap((p) => [p.x, p.y]))
  return (
    <Frame
      title="Quantile comparison"
      xDomain={domain}
      yDomain={domain}
      xLabel="Theoretical quantile"
      yLabel="Sample quantile"
      hover={pts}
    >
      {({ x, y }) => (
        <>
          <line
            x1={x(domain[0])}
            x2={x(domain[1])}
            y1={y(domain[0])}
            y2={y(domain[1])}
            stroke={orange}
            strokeWidth="2"
          />
          {pts.map((p, i) => (
            <circle key={i} cx={x(p.x)} cy={y(p.y)} r={4} fill={blue} opacity=".7" />
          ))}
        </>
      )}
    </Frame>
  )
}
type ScatterProps = Highlight & {
  points: Point[]
  fit: ReturnType<typeof regress>
  xLabel: string
  yLabel: string
  residuals?: boolean
}
export function Scatter({ points, fit, xLabel, yLabel, residuals, row, onRow }: ScatterProps) {
  const xs = extent(
    points.map((p) => p.x),
    0,
  )
  const seq = sequence(...xs, 200)
  const trend = seq.map(fit.predict)
  const visible = residuals ? fit.residuals : points
  const domain = extent(
    visible.map((p) => p.y).concat(residuals ? [0] : trend.flatMap((p) => [p.lo, p.hi])),
    0.13,
  )
  const small = visible.length > 100
  const pts = sampleIndexes(visible.length, 2500).map((i) => visible[i])
  const selected = visible.find((p) => p.row === row)
  if (selected && !pts.includes(selected)) pts.push(selected)
  const hover = pts.map((p) => ({
    ...p,
    text: '#' + (p.row + 1) + ' · ' + format(p.x) + ' , ' + format(p.y),
  }))
  return (
    <Frame
      title={residuals ? 'Residual plot' : 'Regression of ' + yLabel + ' on ' + xLabel}
      xDomain={extent(xs, 0.06)}
      yDomain={domain}
      xLabel={xLabel}
      yLabel={residuals ? 'Residual' : yLabel}
      hover={hover}
      row={row}
      onRow={onRow}
    >
      {({ x, y, L, R }) => (
        <>
          {residuals ? (
            <line x1={L} x2={R} y1={y(0)} y2={y(0)} stroke={orange} strokeWidth="1.8" strokeDasharray="6 4" />
          ) : (
            <>
              <polygon
                points={seq
                  .map((u, i) => x(u) + ',' + y(trend[i].hi))
                  .concat(seq.map((u, i) => x(u) + ',' + y(trend[i].lo)).reverse())
                  .join(' ')}
                fill={blue}
                fillOpacity=".12"
              />
              <path
                d={line(seq, x, y, (v) => fit.predict(v).y)}
                stroke={blue}
                strokeWidth="2.5"
                fill="none"
              />
            </>
          )}
          {pts.map((p) => (
            <circle
              key={p.row}
              cx={x(p.x)}
              cy={y(p.y)}
              r={small ? 3 : 5.2}
              fill={blue}
              fillOpacity={small ? 0.55 : 0.85}
              stroke="white"
              strokeWidth={small ? 0 : 1.3}
            />
          ))}
        </>
      )}
    </Frame>
  )
}
export function Significance({ result: r }: { result: Inference }) {
  const chi = r.symbol === 'χ²'
  const { law, statistic: t, tail } = r
  const right = chi ? law.quantile(0.999) : Math.min(10, Math.max(4, law.quantile(0.999)))
  const domain: Pair = chi ? [(r.df ?? 0) > 30 ? law.quantile(0.0005) : 0, right] : [-right, right]
  const values = sequence(...domain, 700)
  const heights = values.map(law.pdf).filter(Number.isFinite)
  const cap = chi && r.df === 1 ? law.pdf(0.12) : Math.max(...heights)
  const bounds: Pair[] =
    tail === 'both'
      ? [
          [domain[0], -Math.abs(t)],
          [Math.abs(t), right],
        ]
      : tail === 'left'
        ? [[domain[0], t]]
        : [[t, right]]
  return (
    <Frame
      title={r.name + ' reference distribution'}
      xDomain={domain}
      yDomain={[0, cap * 1.13]}
      xLabel={r.symbol + ' statistic under H₀'}
      yLabel="Density"
    >
      {({ x, y, B, T }) => {
        const density = (v: number) => Math.min(law.pdf(v), cap * 1.3)
        const curve = line(values, x, y, density)
        const x0 = x(Math.max(domain[0], Math.min(right, t)))
        return (
          <>
            <path d={curve + 'V' + B + 'H' + x(domain[0]) + 'Z'} fill={blue} fillOpacity=".08" />
            {bounds.map(([a, b], i) => {
              const lo = Math.max(domain[0], a),
                hi = Math.min(right, b)
              return lo >= hi ? null : (
                <path
                  key={i}
                  d={line(sequence(lo, hi), x, y, density) + 'V' + B + 'H' + x(lo) + 'Z'}
                  fill={orange}
                  fillOpacity=".55"
                />
              )
            })}
            <path d={curve} fill="none" stroke={blue} strokeWidth="2.5" />
            <line x1={x0} x2={x0} y1={T + 23} y2={B} stroke={orange} strokeWidth={2} strokeDasharray="5 4" />
            <text
              x={x0 + (x0 > x((domain[0] + domain[1]) / 2) ? -7 : 7)}
              y={T + 15}
              textAnchor={x0 > x((domain[0] + domain[1]) / 2) ? 'end' : 'start'}
              fontWeight="650"
              fill="#b14b18"
            >
              {t < domain[0] ? '← ' : ''}
              {r.symbol} = {format(t)}
              {t > right ? ' →' : ''}
            </text>
          </>
        )
      }}
    </Frame>
  )
}

// Both laws use the same axes. Extra samples around each center preserve narrow posterior peaks.
export function PosteriorPlot({ result: r }: { result: import('./bayes').BayesResult }) {
  const { prior, posterior, low, high } = r
  const left = Math.min(prior.domain[0], posterior.domain[0], low)
  const right = Math.max(prior.domain[1], posterior.domain[1], high)
  const xs = sequence(left, right, 420)
  const inside = sequence(low, high, 220)
  for (const law of [prior, posterior]) {
    const radius = 4 * Math.sqrt(law.variance)
    xs.push(...sequence(Math.max(left, law.mean - radius), Math.min(right, law.mean + radius), 180))
  }
  xs.push(...inside)
  xs.sort((a, b) => a - b)
  function visiblePeak(law: typeof prior) {
    // A prior with a boundary singularity must not flatten the posterior on screen.
    const inset = Math.min((right - left) / 500, Math.sqrt(law.variance) / 25)
    const a = Number.isFinite(law.pdf(left)) ? left : left + inset
    const b = Number.isFinite(law.pdf(right)) ? right : right - inset
    return Math.max(...xs.map((x) => law.pdf(Math.max(a, Math.min(b, x)))).filter(Number.isFinite))
  }
  const cap = 1.13 * Math.max(visiblePeak(prior), visiblePeak(posterior))
  const priorDensity = (x: number) => Math.min(cap, prior.pdf(x))
  const posteriorDensity = (x: number) => Math.min(cap, posterior.pdf(x))
  const hover = xs.flatMap((x) => [
    { x, y: posteriorDensity(x), text: 'Posterior · ' + format(x) + ' , ' + format(posterior.pdf(x)) },
    { x, y: priorDensity(x), text: 'Prior · ' + format(x) + ' , ' + format(prior.pdf(x)) },
  ])
  return (
    <Frame
      title={'Prior and posterior for ' + r.parameter}
      xDomain={[left, right]}
      yDomain={[0, cap]}
      xLabel={r.parameter}
      yLabel="Density"
      hover={hover}
    >
      {({ x, y, B }) => (
        <>
          <path
            d={line(inside, x, y, posteriorDensity) + 'V' + B + 'H' + x(low) + 'Z'}
            fill={blue}
            fillOpacity=".14"
          />
          {[low, high].map((v, i) => (
            <line
              key={i}
              x1={x(v)}
              x2={x(v)}
              y1={y(posteriorDensity(v))}
              y2={B}
              stroke={blue}
              strokeWidth="1.5"
            />
          ))}
          <path
            d={line(xs, x, y, priorDensity)}
            stroke={orange}
            fill="none"
            strokeWidth="2.25"
            strokeDasharray="6 4"
          />
          <path d={line(xs, x, y, posteriorDensity)} stroke={blue} fill="none" strokeWidth="2.5" />
        </>
      )}
    </Frame>
  )
}
