import Papa from 'papaparse'
import type { BayesFields } from './bayes'
import type { BootstrapStat, FitId, Model, Tail, Test } from './analysis'

export type GroupFields = { n: string; average: string; sd: string; successes: string }
export type DataState = {
  bayes?: BayesFields
  totals?: GroupFields[]
  sigma?: string[]
  predictAt?: string
  rows: string[][]
  columns: string[]
  x: number
  y: number
  mode: 'explore' | 'regression' | 'inference' | 'bootstrap' | 'bayes'
  chart: 'hist' | 'box' | 'ecdf' | 'qq'
  bins: number
  fit: 'none' | FitId
  model: Model
  residuals: boolean
  test: Test
  tail: Tail
  nullValue: string
  confidence: number
  statistic: BootstrapStat
  draws: number
  seed: number
}
export const cellLimit = 100000
export const columnLimit = 40
export const nameAt = (i: number) => 'x' + (i + 1)

export const initialData: DataState = {
  columns: ['Study hours', 'Exam score'],
  rows: [
    [2.1, 52],
    [5.5, 72],
    [7.2, 78],
    [3.3, 64],
    [6.4, 74],
    [4.2, 59],
    [1.5, 48],
    [8.8, 94],
    [5.3, 78],
    [3.7, 64],
    [6.7, 87],
    [2.5, 58],
    [4.6, 73],
    [7.8, 83],
    [9.1, 89],
    [3.1, 56],
    [8.2, 79],
    [6.1, 81],
    [4.8, 68],
    [2.2, 60],
    [1.1, 55],
    [7.6, 88],
    [4.1, 73],
    [5.7, 66],
    [6.9, 78],
    [3.6, 54],
    [8.6, 87],
    [5.1, 69],
    [2.9, 62],
    [6.3, 72],
  ].map((r) => r.map(String)),
  x: 0,
  y: 1,
  mode: 'regression',
  chart: 'hist',
  bins: 0,
  fit: 'none',
  model: 'linear',
  residuals: false,
  test: 'one',
  tail: 'both',
  nullValue: '0',
  confidence: 0.95,
  statistic: 'mean',
  draws: 2000,
  seed: 42,
}
export const examples: Record<string, DataState> = {
  'Study hours & scores': initialData,
  'Delivery times': {
    ...initialData,
    columns: ['Minutes'],
    rows: [
      18, 24, 17, 28, 21, 29, 25, 22, 32, 31, 9, 16, 24, 33, 26, 19, 30, 24, 32, 42, 18, 23, 26, 23, 33, 37,
      21, 25, 24, 26, 35, 28, 21, 29, 23, 25, 28, 21, 31, 26, 23, 22, 30, 14, 23, 32, 30, 28, 20, 19, 29, 24,
      37, 35, 27, 17, 26, 24, 27, 15, 32, 25, 29, 19, 24, 17, 24, 22, 27, 21, 22, 27, 28, 25, 23, 31, 21, 30,
      24, 26,
    ].map((v) => [String(v)]),
    mode: 'explore',
    fit: 'normal',
    y: 0,
    bins: 12,
  },
  'Before & after': {
    ...initialData,
    columns: ['Before', 'After'],
    rows: [
      [19, 23],
      [16, 18],
      [21, 20],
      [23, 28],
      [11, 14],
      [14, 15],
      [21, 22],
      [14, 14],
      [22, 27],
      [25, 24],
      [19, 20],
      [28, 31],
    ].map((r) => r.map(String)),
    mode: 'inference',
    test: 'paired',
  },
  'Conversion experiment': {
    ...initialData,
    columns: ['Control', 'Variant'],
    rows: Array.from({ length: 64 }, (_, i) => [
      String(+((i * 19) % 64 < 12)),
      String(+((i * 27) % 64 < 23)),
    ]),
    mode: 'inference',
    test: 'twoProportions',
  },
  'Dice counts': {
    ...initialData,
    columns: ['Observed', 'Weight'],
    rows: [11, 21, 17, 18, 14, 19].map((x) => [String(x), '1']),
    mode: 'inference',
    test: 'goodness',
  },
}

