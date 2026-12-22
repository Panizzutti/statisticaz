import { symbols } from './completion'
import { fresh, initialSimulation } from './projects'

export const examples = [
  {
    name: 'Poisson, CMP and GammaDiffPoisson',
    note: 'All three share the mean. CMP and GammaDiffPoisson also share the variance.',
    ...initialSimulation,
  },
  {
    name: 'A named PDF',
    note: 'Define D once, draw X and Y independently, and query D directly.',
    source: 'shape = 2\nD = PDF(x^shape, 0, 1)\nX ~ D\nY ~ D\nD.pdf(0.5)\nD.cdf(0.5)\nE(X)\nP(Y <= 0.5)',
    target: 'D',
  },
  {
    id: 'hcount',
    name: 'HCount beyond the CMP limit',
    note: 'Compare HCount with GammaDiffPoisson at mean 5.4. Try variances 15, 50 and 1,000.',
    source: 'm = 5.4\nv = 50\nX ~ HCountMV(m, v)\nY ~ GammaDiffPoissonMV(m, v)',
    target: 'X',
    shown: ['X', 'Y'],
    region: { mode: 'left' as const, a: 0, b: 0, p: 0.95 },
  },
  {
    name: 'GammaDiffPoisson',
    note: 'Vary dispersion θ at a fixed mean. At θ = 1 the two laws coincide.',
    source: 'm = 5.4\ntheta = 0.5\nX ~ GammaDiffPoisson(m, theta)\nY ~ Poisson(m)\nVar(X)',
    target: 'X',
    shown: ['X', 'Y'],
  },
  {
    name: 'Conway–Maxwell–Poisson',
    note: 'Control the rate λ and exponent ν of a CMP directly.',
    source: 'lambda = 3\nnu = 0.7\nX ~ CMP(lambda, nu)\nE(X)\nVar(X)',
    target: 'X',
  },
  {
    name: 'A reusable family',
    note: 'Define a probability law once and compare two parameter values.',
    source: 'Power(t) = Density(x^t, 0, 1)\nX ~ Power(2)\nY ~ Power(5)\nE(X)\nE(Y)',
    target: 'X',
    shown: ['X', 'Y'],
  },
  {
    name: 'A custom density',
    note: 'Change the shape, then inspect the law of the square.',
    source: 'a = 1.2\nX ~ Density(exp(-(x^2-a)^2), -2.5, 2.5)\nY = X^2\nP(X > 0)',
    target: 'X',
  },
  {
    name: 'Build a CMP from weights',
    note: 'Compare a user-defined finite approximation with the count law.',
    source:
      'lambda = 3\nnu = 0.7\nX ~ PMF(exp(k*log(lambda)-nu*logFactorial(k)), 0, 40)\nY ~ CMP(lambda, nu)\nVar(X)',
    target: 'X',
    shown: ['X', 'Y'],
  },
  {
    name: 'Fit a custom count law',
    note: 'Solve for a and b in an integer weight formula to match the first two moments.',
    source: 'm = 4\nv = 10\nX ~ FitPMF(exp(a*k-b*logFactorial(k)), 0, 60, m, v, 1, 1)\nE(X)\nVar(X)',
    target: 'X',
  },
  {
    name: 'Fit a custom density',
    note: 'Recover both shape parameters of a beta kernel from its mean and variance.',
    source: 'm = 0.4\nv = 0.04\nX ~ FitDensity(x^(a-1)*(1-x)^(b-1), 0, 1, m, v, 1, 1)\nE(X)\nVar(X)',
    target: 'X',
  },
  {
    name: 'Match a custom law to moments',
    note: 'Shift and scale an arbitrary density to a target mean and variance.',
    source: 'm = 5\nv = 2\nX ~ Density(x*(1-x)^3, 0, 1)\nY = moments(X, m, v)\nE(Y)\nVar(Y)',
    target: 'Y',
  },
  {
    name: 'Irregular discrete support',
    note: 'Give points relative weights and combine equal outcomes.',
    source: 'X ~ Discrete([-2, 0.5, 2, 3], [1, 3, 2, 1])\nY = X^2\nP(X <= 0.5)',
    target: 'X',
  },
  {
    name: 'Dependence and conditioning',
    note: 'Y depends on X. Conditional queries use joint draws.',
    source: 'X ~ Normal(0, 1)\nY ~ Normal(X, 0.5)\nZ = Y - X\nP(Y > 0 | X > 0)\ncorr(X, Y)',
    target: 'Y',
    shown: ['X', 'Y'],
  },
  {
    name: 'From a CDF or a quantile',
    note: 'Define the same law two ways and compare the results.',
    source: 'X ~ CDF(x^2, 0, 1)\nY ~ Quantile(sqrt(p))\nQ(X, 0.9)\nQ(Y, 0.9)',
    target: 'X',
    shown: ['X', 'Y'],
  },
  {
    name: 'A two-component mixture',
    note: 'Change the weight of the first component.',
    source: 'w = 0.35\nX ~ Normal(-2, 1)\nY ~ Normal(1.5, 0.8)\nZ = mixture(X, Y, w)',
    target: 'Z',
  },
  {
    name: 'Build GammaDiffPoisson from S',
    note: 'Take second differences of the integrated gamma survival on counts 0–40 and compare with the full law.',
    source:
      'm = 5.4\ntheta = 0.5\nS(j) = if(j <= 0, j, m*gammaQ(j/theta,m/theta) + j*gammaP(j/theta+1,m/theta))\nX ~ PMF(max(0, 2*S(k)-S(k+1)-S(k-1)), 0, 40)\nY ~ GammaDiffPoisson(m,theta)\nVar(X)\nVar(Y)',
    target: 'X',
    shown: ['X', 'Y'],
  },
]
// Open a public example as a new project, leaving existing workspaces intact.
export function exampleProject(id: string) {
  const example = examples.find((e) => e.id === id)
  if (!example) throw Error('Unknown example.')
  const doc = fresh(example.name)
  const { source, shown, target, region } = example
  return { ...doc, sim: { ...initialSimulation, source, shown, target, region } }
}

