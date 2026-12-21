import { makeCustom, type CustomResult } from './customLaw'

type Kind = 'density' | 'pmf'
type Weight = (x: number, a: number, b: number) => number
type Pair = [number, number]
type Candidate = { a: number; b: number; error: Pair; norm: number }
type Jacobian = { u: Pair; v: Pair; sa: number; sb: number }
export type CustomFit = CustomResult & { a: number; b: number }

const { abs, max, hypot, sqrt, log } = Math
const display = (x: number) => String(+x.toPrecision(8))
const limit = 4096
const ambiguous =
  'The mean and variance do not identify two independent parameters here. Check whether a or b only rescales all weights.'
const unresolved = 'Could not match both moments. Check the kernel, target moments and starting values.'
function fail(message: string): never {
  throw new RangeError(message)
}

// Fixed nodes keep nearby parameter trials comparable. Use the complete
// lattice for PMFs and composite six-point Gauss–Legendre quadrature on
// each half-interval for densities. A cubic map clusters nodes near both
// endpoints. Acceptance always uses the independent adaptive law builder.
function grid(kind: Kind, lo: number, hi: number) {
  const x: number[] = [],
    w: number[] = []
  if (kind === 'pmf') {
    for (let i = 0; i <= hi - lo; i++) {
      x.push(lo + i)
      w.push(1)
    }
  } else {
    const nodes = [0.2386191860831969, 0.6612093864662645, 0.932469514203152]
    const weights = [0.467913934572691, 0.3607615730481386, 0.1713244923791704]
    const panels = 64
    for (let i = 0; i < panels; i++) {
      for (let j = 0; j < nodes.length; j++) {
        for (const sign of [-1, 1]) {
          const t = (i + 0.5 + (sign * nodes[j]) / 2) / panels
          const d = (hi - lo) * (0.5 * t ** 3)
          // The common Jacobian factor drops out upon normalization.
          for (const v of [lo + d, hi - d])
            if (v > lo && v < hi) {
              x.push(v)
              w.push(t * t * weights[j])
            }
        }
      }
    }
  }
  return { x, w }
}

// Local coordinates are relative to the sizes of a and b. Normalize the
// columns before damping so the two parameters may have different units.
function direction(j: Jacobian, r: Pair, damping: number): Pair {
  const { u, v, sa, sb } = j
  const p = hypot(...u),
    q = hypot(...v)
  if (!(p > 1e-8 && q > 1e-8)) fail(ambiguous)
  const x = u[0] / p,
    y = u[1] / p,
    s = v[0] / q,
    t = v[1] / q
  const det = x * t - y * s
  if (!Number.isFinite(det) || abs(det) < 1e-7) fail(ambiguous)
  let a: number, b: number
  if (damping === 0) {
    a = (s * r[1] - t * r[0]) / det
    b = (y * r[0] - x * r[1]) / det
  } else {
    // Solve the damped normal equations for both parameters together.
    const z = x * s + y * t,
      diag = 1 + damping
    const h = x * r[0] + y * r[1],
      k = s * r[0] + t * r[1]
    a = (z * k - diag * h) / (diag * diag - z * z)
    b = (z * h - diag * k) / (diag * diag - z * z)
  }
  const cap = max(1, abs(a / p) / 2, abs(b / q) / 2)
  return [(sa * (a / p)) / cap, (sb * (b / q)) / cap]
}

/**
 * Fit two parameters of a nonnegative finite-support kernel. The start
 * selects a local solution. A nonsingular Jacobian is a local check only.
 */