export function fromSamples(cols: { name: string; values: number[] }[]): DataState {
  if (!cols.length) return { ...initialData, columns: ['x1', 'x2'], rows: [], mode: 'explore' }
  const n = Math.max(...cols.map((c) => c.values.length))
  const rows = Array.from({ length: n }, (_, i) =>
    cols.map((c) => (Number.isFinite(c.values[i]) ? String(c.values[i]) : '')),
  )
  return {
    ...initialData,
    columns: cols.map((c) => c.name),
    rows,
    mode: 'explore',
    y: cols.length > 1 ? 1 : 0,
  }
}

export function numeric(s: string) {
  const v = s.trim().replace(/^−/, '-')
  if (!v || /^(NA|N\/A|null|nan)$/i.test(v)) return null
  return /^[+\-]?(?:\d+\.?\d*|\.\d+)(?:[eE][+\-]?\d+)?$/.test(v) ? Number(v) : NaN
}
export function csv(rows: string[][], columns: string[]) {
  // Neutralize formula cells without changing negative numeric values.
  const safe = (s: string) => (/^[=+\-@\t\r]/.test(s) && !Number.isFinite(numeric(s)) ? "'" + s : s)
  return Papa.unparse([columns.map(safe), ...rows.map((row) => row.map(safe))])
}

export function parseTable(input: string, allowHeader = true) {
  const text = input.replace(/^\uFEFF/, '').trimEnd()
  if (!text.trim()) throw Error('Paste a table or choose a CSV file first.')
  if (text.length > 4_000_000) throw Error('Files up to 4 MB are supported.')
  const sep = text.split(/[\r\n]/, 1)[0].includes('\t') ? '\t' : undefined
  const parsed = Papa.parse<string[]>(text, {
    skipEmptyLines: 'greedy',
    delimiter: sep,
    delimitersToGuess: [',', '\t', ';', '|'],
  })
  const error = parsed.errors.find((e) => e.code !== 'UndetectableDelimiter')
  if (error) throw Error('Cannot read this table. ' + error.message)
  const rows = parsed.data
  if (!rows.length) throw Error('No rows found.')
  const width = rows.reduce((n, r) => Math.max(n, r.length), 0)
  if (width > columnLimit) throw Error('Choose a table with up to ' + columnLimit + ' columns.')
  const headers =
    allowHeader &&
    rows.length > 1 &&
    rows[0].some((s) => s.trim()) &&
    rows[0].every((s) => !s.trim() || Number.isNaN(numeric(s)))
      ? rows.shift()
      : undefined
  if (width * rows.length > cellLimit)
    throw Error('Keep imports below ' + cellLimit.toLocaleString() + ' cells.')
  const decimalComma = parsed.meta.delimiter === ';' || parsed.meta.delimiter === '\t'
  return {
    headers: headers?.map((s) => s.trim()),
    width,
    rows: rows.map((r) =>
      Array.from({ length: width }, (_, i) => {
        const s = (r[i] ?? '').trim()
        return decimalComma ? s.replace(/^([+−-]?\d+),(\d+)$/, '$1.$2') : s
      }),
    ),
  }
}

export function pasteTable(state: DataState, text: string, at?: [number, number]) {
  // Replacing the demo from its first cell must never leave sample rows behind.
  if (
    at?.[0] === 0 &&
    at[1] === 0 &&
    Object.values(examples).some(
      (v) =>
        v.rows.length === state.rows.length &&
        v.rows.every(
          (row, i) =>
            row.length === state.rows[i].length && row.every((value, j) => state.rows[i][j] === value),
        ),
    )
  )
    at = undefined
  const [r, c] = at ?? [0, 0]
  const src = parseTable(text, r === 0)
  const target = at ? state : fromSamples([])
  const w = Math.max(at ? state.columns.length : 0, c + src.width)
  const h = Math.max(target.rows.length, r + src.rows.length)
  if (w > columnLimit || w * h > cellLimit)
    throw Error('This paste exceeds the table limit. Try fewer rows or columns.')
  const columns = Array.from(
    { length: w },
    (_, i) => src.headers?.[i - c] || (at && state.columns[i]) || nameAt(i),
  )
  const rows = Array.from({ length: h }, (_, i) =>
    Array.from({ length: w }, (_, j) => src.rows[i - r]?.[j - c] ?? target.rows[i]?.[j] ?? ''),
  )
  return { ...target, columns, rows, y: w > 1 && (!at || state.columns.length === 1) ? 1 : target.y }
}
