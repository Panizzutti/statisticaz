import { useEffect, useId, useLayoutEffect, useRef, useState, type ComponentProps } from 'react'
import { createPortal } from 'react-dom'
import { complete } from './completion'
import './modelEditor.css'

type Props = Omit<ComponentProps<'textarea'>, 'onChange' | 'value'> & {
  value: string
  before?: string
  onSuggest?: (line?: number) => void
  onValue: (value: string) => void
}

export function ModelEditor({ value, before = '', onSuggest, onValue, onKeyDown, onBlur, ...props }: Props) {
  const area = useRef<HTMLTextAreaElement>(null)
  const panel = useRef<HTMLDivElement>(null)
  const id = useId()
  const [caret, setCaret] = useState(-1)
  const [active, pick] = useState(0)
  const [force, setForce] = useState(false)
  const next = useRef<number | null>(null)
  const text = value.slice(0, Math.max(0, caret))
  const line = text.lastIndexOf('\n') + 1
  const { word, entries, hint, index } = complete(before + text.slice(0, line), text.slice(line), force)
  const open = caret >= 0 && !!(entries.length || hint?.args)
  const currentLine = (before + text).split('\n').length
  useEffect(() => {
    if (!open || !onSuggest) return
    onSuggest(currentLine)
    return () => onSuggest(undefined)
  }, [open, onSuggest, currentLine])
  function show(pos: number, explicit = false) {
    setCaret(pos)
    pick(0)
    setForce(explicit)
  }
  function write(updated: string, pos: number) {
    if (updated.length > (props.maxLength ?? 32768)) return
    next.current = pos
    onValue(updated)
    show(pos)
  }
  useLayoutEffect(() => {
    if (next.current !== null) {
      area.current?.setSelectionRange(next.current, next.current)
      next.current = null
    }
  })
  function accept(i: number) {
    const entry = entries[i]
    if (!entry) return
    const right = value.slice(caret).replace(/^\w*/, '')
    const addParens = entry.args && !right.startsWith('(')
    const insert = entry.name + (addParens ? '()' : '')
    const left = value.slice(0, caret - word.length) + insert
    write(left + right, left.length - (addParens && entry.args?.length ? 1 : 0))
    if (!addParens) show(-1)
  }
  useLayoutEffect(() => {
    if (!open) return
    const el = area.current!,
      box = panel.current!
    const place = () => {
      const rect = el.getBoundingClientRect()
      const style = getComputedStyle(el)
      const measure = document.createElement('div')
      Object.assign(measure.style, {
        position: 'fixed',
        visibility: 'hidden',
        left: '0',
        top: '0',
        font: style.font,
        lineHeight: style.lineHeight,
        letterSpacing: style.letterSpacing,
        paddingInline: style.paddingInline,
        width: el.clientWidth + 'px',
        whiteSpace: 'pre-wrap',
        overflowWrap: 'anywhere',
      })
      measure.textContent = text + '\u200b'
      document.body.append(measure)
      const y = rect.top + parseFloat(style.paddingTop) + measure.offsetHeight - el.scrollTop
      measure.remove()
      const height = window.visualViewport?.height ?? innerHeight
      const top = window.visualViewport?.offsetTop ?? 0
      const bottom = top + height
      const side = rect.right + box.offsetWidth + 22 < innerWidth
      const x = side ? rect.right + 10 : Math.max(8, Math.min(innerWidth - box.offsetWidth - 8, rect.left))
      const above = !side && y + box.offsetHeight + 12 > bottom && y - top > bottom - y
      const desired = side ? y - 27 : above ? y - parseFloat(style.lineHeight) - box.offsetHeight - 7 : y + 7
      box.style.left = x + 'px'
      box.style.top = Math.max(top + 6, Math.min(desired, bottom - box.offsetHeight - 6)) + 'px'
      box.style.visibility = rect.bottom < top || rect.top > bottom ? 'hidden' : 'visible'
    }
    place()
    window.addEventListener('resize', place)
    window.visualViewport?.addEventListener('resize', place)
    const scroll = (e: Event) => {
      if (!box.contains(e.target as Node)) place()
    }
    document.addEventListener('scroll', scroll, true)
    return () => {
      window.removeEventListener('resize', place)
      window.visualViewport?.removeEventListener('resize', place)
      document.removeEventListener('scroll', scroll, true)
    }
  }, [open, text, entries.length])
  useLayoutEffect(() => {
    const list = panel.current?.querySelector('[role=listbox]')
    const item = list?.children[active] as HTMLElement | undefined
    if (!list || !item) return
    if (item.offsetTop < list.scrollTop) list.scrollTop = item.offsetTop
    if (item.offsetTop + item.offsetHeight > list.scrollTop + list.clientHeight)
      list.scrollTop = item.offsetTop + item.offsetHeight - list.clientHeight
  }, [active, word])
  return (
    <>
      <textarea
        {...props}
        ref={area}
        value={value}
        aria-autocomplete="list"
        aria-controls={open && entries.length ? id : undefined}
        aria-activedescendant={open && entries.length ? id + '-' + active : undefined}
        onChange={(e) => {
          onValue(e.target.value)
          show(e.target.selectionStart)
        }}
        onClick={(e) => {
          const el = e.currentTarget
          show(el.selectionStart === el.selectionEnd ? el.selectionStart : -1)
        }}
        onBlur={(e) => {
          show(-1)
          onBlur?.(e)
        }}
        onKeyDown={(e) => {
          if (e.nativeEvent.isComposing) return
          const el = e.currentTarget
          if (e.ctrlKey && e.code === 'Space') {
            e.preventDefault()
            show(el.selectionStart, true)
            return
          }
          if (open && e.key === 'Escape') {
            e.preventDefault()
            show(-1)
            return
          }
          if (open && entries.length) {
            if (e.key === 'ArrowDown' || e.key === 'ArrowUp') {
              e.preventDefault()
              pick((active + (e.key === 'ArrowDown' ? 1 : -1) + entries.length) % entries.length)
              return
            }
            if (!e.shiftKey && (e.key === 'Tab' || e.key === 'Enter')) {
              e.preventDefault()
              accept(active)
              return
            }
          }
          if (e.key === ')' && el.selectionStart === el.selectionEnd && value[el.selectionStart] === ')') {
            e.preventDefault()
            const pos = el.selectionStart + 1
            el.setSelectionRange(pos, pos)
            show(pos)
            return
          }
          if (
            ['ArrowRight', 'ArrowLeft', 'ArrowUp', 'ArrowDown', 'Home', 'End', 'PageDown', 'PageUp'].includes(
              e.key,
            )
          )
            show(-1)
          onKeyDown?.(e)
        }}
      />
      {open &&
        createPortal(
          <div ref={panel} className="model-suggest" onMouseDown={(e) => e.preventDefault()}>
            {hint?.args && (
              <div className="signature">
                <code>
                  {hint.name}(
                  {hint.args.map((p, i) => (
                    <span key={i}>
                      {i ? ', ' : ''}
                      {index === i ? <b>{p}</b> : p}
                    </span>
                  ))}
                  )
                </code>
                <small>{hint.detail}</small>
              </div>
            )}
            {!!entries.length && (
              <div role="listbox" aria-label="Suggestions" id={id}>
                {entries.map((entry, i) => (
                  <button
                    type="button"
                    role="option"
                    tabIndex={-1}
                    aria-selected={i === active}
                    id={id + '-' + i}
                    key={entry.name + i}
                    onClick={() => accept(i)}
                  >
                    <code>
                      {entry.name}
                      {entry.args && <span>({entry.args.join(', ')})</span>}
                    </code>
                    <small>{entry.detail}</small>
                  </button>
                ))}
              </div>
            )}
            {!!entries.length && <footer>↑ ↓ navigate · Tab to insert · Esc to close</footer>}
          </div>,
          area.current?.closest('dialog') ?? document.body,
        )}
    </>
  )
}
