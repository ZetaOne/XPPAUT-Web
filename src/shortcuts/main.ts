// The Shortcuts page (shortcuts.html): every XPP command with its keys, in a
// narrow window beside XPP's tab. It follows what XPP is doing (the menu that
// is open, the question XPP asks, the command just run; sent by XPP's tab as
// 'ctx' messages, see src/main.ts) and scrolls to the commands that fit.
// A click runs a command in XPP. Search finds a command by name, menu, keys
// or a word for what it does.

import '../style.css'
import './shortcuts.css'
import { COMMANDS, parseKeys, type XppCommand } from '../commands'
import * as ws from '../workspace'
import type { XppContext } from '../workspace'
import { isAuto, planKeys, position, startsWith } from '../xppnav'
import { LEARNED } from './learned'

// ---- the catalogue ---------------------------------------------------------------
interface Row {
  cmd: XppCommand
  /** "auto:" + keys for the AUTO window, else keys */
  id: string
  el: HTMLElement
  /** lower-case text searched: label, group, keys, words */
  hay: string
}

const idOf = (c: { keys: string; to?: 'auto' }) => (c.to ? 'auto:' : '') + c.keys

/** a few general keys, not in XPP's menus */
const GENERAL: XppCommand[] = [
  { label: 'Cancel, close a menu, stop a run', keys: 'Esc', group: 'General', tip: 'Esc closes the open menu or question, stops an integration or a script' },
  { label: 'Accept (OK), keep the value shown', keys: 'Enter', group: 'General', tip: 'At a question on XPP’s top line, Enter keeps the value shown' },
]

/** keys of this computer and its browser, not XPP's: they differ on a Mac
    ("mac"); shown only, the page cannot press them */
type HostKey = XppCommand & { mac: string; info: true }
const HOST: HostKey[] = [
  { label: 'Delete the last letter typed (at XPP’s question)', keys: 'Backspace', mac: 'Delete', group: 'Keys on this computer', info: true, tip: 'While XPP asks on its top line' },
  { label: 'Switch between XPP’s window and this one', keys: 'Alt+Tab', mac: 'Cmd+`', group: 'Keys on this computer', info: true, tip: 'Or click the other window' },
  { label: 'Bigger page (zoom in)', keys: 'Ctrl+Plus', mac: 'Cmd+Plus', group: 'Keys on this computer', info: true },
  { label: 'Smaller page (zoom out)', keys: 'Ctrl+Minus', mac: 'Cmd+Minus', group: 'Keys on this computer', info: true },
  { label: 'Normal size (reset zoom)', keys: 'Ctrl+0', mac: 'Cmd+0', group: 'Keys on this computer', info: true },
  { label: 'Full screen', keys: 'F11', mac: 'Ctrl+Cmd+F', group: 'Keys on this computer', info: true },
  { label: 'Find a word on the page', keys: 'Ctrl+F', mac: 'Cmd+F', group: 'Keys on this computer', info: true },
]
const isHost = (c: XppCommand): c is HostKey => 'info' in c

// ---- Mac or Windows/Linux: found out, or picked with the switch at the top
const detectedMac = /mac|iphone|ipad/i.test((navigator as Navigator & { userAgentData?: { platform?: string } }).userAgentData?.platform || navigator.platform || navigator.userAgent)
let mac = detectedMac
try {
  const o = localStorage.getItem('xpp-shortcuts-os')
  if (o) mac = o === 'mac'
} catch {
  /* storage blocked */
}
const MAC_NAMES: Record<string, string> = { Enter: 'Return', Backspace: 'Delete', Cmd: '⌘', Ctrl: '⌃', Alt: '⌥', Shift: '⇧' }
const NAMES: Record<string, string> = { Plus: '+', Minus: '−' }
/** a key's name on this computer ("Enter" is "Return" on a Mac) */
const keyName = (k: string) => (mac && MAC_NAMES[k]) || NAMES[k] || k

