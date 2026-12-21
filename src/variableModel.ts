import { familyExpander, args, definesLaw, lawMethods } from './families'
import { simulate, type Column } from './models'
import { analyzeVariable, queryVariable, type VariableAnalysis } from './variableAnalysis'
import type { Simulation } from './projects'
import type { Region } from './probability'

type Method = VariableAnalysis['method']
type Scalar = { line: number; value: number; method: Method; detail: string }
type Calculation = { line: number; fn: string; parts: string[]; given?: string }
type Input = Pick<Simulation, 'source' | 'seed' | 'count'>
export type VariableResult = {
  rows: VariableAnalysis[]
  scalars: Scalar[]
  issues?: { line: number; message: string }[]
}
export type RangeQuery = { a: number; b: number; mode: Region; p: number }
export type VariableQuery = ReturnType<typeof queryVariable> & {
  name: string
  region: RangeQuery
  others: { name: string; probability: number }[]
}
export type Incoming =
  ({ type: 'define' } & Input) | { type: 'query'; target: string; shown: string[]; region?: RangeQuery }
export type Outgoing =
  | { type: 'model'; data: VariableResult }
  | { type: 'value'; data: VariableQuery }
  | { type: 'error'; error: string }
const identifier = /^[a-zA-Z_]\w*$/
export const queryRE =
  /^\s*(P|Pr|E|mean|expectation|variance|var|sd|stdev|median|quantile|Q|pdf|pmf|cdf|sf|cov|corr)\s*\((.*)\)\s*$/i

