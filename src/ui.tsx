import { useEffect, useRef, useState, useMemo, type ReactNode } from 'react'
import { X } from 'lucide-react'
import katex from 'katex'

export function fmt(x: number, digits = 5) {
  if (Number.isNaN(x)) return '—'
  if (!Number.isFinite(x)) return x < 0 ? '−∞' : '∞'
  return Math.abs(x) >= 1e6 || (x !== 0 && Math.abs(x) < 10 ** -digits)
    ? x.toExponential(3).replace(/\.?0+e/, 'e')
    : String(Number(x.toFixed(digits)))
}
export const display = (x: number, digits = 5) => fmt(x, digits).replace('-', '−')
export function Tex({ s }: { s: string }) {
  const html = useMemo(
    () =>
      katex.renderToString(s, {
        displayMode: false,
        throwOnError: false,
        trust: false,
        strict: false,
        maxExpand: 200,
      }),
    [s],
  )
  return <span dangerouslySetInnerHTML={{ __html: html }} />
}
export function Numeric({
  value,
  onChange,
  label,
  integer = false,
  className = '',
  digits = 7,
  step,
  invalid = false,
}: {
  value: number
  onChange: (n: number) => void
  label: string
  integer?: boolean
  className?: string
  digits?: number
  step?: number
  invalid?: boolean
}) {
  const [edit, setEdit] = useState<string | null>(null)
  const n = Number(edit)
  const ok = edit !== null && edit.trim() !== '' && Number.isFinite(n) && (!integer || Number.isInteger(n))
  function commit() {
    if (ok && edit !== fmt(value, digits)) onChange(n)
    setEdit(null)
  }
  return (
    <input
      className={'field ' + className}
      type="text"
      inputMode={integer ? 'numeric' : 'decimal'}
      spellCheck={false}
      aria-label={label}
      aria-invalid={invalid || (edit !== null && !ok)}
      value={edit ?? fmt(value, digits)}
      onFocus={(e) => e.target.select()}
      onChange={(e) => setEdit(e.target.value.replace(/−/g, '-').replace(',', '.'))}
      onBlur={commit}
      onKeyDown={(e) => {
        if (e.key === 'Enter') {
          e.currentTarget.blur()
        }
        if (e.key === 'Escape') {
          setEdit(null)
          e.currentTarget.select()
        }
        if (['ArrowUp', 'ArrowDown'].includes(e.key)) {
          e.preventDefault()
          onChange(
            Number(
              (
                (ok ? n : value) +
                (e.key === 'ArrowUp' ? 1 : -1) * (step ?? 1) * (e.shiftKey ? 10 : 1)
              ).toPrecision(12),
            ),
          )
          setEdit(null)
        }
      }}
    />
  )
}
export function Modal({
  title,
  close,
  children,
  width,
}: {
  title: string
  close: () => void
  children: ReactNode
  width?: number
}) {
  const ref = useRef<HTMLDialogElement>(null)
  useEffect(() => {
    const el = ref.current!
    el.showModal()
    return () => el.close()
  }, [])
  return (
    <dialog
      ref={ref}
      style={width ? { width: 'min(' + width + 'px, calc(100vw - 26px))' } : {}}
      onCancel={(e) => {
        e.preventDefault()
        close()
      }}
      onClick={(e) => {
        if (e.target === e.currentTarget) {
          const r = e.currentTarget.getBoundingClientRect()
          if (e.clientX < r.x || e.clientX > r.right || e.clientY < r.y || e.clientY > r.bottom) close()
        }
      }}
      aria-label={title}
    >
      <div className="dhead">
        <h2>{title}</h2>
        <button className="ico" aria-label="Close dialog" onClick={close}>
          <X size={18} />
        </button>
      </div>
      <div className="dbody">{children}</div>
    </dialog>
  )
}
export function Pop({
  label,
  trigger,
  children,
  buttonClass = 'ico',
  place = '',
  keep = false,
}: {
  label: string
  trigger: ReactNode
  children: ReactNode
  buttonClass?: string
  place?: string
  keep?: boolean
}) {
  const [open, set] = useState(false),
    root = useRef<HTMLSpanElement>(null)
  useEffect(() => {
    if (!open) return
    function dismiss(e: Event) {
      if (!root.current?.contains(e.target as Node)) set(false)
    }
    function key(e: KeyboardEvent) {
      if (e.key === 'Escape') {
        set(false)
        root.current?.querySelector('button')?.focus()
      }
    }
    document.addEventListener('pointerdown', dismiss)
    document.addEventListener('keydown', key)
    document.addEventListener('focusin', dismiss)
    return () => {
      document.removeEventListener('pointerdown', dismiss)
      document.removeEventListener('keydown', key)
      document.removeEventListener('focusin', dismiss)
    }
  }, [open])
  return (
    <span className="popwrap" ref={root}>
      <button
        className={buttonClass}
        title={label}
        aria-label={label}
        aria-expanded={open}
        onClick={() => set((x) => !x)}
      >
        {trigger}
      </button>
      {open && (
        <div
          className={'pop ' + place}
          onClick={(e) => {
            if (!keep && (e.target as Element).closest('button:enabled')) set(false)
          }}
        >
          {children}
        </div>
      )}
    </span>
  )
}
export function saveBlob(blob: Blob, name: string) {
  const url = URL.createObjectURL(blob),
    a = document.createElement('a')
  a.href = url
  a.download = name
  a.click()
  setTimeout(() => URL.revokeObjectURL(url), 20000)
}
export function useSize<T extends HTMLElement>() {
  const ref = useRef<T>(null)
  const [size, setSize] = useState({ w: 800, h: 540 })
  useEffect(() => {
    const ro = new ResizeObserver(([e]) => {
      if (e.contentRect.width > 0)
        setSize({ w: Math.round(e.contentRect.width), h: Math.round(e.contentRect.height) })
    })
    ro.observe(ref.current!)
    return () => ro.disconnect()
  }, [])
  return [ref, size] as const
}
export type Notify = (message: string) => void
export async function copyText(s: string, notify: Notify) {
  try {
    await navigator.clipboard.writeText(s)
    notify('Copied to clipboard')
  } catch {
    notify('Clipboard unavailable in this browser')
  }
}