/** words people use for what a command does (searched too) */
const WORDS: Record<string, string> = {
  'i p': 'period limit cycle orbit peak one period phase',
  'auto:f g': 'labelled points special points list table window click grab',
  'auto:n': 'numerics par2 bounds min max ntst nmax ds both dirs directions hints',
  'u a i': 'isostable floquet',
  'g f k k': 'legend labels names frozen',
  'i g': 'run solve simulate trajectory go',
  'i i': 'click start trajectory mouse many',
  'i r': 'sweep range loop parameter',
  'i 2': 'sweep grid two parameters image',
  'n n': 'nullcline isocline phase plane',
  'd d': 'vector field arrows',
  'd f': 'flow many trajectories',
  'w f': 'fit window zoom autoscale',
  'w w': 'axes limits range xlo xhi',
  'g p': 'pdf postscript eps print save picture figure export',
  'g v': 'svg vector picture figure export',
  'g o': 'export data save curve',
  'g x': 'grid ticks tick format font labels axes options',
  'g f f': 'freeze keep curve compare',
  's g': 'equilibrium fixed point steady state stability eigenvalues',
  's a': 'all equilibria fixed points separatrix',
  's m': 'equilibrium near click',
  'f a': 'auto bifurcation continuation diagram',
  'f d': 'script run script xps',
  'f w': 'save state set file parameters',
  'f r': 'load state set file',
  'f q': 'quit exit',
  'v 2': 'phase plane axes xy plot',
  'v 3': '3d three dimensional',
  'x': 'time series plot variable against time',
  'p': 'parameter change value set',
  'c': 'continue longer run more time',
  'u t': 'total time length',
  'u d': 'dt step size',
  'u m': 'method integrator solver stiff',
  'u c c': 'cells image imagesc rectangles heat map',
  'u c v': 'color colour speed velocity',
  'u c a': 'color colour by variable',
  'u h f': 'fft fourier spectrum',
  'u h l': 'lyapunov chaos',
  'u p s': 'poincare section map',
  'k m': 'gif animation movie',
  't b': 'parameter box values label',
  't t': 'label text annotate',
  'auto:r s': 'auto steady state equilibrium branch continuation',
  'auto:r p': 'auto periodic orbits limit cycle branch hopf',
  'auto:g': 'grab point label',
  'auto:f m': 'codim-2 table bogdanov takens cusp bautin',
}

/** what to do next, after a command (keys; "auto:" for the AUTO window) */
const NEXT: Record<string, string[]> = {
  '': ['i g', 'i i', 'n n', 'p', 'w f', 'f d'],
  'i g': ['n n', 's g', 'w f', 'i i', 'g f f', 'f a'],
  'i i': ['n n', 'd d', 's m', 'e'],
  'i r': ['w f', 'g f f', 'u c a'],
  'i 2': ['u c c', 'u c a', 'w f'],
  'n n': ['d d', 'i i', 's m', 'n s', 'n f f'],
  'd d': ['i i', 'n n', 'd f'],
  'd f': ['n n', 'e'],
  's g': ['f a', 'i g', 'n n'],
  's a': ['i i', 'n n'],
  's m': ['f a', 'i i'],
  'p': ['i g', 'c', 'n r'],
  'c': ['w f', 'i g'],
  'x': ['w f', 'i g'],
  'v 2': ['i g', 'w f', 'n n'],
  'w f': ['g p', 'g v', 'g f f'],
  'w w': ['i g', 'g p'],
  'g p': ['g v', 'g o', 'f w'],
  'g v': ['g p', 'g o'],
  'g x': ['g p', 'g v'],
  'g f f': ['p', 'i g', 'g f k k'],
  'i p': ['g f f', 'u a n', 'u a m', 'x', 'g p'],
  'f a': ['auto:r s', 'auto:p', 'auto:n', 'auto:a h'],
  'f d': ['i g', 'w f'],
  'u c c': ['i 2', 'u c a', 'g e'],
  'u c a': ['i g', 'u c c'],
  'u m': ['i g', 'u d'],
  'u t': ['i g'],
  'u d': ['i g'],
  'k c': ['k p', 'k m'],
  'k m': ['k r'],
  't b': ['p', 'g p'],
  // AUTO (its commands are known only when run from this page)
  'auto:r s': ['auto:g', 'auto:a h', 'auto:f s', 'auto:f p'],
  'auto:g': ['auto:r p', 'auto:r s', 'auto:p'],
  'auto:r p': ['auto:f m', 'auto:g', 'auto:a p', 'auto:f v'],
  'auto:p': ['auto:r s', 'auto:n'],
  'auto:n': ['auto:r s'],
  'auto:a h': ['auto:r s', 'auto:a f'],
  'auto:f m': ['auto:g', 'auto:f s'],
}