function prepare(s: string, issue: (line: number, message: string) => void) {
  const expand = familyExpander()
  const queries: Calculation[] = []
  const objects = new Set<string>()
  const lines = s.split(/\r?\n/)
  const names = new Set(lines.map((l) => l.trim().match(/^[a-zA-Z_]\w*/)?.[0]))
  let seq = 0
  // Synthesized columns use the model's own expression evaluator and aligned draws.
  function ref(expr: string) {
    if (identifier.test(expr) && names.has(expr)) return expr
    let name
    do name = '__query' + seq++
    while (names.has(name))
    names.add(name)
    helpers.push(name + ' = ' + expr)
    return name
  }
  const helpers: string[] = [],
    helperLines: number[] = []
  const clean = lines.map((l, i) => {
    try {
      const bare = l.split('#')[0]
      if (bare.length > 1024) throw Error('Limit each line to 1,024 characters.')
      let expanded = expand(bare)
      const def = expanded.match(/^\s*(\w+)\s*=\s*(\w+)\s*\((.*)\)\s*$/)
      if (def && definesLaw(def[2], args(def[3]).length)) objects.add(def[1])
      const call = expanded.match(/^\s*(\w+)(?:\.(\w+))?\s*\((.*)\)\s*$/)
      if (call && (call[2] || objects.has(call[1]))) {
        const method = call[2]?.toLowerCase() || 'pdf'
        if (!lawMethods.includes(method)) throw Error('Use a method such as .pdf(x) or .cdf(x).')
        expanded = method + '(' + call[1] + (call[3].trim() ? ', ' + call[3] : '') + ')'
      }
      const match = expanded.match(queryRE)
      if (!match) return expanded
      const fn = match[1].toLowerCase(),
        line = i + 1
      const [exp, cond, ...extra] = match[2].split('|')
      if (extra.length || cond?.trim() === '') throw Error('Use a single condition after |.')
      const parts = args(exp),
        needs2 = ['cov', 'corr', 'quantile', 'q', 'pdf', 'pmf', 'cdf', 'sf'].includes(fn)
      if (parts.length !== (needs2 ? 2 : 1) || parts.some((p) => !p))
        throw Error('Check the arguments of ' + match[1] + '.')
      queries.push({ line, fn, parts: parts.map(ref), given: cond ? ref(cond.trim()) : undefined })
      while (helperLines.length < helpers.length) helperLines.push(line)
      return ''
    } catch (e) {
      issue(i + 1, (e as Error).message)
      return ''
    }
  })
  return {
    lineCount: lines.length,
    helperLines,
    source: [...clean, ...helpers].join('\n'),
    queries,
    helpers: helpers.map((h) => h.split(' ')[0]),
  }
}
function probabilityIndicator(x: number) {
  if (x !== 0 && x !== 1) throw Error('Use an event such as X > 0 inside P or after |.')
  return x === 1
}
function empiricalMoment(v: number[]) {
  let m = 0,
    ss = 0
  for (let i = 0; i < v.length; i++) {
    const d = v[i] - m
    m += d / (i + 1)
    ss += d * (v[i] - m)
  }
  return { m, variance: ss / v.length }
}
function compute({ fn, line, parts, given }: Calculation, byName: Map<string, Column>): Scalar {
  const get = (name: string) => {
    const c = byName.get(name)
    if (!c) throw Error('Define ' + name + ' first.')
    return c
  }
  const u = get(parts[0]),
    v = parts[1] ? get(parts[1]) : undefined
  const cond = given ? get(given).values.map(probabilityIndicator) : undefined
  const filter = (c: Column) => (cond ? c.values.filter((_, i) => cond[i]) : c.values)
  const xs = filter(u)
  if (xs.length === 0) throw Error('No draws met this condition. Check the event or increase the draw count.')
  const law = cond ? undefined : u.exact
  const monteCarlo = (value: number): Scalar => ({
    line,
    value,
    method: 'empirical',
    detail: xs.length.toLocaleString() + (cond ? ' matching draws' : ' draws'),
  })
  function direct(value: number): Scalar {
    return {
      line,
      value,
      method: u.numerical ? 'numeric' : 'analytic',
      detail: u.numerical ? 'Numerical evaluation' : 'Distribution formula',
    }
  }
  if (fn === 'cov' || fn === 'corr') {
    const ys = filter(v!)
    const a = empiricalMoment(xs),
      b = empiricalMoment(ys)
    const cov = xs.reduce((s, x, i) => s + (x - a.m) * (ys[i] - b.m), 0) / xs.length
    return monteCarlo(
      fn === 'cov' ? cov : Math.max(-1, Math.min(1, cov / Math.sqrt(a.variance * b.variance))),
    )
  }
  if (v) {
    const n = v.constant
    if (n === undefined) throw Error('The second argument must be a fixed number.')
    if (fn === 'q' || fn === 'quantile') {
      if (n < 0 || n > 1) throw Error('A quantile probability must be between 0 and 1.')
      if (law) return direct(law.quantile(n))
      const sorted = xs.slice().sort((a, b) => a - b)
      return monteCarlo(sorted[Math.max(0, Math.ceil(n * xs.length) - 1)])
    }
    if (fn === 'pdf' || fn === 'pmf') {
      if (fn === 'pmf' && !u.discrete) throw Error('Use pdf for a density.')
      if (law) return direct(law.pdf(n))
      if (!u.discrete)
        throw Error('This density is estimated. Inspect the curve or query a probability interval.')
      return monteCarlo(xs.filter((x) => x === n).length / xs.length)
    }
    if (law) return direct(fn === 'cdf' ? law.cdf(n) : law.sf(n))
    return monteCarlo(xs.filter((x) => (fn === 'cdf' ? x <= n : x > n)).length / xs.length)
  }
  if (fn === 'p' || fn === 'pr') {
    xs.forEach(probabilityIndicator)
    if (law && (law.quantile(0) < 0 || law.quantile(1) > 1 || !u.discrete))
      throw Error('Use a comparison, for example P(X > 0).')
  }
  if (fn === 'median') {
    if (law) return direct(law.quantile(0.5))
    return monteCarlo(xs.slice().sort((a, b) => a - b)[Math.ceil(xs.length * 0.5) - 1])
  }
  const take = (m: number, v: number) =>
    fn === 'var' || fn === 'variance' ? v : fn === 'sd' || fn === 'stdev' ? Math.sqrt(v) : m
  if (law) return direct(take(law.mean, law.variance))
  const moments = empiricalMoment(xs)
  return monteCarlo(take(moments.m, moments.variance))
}
export function buildModel({ source, count, seed }: Input) {
  const issues = new Map<number, string>()
  const issue = (line: number, message: string) => {
    if (!issues.has(line)) issues.set(line, message)
  }
  const prep = prepare(source, issue)
  const columns = simulate(prep.source, count, seed, (line, msg) =>
    issue(prep.helperLines[line - prep.lineCount - 1] ?? line, msg),
  )
  const byName = new Map(columns.map((c) => [c.name, c]))
  const rows: VariableAnalysis[] = []
  for (const c of columns) {
    if (prep.helpers.includes(c.name)) continue
    try {
      rows.push(analyzeVariable(c))
    } catch (e) {
      issue(c.line ?? 1, (e as Error).message)
    }
  }
  const scalars: Scalar[] = []
  for (const q of prep.queries) {
    if (issues.has(q.line)) continue
    try {
      scalars.push(compute(q, byName))
    } catch (e) {
      issue(q.line, (e as Error).message)
    }
  }
  const data: VariableResult = {
    rows,
    scalars,
    issues: [...issues].map(([line, message]) => ({ line, message })).sort((a, b) => a.line - b.line),
  }
  function query(name: string, region?: RangeQuery, shown: string[] = []): VariableQuery {
    const c = byName.get(name)!
    if (!c) throw Error('Select a defined variable.')
    if (!region) {
      const q = (p: number) => queryVariable(c, { a: 0, b: 0, p, mode: 'between' }).quantile
      region = { a: q(0.16), b: q(0.84), mode: 'between', p: 0.95 }
    }
    const others = shown
      .filter((n) => n !== name && byName.has(n))
      .map((n) => ({ name: n, probability: queryVariable(byName.get(n)!, region!).probability }))
    return { ...queryVariable(c, region), name, region, others }
  }
  return { data, query }
}
