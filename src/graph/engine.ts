import { families, lawFor } from '../laws'
// The grammar is intentionally numeric only. A row is compiled to closed evaluators
// over x, y and t. Neither source text nor TeX ever runs as JavaScript.
export type Row = {
  expr: string
  color: string
  hidden?: boolean
  dashed?: boolean
  lo?: number
  hi?: number
  step?: number
}
export type View = { x: number; y: number; span: number; spanY?: number }
export type Camera = { az: number; el: number; zoom: number; span: number }
export const palette = ['#315efb', '#e16b32', '#0e998c', '#9750d7', '#d34270', '#1d3148']
export const row = (expr: string, n: number, extra?: Partial<Row>): Row => ({
  expr,
  color: palette[n % palette.length],
  ...extra,
})
export const home: View = { x: 0, y: 0, span: 14 }
export const camera: Camera = { az: -0.95, el: 0.52, zoom: 1, span: 4 }
export const pretty = (n: number, digits = 6) =>
  Number.isFinite(n) ? String(+n.toPrecision(digits)) : 'undefined'

type Fn = (x: number, y: number, t: number) => number
type Value = { fn: Fn; bits: number; cost: number }
export type Tree = { op: string; name: string; args: Tree[] }
const node = (op: string, name: string, ...args: Tree[]): Tree => ({ op, name, args })
const constant = (n: number): Value => ({ fn: () => n, bits: 0, cost: 1 })
const terms = (op: string) => ['<', '>', '<=', '>=', '='].includes(op)
const precedences: Record<string, number> = {
  '<': 1,
  '>': 1,
  '<=': 1,
  '>=': 1,
  '=': 1,
  '+': 2,
  '-': 2,
  '*': 3,
  '/': 3,
  '%': 3,
  '^': 4,
}
const isName = (s: string) => /^[a-zA-Z_]/.test(s)
const isNumber = (s: string) => /^[.0-9]/.test(s)
const fail = (message: string): never => {
  throw new Error(message)
}
export function normalize(source: string) {
  return source
    .trim()
    .replaceAll('π', ' pi ')
    .replaceAll('θ', ' theta ')
    .replaceAll('ρ', ' rho ')
    .replaceAll('²', '^2')
    .replaceAll('³', '^3')
    .replaceAll('√', 'sqrt')
    .replaceAll('≤', '<=')
    .replaceAll('≥', '>=')
    .replace(/[–−]/g, '-')
    .replace(/[×·]/g, '*')
    .replaceAll('÷', '/')
    .replaceAll('′', "'")
}
export function parse(raw: string, defined: Map<string, Tree>): Tree {
  if (raw.length > 400) fail('Limit each row to 400 characters.')
  const tokens: string[] = []
  const re = /\s+|(?:\d+\.?\d*|\.\d+)(?:[eE][+-]?\d+)?|[A-Za-z_][A-Za-z_0-9]*'*|[<>]=?|[-+*/^=()%!,[\]{}]|./gy
  for (const match of normalize(raw).matchAll(re)) {
    const s = match[0]
    if (!s.trim()) continue
    if (s === '.' || (isNumber(s) && isNumber(tokens.at(-1) ?? ''))) fail('Check this number.')
    if (
      /^[a-z]{2,}$/.test(s) &&
      ![
        'sin',
        'cos',
        'exp',
        'tan',
        'sqrt',
        'ln',
        'sigmoid',
        'pi',
        'theta',
        'rho',
        'normal',
        'bvn',
        'pdf',
        'cdf',
        'sf',
      ].includes(s) &&
      !defined.has(s) &&
      [...s].every((v) => defined.has(v) || 'xyt'.includes(v))
    )
      tokens.push(...s)
    else tokens.push(s)
  }
  let i = 0
  const peek = (): string => tokens[i] ?? ''
  const need = (s: string) => {
    if (peek() !== s) fail('Expected “' + s + '”.')
    i++
  }
  function group(end: string): Tree[] {
    const args = [expression()]
    while (peek() === ',') {
      i++
      args.push(expression())
    }
    need(end)
    return args
  }
  function expression(min = 1): Tree {
    const s = peek()
    i++
    let lhs: Tree
    if (s === '(') {
      const args = group(')')
      lhs = args.length === 1 ? node('group', '', ...args) : node('pair', '', ...args)
    } else if (s === '[') lhs = node('list', '', ...group(']'))
    else if (s === '-' || s === '+') lhs = node('sign', s, expression(4))
    else if (isNumber(s)) {
      if (!Number.isFinite(Number(s))) fail('Number too large.')
      lhs = node('num', s)
    } else if (isName(s)) {
      if (peek() === '(' && !['x', 'y', 't', 'theta', 'pi', 'e'].includes(s) && !defined.has(s)) {
        i++
        lhs = node('call', s, ...group(')'))
      } else lhs = node('id', s)
    } else return fail(s ? 'Unexpected “' + s + '”.' : 'Complete this expression.')
    while (i < tokens.length) {
      const op = peek()
      if (op === '!') {
        i++
        lhs = node('fact', '', lhs)
        continue
      }
      const implicit = isName(op) || op === '(' || isNumber(op)
      const operator = implicit ? '*' : op
      const p = Object.hasOwn(precedences, operator) ? precedences[operator] : 0
      if (p < min) break
      if (!implicit) i++
      lhs = node('binary', operator, lhs, expression(op === '^' ? p : p + 1))
    }
    return lhs
  }
  let tree = expression()
  if (peek() === '{') {
    i++
    tree = node('where', '', tree, expression())
    need('}')
  }
  if (peek()) fail('Unexpected “' + peek() + '”.')
  return tree
}