/** what to suggest after a command: first what came next in the solved
    problems (learned.ts, most often first; seen in 2 or more), then the list above */
function suggest(after: string): string[] {
  const learned = (LEARNED[after] ?? []).filter(([, n]) => n >= 2).map(([id]) => id) // once only: chance
  const hand = NEXT[after] ?? []
  return [...new Set([...learned, ...hand, ...NEXT['']])].filter((id) => id !== after && byId.has(id)).slice(0, 6)
}

/** "ucc" (XPP's own name of a command) -> "u c c" */
const spaced = (seq: string) => seq.split('').join(' ')

// ---- the page ---------------------------------------------------------------------------
const root = document.getElementById('sc')!
/** the document the list is in: this page's, or the window kept on top */
let doc: Document = document
root.innerHTML = `
  <header class="sc-head">
    <span class="sc-title"><img src="favicon-32.png" alt="" width="18" height="18"> XPP shortcuts</span>
    <span class="sc-link" id="sclink" title="Is XPP open in another tab?"><i></i><span>Looking for XPP…</span></span>
    <span class="sc-os" role="group" aria-label="Keys of" title="Keys of a Mac or of Windows and Linux (found out by itself; pick here to change)"><button type="button" data-os="mac">Mac</button><button type="button" data-os="pc">Win/Linux</button></span>
    <button type="button" class="sc-pin" id="scpin" hidden title="Keep the list in a small window on top of all others (also of XPP's window); close it to bring the list back here">On top</button>
    <label class="sc-follow" title="Scroll to the commands that fit what you do in XPP"><input type="checkbox" id="scfollow" checked> Follow XPP</label>
  </header>
  <div class="sc-search">
    <input type="search" id="scq" placeholder="Search: a command, a menu, keys (u c c) or what it does (pdf)…" autocomplete="off" spellcheck="false" aria-label="Search the shortcuts">
  </div>
  <section class="sc-now" id="scnow" aria-live="polite"></section>
  <section class="sc-next" id="scnext"></section>
  <main class="sc-list" id="sclist"></main>
  <footer class="sc-foot">Click a command to run it in XPP. Keys go to XPP’s window: press the letters there, or click here. <b>/</b> searches, <b>↑ ↓</b> and <b class="sc-enter">Enter</b> pick from the results.</footer>
`
const $ = <T extends HTMLElement = HTMLElement>(id: string) => doc.getElementById(id) as T
const list = $('sclist')
const query = $<HTMLInputElement>('scq')
const follow = $<HTMLInputElement>('scfollow')

function keycaps(keys: string, to?: 'auto'): string {
  const cap = (k: string) => `<kbd>${k.length > 1 ? keyName(k) : k.toUpperCase()}</kbd>`
  const caps = keys
    .split(' ')
    .filter(Boolean)
    .map((k) => (k.length > 1 && k.includes('+') ? `<span class="sc-combo">${k.split('+').map(cap).join('')}</span>` : cap(k)))
    .join('')
  return (to ? '<span class="sc-auto">AUTO</span>' : '') + caps
}

