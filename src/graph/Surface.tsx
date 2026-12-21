import { useLayoutEffect, useMemo, useRef } from 'react'
import { type Camera, type Result, type Row, pretty } from './engine'
import { type Point, spacing, ticks } from './geometry'

type Vertex = { x: number; y: number; z: number }
type Projected = Vertex & Point & { depth: number; data: Vertex }
type Scene = {
  rows: Row[]
  results: Result[]
  cam: Camera
  w: number
  h: number
  grid: boolean
  axes: boolean
}
function sample(rows: Row[], results: Result[], span: number) {
  const values: number[] = []
  const layers = results.flatMap((r, i) => {
    if (rows[i].hidden || (r.kind !== 'surface' && r.kind !== 'curve') || !r.evaluate) return []
    return [{ index: i, fn: r.evaluate, mask: r.mask }]
  })
  const density = layers.length > 2 ? 44 : 68
  const meshes = layers.map(({ index, fn, mask }) => {
    const mesh: Vertex[][] = []
    for (let u = 0; u <= density; u++) {
      mesh[u] = []
      for (let v = 0; v <= density; v++) {
        const x = span * ((2 * u) / density - 1),
          y = span * ((2 * v) / density - 1)
        const z = mask && !mask(x, y, 0) ? NaN : fn(x, y, 0)
        if (Number.isFinite(z)) values.push(z)
        mesh[u].push({ x, y, z })
      }
    }
    return { mesh, index }
  })
  values.sort((a, b) => a - b)
  const min = values[0] ?? 0,
    max = values[values.length - 1] ?? 1
  const mid = (min + max) / 2
  const range = Math.max(max - min, Math.abs(mid) * 1e-8, 1e-8)
  return { meshes, mid, range, density, values: values.length }
}