const greek = ['pi', 'theta', 'alpha', 'beta', 'rho', 'sigma', 'mu', 'lambda', 'omega', 'phi', 'tau']
const nameTeX = (name: string) => (greek.includes(name) ? '\\' + name + ' ' : name.replaceAll('_', '\\_'))
export function tex({ op, name, args }: Tree): string {
  const values = args.map(tex)
  const [a, b] = values
  switch (op) {
    case 'where':
      return a + '\\;\\{' + b + '\\}'
    case 'group':
    case 'pair':
      return '\\left(' + values.join(', ') + '\\right)'
    case 'list':
      return '\\left[' + values.join(', ') + '\\right]'
    case 'binary': {
      if (name === '/') return '\\frac{' + a + '}{' + b + '}'
      if (name === '^') return '{' + a + '}^{' + b + '}'
      const s =
        name === '*'
          ? isNumber(b)
            ? '\\cdot '
            : '\\,'
          : name === '<='
            ? '\\le '
            : name === '>='
              ? '\\ge '
              : name === '%'
                ? '\\bmod '
                : name
      return a + s + b
    }
    case 'fact':
      return a + '!'
    case 'sign':
      return name + a
    case 'call': {
      if (name === 'sqrt') return '\\sqrt{' + a + '}'
      if (name === 'abs') return '\\left|' + a + '\\right|'
      if (name === 'integral' && values.length === 3)
        return '\\int_{' + b + '}^{' + values[2] + '} ' + a + '\\,dx'
      return (
        (name.length <= 2 ? nameTeX(name) : '\\operatorname{' + nameTeX(name) + '}') +
        '\\left(' +
        values.join(', ') +
        '\\right)'
      )
    }
    default:
      return nameTeX(name)
  }
}
function factorial(x: number) {
  if (!Number.isInteger(x) || x < 0 || x > 170) return NaN
  let v = 1
  for (let i = 2; i <= x; i++) v *= i
  return v
}
const bin: Record<string, (a: number, b: number) => number> = {
  '+': (a, b) => a + b,
  '-': (a, b) => a - b,
  '*': (a, b) => a * b,
  '/': (a, b) => a / b,
  '^': Math.pow,
  '%': (a, b) => a % b,
  '<': (a, b) => +(a < b),
  '>': (a, b) => +(a > b),
  '<=': (a, b) => +(a <= b),
  '>=': (a, b) => +(a >= b),
  '=': (a, b) => +(a === b),
}
const sum = (ns: number[]) => ns.reduce((a, b) => a + b, 0)
const mean = (ns: number[]) => sum(ns) / ns.length
const variance = (ns: number[], sample: boolean) => {
  const center = mean(ns)
  return sum(ns.map((n) => (n - center) ** 2)) / (ns.length - Number(sample))
}
const stats: Record<string, (ns: number[]) => number> = {
  min: (ns) => Math.min(...ns),
  max: (ns) => Math.max(...ns),
  sum,
  mean,
  median: (ns) => {
    ns.sort((a, b) => a - b)
    return 0.5 * (ns[Math.floor(ns.length / 2)] + ns[Math.floor((ns.length - 1) / 2)])
  },
  var: (ns) => variance(ns, true),
  varp: (ns) => variance(ns, false),
  stdev: (ns) => Math.sqrt(variance(ns, true)),
  stdevp: (ns) => Math.sqrt(variance(ns, false)),
  length: (ns) => ns.length,
}
const elementary: Record<string, (n: number) => number> = {
  abs: Math.abs,
  sqrt: Math.sqrt,
  cbrt: Math.cbrt,
  exp: Math.exp,
  ln: Math.log,
  log: Math.log10,
  log10: Math.log10,
  log2: Math.log2,
  sinh: Math.sinh,
  cosh: Math.cosh,
  tanh: Math.tanh,
  sign: Math.sign,
  floor: Math.floor,
  ceil: Math.ceil,
  round: Math.round,
  sec: (x) => 1 / Math.cos(x),
  csc: (x) => 1 / Math.sin(x),
  cot: (x) => 1 / Math.tan(x),
  sigmoid: (x) => 1 / (1 + Math.exp(-x)),
  sinc: (x) => (x === 0 ? 1 : Math.sin(x) / x),
}
const multi: Record<string, (...v: number[]) => number> = {
  if: (a, b, c) => (a ? b : c),
  mod: (a, b) => ((a % b) + b) % b,
  pow: Math.pow,
  hypot: (a, b) => Math.hypot(a, b),
  atan2: Math.atan2,
  normal: (x, m, s) => (s > 0 ? Math.exp(-0.5 * ((x - m) / s) ** 2) / (Math.sqrt(2 * Math.PI) * s) : NaN),
  bvn: (x, y, r) =>
    Math.abs(r) < 1
      ? Math.exp((-0.5 * (x * x - 2 * r * x * y + y * y)) / (1 - r * r)) /
        (2 * Math.PI * Math.sqrt(1 - r * r))
      : NaN,
}
function derivative(fn: Fn, x: number, y: number, t: number) {
  const h = 1e-5 * Math.max(1, Math.abs(x))
  return (fn(x + h, y, t) - fn(x - h, y, t)) / (2 * h)
}
function integral(fn: Fn, a: number, b: number, y: number, t: number) {
  const h = (b - a) / 256
  let out = fn(a, y, t) + fn(b, y, t)
  for (let i = 1; i < 256; i++) out += (i % 2 === 0 ? 2 : 4) * fn(a + h * i, y, t)
  return (out * h) / 3
}
const objectHas = (o: object, k: string) => Object.hasOwn(o, k)
function combine(v: Value[], fn: Fn, cost = 1): Value {
  const bits = v.reduce((n, item) => n | item.bits, 0)
  const total = v.reduce((n, item) => n + item.cost, cost)
  if (total > 9000) fail('Split this calculation into simpler expressions.')
  return bits ? { fn, bits, cost: total } : constant(fn(0, 0, 0))
}
type Definition = { vars: string[]; value: Value }
export type Result = {
  kind:
    | 'constant'
    | 'point'
    | 'curve'
    | 'vertical'
    | 'implicit'
    | 'parametric'
    | 'polar'
    | 'surface'
    | 'error'
    | 'empty'
    | 'list'
  error?: string
  tex?: string
  text?: string
  slider?: { name: string; n: number }
  relation?: string
  evaluate?: Fn
  other?: Fn
  mask?: Fn
  discrete?: 'pdf' | 'cdf'
  movable?: boolean
  estimate?: boolean
}
export function compile(rows: Row[], is3d = false, degrees = false): Result[] {
  const rad = degrees ? Math.PI / 180 : 1
  const unary: typeof elementary = {
    ...elementary,
    sin: (x) => Math.sin(rad * x),
    cos: (x) => Math.cos(rad * x),
    tan: (x) => Math.tan(rad * x),
    sec: (x) => 1 / Math.cos(rad * x),
    csc: (x) => 1 / Math.sin(rad * x),
    cot: (x) => 1 / Math.tan(rad * x),
    asin: (x) => Math.asin(x) / rad,
    acos: (x) => Math.acos(x) / rad,
    atan: (x) => Math.atan(x) / rad,
  }
  const axes: Record<string, Value> = {
    x: { fn: (x) => x, bits: 1, cost: 1 },
    y: { fn: (_, y) => y, bits: 2, cost: 1 },
    t: { fn: (_x, _y, t) => t, bits: 4, cost: 1 },
    theta: { fn: (_x, _y, t) => t, bits: 4, cost: 1 },
    pi: constant(Math.PI),
    e: constant(Math.E),
    tau: constant(2 * Math.PI),
  }
  const definitions = new Map<string, Definition>()
  const constants = new Map<string, Tree>()
  const literals = new Map<string, number>()
  const locals = new Map<string, Value>()
  const arity = (name: string, actual: number, expected: number) => {
    if (actual !== expected)
      fail(name + ' needs ' + expected + ' argument' + (expected === 1 ? '' : 's') + '.')
  }
  let discrete: 'pdf' | 'cdf' | undefined
  function visit(tree: Tree): Value {
    const { op, name, args } = tree
    if (op === 'num') return constant(Number(name))
    if (op === 'id') {
      if (locals.has(name)) return locals.get(name)!
      if (literals.has(name)) return constant(literals.get(name)!)
      if (objectHas(axes, name)) return axes[name]
      if (constants.has(name)) return fail('Use a list inside a function like mean().')
      return fail('Define ' + name + ' in a row above.')
    }
    if (op === 'group') return visit(args[0])
    if (op === 'fact' || op === 'sign') {
      const v = visit(args[0])
      const f = op === 'fact' ? factorial : name === '-' ? (x: number) => -x : (x: number) => x
      return combine([v], (x, y, t) => f(v.fn(x, y, t)))
    }
    if (op === 'binary') {
      const a = visit(args[0]),
        b = visit(args[1]),
        fn = bin[name]
      if (terms(name) && args[0].op === 'binary' && terms(args[0].name)) {
        const c = visit(args[0].args[1])
        return combine([a, b, c], (x, y, t) => a.fn(x, y, t) * fn(c.fn(x, y, t), b.fn(x, y, t)))
      }
      return combine([a, b], (x, y, t) => fn(a.fn(x, y, t), b.fn(x, y, t)))
    }
    if (op === 'call') {
      if (name === 'pdf' || name === 'cdf' || name === 'quantile' || name === 'sf') {
        const family = families.find((f) => f.id === args[0].name)
        if (!family) return fail('Use a family ID, for example pdf(normal,x,0,1).')
        arity(name, args.length, family.params.length + 2)
        const arg = visit(args[1])
        const law = lawFor(
          family.id,
          args.slice(2).map((p) => literal(visit(p))),
        )
        if (family.discrete && args[1].name === 'x' && (name === 'cdf' || name === 'pdf' || name === 'sf'))
          discrete = name === 'sf' ? 'cdf' : name
        return combine([arg], (x, y, t) => law[name](arg.fn(x, y, t)), name === 'quantile' ? 450 : 50)
      }
      if (objectHas(stats, name)) {
        const values = args.flatMap((a) => {
          const item = a.op === 'id' && constants.get(a.name)?.op === 'list' ? constants.get(a.name)! : a
          return item.op === 'list' ? item.args.map(visit) : [visit(a)]
        })
        return combine(values, (x, y, t) => stats[name](values.map((v) => v.fn(x, y, t))))
      }
      const values = args.map(visit)
      const [a, b, c] = values
      if (name === 'integral' || name === 'derivative') {
        arity(name, values.length, name === 'integral' ? 3 : 1)
        const cost = a.cost * (name === 'integral' ? 257 : 2)
        if (cost > 9000) return fail('This calculation is too large.')
        if (name === 'derivative') return combine([a], (x, y, t) => derivative(a.fn, x, y, t), cost)
        return combine(
          [{ ...a, bits: a.bits & ~1 }, b, c],
          (x, y, t) => integral(a.fn, b.fn(x, y, t), c.fn(x, y, t), y, t),
          cost,
        )
      }
      if (objectHas(unary, name)) {
        arity(name, values.length, 1)
        const f = unary[name]
        return combine(values, (x, y, t) => f(a.fn(x, y, t)))
      }
      if (objectHas(multi, name)) {
        const f = multi[name]
        arity(name, values.length, f.length)
        return combine(values, (x, y, t) => f(a.fn(x, y, t), b.fn(x, y, t), c?.fn(x, y, t)))
      }
      const diff = name.endsWith("'")
      const def = definitions.get(diff ? name.slice(0, -1) : name)
      if (!def) return fail('Unknown function “' + name + '”.')
      arity(name, values.length, def.vars.length)
      if (diff && values.length !== 1) return fail('Differentiate a one-variable function.')
      const fn = def.value.fn
      if (diff) return combine(values, (x, y, t) => derivative(fn, a.fn(x, y, t), 0, 0), def.value.cost * 2)
      return combine(values, (x, y, t) => fn(a.fn(x, y, t), b ? b.fn(x, y, t) : 0, 0), def.value.cost)
    }
    return fail('Use (x, y) as a point or [1, 2, 3] inside a statistic.')
  }
  const symbol = (a: Tree, id: string) => a.op === 'id' && a.name === id
  const numeric = (a: Tree): boolean => a.op === 'num' || (a.op === 'sign' && a.args[0].op === 'num')
  const literal = (v: Value) => {
    if (v.bits) fail('Use fixed numbers here.')
    const n = v.fn(0, 0, 0)
    if (!Number.isFinite(n)) fail('Undefined for these values.')
    return n
  }
  return rows.map(({ expr }): Result => {
    if (!expr.trim()) return { kind: 'empty' }
    try {
      discrete = undefined
      const root = parse(expr, constants)
      const tree = root.op === 'where' ? root.args[0] : root
      const condition = root.op === 'where' ? root.args[1] : undefined
      const defining = tree.op === 'binary' && tree.name === '=' && tree.args[0].op === 'call'
      const mask = condition && !defining ? visit(condition).fn : undefined
      const base = { tex: tex(root), mask, estimate: /integral\(|derivative\(|'\(/.test(normalize(expr)) }
      const [a, b] = tree.args
      const equality = tree.op === 'binary' && tree.name === '='
      if (tree.op === 'pair') {
        if (tree.args.length !== 2) fail('Enter a pair of coordinates.')
        const u = visit(a),
          v = visit(b)
        if ((u.bits | v.bits) & 3) fail('Use t for parametric coordinates.')
        return {
          ...base,
          kind: u.bits | v.bits ? 'parametric' : 'point',
          evaluate: u.fn,
          other: v.fn,
          movable: numeric(a) && numeric(b),
        }
      }
      if (tree.op === 'list' || (equality && a.op === 'id' && b.op === 'list')) {
        const list = tree.op === 'list' ? tree : b
        const items = list.args.map((x) => node('num', String(literal(visit(x)))))
        if (equality) {
          if (objectHas(axes, a.name)) fail('Use a list name such as L.')
          constants.set(a.name, node('list', '', ...items))
          literals.delete(a.name)
        }
        return { ...base, kind: 'list', text: list.args.length + ' values' }
      }
      if (equality && a.op === 'call') {
        if (
          objectHas(unary, a.name) ||
          objectHas(multi, a.name) ||
          objectHas(stats, a.name) ||
          ['integral', 'derivative', 'pdf', 'cdf', 'sf', 'quantile'].includes(a.name)
        )
          fail('Choose a different function name.')
        if (
          a.args.length > 2 ||
          a.args.some((s) => s.op !== 'id') ||
          new Set(a.args.map((s) => s.name)).size !== a.args.length
        )
          fail('Define f(x) or f(x, y).')
        const vars = a.args.map((s) => s.name)
        vars.forEach((v, i) => locals.set(v, i ? axes.y : axes.x))
        const raw = visit(b)
        const guard = condition ? visit(condition) : null
        const v = guard
          ? combine([guard, raw], (x, y, t) => (guard.fn(x, y, t) ? raw.fn(x, y, t) : NaN))
          : raw
        if (v.bits & 4 || (a.args.length === 1 && v.bits & 2)) fail('Check the arguments of this function.')
        definitions.set(a.name, { vars, value: v })
        return { ...base, discrete, kind: a.args.length === 2 ? 'surface' : 'curve', evaluate: v.fn }
      }
      if (equality && a.op === 'id' && !['x', 'y', 'z', 'r'].includes(a.name)) {
        if (
          objectHas(axes, a.name) ||
          objectHas(unary, a.name) ||
          objectHas(multi, a.name) ||
          objectHas(stats, a.name)
        )
          fail('Choose another variable name.')
        const n = literal(visit(b))
        constants.set(a.name, b)
        literals.set(a.name, n)
        const slider = numeric(b) ? { name: a.name, n } : undefined
        return { ...base, kind: 'constant', text: slider ? undefined : pretty(n), slider }
      }
      if (equality && symbol(a, 'z')) {
        const v = visit(b)
        if (v.bits & 4) fail('Use x and y for a surface.')
        return { ...base, kind: 'surface', evaluate: v.fn }
      }
      if (equality && symbol(a, 'r')) {
        const v = visit(b)
        if (v.bits & 3) fail('Use θ or t as the angle.')
        if (!v.bits) {
          const n = literal(v)
          constants.set('r', b)
          literals.set('r', n)
          return { ...base, kind: 'polar', evaluate: v.fn, slider: numeric(b) ? { name: 'r', n } : undefined }
        }
        return { ...base, kind: 'polar', evaluate: v.fn }
      }
      if (tree.op === 'binary' && terms(tree.name)) {
        const v = visit(b)
        if (v.bits & 4) fail('Use t in a pair of coordinates.')
        if (symbol(a, 'y') && !(v.bits & 2))
          return { ...base, discrete, kind: 'curve', evaluate: v.fn, relation: tree.name }
        if (symbol(a, 'x') && !(v.bits & 1))
          return { ...base, kind: 'vertical', evaluate: v.fn, relation: tree.name }
        if (a.op === 'binary' && terms(a.name)) {
          if (a.name === '=' || equality || (a.args[0].op === 'binary' && terms(a.args[0].name)))
            fail('Use two inequalities, for example −1 < y < 1.')
          const low = visit(a.args[0]),
            center = visit(a.args[1])
          const first = a.name.startsWith('<') ? 1 : -1,
            second = tree.name.startsWith('<') ? 1 : -1
          if (low.cost + center.cost + v.cost > 600) fail('Simplify this inequality.')
          return {
            ...base,
            kind: 'implicit',
            relation: a.name.length === 1 || tree.name.length === 1 ? '>' : '>=',
            evaluate: (x, y, t) => {
              const z = center.fn(x, y, t)
              return Math.min(first * (z - low.fn(x, y, t)), second * (v.fn(x, y, t) - z))
            },
          }
        }
        const u = visit(a)
        if (u.bits & 4) fail('Use t in a pair of coordinates.')
        if (u.cost + v.cost > 600) fail('Simplify this implicit expression.')
        return {
          ...base,
          kind: 'implicit',
          evaluate: (x, y, t) => u.fn(x, y, t) - v.fn(x, y, t),
          relation: tree.name,
        }
      }
      const v = visit(tree)
      if (!v.bits) return { ...base, kind: 'constant', text: pretty(literal(v), 10) }
      if (v.bits & 4) fail('Enter a parametric pair such as (cos(t), sin(t)).')
      if (is3d) return { ...base, kind: 'surface', evaluate: v.fn }
      if (v.bits & 2 && v.cost > 600) fail('Simplify this implicit expression.')
      return { ...base, discrete, kind: v.bits & 2 ? 'implicit' : 'curve', evaluate: v.fn }
    } catch (e) {
      return { kind: 'error', error: e instanceof Error ? e.message : 'Check the formula.' }
    } finally {
      locals.clear()
    }
  })
}
