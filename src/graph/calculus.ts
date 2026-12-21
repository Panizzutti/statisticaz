import { compile, parse, row, tex, type Row, type Tree } from './engine'

export type Request = {
  source: string
  action: 'derivative' | 'integral'
  numeric: boolean
  rows: Row[]
  degrees: boolean
}
export type Answer = { expression: string; latex: string; method: string }
const reject = (message: string): never => {
  throw new Error(message)
}
const num = (n: number): Tree => ({ op: 'num', name: String(n), args: [] })
const zero = num(0),
  one = num(1),
  two = num(2)
const x: Tree = { op: 'id', name: 'x', args: [] }
const fixed = (t: Tree) => (t.op === 'num' ? Number(t.name) : NaN)
const call = (name: string, a: Tree): Tree => ({ op: 'call', name, args: [a] })
const unary = (a: Tree): Tree =>
  a.op === 'sign'
    ? a.args[0]
    : Number.isSafeInteger(fixed(a))
      ? num(-fixed(a))
      : { op: 'sign', name: '-', args: [a] }
const iszero = (v: Tree) => fixed(v) === 0
function op(name: string, a: Tree, b: Tree): Tree {
  const u = fixed(a),
    v = fixed(b)
  if (name === '/' && v === 0) reject('Division by zero.')
  if (Number.isSafeInteger(u) && Number.isSafeInteger(v)) {
    const c =
      name === '+'
        ? u + v
        : name === '-'
          ? u - v
          : name === '*'
            ? u * v
            : name === '/'
              ? u / v
              : Math.pow(u, v)
    if (Number.isSafeInteger(c)) return num(c)
  }
  if (name === '+') {
    if (v === 0) return a
    if (u === 0) return b
    if (v < 0) return op('-', a, num(-v))
    if (b.op === 'sign') return op('-', a, b.args[0])
  }
  if (name === '-') {
    if (v === 0) return a
    if (u === 0) return unary(b)
    if (v < 0) return op('+', a, num(-v))
  }
  if (name === '*') {
    if (u === 0 || v === 0) return zero
    if (a.op === 'sign') return unary(mul(a.args[0], b))
    if (b.op === 'sign') return unary(mul(a, b.args[0]))
    if (u === 1) return b
    if (v === 1) return a
    if (u === -1) return unary(b)
    if (v === -1) return unary(a)
    if (Number.isSafeInteger(v) && a.op !== 'num') return op('*', b, a)
    if (
      Number.isSafeInteger(u) &&
      b.name === '*' &&
      Number.isSafeInteger(fixed(b.args[0])) &&
      Number.isSafeInteger(u * fixed(b.args[0]))
    )
      return op('*', num(u * fixed(b.args[0])), b.args[1])
  }
  if (name === '/') {
    if (u === 0) return zero
    if (v === 1) return a
  }
  if (name === '^') {
    if (v === 0) return one
    if (v === 1) return a
  }
  return { op: 'binary', name, args: [a, b] }
}
const add = (a: Tree, b: Tree) => op('+', a, b)
const sub = (a: Tree, b: Tree) => op('-', a, b)
const mul = (a: Tree, b: Tree) => op('*', a, b)
const div = (a: Tree, b: Tree) => op('/', a, b)
const pow = (a: Tree, b: Tree) => op('^', a, b)