export function nextNames(source: string) {
  const names = new Set(
    [...source.matchAll(/^\s*([A-Za-z_]\w*)\s*(?:\([^()]*\)\s*)?[~∼=]/gm)].map((m) => m[1]),
  )
  function unique(s: string) {
    let name = s,
      i = 1
    while (names.has(name)) name = s + i++
    return name
  }
  const name = ['X', 'Y', 'Z', 'W'].find((n) => !names.has(n)) ?? unique('X')
  return { unique, name }
}
export function templates(source: string, target?: string) {
  const { name, unique } = nextNames(source)
  const v = (body: string) => name + ' ' + body
  const m = unique('m'),
    variance = unique('v')
  return [
    ...symbols(source)
      .laws.filter((l) => !l.args)
      .flatMap(({ name }) => [
        ['Draw from ' + name, v('~ ' + name)],
        ['Query ' + name, name + '.cdf(0.5)'],
      ]),
    ['Custom density', v('~ Density(x^2, 0, 1)')],
    ['Integer weights', v('~ PMF(k^2, 1, 6)')],
    ['Points and weights', v('~ Discrete([0, 2, 7], [1, 3, 1])')],
    ['Cumulative distribution', v('~ CDF(x^2, 0, 1)')],
    ['Quantile function', v('~ Quantile(sqrt(p))')],
    ['Normal', v('~ Normal(0, 1)')],
    ...['GammaDiffPoisson', 'CMP'].flatMap((f, i) => {
      return [
        [
          f + ' · mean and variance',
          m + ' = 4\n' + variance + ' = 10\n' + v('~ ' + f + 'MV(' + m + ', ' + variance + ')'),
        ],
        [f + (i ? ' · λ, ν' : ' · λ, θ'), v('~ ' + f + '(3, 0.5)')],
      ]
    }),
    [
      'HCount · mean and variance',
      m + ' = 5.4\n' + variance + ' = 50\n' + v('~ HCountMV(' + m + ', ' + variance + ')'),
    ],
    ['HCount · a, t', v('~ HCount(3, 0.2)')],
    ['Fit a custom density', v('~ FitDensity(x^(a-1)*(1-x)^(b-1), 0, 1, 0.4, 0.04, 1, 1)')],
    ['Fit integer weights', v('~ FitPMF(exp(a*k-b*logFactorial(k)), 0, 60, 4, 10, 1, 1)')],
    ['Parameter', unique('a') + ' = 1'],
    ...(target
      ? [
          ['Transform', v('= ' + target + '^2')],
          ['Shift and scale', v('= moments(' + target + ', 3, 2)')],
          ['Probability', 'P(' + target + ' > 0)'],
          ['Expected value', 'E(' + target + ')'],
          ['Variance', 'Var(' + target + ')'],
          ['Quantile', 'Q(' + target + ', 0.95)'],
        ]
      : []),
  ]
}