const rows: Row[] = []
const groupEls = new Map<string, HTMLElement>()
const keysOf = (c: XppCommand) => (isHost(c) && mac ? c.mac : c.keys)
for (const cmd of [...GENERAL, ...HOST, ...COMMANDS]) {
  const group = (cmd.to ? 'AUTO · ' : '') + cmd.group
  let g = groupEls.get(group)
  if (!g) {
    g = document.createElement('section')
    g.className = 'sc-group'
    g.dataset.group = group
    g.innerHTML = `<h2></h2><div class="sc-rows"></div>`
    g.querySelector('h2')!.textContent = group
    groupEls.set(group, g)
    list.append(g)
  }
  const el = document.createElement('button')
  el.type = 'button'
  el.className = 'sc-row'
  el.innerHTML = `<span class="sc-label"></span><span class="sc-keys">${keycaps(keysOf(cmd), cmd.to)}</span>`
  el.querySelector('.sc-label')!.textContent = cmd.label
  const id = idOf(cmd)
  el.dataset.id = id
  if (cmd.tip) el.title = cmd.tip
  g.querySelector('.sc-rows')!.append(el)
  const words = WORDS[id] ?? ''
  const extra = isHost(cmd) ? `${cmd.mac} return delete command option control` : cmd.keys === 'Enter' ? 'return' : ''
  rows.push({ cmd, id, el, hay: `${cmd.label} ${group} ${cmd.keys} ${cmd.keys.replace(/ /g, '')} ${words} ${extra}`.toLowerCase() })
  el.addEventListener('click', () => run(cmd))
}
const byId = new Map(rows.map((r) => [r.id, r]))

// ---- talking to XPP's tab -----------------------------------------------------------
let ctx: XppContext | null = null
let ctxFrom = ''
let heardAt = 0

/** each XPP tab's last state: with more than one, follow the one used last
    (its state changes; the others only repeat theirs every few seconds) */
const seen = new Map<string, string>()
ws.onMessage((m) => {
  if (m.t === 'ctx') {
    const key = JSON.stringify(m.ctx)
    const changed = seen.has(m.from) && seen.get(m.from) !== key
    seen.set(m.from, key)
    const stale = !ctx || Date.now() - heardAt > 4000
    if (m.from !== ctxFrom && !changed && !stale) return
    ctx = m.ctx
    ctxFrom = m.from
    heardAt = Date.now()
    update()
  } else if (m.t === 'ctx-bye') {
    seen.delete(m.from)
    if (m.from !== ctxFrom) return
    ctx = null
    update()
  }
})
ws.post({ t: 'ctx-req' })
setInterval(() => {
  if (ctx && Date.now() - heardAt > 7000) {
    ctx = null // XPP's tab went away without saying so
    update()
  }
  if (!ctx) ws.post({ t: 'ctx-req' })
}, 2000)

/** the keys that will reach a command from where XPP is (shown for tests;
    XPP's tab works them out again when it runs the command) */
function keysFor(cmd: XppCommand): string[] {
  if (cmd.group === 'General') return parseKeys(cmd.keys === 'Esc' ? 'esc' : cmd.keys)
  return planKeys(cmd.keys, cmd.to, ctx)
}

function run(cmd: XppCommand) {
  if (isHost(cmd)) {
    const ks = keysOf(cmd).split('+').map(keyName)
    flash(byId.get(idOf(cmd)) ?? null, `Press ${ks.join(' and ')}${ks.length > 1 ? ' together' : ''} on your keyboard`)
    return
  }
  if (!ctx) {
    flash(null, 'Open XPP in another tab first (XPPAUT-Web, then a model)')
    return
  }
  if (cmd.to && !ctx.windows.some(isAuto)) {
    flash(byId.get(idOf(cmd)) ?? null, 'Open AUTO first: File → Auto (F A)')
    return
  }
  if (cmd.group === 'General') ws.post({ t: 'cmd', keys: keysFor(cmd), target: ctxFrom })
  else ws.post({ t: 'cmd', keys: parseKeys(cmd.keys), to: cmd.to, target: ctxFrom, plan: true })
  remember(idOf(cmd))
  renderNext()
  flash(byId.get(idOf(cmd)) ?? null, cmd.tip ?? `Sent ${cmd.keys} to XPP`)
}