function reduced(t: Tree): Tree {
  if (t.op === 'num' || t.op === 'id') return t
  const [a, b] = t.args.map(reduced)
  if (t.op === 'group' || (t.op === 'sign' && t.name === '+')) return a
  if (t.op === 'sign') return unary(a)
  if (t.op === 'binary' && ['+', '-', '*', '/', '^'].includes(t.name)) return op(t.name, a, b)
  if (t.op === 'call' && t.args.length === 1) return call(t.name, a)
  return reject('Use an elementary expression in x, or switch to numerical mode.')
}
function derivative(t: Tree, degrees: boolean): Tree {
  if (t.op === 'num' || t.op === 'id') return t.name === 'x' ? one : zero
  const [a, b] = t.args
  const da = derivative(a, degrees)
  if (t.op === 'sign') return unary(da)
  if (t.op === 'binary') {
    const db = derivative(b, degrees)
    switch (t.name) {
      case '+':
        return add(da, db)
      case '-':
        return sub(da, db)
      case '*':
        return add(mul(da, b), mul(a, db))
      case '/':
        return iszero(db) ? div(da, b) : div(sub(mul(da, b), mul(a, db)), pow(b, two))
      case '^':
        if (iszero(db)) return mul(mul(b, pow(a, sub(b, one))), da)
        return mul(t, add(mul(db, a.op === 'id' && a.name === 'e' ? one : call('ln', a)), mul(b, div(da, a))))
    }
  }
  const radians = degrees ? div({ op: 'id', name: 'pi', args: [] }, num(180)) : one
  switch (t.name) {
    case 'sin':
      return mul(mul(radians, da), call('cos', a))
    case 'cos':
      return unary(mul(mul(radians, da), call('sin', a)))
    case 'tan':
      return div(mul(radians, da), pow(call('cos', a), two))
    case 'atan':
      return div(da, mul(radians, add(one, pow(a, two))))
    case 'asin':
      return div(da, mul(radians, call('sqrt', sub(one, pow(a, two)))))
    case 'acos':
      return unary(div(da, mul(radians, call('sqrt', sub(one, pow(a, two))))))
    case 'exp':
      return mul(da, t)
    case 'sinh':
      return mul(da, call('cosh', a))
    case 'cosh':
      return mul(da, call('sinh', a))
    case 'tanh':
      return div(da, pow(call('cosh', a), two))
    case 'ln':
      return div(da, a)
    case 'log':
    case 'log10':
    case 'log2':
      return div(da, mul(a, call('ln', num(t.name === 'log2' ? 2 : 10))))
    case 'sqrt':
      return div(da, mul(two, t))
    case 'abs':
      return div(mul(da, a), t)
    default:
      return reject('No symbolic rule for ' + t.name + '. Try numerical mode.')
  }
}
// Coefficients in ascending powers of x. Keep fractions as expressions.
function polynomial(t: Tree): Tree[] {
  if (t.op === 'num' || t.op === 'id') return t.name === 'x' ? [zero, one] : [t]
  if (t.op === 'sign') return polynomial(t.args[0]).map(unary)
  if (t.op === 'binary') {
    const a = polynomial(t.args[0]),
      b = polynomial(t.args[1])
    const product = (a: Tree[], b: Tree[]) => {
      if (a.length + b.length > 34) reject('The maximum polynomial degree is 32.')
      const c: Tree[] = Array(a.length + b.length - 1).fill(zero)
      a.forEach((v, i) =>
        b.forEach((w, j) => {
          c[i + j] = add(c[i + j], mul(v, w))
        }),
      )
      return c
    }
    if (t.name === '+' || t.name === '-')
      return Array.from({ length: Math.max(a.length, b.length) }, (_, i) =>
        op(t.name, a[i] ?? zero, b[i] ?? zero),
      )
    if (t.name === '*') return product(a, b)
    if (t.name === '/' && b.length === 1) return a.map((v) => div(v, b[0]))
    const power = fixed(b[0])
    if (t.name === '^' && b.length === 1 && Number.isInteger(power) && power >= 0 && power <= 32) {
      let out = [one]
      for (let i = 0; i < power; i++) out = product(out, a)
      return out
    }
  }
  return reject(
    'Symbolic integration supports polynomials through degree 32. Try numerical mode for other functions.',
  )
}
function primitive(t: Tree) {
  return polynomial(t)
    .map((coefficient, i) => {
      const exponent = num(i + 1)
      return mul(div(coefficient, exponent), pow(x, exponent))
    })
    .reverse()
    .reduce(add, zero)
}

function write(t: Tree) {
  let remaining = 600
  const emit = (t: Tree, limit = 0): string => {
    if (--remaining < 0) return reject('The symbolic result is too long to plot. Try numerical mode.')
    const [a, b] = t.args
    const signed = t.op === 'sign' || fixed(t) < 0
    const level = signed
      ? 3
      : t.op !== 'binary'
        ? 5
        : t.name === '^'
          ? 4
          : t.name === '*' || t.name === '/'
            ? 2
            : 1
    const body =
      t.op === 'binary'
        ? emit(a, level + (level === 4 ? 1 : 0)) +
          t.name +
          emit(b, b.op === 'sign' || fixed(b) < 0 ? 4 : level + (level === 4 ? 0 : 1))
        : t.op === 'call'
          ? t.name + '(' + emit(a) + ')'
          : t.op === 'sign'
            ? '-' + emit(a, 3)
            : t.name
    return level < limit ? '(' + body + ')' : body
  }
  return emit(t)
}
export function calculate({ rows, source, action, degrees, numeric }: Request): Answer {
  const cleaned = source.replace(/^\s*(?:y|[A-Za-z_]\w*\(\s*x\s*\))\s*=\s*/, '').trim()
  const check = (s: string) => {
    const candidate = compile([...rows, row('y=' + s, 0)], false, degrees).at(-1)!
    if (candidate.kind !== 'curve' || candidate.relation !== '=')
      reject(candidate.error ?? 'Enter a function of x.')
  }
  check(cleaned)
  const known = new Map<string, Tree>()
  rows.forEach((r) => {
    const name = r.expr.match(/^\s*([A-Za-z_]\w*)\s*=/)?.[1]
    if (name && !['x', 'y', 'z'].includes(name)) known.set(name, one)
  })
  const raw = parse(cleaned, known)
  const diff = action === 'derivative'
  let expression: string, method: string
  if (numeric) {
    expression = diff ? 'derivative(' + cleaned + ')' : 'integral(' + cleaned + ', 0, x)'
    method = diff ? 'Central difference' : 'Simpson’s rule from 0 to x'
  } else {
    const tree = reduced(raw)
    expression = write(diff ? derivative(tree, degrees) : primitive(tree))
    method = diff ? 'Symbolic derivative' : 'Polynomial antiderivative with F(0) = 0'
  }
  check(expression)
  return { expression, method, latex: tex(parse(expression, known)) }
}
