// Where XPP is in its menus, and the keys that run a command from there.
// Used by the Shortcuts page (src/shortcuts) to follow XPP, and by XPP's tab
// (src/main.ts) to run a command the Shortcuts page asks for: XPP's tab works
// out the keys from XPP's state at that moment, so a menu that has just
// opened is closed first.

import { parseKeys } from './commands'

/** XPP's menu titles (pop_up_list) -> the keys that open them */
export const POP_KEYS: Record<string, string> = {
  Integrate: 'i', Nullclines: 'n', 'Freeze cline': 'n f', 'Two-D Fun': 'd', Window: 'w', Torus: 'a',
  Kinescope: 'k', Curves: 'g', Freeze: 'g f', Key: 'g f k', Colormap: 'g c', Equilibria: 's', Axes: 'v', 'Make window': 'm',
  'Text,etc': 't', Edit: 't e', 'Bndry Value Prob': 'b', 'Edit Stuff': 'f e', Method: 'u m', 'Color code': 'u c',
  'Poincare map': 'u p', Stochastic: 'u h', Tables: 'u k', Adjoint: 'u a',
}
/** the same for AUTO's menus (its window is in front) */
export const AUTO_POP_KEYS: Record<string, string> = {
  Start: 'r', 'Hopf Pt': 'r', Periodic: 'r', 'Branch Pt': 'r', 'Per. Doub.': 'r', Torus: 'r', 'Special Point': 'r',
  'Plot Type': 'a', File: 'f',
}
export const isAuto = (title: string) => title.startsWith("It's AUTO")

export interface NavState {
  menu: 'main' | 'file' | 'numerics'
  pops: string[]
  ask: string
  /** title of the window in front */
  active: string
}

/** one entry per level XPP went down (the Numerics or File menu, then each
    menu open) with the keys that reach it ("u", "u c"); whether the AUTO
    window is in front */
export function position(c: NavState): { levels: string[][]; at: string[]; auto: boolean } {
  const auto = isAuto(c.active)
  const levels: string[][] = []
  if (!auto && c.menu !== 'main') levels.push([c.menu === 'numerics' ? 'u' : 'f'])
  for (const t of c.pops) {
    const k = (auto ? AUTO_POP_KEYS : POP_KEYS)[t.trim()]
    levels.push(k !== undefined ? k.split(' ') : ['?'])
  }
  return { levels, at: levels.length ? levels[levels.length - 1] : [], auto }
}

export const startsWith = (want: string[], pre: string[]) => pre.every((k, i) => want[i] === k)

/** the keys for a command ("u c c"; to: 'auto' for AUTO's window) from where
    XPP is: Esc out of its question, back up to the deepest level the command
    is under, then the rest of the command's keys */
export function planKeys(keys: string, to: 'auto' | undefined, c: NavState | null): string[] {
  const want = parseKeys(keys)
  if (!c) return want
  const p = position(c)
  const esc: string[] = c.ask ? ['Escape'] : []
  if (!!to !== p.auto) return [...esc, ...want] // the other window is brought to the front
  let keep = -1
  p.levels.forEach((lv, i) => {
    if (startsWith(want, lv) && !lv.includes('?')) keep = i
  })
  const up = p.levels.length - 1 - keep
  return [...esc, ...Array(up).fill('Escape'), ...want.slice(keep >= 0 ? p.levels[keep].length : 0)]
}