let flashTimer = 0
function flash(r: Row | null, text: string) {
  r?.el.classList.add('sc-sent')
  setTimeout(() => r?.el.classList.remove('sc-sent'), 700)
  const t = $('sctoast') ?? Object.assign(document.createElement('div'), { id: 'sctoast', className: 'sc-toast' })
  t.textContent = text
  if (t.ownerDocument !== doc || !t.isConnected) doc.body.append(t)
  t.classList.add('show')
  clearTimeout(flashTimer)
  flashTimer = window.setTimeout(() => t.classList.remove('show'), 2600)
}

// commands run from this page (XPP's own history covers the rest)
const mine: string[] = []
function remember(id: string) {
  if (mine[0] !== id) mine.unshift(id)
  mine.length = Math.min(mine.length, 8)
}

// ---- following XPP --------------------------------------------------------------------
let userScrolledAt = 0
list.addEventListener('wheel', () => (userScrolledAt = Date.now()), { passive: true })
list.addEventListener('touchmove', () => (userScrolledAt = Date.now()), { passive: true })
let lastFocus = ''

/** the commands that fit now: the open menu's entries, else the left menu's,
    else AUTO's when its window is in front; the last command is marked */
function focusNow(c: XppContext): { group: string | null; ids: Set<string>; why: string } {
  const p = position(c)
  const top = c.pops[c.pops.length - 1]
  if (top !== undefined || c.menu !== 'main' || p.auto) {
    // the entries of the menu that is open: one key more than the keys that open it
    const depth = p.at.length + 1
    const ids = new Set(
      rows
        .filter((r) => {
          if (!!r.cmd.to !== p.auto || r.cmd.group === 'General') return false
          const k = r.cmd.keys.split(' ')
          return k.length === depth && startsWith(k, p.at)
        })
        .map((r) => r.id),
    )
    const first = rows.find((r) => ids.has(r.id))
    const why = top !== undefined ? `Menu open: ${top.trim()}` : p.auto ? 'AUTO is in front' : c.menu === 'numerics' ? 'Numerics menu' : 'File menu'
    return { group: first ? first.el.closest<HTMLElement>('.sc-group')!.dataset.group! : null, ids, why }
  }
  const last = byId.get(c.com ? spaced(c.com) : '')
  return { group: last ? last.el.closest<HTMLElement>('.sc-group')!.dataset.group! : null, ids: new Set(last ? [last.id] : []), why: '' }
}

function update() {
  // connection
  const link = $('sclink')
  link.classList.toggle('on', !!ctx)
  link.querySelector('span')!.textContent = ctx ? ctx.ode : 'XPP is not open'
  link.title = ctx ? `Following XPP in another tab (${ctx.ode})` : 'Open XPPAUT-Web with a model in another tab'
  renderNow()
  renderNext()
  for (const r of rows) r.el.classList.remove('sc-fit', 'sc-last')
  for (const g of groupEls.values()) g.classList.remove('sc-here')
  if (!ctx) return
  const f = focusNow(ctx)
  for (const id of f.ids) byId.get(id)?.el.classList.add('sc-fit')
  const last = byId.get(spaced(ctx.com))
  last?.el.classList.add('sc-last')
  const g = f.group ? groupEls.get(f.group) : null
  g?.classList.add('sc-here')
  const key = (f.group ?? '') + '|' + ctx.count + '|' + ctx.pops.join('|') + ctx.menu
  if (g && key !== lastFocus && follow.checked && !query.value && Date.now() - userScrolledAt > 6000) {
    g.scrollIntoView({ block: 'start', behavior: matchMedia('(prefers-reduced-motion: reduce)').matches ? 'auto' : 'smooth' })
  }
  lastFocus = key
}

