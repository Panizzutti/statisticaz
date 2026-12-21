import type { Ranges } from './SliderRange'
import { z } from 'zod'
import { inflateSync, strFromU8 } from 'fflate'
import { initialData, type DataState } from './data/table'
import { initialGraph, type GraphState } from './graph/Graph'
import { initialDist, evaluate, type DistState } from './probability'

export type Simulation = {
  ranges?: Ranges
  source: string
  count: number
  seed: number
  target: string
  shown?: string[]
  plot?: DistState['plot']
  region?: Pick<DistState, 'mode' | 'a' | 'b'> & { p: number }
  revision?: 2
}
export const initialSimulation: Simulation = {
  source: 'm = 4\nv = 10\nX ~ Poisson(m)\nY ~ CMPmv(m, v)\nZ ~ GammaDiffPoissonMV(m, v)',
  shown: ['X', 'Y', 'Z'],
  revision: 2,
  region: { mode: 'between', a: 2, b: 6, p: 0.95 },
  count: 10000,
  seed: 42,
  target: 'X',
}
export type Page = 'dist' | 'graph' | 'data' | 'sim'
export type Project = {
  version: 1
  name: string
  page: Page
  dist: DistState
  graph: GraphState
  data: DataState
  sim: Simulation
}
export const fresh = (name = 'Untitled project'): Project => ({
  version: 1,
  name,
  page: 'sim',
  dist: initialDist,
  graph: initialGraph,
  data: initialData,
  sim: initialSimulation,
})

