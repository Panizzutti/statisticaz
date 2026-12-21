import { useState, useMemo } from 'react'
import { Copy, ArrowRight, ChevronRight, Search, Check, BookOpen, Plus, ChevronLeft } from 'lucide-react'
import { families, lawFor, type Family } from './laws'
import { alternate, bounds, type Curve, type Region } from './probability'
import { Modal, Numeric, display, Tex, copyText, type Notify } from './ui'
type Close = { close: () => void }
const relations: [string, string, string, string][] = [
  [
    'normal',
    'chisquare',
    'Transformation',
    'Squaring a standard normal gives χ²(1). For X ∼ N(μ, σ²), X² / σ² has a noncentral chi-square law with one degree of freedom and noncentrality (μ/σ)².',
  ],
  [
    'normal',
    'lognormal',
    'Transformation',
    'If X is normal with mean μ and standard deviation σ, exp(X) is log-normal with log parameters μ and σ.',
  ],
  [
    'normal',
    'rayleigh',
    'Transformation',
    'For independent, centered normals X and Y with equal standard deviation σ, the length √(X² + Y²) is Rayleigh with scale σ.',
  ],
  [
    'studentt',
    'normal',
    'Limit',
    'As the degrees of freedom increase without bound, the t distribution tends to a standard normal. At finite degrees of freedom its tails are heavier.',
  ],
  [
    'studentt',
    'f',
    'Transformation',
    'If T has the t distribution with ν degrees of freedom, T² has the F distribution with degrees of freedom 1 and ν.',
  ],
  [
    'gamma',
    'chisquare',
    'Special case',
    'A gamma variable with shape ν/2 and scale 2 follows a chi-square law with ν degrees of freedom.',
  ],
  [
    'gamma',
    'exponential',
    'Special case',
    'For shape 1 and scale θ, a gamma law is exponential with rate 1/θ.',
  ],
  [
    'weibull',
    'exponential',
    'Special case',
    'For shape 1 and scale λ, a Weibull law is exponential with rate 1/λ.',
  ],
  [
    'weibull',
    'rayleigh',
    'Special case',
    'A Weibull law with shape 2 and scale σ√2 is Rayleigh with scale σ.',
  ],
  [
    'gamma',
    'beta',
    'Transformation',
    'For independent gamma variables X and Y with shapes α and β and the same scale, X/(X + Y) follows Beta(α, β).',
  ],
  ['beta', 'uniform', 'Special case', 'The beta law with α = β = 1 is uniform on [0, 1].'],
  [
    'beta',
    'binomial',
    'Conjugacy',
    'With a Beta(α, β) prior on p and x successes in n independent trials, the posterior is Beta(α + x, β + n − x).',
  ],
  [
    'gamma',
    'poisson',
    'Conjugacy',
    'With a Gamma(k, θ) prior on a Poisson rate and x events in exposure t, the posterior shape is k + x and scale is θ/(1 + θt).',
  ],
  [
    'bernoulli',
    'binomial',
    'Independent sum',
    'The sum of n independent Bernoulli draws with the same success probability p is Binomial(n, p).',
  ],
  [
    'binomial',
    'poisson',
    'Limit',
    'For n tending to infinity and p tending to zero with np fixed at λ, the binomial converges in distribution to Poisson(λ).',
  ],
  [
    'hypergeometric',
    'binomial',
    'Limit',
    'As the population grows, a fixed number of draws without replacement approaches independent draws when the success fraction converges.',
  ],
  [
    'geometric',
    'negbinomial',
    'Independent sum',
    'Sum r independent geometric waiting times with common probability p, then subtract r to count failures before the rth success.',
  ],
  [
    'studentt',
    'cauchy',
    'Special case',
    'A Student’s t law with one degree of freedom is the standard Cauchy.',
  ],
  [
    'triangular',
    'uniform',
    'Independent sum',
    'Summing two independent Uniform(0, 1) draws gives a triangular law with bounds 0, 2 and mode 1.',
  ],
  [
    'exponential',
    'laplace',
    'Transformation',
    'Subtract two independent exponential draws of rate λ to get a centered Laplace variable with scale 1/λ.',
  ],
  [
    'gumbel',
    'logistic',
    'Transformation',
    'The difference of two independent Gumbel variables of identical location and scale is logistic with location zero and the same scale.',
  ],
  [
    'uniform',
    'pareto',
    'Transformation',
    'If U is uniform on (0, 1), then m U^(−1/α) is Pareto with minimum m and shape α.',
  ],
  [
    'uniform',
    'discreteuniform',
    'Transformation',
    'If U is uniform on [0, 1), then a + floor((b − a + 1)U) is discrete uniform on the integers a through b.',
  ],
]
function Preview({ f }: { f: Family }) {
  const path = useMemo(() => {
    const law = lawFor(
        f.id,
        f.params.map((p) => p.initial),
      ),
      [l, r] = law.domain
    const n = f.discrete ? Math.min(14, Math.max(1, Math.floor(r - l))) : 42
    const ys = Array.from({ length: n + 1 }, (_, i) =>
      law.pdf(f.discrete ? Math.round(l + (i / n) * (r - l)) : l + (i / n) * (r - l)),
    )
    const peak = Math.max(...ys)
    return ys
      .map(
        (v, i) =>
          (f.discrete ? 'M' + (1 + (42 * i) / n) + ' 25V' : (i ? 'L' : 'M') + (1 + (42 * i) / n) + ' ') +
          (25 - (v / peak) * 21),
      )
      .join('')
  }, [f])
  return (
    <svg viewBox="0 0 44 28" width="46" height="32">
      <path d={path} fill="none" stroke="#315efb" strokeWidth="1.7" strokeLinecap="round" />
    </svg>
  )
}
export function Catalog({
  pick,
  active,
  variant,
  close,
  canAdd,
}: {
  pick: (id: string, add: boolean) => void
  active: string
  variant: 'add' | 'switch' | 'atlas'
  canAdd: boolean
} & Close) {
  const [query, setQuery] = useState(''),
    [group, setGroup] = useState('All'),
    [id, setId] = useState<string | null>(variant === 'atlas' ? active : null)
  const current = families.find((x) => x.id === id)
  const q = query
    .toLowerCase()
    .trim()
    .replace(/[’'\s-]/g, '')
  const rank = (f: Family) => {
    const keys = [
      f.id,
      f.name.toLowerCase().replace(/[’'\s-]/g, ''),
      f.id === 'normal' ? 'gaussian' : f.id === 'studentt' ? 'tdistribution' : '',
    ]
    if (!q) return 0
    return keys.includes(q)
      ? 0
      : keys.some((k) => k.startsWith(q))
        ? 1
        : keys.some((k) => k.includes(q))
          ? 2
          : f.description
                .toLowerCase()
                .replace(/[’'\s-]/g, '')
                .includes(q)
            ? 3
            : 4
  }
  const filtered = families
    .filter((f) => (group === 'All' || f.discrete === (group === 'Discrete')) && rank(f) < 4)
    .sort((a, b) => rank(a) - rank(b))
  return (
    <Modal
      title={
        current
          ? 'Distribution atlas'
          : variant === 'add'
            ? 'Add distribution'
            : variant === 'switch'
              ? 'Change distribution'
              : 'Distribution atlas'
      }
      close={close}
      width={600}
    >
      {current ? (
        <>
          <button className="back" onClick={() => setId(null)}>
            <ChevronLeft size={15} />
            All distributions
          </button>
          <div className="family-detail">
            <Preview f={current} />
            <div>
              <h3>{current.name}</h3>
              <p>
                {current.discrete ? 'Discrete' : 'Continuous'} · {current.support}
              </p>
            </div>
          </div>
          <p>{current.description}</p>
          <div className="formula">
            <Tex s={'\\displaystyle ' + current.formula} />
          </div>
          <p>{current.params.map((p) => p.symbol + ' = ' + p.label.toLowerCase()).join('   ·   ')}</p>
          <strong>Related distributions</strong>
          <div className="relations">
            {relations
              .filter(([a, b]) => id === a || id === b)
              .map(([a, b, kind, info]) => {
                const f = families.find((f) => f.id === (id === a ? b : a))!
                return (
                  <button
                    key={a + b}
                    className="row-select"
                    onClick={(e) => {
                      setId(f.id)
                      e.currentTarget.closest('dialog')!.scrollTop = 0
                    }}
                  >
                    <span>
                      <b>{f.name}</b> · {kind}
                      <small>{info}</small>
                    </span>
                    <ChevronRight size={16} />
                  </button>
                )
              })}
          </div>
          <div className="actions">
            {canAdd && (
              <button className="btn" onClick={() => pick(current.id, true)}>
                <Plus size={16} />
                Add to plot
              </button>
            )}
            <button className="btn fill" onClick={() => pick(current.id, false)}>
              Use distribution <ArrowRight size={15} />
            </button>
          </div>
        </>
      ) : (
        <>
          <div className="finder">
            <Search size={16} />
            <input
              autoFocus
              className="field"
              placeholder="Search distributions"
              aria-label="Search distributions"
              value={query}
              onChange={(e) => setQuery(e.target.value)}
              onKeyDown={(e) => {
                if (e.key === 'Enter' && filtered.length) {
                  if (variant === 'atlas') setId(filtered[0].id)
                  else pick(filtered[0].id, variant === 'add')
                }
              }}
            />
          </div>
          <div className="family-filter">
            {['All', 'Continuous', 'Discrete'].map((g) => (
              <button key={g} aria-pressed={group === g} onClick={() => setGroup(g)}>
                {g}
              </button>
            ))}
          </div>
          <div className="family-list">
            {filtered.map((f) => (
              <button
                key={f.id}
                className="row-select"
                onClick={() => (variant === 'atlas' ? setId(f.id) : pick(f.id, variant === 'add'))}
              >
                <Preview f={f} />
                <span>
                  {f.name}
                  <small>{f.discrete ? 'Discrete' : 'Continuous'}</small>
                </span>
                {variant === 'atlas' ? (
                  <BookOpen size={15} />
                ) : variant === 'switch' && active === f.id ? (
                  <Check size={16} color="var(--blue)" />
                ) : null}
              </button>
            ))}
          </div>
          {!filtered.length && <p>No distributions match this search.</p>}
        </>
      )}
    </Modal>
  )
}

export function Inverse({
  c,
  mode,
  apply,
  close,
}: { c: Curve; mode: Region; apply: (a: number, b: number) => void } & Close) {
  const [p, setP] = useState(0.95)
  const valid = p > 0 && p < 1
  const { a, b } = bounds(c.law, mode, valid ? p : 0.95)
  const ok = valid && isFinite(a) && isFinite(b)
  return (
    <Modal title="Find bounds from probability" close={close}>
      <p>
        {mode === 'left'
          ? 'Find the upper cutoff for this left-tail area.'
          : mode === 'right'
            ? 'Find the lower cutoff for this right-tail area.'
            : mode === 'outside'
              ? 'Split this probability equally between both tails.'
              : 'Find the central interval with equal tails.'}{' '}
        {c.f.discrete ? 'The quantiles fall on integers, so the actual probability may differ.' : ''}
      </p>
      <label>
        Target probability
        <Numeric value={p} onChange={setP} step={0.01} label="Target probability" invalid={!ok} />
      </label>
      <div className="family-filter">
        {[0.5, 0.8, 0.9, 0.95, 0.99].map((x) => (
          <button key={x} aria-pressed={x === p} onClick={() => setP(x)}>
            {x * 100}%
          </button>
        ))}
      </div>
      <div className="draw-info">
        {!ok ? (
          'Choose a probability strictly between 0 and 1 with finite bounds.'
        ) : (
          <>
            {mode !== 'left' && (
              <div>
                Lower bound<b>{display(a, 7)}</b>
              </div>
            )}
            {mode !== 'right' && (
              <div>
                Upper bound<b>{display(b, 7)}</b>
              </div>
            )}
          </>
        )}
      </div>
      <div className="actions">
        <button className="btn fill" disabled={!ok} onClick={() => apply(a, b)}>
          Apply bounds <ArrowRight size={16} />
        </button>
      </div>
    </Modal>
  )
}

export function Coordinates({ c, apply, close }: { c: Curve; apply: (v: number[]) => void } & Close) {
  const option = alternate(c)!
  const [values, set] = useState(option.numbers)
  let converted: number[] = [],
    error = ''
  try {
    converted = option.convert(values)
    lawFor(c.id, converted)
  } catch {
    error = 'These values are outside the parameter range. Check the signs and magnitudes.'
  }
  return (
    <Modal title={option.name} close={close}>
      <p>Enter an equivalent parameterization of the {c.f.name} distribution.</p>
      <div className="pair">
        {option.labels.map((label, i) => (
          <label key={label}>
            {label}
            <Numeric
              label={label}
              value={values[i]}
              onChange={(x) => set(values.map((q, j) => (i === j ? x : q)))}
            />
          </label>
        ))}
      </div>
      {error ? (
        <p role="alert">{error}</p>
      ) : (
        <div className="draw-info">
          {c.f.params.map((p, j) => (
            <div key={p.key}>
              {p.label}
              <b>{display(converted[j], 7)}</b>
            </div>
          ))}
        </div>
      )}
      <div className="actions">
        <button className="btn fill" disabled={!!error} onClick={() => apply(converted)}>
          Apply parameters
        </button>
      </div>
    </Modal>
  )
}

export function Calculator({ c, close, notify }: { c: Curve; notify: Notify } & Close) {
  const [x, setX] = useState(c.law.quantile(0.5)),
    [p, setP] = useState(0.95),
    [inverse, invert] = useState(false)
  const point = inverse ? c.law.quantile(p) : x
  const l = c.law
  const rows = [
    ['x', point],
    [c.f.discrete ? 'P(X = x)' : 'Density f(x)', l.pdf(point)],
    ['P(X ≤ x)', l.cdf(point)],
    ['P(X > x)', l.sf(point)],
    ['Mean', l.mean],
    ['Median', l.quantile(0.5)],
    ['Standard deviation', Math.sqrt(l.variance)],
    ['Variance', l.variance],
    ['Skewness', l.skewness],
    ['Excess kurtosis', l.kurtosis],
  ] as const
  return (
    <Modal title={c.f.name + ' calculator'} close={close}>
      <div className="family-filter">
        {['Evaluate at x', 'Find quantile'].map((label, i) => (
          <button key={i} aria-pressed={inverse === !!i} onClick={() => invert(!!i)}>
            {label}
          </button>
        ))}
      </div>
      {inverse ? (
        <label>
          Probability p
          <Numeric
            value={p}
            step={0.01}
            onChange={setP}
            label="Quantile probability"
            invalid={p < 0 || p > 1}
          />
        </label>
      ) : (
        <label>
          Value x<Numeric value={x} step={c.f.discrete ? 1 : 0.1} onChange={setX} label="Evaluation point" />
        </label>
      )}
      {Number.isNaN(point) ? (
        <p>Probability must be between zero and one.</p>
      ) : (
        <div className="calculation-table">
          {rows.map(([k, v]) => (
            <button
              key={k}
              title={Number.isNaN(v) ? 'Undefined' : 'Copy ' + k}
              disabled={Number.isNaN(v)}
              onClick={() => copyText(String(v), notify)}
            >
              <span>{k}</span>
              <b>{display(v, 10)}</b>
              <Copy size={13} />
            </button>
          ))}
        </div>
      )}
    </Modal>
  )
}
