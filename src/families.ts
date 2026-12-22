export function countFamily(name: string) {
  const id = name.toLowerCase().replaceAll('_', '').replace(/mv$/, '')
  if (id === 'hcount') return 'HCount'
  if (id === 'cmp' || id === 'compoisson') return 'CMP'
  if (['gammadiffpoisson', 'gammadifference', 'gdpoisson', 'gdp'].includes(id)) return 'GammaDiffPoisson'
}
const lawConstructor = /^(?:pdf|density|pmf|cdf|quantile|discrete|fitpdf|fitdensity|fitpmf)$/i
export const lawMethods = ['pdf', 'pmf', 'cdf', 'sf', 'quantile', 'mean', 'variance', 'sd', 'median']

export const isLawConstructor = (fn: string) => lawConstructor.test(fn) || !!countFamily(fn)

// A two-argument call like pdf(D, x) is an evaluation, not a new law.
export function definesLaw(fn: string, length: number) {
  return !!countFamily(fn) || (lawConstructor.test(fn) && (length !== 2 || fn.toLowerCase() === 'discrete'))
}

// Split only at the outer level so nested expressions like max(X, Y) remain one argument.
export function args(text: string) {
  const parts: string[] = []
  let depth = 0,
    start = 0
  for (let i = 0; i < text.length; i++) {
    const c = text[i]
    if (c === '(' || c === '[') depth++
    if (c === ')' || c === ']') depth--
    if (c === ',' && !depth) {
      parts.push(text.slice(start, i).trim())
      start = i + 1
    }
  }
  return [...parts, text.slice(start).trim()]
}

// Named functions use whole-token substitution into a bounded expression.
// Expansion is restricted to previous definitions, so recursion cannot grow
// unboundedly. The model's numeric parser still validates every expanded call.
export function familyExpander() {
  const definitions = new Map<string, { params: string[]; body: string }>()
  function expand(text: string) {
    let out = '',
      last = 0
    const calls = /\b([A-Za-z_]\w*)\s*\(/g
    let token: RegExpExecArray | null
    while ((token = calls.exec(text))) {
      const name = token[1],
        definition = definitions.get(name)
      if (!definition) continue
      const start = calls.lastIndex
      let end = start,
        depth = 1
      while (depth > 0 && end < text.length) {
        if (text[end] === '(') depth++
        if (text[end] === ')') depth--
        end++
      }
      if (depth !== 0) throw Error('Close the parentheses for ' + name + '.')
      const values = args(expand(text.slice(start, end - 1)))
      const { params, body } = definition
      if (values.some((v) => !v) || values.length !== params.length)
        throw Error('Use ' + name + '(' + params.join(', ') + ').')
      const bindings = new Map(params.map((p, i) => [p, '(' + values[i] + ')']))
      const call = body.replace(/\b[A-Za-z_]\w*\b/g, (word) => bindings.get(word) ?? word)
      const before = out + text.slice(last, token.index)
      const root = /^\s*\w+\s*[~∼=]\s*$/.test(before) && !text.slice(end).trim()
      out = before + (root ? call : '(' + call + ')')
      if (out.length > 1024) throw Error('Simplify this function definition.')
      last = end
      calls.lastIndex = end
    }
    const result = out + text.slice(last)
    if (result.length > 1024) throw Error('Simplify this function definition.')
    return result
  }
  return (s: string) => {
    const definition = s.match(/^\s*([A-Za-z_]\w*)\s*\(([^()]*)\)\s*=\s*(.+?)\s*$/)
    if (!definition) {
      // A single-argument helper can supply a weight directly, e.g. D = PDF(f, 0, 1).
      const weight = s.replace(
        /^([\w\s]+[~∼=]\s*)(PDF|Density|PMF|CDF|Quantile)(\s*\(\s*)(\w+)(?=\s*[,)])/i,
        (all, left, kind, open, name) => {
          if (definitions.get(name)?.params.length !== 1) return all
          const arg = /^pmf$/i.test(kind) ? 'k' : /^quantile$/i.test(kind) ? 'p' : 'x'
          return left + kind + open + name + '(' + arg + ')'
        },
      )
      return expand(weight)
    }
    const [, name, signature, body] = definition
    const params = signature.split(',').map((p) => p.trim())
    if (
      !params.every((p) => /^[A-Za-z_]\w*$/.test(p)) ||
      new Set(params).size !== params.length ||
      params.length > 12
    )
      throw Error('Use up to 12 distinct parameter names.')
    if (definitions.has(name)) throw Error('A function named ' + name + ' already exists.')
    if (new RegExp('\\b' + name + '\\s*\\(').test(body)) throw Error('Recursive definitions are unsupported.')
    const kind = body.slice(0, body.indexOf('(')).trim().toLowerCase()
    const reserved: Record<string, string[]> = {
      density: ['x'],
      pdf: ['x'],
      pmf: ['k'],
      cdf: ['x'],
      quantile: ['p', 'u'],
      fitpmf: ['k', 'a', 'b'],
      fitdensity: ['x', 'a', 'b'],
    }
    if (Object.hasOwn(reserved, kind) && params.some((p) => reserved[kind].includes(p)))
      throw Error('Choose a parameter name other than ' + reserved[kind].join(', ') + '.')
    definitions.set(name, { params, body: expand(body) })
    return ''
  }
}