export function fitCustom(
  kind: Kind,
  weight: Weight,
  lo: number,
  hi: number,
  mean: number,
  variance: number,
  a0: number,
  b0: number,
): CustomFit {
  if (kind !== 'density' && kind !== 'pmf') fail('Fit a density or an integer PMF.')
  if (!(lo < hi && Number.isFinite(hi - lo))) fail('The fit needs finite increasing support bounds.')
  if (
    kind === 'pmf' &&
    (!Number.isSafeInteger(lo) || !Number.isSafeInteger(hi) || hi - lo < 2 || hi - lo + 1 > limit)
  ) {
    fail('Use a range of 3 to 4,096 integers for a two-parameter PMF fit.')
  }
  if (!(mean > lo && mean < hi)) fail('The target mean must lie strictly inside the support.')
  const f = mean - Math.floor(mean)
  const least = kind === 'pmf' ? f * (1 - f) : 0
  const greatest = (mean - lo) * (hi - mean)
  if (!Number.isFinite(variance) || variance <= least || variance >= greatest) {
    fail(
      'At this mean, choose a variance strictly between ' +
        display(least) +
        ' and ' +
        display(greatest) +
        '.',
    )
  }
  if (!Number.isFinite(a0) || !Number.isFinite(b0)) fail('Use finite starting values for a and b.')

  const { x, w } = grid(kind, lo, hi)
  const sd = sqrt(variance)
  // Work in target-centered standard deviations. The residuals are
  // (E[X]−μ)/σ and log(Var[X]/σ²), both dimensionless.
  const z = x.map((v) => (v - mean) / sd)
  const ws = new Float64Array(x.length)
  let trials = 0
  function trial(a: number, b: number): Candidate | undefined {
    if (++trials > 256) fail('The fit exceeded 256 trials. Try closer starting values or a simpler formula.')
    if (!Number.isFinite(a) || !Number.isFinite(b)) return
    let peak = 0
    for (let i = 0; i < x.length; i++) {
      let v: number
      try {
        v = weight(x[i], a, b)
      } catch {
        return
      }
      if (!(v >= 0 && Number.isFinite(v))) return
      ws[i] = v * w[i]
      peak = max(peak, ws[i])
    }
    if (!peak) return
    let total = 0,
      m = 0
    for (let i = 0; i < x.length; i++) {
      ws[i] /= peak
      total += ws[i]
      m += ws[i] * z[i]
    }
    m /= total
    let v = 0
    for (let i = 0; i < x.length; i++) v += ws[i] * (z[i] - m) ** 2
    const error: Pair = [m, log(v / total)]
    const norm = hypot(...error)
    if (Number.isFinite(norm)) return { a, b, error, norm }
  }

  function jacobian(c: Candidate): Jacobian {
    const sa = max(1, abs(c.a)),
      sb = max(1, abs(c.b))
    function column(da: number, db: number): Pair {
      // Prefer centered differences. A valid kernel may have a one-sided
      // parameter domain, in which case use the available side.
      for (let h = 1e-5; h >= 1e-9; h /= 10) {
        const plus = trial(c.a + da * h, c.b + db * h),
          minus = trial(c.a - da * h, c.b - db * h)
        if (!plus && !minus) continue
        const l = (minus ?? c).error,
          r = (plus ?? c).error
        const span = plus && minus ? 2 * h : h
        return [(r[0] - l[0]) / span, (r[1] - l[1]) / span]
      }
      return fail('Could not vary both parameters. Try starting inside the valid parameter range.')
    }
    return { sa, sb, u: column(sa, 0), v: column(0, sb) }
  }
  function advance(c: Candidate, j: Jacobian) {
    for (const damping of [0, 0.01, 1]) {
      const [da, db] = direction(j, c.error, damping)
      for (let scale = 1; scale >= 1 / 2048; scale /= 2) {
        const next = trial(c.a + da * scale, c.b + db * scale)
        if (next && next.norm < c.norm * (1 - 1e-4 * scale)) return next
      }
    }
    return fail(unresolved)
  }

  let fit =
    trial(a0, b0) ?? fail('The starting values must give finite nonnegative weights and positive variance.')
  for (let i = 0; fit.norm > 2e-11 && i < 36; i++) fit = advance(fit, jacobian(fit))
  if (fit.norm > 1e-8) fail(unresolved)

  // For a nonsmooth density the fast quadrature can have a small bias.
  // Correct against the adaptive moments, with a hard cap on refinements.
  let previous = Infinity
  for (let i = 0; i < 5; i++) {
    const { a, b } = fit
    const result = makeCustom(kind, (x) => weight(x, a, b), lo, hi)
    const error: Pair = [(result.law.mean - mean) / sd, log(result.law.variance / variance)]
    const norm = hypot(...error)
    const [da, db] = direction(jacobian(fit), error, 0)
    if (norm <= 2e-9) {
      return { ...result, a, b, numerical: true, description: 'a = ' + display(a) + ' · b = ' + display(b) }
    }
    if (kind === 'pmf' || !(norm < previous)) break
    previous = norm
    const corrected = trial(a + da, b + db)
    if (!corrected) break
    fit = corrected
  }
  return fail(
    'The final distribution did not reproduce both moments. Try other starting values or tighter bounds.',
  )
}