const n = z.number(),
  i = z.number().int(),
  yes = z.boolean(),
  color = z.string().regex(/^#[0-9a-f]{6}$/i)
const ranges = z
  .record(
    z.string().regex(/^[A-Za-z_]\w*$/),
    z.object({ lo: n, hi: n }).refine((r) => r.lo < r.hi && Number.isFinite(r.hi - r.lo)),
  )
  .optional()
const view = z.object({ x: n, y: n, span: n.positive(), spanY: n.positive().optional() })
const row = z.object({
  expr: z.string().max(2000),
  color,
  lo: n.optional(),
  hi: n.optional(),
  step: n.optional(),
  hidden: yes.optional(),
  dashed: yes.optional(),
})
const schema = z.object({
  version: z.literal(1),
  name: z.string().max(95),
  page: z.enum(['dist', 'graph', 'data', 'sim']),
  dist: z
    .object({
      list: z
        .array(z.object({ id: z.string(), color, visible: yes, ranges, values: z.array(n).max(5) }))
        .min(1)
        .max(6),
      active: i.min(0),
      mode: z.enum(['between', 'left', 'right', 'outside']),
      a: n,
      b: n,
      plot: z.enum(['density', 'cdf', 'sf']),
      view: z
        .object({ x0: n, x1: n, y0: n, y1: n })
        .refine((v) => v.x1 > v.x0 && v.y1 > v.y0)
        .nullable(),
      grid: yes,
      labels: yes,
      marks: yes,
      shade: yes,
    })
    .refine((d) => d.active < d.list.length),
  graph: z.object({
    mode: z.enum(['2d', '3d']),
    rows: z.array(row).max(32),
    surfaces: z.array(row).max(32),
    view,
    startView: view.optional(),
    cam: z.object({ az: n, el: n, zoom: n.positive(), span: n.positive() }),
    grid: yes,
    axes: yes,
    marks: yes,
    degrees: yes,
    trace: yes,
  }),
  data: z
    .object({
      rows: z.array(z.array(z.string()).max(40)).max(100000),
      columns: z.array(z.string()).min(1).max(40),
      x: i.nonnegative(),
      y: i.nonnegative(),
      mode: z.enum(['explore', 'regression', 'inference', 'bootstrap', 'bayes']),
      chart: z.enum(['hist', 'box', 'ecdf', 'qq']),
      bins: i.min(0).max(1000),
      fit: z.enum(['none', 'normal', 'lognormal', 'exponential', 'uniform', 'poisson']),
      model: z.enum(['linear', 'quadratic', 'exponential', 'logarithmic', 'power']),
      residuals: yes,
      test: z.enum([
        'one',
        'oneZ',
        'twoZ',
        'welch',
        'paired',
        'proportion',
        'twoProportions',
        'goodness',
        'independence',
      ]),
      tail: z.enum(['left', 'right', 'both']),
      nullValue: z.string(),
      confidence: n.gt(0).lt(1),
      statistic: z.enum(['mean', 'median', 'sd']),
      draws: n,
      seed: n,
      totals: z
        .array(z.object({ n: z.string(), average: z.string(), sd: z.string(), successes: z.string() }))
        .length(2)
        .optional(),
      sigma: z.array(z.string()).length(2).optional(),
      predictAt: z.string().optional(),
      bayes: z
        .object({
          model: z.enum(['binomial', 'poisson', 'normal']),
          source: z.enum(['table', 'summary']),
          first: z.string(),
          second: z.string(),
          sigma: z.string(),
          n: z.string(),
          value: z.string(),
          threshold: z.string().optional(),
        })
        .optional(),
    })
    .refine(
      (d) =>
        d.x < d.columns.length &&
        d.y < d.columns.length &&
        d.rows.length * d.columns.length <= 100000 &&
        d.rows.every((r) => r.length === d.columns.length),
    ),
  sim: z.object({
    ranges,
    source: z.string().max(32768),
    count: n,
    seed: n,
    target: z.string(),
    revision: z.literal(2).optional(),
    shown: z.array(z.string()).max(64).optional(),
    plot: z.enum(['density', 'cdf', 'sf']).optional(),
    region: z
      .object({ mode: z.enum(['between', 'outside', 'left', 'right']), a: n, b: n, p: n.min(0).max(1) })
      .optional(),
  }),
})

/** Translate supported local v1.0/1.1 variable definitions to simulator notation. */
function legacy(input: unknown): Project {
  const doc = z
    .object({
      schema_version: z.enum(['1.0', '1.1']),
      title: z.string(),
      seed: i,
      nodes: z
        .array(
          z.object({
            id: z.string().regex(/^[A-Za-z][A-Za-z0-9_]*$/),
            family: z.string().nullish(),
            operation: z.string().nullish(),
            parameters: z.record(z.string(), z.union([n, z.array(n)])),
            parents: z.array(z.string().regex(/^[A-Za-z][A-Za-z0-9_]*$/)),
          }),
        )
        .max(64),
    })
    .parse(input)
  const params: Record<string, string[]> = {
    Normal: ['mu', 'sigma'],
    Uniform: ['low', 'high'],
    Exponential: ['rate'],
    Gamma: ['shape', 'scale'],
    Beta: ['alpha', 'beta'],
    Bernoulli: ['p'],
    Poisson: ['rate'],
    Binomial: ['n', 'p'],
    StudentT: ['df'],
    LogNormal: ['mu', 'sigma'],
    Weibull: ['shape', 'scale'],
    ChiSquared: ['df'],
    Bernstein: ['low', 'high', 'weights'],
    PointMass: ['value'],
  }
  const source = doc.nodes
    .map(({ id, family, parameters: p, operation: op, parents: [x, y] }) => {
      if (family && Object.hasOwn(params, family))
        return (
          id +
          ' ~ ' +
          (family === 'ChiSquared' ? 'ChiSquare' : family) +
          '(' +
          params[family].map((k) => JSON.stringify(p[k])).join(', ') +
          ')'
        )
      const expr: Record<string, string> = {
        square: x + '^2',
        sum: x + ' + ' + y,
        product: x + ' * ' + y,
        exp: 'exp(' + x + ')',
        abs: 'abs(' + x + ')',
        affine: 'affine(' + [x, p.scale, p.shift].join(', ') + ')',
        mixture: 'mixture(' + [x, y, p.weight].join(', ') + ')',
        truncate: 'truncate(' + [x, p.low, p.high].join(', ') + ')',
      }
      if (!op || !Object.hasOwn(expr, op)) throw Error('Unknown legacy operation')
      return id + ' = ' + expr[op]
    })
    .join('\n')
  return {
    ...fresh(doc.title.slice(0, 80)),
    page: 'sim',
    sim: { count: 10000, target: '', revision: 2, seed: doc.seed, source },
  }
}
export function readProject(value: unknown): Project {
  if (value && typeof value === 'object' && 'schema_version' in value) return legacy(value)
  const doc = schema.parse(value)
  doc.dist.list.forEach(evaluate)
  if (!doc.sim.revision) {
    if (
      doc.sim.source === 'X ~ Normal(0, 1)\nY = X^2' &&
      doc.sim.seed === 42 &&
      doc.sim.count === 10000 &&
      !doc.sim.target &&
      doc.name === 'Untitled project' &&
      doc.page === 'dist' &&
      JSON.stringify(doc.dist) === JSON.stringify(schema.shape.dist.parse(initialDist))
    ) {
      doc.sim = initialSimulation
      doc.page = 'sim'
    } else doc.sim.revision = 2
  }
  return doc
}

// Only refresh the untouched starter on automatic startup. Imports and explicit opens
// keep the exact saved comparison, even if it matches the old starter.
export function restoreProject(value: unknown): Project {
  const doc = readProject(value)
  const pair = 'm = 4\nv = 10\nX ~ GammaDifferenceMV(m, v)\nY ~ CMPmv(m, v)'
  const triple = 'm = 4\nv = 10\nX ~ Poisson(m)\nY ~ CMPmv(m, v)\nZ ~ GammaDifferenceMV(m, v)'
  const { source } = doc.sim
  if (source !== pair && source !== triple) return doc
  const shown = source === pair ? ['X', 'Y'] : ['X', 'Y', 'Z']
  const previous = schema.parse({ ...fresh(), sim: { ...initialSimulation, source, shown } })
  return JSON.stringify(doc) === JSON.stringify(previous) ? fresh() : doc
}

export function fromLink(hash: string) {
  if (hash.length > 32000) throw Error()
  const bytes = Uint8Array.from(atob(hash.slice(6).replaceAll('-', '+').replaceAll('_', '/')), (c) =>
    c.charCodeAt(0),
  )
  return readProject(JSON.parse(strFromU8(inflateSync(bytes, { out: new Uint8Array(650000) }))))
}
export type RecordEntry = { id: string; saved: number; doc: Project }
let db: Promise<IDBDatabase> | undefined
function connection() {
  return (db ??= new Promise<IDBDatabase>((resolve, reject) => {
    const req = indexedDB.open('statisticaz-workspaces', 1)
    req.onupgradeneeded = () => req.result.createObjectStore('projects', { keyPath: 'id' })
    req.onsuccess = () => resolve(req.result)
    req.onerror = () => reject(req.error)
  }))
}
export async function savedProjects(): Promise<RecordEntry[]> {
  const database = await connection()
  return new Promise((resolve, reject) => {
    const req = database.transaction('projects').objectStore('projects').getAll()
    req.onsuccess = () => resolve(req.result.sort((a, b) => b.saved - a.saved))
    req.onerror = () => reject(req.error)
  })
}
export async function saveProject(id: string, doc: Project) {
  const database = await connection()
  return new Promise<void>((resolve, reject) => {
    const tx = database.transaction('projects', 'readwrite')
    tx.oncomplete = () => resolve()
    tx.onabort = () => reject(tx.error)
    tx.objectStore('projects').put({ id, saved: Date.now(), doc })
  })
}