function cmdLabel(id: string): string {
  const r = byId.get(id)
  return r ? r.cmd.label : id.replace(/^auto:/, 'AUTO ')
}

function renderNow() {
  const el = $('scnow')
  if (!ctx) {
    el.innerHTML = `<p class="sc-muted">Open <b>XPPAUT-Web</b> with a model in another tab (or press <b>Shortcuts</b> there). This list then follows what you do in XPP.</p>`
    return
  }
  const lines: string[] = []
  const where = ['XPP', ...(isAuto(ctx.active) ? ['AUTO'] : []), ...(ctx.menu === 'numerics' ? ['Numerics'] : ctx.menu === 'file' ? ['File'] : []), ...ctx.pops.map((p) => p.trim())]
  lines.push(`<div class="sc-where">${where.map((w) => `<span>${esc(w)}</span>`).join('<i>›</i>')}</div>`)
  if (ctx.ask) lines.push(`<div class="sc-ask"><b>XPP asks:</b> <code>${esc(ctx.ask)}</code><br><span>Type a value in XPP’s window and press <kbd>${keyName('Enter')}</kbd> (${keyName('Enter')} alone keeps it); <kbd>Esc</kbd> cancels.</span></div>`)
  else if (ctx.pops.length) lines.push(`<div class="sc-hint">Press the capital letter of an entry, or click it below. <kbd>Esc</kbd> closes the menu.</div>`)
  if (ctx.busy) lines.push(`<div class="sc-hint">XPP is computing… <kbd>Esc</kbd> stops it.</div>`)
  if (ctx.line) lines.push(`<div class="sc-hint">Script <b>${esc(ctx.script)}</b>, line ${ctx.line}. At a pause, <kbd>${keyName('Enter')}</kbd> goes on; <kbd>Esc</kbd> stops it.</div>`)
  if (ctx.com) lines.push(`<div class="sc-hint">Last: <b>${esc(cmdLabel(spaced(ctx.com)))}</b> ${keycaps(spaced(ctx.com))}</div>`)
  el.innerHTML = lines.join('')
}

function renderNext() {
  const el = $('scnext')
  el.innerHTML = ''
  if (!ctx) return
  // AUTO in front: after the last AUTO command run from here (else after opening it)
  const lastKey = isAuto(ctx.active) ? (mine.find((id) => id.startsWith('auto:') && (NEXT[id] || LEARNED[id])) ?? 'f a') : ctx.com ? spaced(ctx.com) : ''
  const next = suggest(lastKey)
  const recent = [...new Set([...mine, ...ctx.history.map(spaced)])].filter((id) => byId.has(id)).slice(0, 6)
  const add = (title: string, ids: string[]) => {
    const ok = ids.filter((id) => byId.has(id))
    if (!ok.length) return
    const box = document.createElement('div')
    box.className = 'sc-chips'
    box.innerHTML = `<h3>${title}</h3>`
    for (const id of ok) {
      const r = byId.get(id)!
      const b = document.createElement('button')
      b.type = 'button'
      b.className = 'sc-chip'
      b.innerHTML = `<span></span>${keycaps(r.cmd.keys, r.cmd.to)}`
      b.querySelector('span')!.textContent = r.cmd.label
      b.title = r.cmd.tip ?? `${r.cmd.group}: ${r.cmd.label}`
      b.addEventListener('click', () => run(r.cmd))
      box.append(b)
    }
    el.append(box)
  }
  add(lastKey ? 'Next' : 'To start', next)
  add('Recent', recent)
}

