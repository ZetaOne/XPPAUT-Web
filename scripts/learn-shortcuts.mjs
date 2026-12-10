#!/usr/bin/env node
// Learns the "Next" suggestions of the Shortcuts page (src/shortcuts) from
// XPP scripts: which command people run after which. Reads every .xps under
// the folders given (default: scripts/shortcut-training, the problems of a
// nonlinear-dynamics problem set solved in XPP), turns its `keys` and
// `autokeys` lines into XPP commands, counts each command that follows
// another, and writes src/shortcuts/learned.ts.
//
//   node scripts/learn-shortcuts.mjs [folder...]       (then rebuild the page)
//
// A script's `shot x.svg` / `shot x.ps|pdf` counts as Graphic stuff -> SVG /
// PostScript and `auto goto` as AUTO's Grab: what a person would press. An
// Initialconds -> Last right before `print` is left out (only a script's way
// to read where a run ended).

import { readFileSync, readdirSync, statSync, writeFileSync } from 'node:fs'
import { join, relative, resolve } from 'node:path'
import { COMMANDS } from '../src/commands.ts'

const root = resolve(import.meta.dirname, '..')
const folders = process.argv.slice(2).length ? process.argv.slice(2) : [join(root, 'scripts/shortcut-training')]

const norm = (k) => (k.length === 1 ? k.toLowerCase() : k)
const mainCmds = COMMANDS.filter((c) => !c.to).map((c) => c.keys.split(' ').map(norm))
const autoCmds = COMMANDS.filter((c) => c.to === 'auto').map((c) => c.keys.split(' ').map(norm))

/** the longest command whose keys start the tokens at i (null: none) */
function longest(list, toks, i) {
  let best = null
  for (const k of list) {
    if (k.length > toks.length - i) continue
    if (k.every((x, j) => toks[i + j] === x) && (!best || k.length > best.length)) best = k
  }
  return best
}

/** a script's commands, in order ("i g", "u t", "auto:r s") */
function commandsOf(text) {
  const out = []
  let numerics = false // XPP's Numerics menu stays open after each of its commands
  let lastLine = '' // the line before (comments and empty lines left out)
  for (let line of text.split('\n')) {
    line = line.replace(/#.*/, '').trim()
    if (!line) continue
    const prev = lastLine
    lastLine = line
    const [word, ...rest] = line.split(/\s+/)
    // `keys i l` just before `print`: only there because a script's print
    // shows the start of a run (Last moves it to the end); not a person's step
    if (word === 'print' && /^keys\b.*\bi l$/i.test(prev) && out[out.length - 1] === 'i l') out.pop()
    if (word === 'keys' || word === 'autokeys') {
      const auto = word === 'autokeys'
      const toks = rest.map(norm)
      for (let i = 0; i < toks.length; ) {
        const t = toks[i]
        if (/^(esc|escape)$/i.test(t)) {
          numerics = false
          i++
          continue
        }
        if (auto) {
          const k = longest(autoCmds, toks, i)
          if (k) out.push('auto:' + k.join(' '))
          i += k ? k.length : 1
          continue
        }
        if (numerics) {
          const k = longest(mainCmds, ['u', ...toks.slice(i)], 0)
          if (k && k.length > 1) {
            out.push(k.join(' '))
            i += k.length - 1
            continue
          }
        }
        const k = longest(mainCmds, toks, i)
        if (k) {
          out.push(k.join(' '))
          i += k.length
        } else {
          if (t === 'u') numerics = true // into the Numerics menu
          i++
        }
      }
    } else if (word === 'shot') {
      const file = rest[rest.length - 1] || ''
      if (/\.svg$/i.test(file)) out.push(rest[0] === 'auto' ? 'auto:f s' : 'g v')
      else if (/\.(ps|eps|pdf)$/i.test(file)) out.push(rest[0] === 'auto' ? 'auto:f p' : 'g p')
    } else if (word === 'auto' && rest[0] === 'goto') out.push('auto:g')
  }
  return out
}

function scripts(dir) {
  const out = []
  for (const name of readdirSync(dir)) {
    const p = join(dir, name)
    if (statSync(p).isDirectory()) out.push(...scripts(p))
    else if (name.endsWith('.xps')) out.push(p)
  }
  return out
}

const files = folders.flatMap(scripts).sort()
const follows = new Map() // command -> Map(next command -> count)
const starts = new Map()
let ncmd = 0
const count = (m, k) => m.set(k, (m.get(k) ?? 0) + 1)
for (const f of files) {
  const seq = commandsOf(readFileSync(f, 'utf8'))
  ncmd += seq.length
  if (seq.length) count(starts, seq[0])
  // each pair once per script: in how many scripts B came after A (a loop
  // in one script does not outweigh the others)
  const pairs = new Set()
  for (let i = 1; i < seq.length; i++) if (seq[i] !== seq[i - 1]) pairs.add(seq[i - 1] + '\t' + seq[i]) // "i l i l": the same again
  for (const p of pairs) {
    const [a, b] = p.split('\t')
    if (!follows.has(a)) follows.set(a, new Map())
    count(follows.get(a), b)
  }
}

const top = (m) => [...m].sort((a, b) => b[1] - a[1] || a[0].localeCompare(b[0])).slice(0, 8)
const table = { '': top(starts) }
for (const [k, m] of [...follows].sort((a, b) => a[0].localeCompare(b[0]))) table[k] = top(m)

const body = Object.entries(table)
  .map(([k, v]) => `  ${JSON.stringify(k)}: [${v.map(([c, n]) => `[${JSON.stringify(c)}, ${n}]`).join(', ')}],`)
  .join('\n')
const src = `// Made by scripts/learn-shortcuts.mjs from ${files.length} XPP scripts
// (${folders.map((f) => relative(root, resolve(f))).join(', ')}): ${ncmd} commands.
// Do not edit; run the script again. For each command: the commands that
// followed it in those scripts, with in how many scripts ('' : the first command).

export const LEARNED: Record<string, [string, number][]> = {
${body}
}
`
writeFileSync(join(root, 'src/shortcuts/learned.ts'), src)
console.log(`${files.length} scripts, ${ncmd} commands, ${follows.size} commands with a next one -> src/shortcuts/learned.ts`)
