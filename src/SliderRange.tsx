import { useState, type ReactNode } from 'react'
import { RotateCcw } from 'lucide-react'
import { fmt } from './ui'
import './sliderRange.css'

export type Limits = { lo: number; hi: number }
export type Ranges = Record<string, Limits>
export function bounds(value: number, auto: Limits, manual?: Limits) {
  const { lo, hi } = manual ?? auto
  const a = Math.min(lo, value),
    b = Math.max(hi, value)
  return b > a ? { lo: a, hi: b } : { lo: a, hi: a + 1 }
}
export function withRange(ranges: Ranges | undefined, name: string, next?: Limits) {
  const copy = { ...ranges }
  if (next) copy[name] = next
  else delete copy[name]
  return Object.keys(copy).length ? copy : undefined
}
export function sliderValue(x: number, lo: number, hi: number) {
  if (x <= lo || x >= hi) return Math.min(hi, Math.max(lo, x))
  const digits = Math.min(14, Math.max(hi - lo > 40 ? 1 : 2, Math.ceil(3 - Math.log10(hi - lo))))
  return Math.min(hi, Math.max(lo, +x.toFixed(digits)))
}

type Props = Limits & {
  label: string
  integer?: boolean
  manual: boolean
  change: (limits?: Limits) => void
  pause?: () => void
  children: ReactNode
}
export function SliderRange({ label, lo, hi, integer, manual, change, pause, children }: Props) {
  const [error, warn] = useState('')
  const [edit, set] = useState<{ key: 'lo' | 'hi'; text: string }>()
  function end(key: 'lo' | 'hi', value: number) {
    const text = edit?.key === key ? edit.text : fmt(value, 6)
    const title = label + (key === 'lo' ? ' minimum' : ' maximum')
    return (
      <label className={'limit ' + key} title={'Edit ' + title.toLowerCase()}>
        <span>{key === 'lo' ? 'Min' : 'Max'}</span>
        <input
          type="text"
          inputMode="decimal"
          spellCheck={false}
          aria-label={title}
          value={text}
          style={{ width: Math.max(2, Math.min(9, text.length + 0.7)) + 'ch' }}
          onFocus={(e) => {
            pause?.()
            warn('')
            set({ key, text: String(value) })
            e.target.select()
          }}
          onChange={(e) => set({ key, text: e.target.value.replace(/−/g, '-').replace(',', '.') })}
          onBlur={() => {
            if (edit?.key !== key) return
            set(undefined)
            const n = Number(edit.text)
            if (!edit.text.trim() || !Number.isFinite(n)) return warn('Enter a finite number.')
            if (integer && !Number.isSafeInteger(n)) return warn('Enter a whole number.')
            if (n === value) return
            const next = { lo, hi, [key]: n }
            if (!(next.lo < next.hi && Number.isFinite(next.hi - next.lo)))
              return warn('Min must be less than Max.')
            change(next)
          }}
          onKeyDown={(e) => {
            if (e.key === 'Escape') {
              e.preventDefault()
              set(undefined)
              warn('')
              e.currentTarget.select()
            }
            if (e.key === 'Enter') {
              e.preventDefault()
              e.currentTarget.blur()
            }
          }}
        />
      </label>
    )
  }
  return (
    <div className={'slider-range' + (manual ? ' manual' : '')}>
      {end('lo', lo)}
      {children}
      {end('hi', hi)}
      {manual && (
        <button
          className="range-reset"
          title="Reset slider limits"
          aria-label={'Reset ' + label + ' limits'}
          onClick={() => {
            pause?.()
            warn('')
            change()
          }}
        >
          <RotateCcw size={12} />
        </button>
      )}
      {error && (
        <div role="alert" className="range-error">
          {error}
        </div>
      )}
    </div>
  )
}