const esc = (s: string) => s.replace(/[&<>"]/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' })[c]!)

// ---- search -------------------------------------------------------------------------------
let picked = -1
function search() {
  const q = query.value.trim().toLowerCase()
  doc.body.classList.toggle('sc-searching', !!q)
  picked = -1
  if (!q) {
    for (const r of rows) r.el.hidden = false
    for (const g of groupEls.values()) g.hidden = false
    list.querySelector('.sc-empty')?.remove()
    update()
    return
  }
  const words = q.split(/\s+/)
  const compact = q.replace(/\s+/g, '')
  // single letters ("u c", "n"): the keys of commands that start so
  const asKeys = words.every((w) => w.length === 1)
  let n = 0
  for (const r of rows) {
    const k = r.cmd.keys.toLowerCase().split(' ')
    // every word somewhere, or the keys typed together ("ucc")
    const hit = asKeys
      ? !r.cmd.to && r.cmd.group !== 'General' && startsWith(k, words)
      : words.every((w) => r.hay.includes(w)) || k.join('') === compact
    r.el.hidden = !hit
    if (hit) n++
  }
  for (const g of groupEls.values()) g.hidden = !g.querySelector('.sc-row:not([hidden])')
  list.querySelector('.sc-empty')?.remove()
  if (!n) list.insertAdjacentHTML('afterbegin', `<p class="sc-empty sc-muted">Nothing for “${esc(q)}”. Try a menu name (Nullcline), keys (n n) or a word (pdf, image, equilibrium).</p>`)
  list.scrollTop = 0
}
query.addEventListener('input', search)

const visible = () => rows.filter((r) => !r.el.hidden && !r.el.closest('.sc-group')!.hasAttribute('hidden'))
function pick(i: number) {
  const v = visible()
  if (!v.length) return
  picked = (i + v.length) % v.length
  for (const r of rows) r.el.classList.remove('sc-picked')
  v[picked].el.classList.add('sc-picked')
  v[picked].el.scrollIntoView({ block: 'nearest' })
}
query.addEventListener('keydown', (e) => {
  if (e.key === 'ArrowDown') (e.preventDefault(), pick(picked + 1))
  else if (e.key === 'ArrowUp') (e.preventDefault(), pick(picked - 1))
  else if (e.key === 'Enter') {
    const v = visible()
    const r = v[picked >= 0 ? picked : 0]
    if (r) run(r.cmd)
  } else if (e.key === 'Escape') {
    query.value = ''
    search()
  }
})
function slashKey(e: KeyboardEvent) {
  if (e.key === '/' && doc.activeElement !== query) {
    e.preventDefault()
    query.focus()
    query.select()
  }
}
document.addEventListener('keydown', slashKey)
follow.addEventListener('change', () => {
  try {
    localStorage.setItem('xpp-shortcuts-follow', follow.checked ? '1' : '0')
  } catch {
    /* storage blocked */
  }
  lastFocus = ''
  update()
})
try {
  follow.checked = localStorage.getItem('xpp-shortcuts-follow') !== '0'
} catch {
  /* storage blocked */
}
// Mac or Windows/Linux
const osButtons = [...document.querySelectorAll<HTMLButtonElement>('.sc-os button')]
function showOs() {
  root.querySelector('.sc-enter')!.textContent = keyName('Enter')
  for (const b of osButtons) b.setAttribute('aria-pressed', String((b.dataset.os === 'mac') === mac))
  for (const r of rows) r.el.querySelector('.sc-keys')!.innerHTML = keycaps(keysOf(r.cmd), r.cmd.to)
  renderNow()
  renderNext()
}
for (const b of osButtons)
  b.addEventListener('click', () => {
    mac = b.dataset.os === 'mac'
    try {
      // remember only a choice that differs from this computer
      if (mac === detectedMac) localStorage.removeItem('xpp-shortcuts-os')
      else localStorage.setItem('xpp-shortcuts-os', b.dataset.os!)
    } catch {
      /* storage blocked */
    }
    showOs()
  })
showOs()
// ---- On top: the list moves into a Document Picture-in-Picture window, which
// the browser keeps above all other windows (Chrome and Edge; elsewhere the
// button is not shown). This page stays open behind it.
interface PipApi {
  requestWindow(o: { width: number; height: number }): Promise<Window>
  window: Window | null
}
const pip = (window as Window & { documentPictureInPicture?: PipApi }).documentPictureInPicture
const pinBtn = $<HTMLButtonElement>('scpin')
if (pip) pinBtn.hidden = false
const parked = Object.assign(document.createElement('div'), { className: 'sc-parked' })
parked.innerHTML = `<p>The shortcuts are in a small window kept on top of the others.</p><p>Keep this window open (you can minimise it): closing it closes that one too.</p><p><button type="button">Bring the list back here</button></p>`
parked.querySelector('button')!.addEventListener('click', () => pip?.window?.close())
async function onTop() {
  if (!pip) return
  if (pip.window) {
    pip.window.close()
    return
  }
  let w: Window
  try {
    w = await pip.requestWindow({ width: Math.max(340, Math.min(innerWidth, 440)), height: Math.max(420, innerHeight) })
  } catch (err) {
    flash(null, 'The browser did not open the window on top: ' + ((err as Error).message || err))
    return
  }
  const d = w.document
  // this page's styles and theme
  for (const sheet of [...document.styleSheets]) {
    try {
      const st = d.createElement('style')
      st.textContent = [...sheet.cssRules].map((r) => r.cssText).join('\n')
      d.head.append(st)
    } catch {
      if (sheet.href) d.head.append(Object.assign(d.createElement('link'), { rel: 'stylesheet', href: sheet.href }))
    }
  }
  // the theme; "system" as this page sees it (the window on top may not)
  d.documentElement.dataset.theme = document.documentElement.dataset.theme || (matchMedia('(prefers-color-scheme: dark)').matches ? 'dark' : 'light')
  d.title = 'XPP shortcuts'
  d.body.className = document.body.className
  d.body.append(root)
  doc = d
  d.addEventListener('keydown', slashKey)
  document.body.append(parked)
  pinBtn.textContent = 'Back'
  pinBtn.setAttribute('aria-pressed', 'true')
  w.addEventListener('pagehide', () => {
    parked.remove()
    document.body.prepend(root)
    doc = document
    pinBtn.textContent = 'On top'
    pinBtn.setAttribute('aria-pressed', 'false')
    lastFocus = ''
    update()
  })
  lastFocus = ''
  update()
}
pinBtn.addEventListener('click', onTop)

// the theme follows XPP's tab
window.addEventListener('storage', (e) => {
  if (e.key !== 'xpp-theme') return
  if (!e.newValue || e.newValue === 'system') delete document.documentElement.dataset.theme
  else document.documentElement.dataset.theme = e.newValue
  if (doc !== document) doc.documentElement.dataset.theme = document.documentElement.dataset.theme || (matchMedia('(prefers-color-scheme: dark)').matches ? 'dark' : 'light')
})

update()
// for tests
;(window as unknown as { scState: () => unknown }).scState = () => ({
  linked: !!ctx,
  ctx,
  here: doc.querySelector('.sc-here')?.getAttribute('data-group') ?? null,
  fit: [...doc.querySelectorAll<HTMLElement>('.sc-fit')].map((e) => e.dataset.id),
  last: doc.querySelector<HTMLElement>('.sc-last')?.dataset.id ?? null,
  next: [...doc.querySelectorAll('#scnext .sc-chips')].map((b) => [b.querySelector('h3')!.textContent, [...b.querySelectorAll('.sc-chip span:first-child')].map((s) => s.textContent)]),
  shown: visible().map((r) => r.id),
  keysFor: (id: string) => {
    const r = byId.get(id)
    return r ? keysFor(r.cmd) : null
  },
})
