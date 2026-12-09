// Choosing what goes into a saved .zip (Save session, Download all): a
// pop-up with a box for each kind of file. Shared by XPP's page and the
// editor; the switch (Settings: "Choose what to save") and the last choice
// are kept in this browser for both.

export type Kind = 'scripts' | 'data' | 'svg' | 'ps' | 'images' | 'auto' | 'state' | 'model' | 'text' | 'other'

const KINDS: Array<{ id: Kind; label: string; title: string }> = [
  { id: 'scripts', label: 'Scripts (.xps)', title: 'XPP scripts' },
  { id: 'data', label: 'Data (.dat, .csv)', title: 'Data XPP saved: the plotted curves, nullclines, Data window' },
  { id: 'svg', label: 'Figures, SVG', title: 'Graphs and AUTO diagrams as SVG (vector)' },
  { id: 'ps', label: 'Figures, PostScript', title: 'Graphs and AUTO diagrams as PostScript (.ps, .eps)' },
  { id: 'images', label: 'Pictures (.png, .gif)', title: 'Screenshots of the windows and pictures XPP saved' },
  { id: 'auto', label: 'AUTO files', title: "AUTO's results (.b .d .s), its diagram (.auto) and diagram data" },
  { id: 'state', label: 'State (.set)', title: "XPP's parameters, initial conditions and settings" },
  { id: 'model', label: 'Models (.ode)', title: 'The model files' },
  { id: 'text', label: 'Text (output, summary)', title: "XPP's output and the summary of its result windows" },
  { id: 'other', label: 'Other files', title: 'Anything else' },
]

/** ticked the first time */
const FIRST: Kind[] = ['scripts', 'data', 'svg']
const ASK_KEY = 'xpp-save-ask'
const KINDS_KEY = 'xpp-save-kinds'

function get(k: string): string | null {
  try {
    return localStorage.getItem(k)
  } catch {
    return null
  }
}
function set(k: string, v: string) {
  try {
    localStorage.setItem(k, v)
  } catch {
    /* storage blocked */
  }
}

/** the Settings switch: on (the default) shows the pop-up; off saves everything, as XPP does */
export const askWhatToSave = (): boolean => get(ASK_KEY) !== '0'
export const setAskWhatToSave = (on: boolean) => set(ASK_KEY, on ? '1' : '0')

function lastChoice(): Set<Kind> {
  try {
    const v = JSON.parse(get(KINDS_KEY) ?? '')
    if (Array.isArray(v)) return new Set(v as Kind[])
  } catch {
    /* none yet */
  }
  return new Set(FIRST)
}

