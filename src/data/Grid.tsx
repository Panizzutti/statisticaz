import { useEffect, useRef, useState, type KeyboardEvent } from 'react'
import {
  ArrowDownAZ,
  ArrowUpAZ,
  ChevronDown,
  ChevronLeft,
  ChevronRight,
  ClipboardPaste,
  Ellipsis,
  FileUp,
  Plus,
  Table2,
  Trash2,
  X,
} from 'lucide-react'
import { Modal, Pop } from '../ui'
import {
  cellLimit,
  columnLimit,
  examples,
  fromSamples,
  nameAt,
  numeric,
  pasteTable,
  type DataState,
} from './table'

type Props = {
  value: DataState
  onChange: (v: DataState) => void
  invalid: number
  selected?: number
  selectRow: (row?: number) => void
}

export function Grid({ value: v, onChange, invalid, selected, selectRow }: Props) {
  const [offset, setOffset] = useState(0)
  const [error, setError] = useState('')
  const [paste, setPaste] = useState<string | null>(null)
  const [pasteError, setPasteError] = useState('')
  const [remove, setRemove] = useState<number | null>(null)
  const holder = useRef<HTMLDivElement>(null)
  const file = useRef<HTMLInputElement>(null)
  const n = v.rows.length,
    m = v.columns.length
  const pageSize = Math.min(60, Math.floor(600 / m))
  const maxRows = Math.floor(cellLimit / m)
  const pages = Math.max(1, Math.ceil(n / pageSize))
  const start = Math.min(offset, (pages - 1) * pageSize)
  const count = Math.max(1, Math.min(maxRows - start, Math.max(14, Math.min(n - start + 1, pageSize + 1))))
  const numberOfRows = Math.max(n, start + count)
  useEffect(() => {
    if (selected != null) {
      setOffset(Math.floor(selected / pageSize) * pageSize)
      requestAnimationFrame(() =>
        holder.current?.querySelector('[data-row="' + selected + '"]')?.scrollIntoView({ block: 'nearest' }),
      )
    }
  }, [selected, pageSize])
  function replace(data: DataState) {
    setError('')
    setOffset(0)
    selectRow()
    onChange(data)
    if (holder.current) {
      holder.current.scrollTop = 0
      holder.current.scrollLeft = 0
    }
  }
  async function importCSV(f: File) {
    try {
      if (f.size > 4_000_000) throw Error('Choose a file up to 4 MB.')
      replace(pasteTable(v, await f.text()))
    } catch (e) {
      setError((e as Error).message)
    }
  }
  function changePage(page: number) {
    setOffset(page * pageSize)
    selectRow()
    if (holder.current) holder.current.scrollTop = 0
  }
  function jump(r: number, c: number) {
    if (r >= maxRows || r < 0 || c < 0 || c >= m) return
    if (r < start || r >= start + count) {
      setOffset(Math.floor(r / pageSize) * pageSize)
    }
    requestAnimationFrame(() =>
      holder.current?.querySelector<HTMLInputElement>('[data-cell="' + r + '-' + c + '"]')?.focus(),
    )
  }
  function navigate(e: KeyboardEvent<HTMLInputElement>, r: number, c: number) {
    if (e.nativeEvent.isComposing) return
    const input = e.currentTarget
    const all = input.selectionStart === 0 && input.selectionEnd === input.value.length
    if (e.key === 'ArrowDown' || e.key === 'ArrowUp' || e.key === 'Enter') {
      e.preventDefault()
      jump(r + (e.key === 'ArrowUp' || e.shiftKey ? -1 : 1), c)
    } else if (e.key === 'ArrowRight' && (all || input.selectionStart === input.value.length) && c + 1 < m) {
      e.preventDefault()
      jump(r, c + 1)
    } else if (e.key === 'ArrowLeft' && (all || input.selectionEnd === 0) && c > 0) {
      e.preventDefault()
      jump(r, c - 1)
    }
  }
  function edit(r: number, c: number, val: string) {
    const rows = v.rows.slice()
    while (rows.length <= r) rows.push(Array(m).fill(''))
    rows[r] = rows[r].slice()
    rows[r][c] = val
    onChange({ ...v, rows })
  }
  function addCol() {
    const columns = [...v.columns, nameAt(m)]
    onChange({ ...v, columns, rows: v.rows.map((row) => [...row, '']), y: m === 1 ? 1 : v.y })
    requestAnimationFrame(() =>
      holder.current?.querySelector<HTMLInputElement>('[data-name="' + m + '"]')?.focus(),
    )
  }
  function deleteCol(c: number) {
    const columns = v.columns.filter((_, j) => j !== c)
    const x = Math.min(columns.length - 1, v.x > c ? v.x - 1 : v.x)
    const y = v.y > c ? v.y - 1 : v.y
    replace({
      ...v,
      columns,
      rows: v.rows.map((row) => row.filter((_, j) => j !== c)),
      x,
      y: y === x || y >= columns.length ? (x + 1) % columns.length : y,
      mode: columns.length === 1 ? 'explore' : v.mode,
    })
  }
  function sort(sign: number) {
    const rows = v.rows.slice().sort((a, b) => {
      const x = numeric(a[v.x]),
        y = numeric(b[v.x])
      if (!Number.isFinite(x)) return Number.isFinite(y) ? 1 : 0
      if (!Number.isFinite(y)) return -1
      return sign * (x! - y!)
    })
    replace({ ...v, rows })
  }
  return (
    <aside className="dt-grid" aria-label="Data table">
      <div className="dt-top">
        <h2>Data table</h2>
        <input
          type="file"
          accept=".csv,.tsv,.txt,text/csv,text/tab-separated-values"
          ref={file}
          hidden
          onChange={(e) => {
            const f = e.target.files?.[0]
            if (f) void importCSV(f)
            e.target.value = ''
          }}
        />
        <Pop
          label="Import data"
          trigger={
            <>
              <FileUp size={15} />
              Import
              <ChevronDown size={13} />
            </>
          }
          buttonClass="btn"
        >
          <button onClick={() => file.current?.click()}>
            <FileUp size={16} />
            Open CSV or TSV
          </button>
          <button
            onClick={() => {
              setPaste('')
              setPasteError('')
            }}
          >
            <ClipboardPaste size={16} />
            Paste table
          </button>
          <hr />
          <small>Example data</small>
          {Object.keys(examples).map((key) => (
            <button key={key} onClick={() => replace(examples[key])}>
              <Table2 size={15} />
              {key}
            </button>
          ))}
        </Pop>
        <Pop label="Table options" trigger={<Ellipsis size={18} />}>
          <small>Sort by {v.columns[v.x].slice(0, 20) || nameAt(v.x)}</small>
          <button onClick={() => sort(1)}>
            <ArrowDownAZ size={16} />
            Smallest first
          </button>
          <button onClick={() => sort(-1)}>
            <ArrowUpAZ size={16} />
            Largest first
          </button>
          <hr />
          <button disabled={m === 1} onClick={() => setRemove(v.x)}>
            <X size={16} />
            Remove column…
          </button>
          <button className="danger" onClick={() => replace(fromSamples([]))}>
            <Trash2 size={16} />
            Clear table
          </button>
        </Pop>
      </div>
      {error && (
        <div className="dt-warn" role="alert">
          {error}
          <button onClick={() => setError('')} aria-label="Dismiss import error">
            <X size={15} />
          </button>
        </div>
      )}
      {invalid > 0 && (
        <div className="dt-warn" role="status">
          {invalid} nonnumeric {invalid === 1 ? 'cell' : 'cells'} excluded. Check highlighted values.
        </div>
      )}
      <div className="dt-scroll" ref={holder}>
        <table style={{ minWidth: 36 + 28 + 92 * m }}>
          <colgroup>
            <col style={{ width: 36 }} />
            {v.columns.map((_, c) => (
              <col key={c} />
            ))}
            <col style={{ width: 28 }} />
          </colgroup>
          <thead>
            <tr>
              <th aria-label="Row number">#</th>
              {v.columns.map((name, c) => (
                <th key={c}>
                  <input
                    value={name}
                    data-name={c}
                    placeholder={nameAt(c)}
                    maxLength={70}
                    aria-label={'Column ' + (c + 1) + ' name'}
                    onChange={(e) =>
                      onChange({ ...v, columns: v.columns.map((s, i) => (i === c ? e.target.value : s)) })
                    }
                    onFocus={(e) => e.target.select()}
                    onKeyDown={(e) => {
                      if (e.key === 'Enter') jump(0, c)
                    }}
                  />
                </th>
              ))}
              <th>
                <button
                  onClick={addCol}
                  className="dt-grid-action"
                  disabled={m >= columnLimit || n * (m + 1) > cellLimit}
                  aria-label="Add column"
                  title="Add column"
                >
                  <Plus size={16} />
                </button>
              </th>
            </tr>
          </thead>
          <tbody>
            {Array.from({ length: count }, (_, index) => {
              const r = start + index
              return (
                <tr key={r} data-row={r} className={selected === r ? 'dt-selected' : ''}>
                  <th>{r + 1}</th>
                  {v.columns.map((name, c) => {
                    const val = v.rows[r]?.[c] ?? ''
                    const parsed = numeric(val)
                    return (
                      <td key={c}>
                        <input
                          inputMode="decimal"
                          autoComplete="off"
                          spellCheck={false}
                          aria-label={(name || nameAt(c)) + ' row ' + (r + 1)}
                          data-cell={r + '-' + c}
                          value={val}
                          aria-invalid={parsed !== null && !Number.isFinite(parsed)}
                          onFocus={(e) => {
                            e.target.select()
                            selectRow(r)
                          }}
                          onChange={(e) => edit(r, c, e.target.value)}
                          onKeyDown={(e) => navigate(e, r, c)}
                          onPaste={(e) => {
                            const text = e.clipboardData.getData('text')
                            if (/[\r\n\t,;]/.test(text.trimEnd())) {
                              e.preventDefault()
                              try {
                                setError('')
                                onChange(pasteTable(v, text, [r, c]))
                              } catch (err) {
                                setError((err as Error).message)
                              }
                            }
                          }}
                        />
                      </td>
                    )
                  })}
                  <td>
                    {r < n && (
                      <button
                        className="dt-grid-action"
                        aria-label={'Delete row ' + (r + 1)}
                        title="Delete row"
                        onClick={() => {
                          selectRow()
                          onChange({ ...v, rows: v.rows.filter((_, i) => i !== r) })
                        }}
                      >
                        <X size={14} />
                      </button>
                    )}
                  </td>
                </tr>
              )
            })}
          </tbody>
        </table>
        <button
          className="dt-append"
          disabled={numberOfRows > maxRows || n >= maxRows}
          onClick={() => {
            const rows = [...v.rows, Array(m).fill('')]
            onChange({ ...v, rows })
            jump(n, 0)
          }}
        >
          <Plus size={15} />
          Add row
        </button>
      </div>
      <div className="dt-grid-foot">
        <span>
          {n.toLocaleString()} {n === 1 ? 'row' : 'rows'} · {m} {m === 1 ? 'column' : 'columns'}
        </span>
        {pages > 1 ? (
          <span>
            <button
              className="ico"
              disabled={!start}
              aria-label="Previous page"
              onClick={() => changePage(start / pageSize - 1)}
            >
              <ChevronLeft size={16} />
            </button>
            {start / pageSize + 1} / {pages}
            <button
              className="ico"
              disabled={start / pageSize + 1 >= pages}
              aria-label="Next page"
              onClick={() => changePage(start / pageSize + 1)}
            >
              <ChevronRight size={16} />
            </button>
          </span>
        ) : (
          <button
            onClick={() => {
              setPaste('')
              setPasteError('')
            }}
          >
            <ClipboardPaste size={14} />
            Paste table
          </button>
        )}
      </div>
      {paste !== null && (
        <Modal title="Paste a table" close={() => setPaste(null)}>
          <p>
            Paste spreadsheet cells, a column of numbers or CSV. A header row is optional. This replaces the
            table.
          </p>
          <textarea
            className="dt-paste"
            rows={8}
            spellCheck={false}
            autoFocus
            aria-label="Paste data here"
            value={paste}
            placeholder={'x,y\n1,2\n3,4'}
            onChange={(e) => setPaste(e.target.value)}
          />
          {pasteError && (
            <span role="alert" className="danger">
              {pasteError}
            </span>
          )}
          <div className="actions">
            <button className="btn" onClick={() => setPaste(null)}>
              Cancel
            </button>
            <button
              className="btn fill"
              disabled={!paste.trim()}
              onClick={() => {
                try {
                  replace(pasteTable(v, paste))
                  setPaste(null)
                } catch (e) {
                  setPasteError((e as Error).message)
                }
              }}
            >
              Replace data
            </button>
          </div>
        </Modal>
      )}
      {remove !== null && (
        <Modal title="Remove a column" close={() => setRemove(null)}>
          <label>
            Column
            <select className="field" value={remove} onChange={(e) => setRemove(+e.target.value)}>
              {v.columns.map((s, i) => (
                <option value={i} key={i}>
                  {s || nameAt(i)}
                </option>
              ))}
            </select>
          </label>
          <div className="actions">
            <button className="btn" onClick={() => setRemove(null)}>
              Cancel
            </button>
            <button
              className="btn danger"
              onClick={() => {
                deleteCol(remove)
                setRemove(null)
              }}
            >
              Remove column
            </button>
          </div>
        </Modal>
      )}
    </aside>
  )
}
