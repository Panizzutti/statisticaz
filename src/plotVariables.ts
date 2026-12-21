import type { VariableAnalysis } from './variableAnalysis'
import { colors, type PlotCurve } from './probability'

// Interpolation is exclusively for the hover cursor. Interval probabilities and
// quantiles always come from the law (or the original ordered observations).
export function variableCurves(rows: VariableAnalysis[], shown: string[]): PlotCurve[] {
  const group = rows.filter((t) => t.discrete && shown.includes(t.name))
  return rows.map((t, index) => {
    const { x, pdf, cdf, sf } = t
    function at(y: number[], v: number) {
      let l = 0,
        r = x.length
      while (l < r) {
        const i = (l + r) >>> 1
        if (x[i] <= v) l = i + 1
        else r = i
      }
      if (l === 0) return y === sf ? 1 : 0
      const a = l - 1
      if (x[a] === v) return y[a]
      if (l === x.length) return y === cdf ? 1 : 0
      if (t.discrete) return y === pdf ? 0 : y[a]
      if (t.method === 'empirical' && y !== pdf) return y[a]
      if (!isFinite(y[a] + y[l])) return Math.max(y[a], y[l])
      return y[a] + ((y[l] - y[a]) * (v - x[a])) / (x[l] - x[a])
    }
    return {
      id: t.name,
      index,
      trace: t,
      visible: shown.includes(t.name),
      color: colors[index % colors.length],
      values: [],
      f: { discrete: t.discrete },
      law: {
        domain: t.domain,
        mean: t.mean,
        pdf: (v) => at(pdf, v),
        cdf: (v) => at(cdf, v),
        sf: (v) => at(sf, v),
      },
      group: t.discrete ? { position: group.indexOf(t), count: group.length } : undefined,
    }
  })
}