/** what kind of file a path in the .zip is */
export function kindOf(path: string): Kind {
  const name = path.slice(path.lastIndexOf('/') + 1).toLowerCase()
  const ext = name.includes('.') ? name.slice(name.lastIndexOf('.') + 1) : ''
  if (/(^|\/)auto\//.test(path) || ['b', 'd', 's', 'auto'].includes(ext) || /^fort\.\d+$/.test(name)) return 'auto'
  if (ext === 'xps') return 'scripts'
  if (ext === 'dat' || ext === 'csv') return 'data'
  if (ext === 'svg') return 'svg'
  if (ext === 'ps' || ext === 'eps') return 'ps'
  if (['png', 'gif', 'jpg', 'jpeg', 'ppm'].includes(ext)) return 'images'
  if (ext === 'set') return 'state'
  if (ext === 'ode') return 'model'
  if (ext === 'txt') return 'text'
  return 'other'
}

const STYLE = `
.savepick { border: 1px solid var(--ed-line, #8888); border-radius: 8px; padding: 14px 16px; max-width: min(92vw, 420px);
  background: var(--bg, var(--ed-side, #fff)); color: var(--fg, var(--ed-fg, #111)); font: 14px system-ui, sans-serif; }
@media (max-height: 520px) {
  .savepick { max-width: min(96vw, 680px); max-height: 96vh; padding: 10px 14px; }
  .savepick p { margin-bottom: 6px; }
  .savepick .sp-list { grid-template-columns: 1fr 1fr; column-gap: 14px; margin-bottom: 6px; }
  .savepick label { min-height: 28px; padding: 3px 4px; }
}
.savepick::backdrop { background: #0006; }
.savepick h3 { margin: 0 0 4px; font-size: 15px; }
.savepick p { margin: 0 0 10px; font-size: 12px; color: var(--muted, var(--ed-muted, #777)); }
.savepick .sp-list { display: grid; gap: 2px; margin-bottom: 10px; }
.savepick label { display: grid; grid-template-columns: auto 1fr auto; gap: 8px; align-items: center; padding: 5px 4px; min-height: 30px; cursor: pointer; }
.savepick label:hover { background: #8882; }
.savepick input { width: 18px; height: 18px; margin: 0; }
.savepick .sp-n { color: var(--muted, var(--ed-muted, #777)); font-size: 12px; white-space: nowrap; }
.savepick .sp-foot { display: flex; flex-wrap: wrap; gap: 8px; justify-content: flex-end; align-items: center; }
.savepick .sp-foot .sp-all { margin-right: auto; }
.savepick button { min-height: 34px; padding: 4px 12px; border: 1px solid #8887; border-radius: 4px; background: transparent; color: inherit; font: inherit; cursor: pointer; }
.savepick .sp-ok { background: var(--accent, var(--ed-accent, #2f5d8a)); color: var(--accent-fg, #fff); border-color: transparent; }
.savepick .sp-ok:disabled { opacity: .5; cursor: default; }
`

function size(n: number): string {
  return n < 1024 ? `${n} B` : n < 1048576 ? `${(n / 1024).toFixed(0)} KB` : `${(n / 1048576).toFixed(1)} MB`
}

/**
 * Let the user choose which kinds of files to save. Files for which
 * `always` is true (a README) are kept and not counted. Returns the files
 * to save, or null when cancelled. With the switch off, all of them.
 */
export async function chooseFiles<F extends { name: string; data: Uint8Array }>(
  files: F[],
  what: string,
  always: (f: F) => boolean = () => false,
): Promise<F[] | null> {
  if (!askWhatToSave()) return files
  const count = new Map<Kind, { n: number; bytes: number }>()
  for (const f of files) {
    if (always(f)) continue
    const k = kindOf(f.name)
    const c = count.get(k) ?? { n: 0, bytes: 0 }
    c.n++
    c.bytes += f.data.length
    count.set(k, c)
  }
  if (!count.size) return files
  if (!document.getElementById('savepick-style')) {
    const st = document.createElement('style')
    st.id = 'savepick-style'
    st.textContent = STYLE
    document.head.append(st)
  }
  const ticked = lastChoice()
  const d = document.createElement('dialog')
  d.className = 'savepick'
  d.innerHTML = `<h3></h3><p>Tick what to put in the .zip. Settings → Choose what to save turns this question off.</p><div class="sp-list"></div>
    <div class="sp-foot"><button type="button" class="sp-all">All</button><button type="button" class="sp-cancel">Cancel</button><button type="button" class="sp-ok">Save</button></div>`
  d.querySelector('h3')!.textContent = what
  const list = d.querySelector('.sp-list')!
  for (const k of KINDS) {
    const c = count.get(k.id)
    if (!c) continue
    const l = document.createElement('label')
    l.title = k.title
    l.innerHTML = `<input type="checkbox"><span></span><span class="sp-n"></span>`
    const box = l.querySelector('input')!
    box.value = k.id
    box.checked = ticked.has(k.id)
    l.children[1].textContent = k.label
    l.children[2].textContent = `${c.n} file${c.n === 1 ? '' : 's'}, ${size(c.bytes)}`
    list.append(l)
  }
  const boxes = () => Array.from(d.querySelectorAll<HTMLInputElement>('.sp-list input'))
  const ok = d.querySelector<HTMLButtonElement>('.sp-ok')!
  const update = () => (ok.disabled = !boxes().some((b) => b.checked))
  d.addEventListener('change', update)
  update()
  d.querySelector('.sp-all')!.addEventListener('click', () => {
    const all = boxes().every((b) => b.checked)
    for (const b of boxes()) b.checked = !all
    update()
  })
  document.body.append(d)
  const answer = await new Promise<boolean>((resolve) => {
    ok.addEventListener('click', () => resolve(true))
    d.querySelector('.sp-cancel')!.addEventListener('click', () => resolve(false))
    d.addEventListener('cancel', () => resolve(false)) // Esc
    d.showModal()
    ok.focus()
  })
  const chosen = new Set(boxes().filter((b) => b.checked).map((b) => b.value as Kind))
  d.close()
  d.remove()
  if (!answer) return null
  // remember: kinds shown now as ticked or not; kinds not shown keep their last state
  const keep = new Set(ticked)
  for (const b of boxes()) {
    if (b.checked) keep.add(b.value as Kind)
    else keep.delete(b.value as Kind)
  }
  set(KINDS_KEY, JSON.stringify([...keep]))
  return files.filter((f) => always(f) || chosen.has(kindOf(f.name)))
}
