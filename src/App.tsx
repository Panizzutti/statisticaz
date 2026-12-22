import { useEffect, useRef, useState } from 'react'
import {
  ChevronDown,
  ChartSpline,
  Table2,
  Network,
  Undo2,
  Redo2,
  CircleHelp,
  FilePlus2,
  FolderOpen,
  Pencil,
  Copy,
  Import,
  FileJson,
  Check,
  ChevronRight,
  HardDrive,
  Plus,
} from 'lucide-react'
import Distributions, { Bell } from './Distributions'
import Graph, { plotDistribution } from './graph/Graph'
import Data from './data/Data'
import Variables from './Variables'
import { exampleProject } from './variableExamples'
import { newDist, type Curve } from './probability'
import { Pop, Modal, saveBlob } from './ui'
import {
  fresh,
  saveProject,
  savedProjects,
  readProject,
  restoreProject,
  fromLink,
  type Page,
  type Project,
  type RecordEntry,
} from './projects'

const pages = [
  ['sim', 'Variables', Network],
  ['dist', 'Distributions', Bell],
  ['graph', 'Graphing', ChartSpline],
  ['data', 'Data & tests', Table2],
] as const
type Dialog = 'new' | 'rename' | 'duplicate' | 'open' | 'help'
type Snapshot = { id: string; doc: Project }
export default function App() {
  const [{ id, doc }, set] = useState<Snapshot>(() => ({ id: crypto.randomUUID(), doc: fresh() }))
  const [loaded, ready] = useState(false),
    [storageError, failed] = useState(false)
  const [dialog, open] = useState<Dialog | null>(null),
    [name, rename] = useState(''),
    [list, show] = useState<RecordEntry[]>([])
  const [toast, prompt] = useState(''),
    file = useRef<HTMLInputElement>(null)
  const prev = useRef<Project[]>([]),
    next = useRef<Project[]>([]),
    last = useRef(0),
    timer = useRef(0)
  function notify(message: string) {
    prompt(message)
    clearTimeout(timer.current)
    timer.current = window.setTimeout(() => prompt(''), 3200)
  }
  function load(doc: Project, id = crypto.randomUUID() as string) {
    set({ doc, id })
    prev.current = []
    next.current = []
    last.current = 0
    open(null)
  }
  useEffect(() => {
    async function restore() {
      try {
        const rows = await savedProjects()
        if (rows.length) load(restoreProject(rows[0].doc), rows[0].id)
      } catch {
        failed(true)
      }
      const hash = location.hash
      if (hash.startsWith('#view=') || hash.startsWith('#example=')) {
        try {
          load(hash.startsWith('#example=') ? exampleProject(hash.slice(9)) : fromLink(hash))
          history.replaceState(null, '', location.pathname + location.search)
        } catch {
          notify('This link could not be opened.')
        }
      }
      ready(true)
    }
    restore()
  }, [])
  useEffect(() => {
    if (!loaded) return
    let dirty = true
    function save() {
      if (!dirty) return
      dirty = false
      saveProject(id, doc).catch(() => failed(true))
    }
    const t = setTimeout(save, 275)
    const hide = () => {
      if (document.hidden) save()
    }
    window.addEventListener('pagehide', save)
    document.addEventListener('visibilitychange', hide)
    return () => {
      clearTimeout(t)
      window.removeEventListener('pagehide', save)
      document.removeEventListener('visibilitychange', hide)
    }
  }, [id, doc, loaded])
  async function persist() {
    try {
      await saveProject(id, doc)
      return true
    } catch {
      failed(true)
      return false
    }
  }
  function change(scope: Partial<Project>, separate = false) {
    const now = Date.now()
    if (separate || now - last.current > 480 || !prev.current.length) {
      prev.current.push(doc)
      if (prev.current.length > (doc.data.rows.length > 10000 ? 12 : 85)) prev.current.shift()
    }
    last.current = separate ? 0 : now
    next.current = []
    set({ id, doc: { ...doc, ...scope } })
  }
  function historyStep(redo: boolean) {
    const back = redo ? next : prev,
      forward = redo ? prev : next
    const p = back.current.pop()
    if (p) {
      forward.current.push(doc)
      set({ id, doc: p })
      last.current = 0
    }
  }
  function go(page: Page) {
    last.current = 0
    set({ id, doc: { ...doc, page } })
  }
  function showName(kind: 'new' | 'rename' | 'duplicate') {
    rename(
      kind === 'new' ? 'Untitled project' : kind === 'duplicate' ? doc.name.slice(0, 73) + ' copy' : doc.name,
    )
    open(kind)
  }
  async function browse() {
    await persist()
    try {
      show(await savedProjects())
      open('open')
    } catch {
      notify('Local storage unavailable. Save a project copy to keep your work.')
    }
  }
  useEffect(() => {
    function key(e: KeyboardEvent) {
      if (document.querySelector('dialog[open]')) return
      if ((e.metaKey || e.ctrlKey) && e.key.toLowerCase() === 's') {
        e.preventDefault()
        persist().then((ok) =>
          notify(ok ? 'Saved on this device' : 'Storage unavailable. Save a local project copy.'),
        )
        return
      }
      if ((e.target as Element).closest('input,textarea,select,[contenteditable=true]')) return
      if ((e.metaKey || e.ctrlKey) && e.key.toLowerCase() === 'z') {
        e.preventDefault()
        historyStep(e.shiftKey)
      }
      if (e.key === '?') open('help')
      if (e.altKey && /^Digit[1-4]$/.test(e.code)) {
        e.preventDefault()
        go(pages[Number(e.code[5]) - 1][0])
      }
    }
    window.addEventListener('keydown', key)
    return () => window.removeEventListener('keydown', key)
  })
  const base = doc.name.replace(/[^\p{L}\p{N} _.-]/gu, '').trim() || 'Statisticaz'
  function toGraph(c: Curve) {
    const g = plotDistribution(
      c.id,
      c.values,
      c.law.domain,
      doc.dist.plot === 'sf' ? 'sf' : doc.dist.plot === 'cdf',
      c.f.discrete,
      c.ranges,
    )
    change({ page: 'graph', graph: { ...g, surfaces: doc.graph.surfaces } }, true)
  }
  const close = () => open(null)
  const download = () =>
    saveBlob(new Blob([JSON.stringify(doc)], { type: 'application/json' }), base + '.statisticaz.json')
  if (!loaded) return null
  return (
    <div className="shell">
      <header className="bar">
        <div className="brand">
          <img src="./mark.svg" alt="" />
          <span>Statisticaz</span>
        </div>
        <div className="divider" />
        <Pop
          label="Project menu"
          place="left"
          buttonClass="project-title"
          trigger={
            <>
              <span>{doc.name}</span>
              <ChevronDown size={14} />
            </>
          }
        >
          <small>{storageError ? 'Storage unavailable' : 'Saved locally'}</small>
          <button onClick={() => showName('new')}>
            <FilePlus2 size={16} />
            New project
          </button>
          <button onClick={browse}>
            <FolderOpen size={16} />
            Open project
          </button>
          <button onClick={() => file.current?.click()}>
            <Import size={16} />
            Import JSON
          </button>
          <hr />
          <button onClick={() => showName('rename')}>
            <Pencil size={16} />
            Rename
          </button>
          <button onClick={() => showName('duplicate')}>
            <Copy size={16} />
            Duplicate
          </button>
          <button onClick={download}>
            <FileJson size={16} />
            Save a copy as JSON
          </button>
        </Pop>
        <input
          hidden
          type="file"
          accept=".json"
          ref={file}
          onChange={async (e) => {
            const f = e.target.files?.[0]
            e.target.value = ''
            if (!f) return
            try {
              if (f.size > 16e6) throw Error()
              const v = readProject(JSON.parse(await f.text()))
              await persist()
              load(v)
              notify('Imported as a new project')
            } catch {
              notify('Choose a valid Statisticaz JSON project under 16 MB.')
            }
          }}
        />
        <nav aria-label="Workspace">
          {pages.map(([key, name, Icon]) => (
            <button key={key} onClick={() => go(key)} aria-current={doc.page === key ? 'page' : undefined}>
              <Icon size={18} />
              {name}
            </button>
          ))}
        </nav>
        <div className="tools">
          <button
            className="ico"
            title="Undo (⌘Z)"
            aria-label="Undo"
            onClick={() => historyStep(false)}
            disabled={!prev.current.length}
          >
            <Undo2 size={18} />
          </button>
          <button
            className="ico"
            title="Redo (⌘⇧Z)"
            aria-label="Redo"
            onClick={() => historyStep(true)}
            disabled={!next.current.length}
          >
            <Redo2 size={18} />
          </button>
          <div className="divider" />
          <button className="ico" title="Help & shortcuts" aria-label="Help" onClick={() => open('help')}>
            <CircleHelp size={18} />
          </button>
        </div>
      </header>
      {storageError && (
        <button className="storage-warning" onClick={download}>
          Browser storage unavailable. Download a project file to keep your work.
        </button>
      )}
      <main key={id} className="workspace">
        {doc.page === 'dist' ? (
          <Distributions
            value={doc.dist}
            notify={notify}
            onChange={(dist) => change({ dist })}
            graph={toGraph}
            model={(c) => {
              const old = doc.sim.source.trim()
              const used = new Set([...old.matchAll(/^\s*([A-Za-z_]\w*)\s*[~∼=]/gm)].map((m) => m[1]))
              let name = 'X',
                i = 1
              while (used.has(name)) name = 'X' + i++
              const row = name + ' ~ ' + c.id + '(' + c.values.join(', ') + ')'
              change(
                {
                  page: 'sim',
                  sim: {
                    ...doc.sim,
                    source: [old, row].filter(Boolean).join('\n'),
                    target: name,
                    shown: [name],
                    region: undefined,
                  },
                },
                true,
              )
            }}
          />
        ) : doc.page === 'graph' ? (
          <Graph value={doc.graph} onChange={(graph) => change({ graph })} />
        ) : doc.page === 'data' ? (
          <Data
            value={doc.data}
            onChange={(data) => change({ data })}
            onFit={(family, values) => {
              try {
                change({ page: 'dist', dist: newDist(doc.dist, family, false, values) }, true)
              } catch (e) {
                notify((e as Error).message)
              }
            }}
          />
        ) : (
          <Variables
            value={doc.sim}
            onChange={(sim, separate) => change({ sim }, separate)}
            notify={notify}
          />
        )}
      </main>
      {dialog === 'open' && (
        <Modal title="Local projects" close={close}>
          <p>
            Projects are saved in this browser on this device. Download a project file to keep a separate
            copy.
          </p>
          <div>
            {list.map((r) => (
              <button
                key={r.id}
                className="row-select"
                onClick={() => {
                  try {
                    load(readProject(r.doc), r.id)
                  } catch {
                    notify('Unsupported project.')
                  }
                }}
              >
                <HardDrive size={19} />
                <span>
                  {r.doc.name}
                  <small>{new Date(r.saved).toLocaleString()}</small>
                </span>
                {r.id === id ? <Check size={16} /> : <ChevronRight size={16} />}
              </button>
            ))}
          </div>
          <button className="btn fill" onClick={() => showName('new')}>
            <Plus size={16} />
            New project
          </button>
        </Modal>
      )}
      {(dialog === 'rename' || dialog === 'duplicate' || dialog === 'new') && (
        <Modal
          title={
            dialog === 'rename' ? 'Rename project' : dialog === 'new' ? 'New project' : 'Duplicate project'
          }
          close={close}
        >
          <form
            style={{ display: 'grid', gap: 20 }}
            onSubmit={async (e) => {
              e.preventDefault()
              if (!name.trim()) return
              if (dialog === 'rename') {
                change({ name: name.trim() }, true)
                close()
                return
              }
              await persist()
              load(dialog === 'new' ? fresh(name.trim()) : { ...doc, name: name.trim() })
            }}
          >
            <label>
              Project name
              <input
                autoFocus
                onFocus={(e) => e.target.select()}
                className="field"
                maxLength={80}
                value={name}
                onChange={(e) => rename(e.target.value)}
              />
            </label>
            <div className="actions">
              <button type="button" className="btn" onClick={close}>
                Cancel
              </button>
              <button className="btn fill" disabled={!name.trim()}>
                {dialog === 'rename' ? 'Rename' : 'Create project'}
              </button>
            </div>
          </form>
        </Modal>
      )}
      {dialog === 'help' && (
        <Modal title="Using Statisticaz" close={close} width={525}>
          <p>
            <strong>Variables</strong> · Define a law with <code>~</code>, then build new variables with{' '}
            <code>=</code>. For example, enter <code>X ~ Density(x^2, 0, 1)</code> and <code>Y = X^2</code>.
            Select a row to inspect it. Use the eye to compare curves.
          </p>
          <p>
            <strong>Distributions</strong> · Explore named families, change parameters and add any law to
            Variables. Drag the bounds on the plot. Scroll to zoom, drag to pan and double-click to fit.
          </p>
          <p>
            <strong>Graphing</strong> · Type an equation, use a variable slider or rotate a surface in 3D. The
            expression panel includes examples and syntax help.
          </p>
          <p>
            <strong>Data &amp; tests</strong> · Start with the example table, paste spreadsheet cells or load
            a CSV. Inspect a fit, run a test or bootstrap an interval.
          </p>
          <p>
            Changes save locally in your browser. Use the project menu to keep several experiments or import
            an earlier model.
          </p>
          <p>
            <kbd>⌘ / Ctrl Z</kbd> Undo · <kbd>⇧ ⌘ / Ctrl Z</kbd> Redo · <kbd>Alt 1–4</kbd> Switch views ·{' '}
            <kbd>?</kbd> Help
          </p>
        </Modal>
      )}
      {toast && (
        <div role="status" className="toast">
          {toast}
        </div>
      )}
    </div>
  )
}