function draw(context: CanvasRenderingContext2D, scene: Scene, model: ReturnType<typeof sample>) {
  const { w, h, rows, cam, axes, grid } = scene
  const { range, mid, meshes, density } = model
  const { span, az, el, zoom } = cam
  const cx = w / 2,
    cy = h * 0.49
  const size = Math.min(w * 0.285, h * 0.278) * zoom
  const [cosAz, sinAz, cosEl, sinEl] = [Math.cos(az), Math.sin(az), Math.cos(el), Math.sin(el)]
  const scaleZ = 1.5
  const floor = mid - 0.55 * range
  const project = (point: Vertex): Projected => {
    const x = point.x / span,
      y = point.y / span,
      z = ((point.z - mid) / range) * scaleZ
    const front = x * cosAz + y * sinAz
    return {
      x: cx + size * (y * cosAz - x * sinAz),
      y: cy + size * (front * sinEl - z * cosEl),
      z,
      depth: front * cosEl + z * sinEl,
      data: point,
    }
  }
  const pos = (x: number, y: number, z = floor) => project({ x, y, z })
  context.fillStyle = 'white'
  context.fillRect(0, 0, w, h)
  function path(points: Point[], color: string, line: number, fill?: string) {
    context.beginPath()
    points.forEach(({ x, y }, i) => {
      if (i === 0) context.moveTo(x, y)
      else context.lineTo(x, y)
    })
    if (fill) {
      context.closePath()
      context.fillStyle = fill
      context.fill()
    }
    context.strokeStyle = color
    context.lineWidth = line
    context.stroke()
  }
  function text(label: string, p: Point, offsetX = 0, offsetY = 0, name = false) {
    context.fillStyle = name ? '#2a3751' : '#626e85'
    context.font = name ? 'italic 18px Georgia' : '12px "Inter Variable", sans-serif'
    context.textAlign = 'center'
    context.fillText(label, p.x + offsetX, p.y + offsetY)
  }
  const xside = span * Math.sign(cosAz),
    yside = span * Math.sign(sinAz)
  const gridStep = spacing((size / span) * 2)
  const edge = ticks(-span, span, gridStep)
  if (grid) {
    path([pos(-span, -span), pos(span, -span), pos(span, span), pos(-span, span)], '#c0cbdf', 1, '#f9fbfe')
    for (const n of edge) {
      path([pos(n, -span), pos(n, span)], '#dce4ef', 1)
      path([pos(-span, n), pos(span, n)], '#dce4ef', 1)
    }
  }
  if (axes) {
    path([pos(-span, yside), pos(xside, yside), pos(xside, -yside)], '#94a1b6', 1.25)
    path([pos(-xside, -yside), pos(-xside, -yside, mid + 0.6 * range)], '#94a1b6', 1.25)
    const zStep = spacing((size * scaleZ) / range)
    for (const z of ticks(floor, mid + 0.6 * range, zStep)) {
      const pin = pos(-xside, -yside, z)
      path([pin, { x: pin.x - 5, y: pin.y }], '#94a1b6', 1)
      text(pretty(z, 3), pin, -24, 4)
    }
    text('z', pos(-xside, -yside, mid + 0.6 * range), 0, -9, true)
    for (const n of edge) {
      if (Math.abs(n / span) > 0.98) continue
      if (Math.abs(sinAz) > 0.3) text(pretty(n, 3), pos(n, yside * 1.08), 0, 11)
      if (Math.abs(cosAz) > 0.3) text(pretty(n, 3), pos(xside * 1.08, n), 0, 11)
    }
    text('x', pos(0, yside * 1.25), 0, 14, true)
    text('y', pos(xside * 1.25, 0), 0, 14, true)
  }
  const picks: Projected[] = []
  const faces: {
    depth: number
    points: Projected[]
    color: string
    edgeColor: string
    u: number
    v: number
  }[] = []
  for (const { mesh, index } of meshes) {
    const verts = mesh.map((line) => line.map(project))
    const color = rows[index].color
    const rgb = [1, 3, 5].map((i) => parseInt(color.slice(i, i + 2), 16))
    for (let u = 0; u < density; u++) {
      for (let v = 0; v < density; v++) {
        const a = verts[u][v],
          b = verts[u + 1][v],
          c = verts[u + 1][v + 1],
          d = verts[u][v + 1]
        const z = (a.z + b.z + c.z + d.z) / 4
        if (!Number.isFinite(z)) continue
        const norm = z / scaleZ + 0.5
        const slope = (c.z - a.z) * density
        const light = 0.74 - 0.69 * norm + 0.1 * Math.tanh(slope)
        const mixed = rgb.map((channel) => Math.round(channel + (255 - channel) * light))
        faces.push({
          depth: (a.depth + b.depth + c.depth + d.depth) / 4,
          points: [a, b, c, d],
          color: 'rgb(' + mixed.join(',') + ')',
          edgeColor: color + '88',
          u,
          v,
        })
      }
    }
  }
  faces.sort((a, b) => a.depth - b.depth)
  context.lineJoin = 'round'
  for (const { points, color, edgeColor, u, v } of faces) {
    const [a, b, c, d] = points
    path(points, color, 1, color)
    if (u % 2 === 0) path(cosAz > 0 ? [a, d] : [b, c], edgeColor, 0.81)
    if (v % 2 === 0) path(sinAz > 0 ? [a, b] : [c, d], edgeColor, 0.81)
    picks.push(a)
  }
  return picks
}
export function Surface({ scene, hover }: { scene: Scene; hover: Point | null }) {
  const { w, h, rows, results, cam } = scene
  const model = useMemo(() => sample(rows, results, cam.span), [rows, results, cam.span])
  const canvas = useRef<HTMLCanvasElement>(null)
  const picks = useRef<Projected[]>([])
  useLayoutEffect(() => {
    const target = canvas.current
    if (!target) return
    const ratio = Math.min(3, window.devicePixelRatio || 1.5)
    target.width = Math.round(w * ratio)
    target.height = Math.round(h * ratio)
    const ctx = target.getContext('2d')
    if (!ctx) return
    ctx.scale(ratio, ratio)
    picks.current = draw(ctx, scene, model)
  }, [scene, model, w, h])
  let tip: Projected | undefined
  if (hover) {
    let best = 16
    for (const pick of picks.current) {
      const distance = Math.hypot(pick.x - hover.x, pick.y - hover.y)
      if (distance < best + 0.4) {
        best = distance
        tip = pick
      }
    }
  }
  return (
    <>
      <canvas
        aria-label="Surface plot, drag to rotate"
        data-export=""
        ref={canvas}
        style={{ width: w, height: h }}
      />
      {tip && (
        <div className="sg-surface-tip" style={{ left: tip.x, top: tip.y }}>
          <div style={{ transform: tip.x > w / 2 ? 'translateX(calc(-100% - 24px))' : undefined }}>
            x {pretty(tip.data.x, 4)} · y {pretty(tip.data.y, 4)}
            <br />z {pretty(tip.data.z, 5)}
          </div>
        </div>
      )}
      {!model.values && <span className="sg-empty">Enter a surface like z = x² − y²</span>}
    </>
  )
}
