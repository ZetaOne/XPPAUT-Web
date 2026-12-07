#!/usr/bin/env node
// Layout check on desktop, phone (upright, sideways, turned) and tablet:
// opens a few examples, runs them (and AUTO), and checks that
//   - no part of an XPP window is cut off (a button, slider or graph that
//     sticks out of the window it is in),
//   - the page shows each window at XPP's size,
//   - without pressing Fit (what a user sees), the active window is whole on
//     the screen and fills it, after opening and after turning the device,
//   - the page threw no errors.
// Screenshots go to the output folder so they can be looked at too.
//
//   node scripts/check-layout.mjs [URL] [OUTDIR]
//   URL     the app (default http://localhost:5199/, e.g. npx vite --port 5199)
//   OUTDIR  screenshots (default build/check-layout)
//
//   ANDROID=1 node scripts/check-layout.mjs
//   the same in the Android app, running on the emulator (or a phone) that
//   adb sees: a debug build (DevTools on), turned with adb instead of being
//   emulated. Screenshots are of the device's screen (DevTools screenshots
//   of a WebView leave the canvases out).
//
// Run it after every change to the front end, the Xlib layer or XPP's source,
// before pushing, and on the Android app's web files (see CLAUDE.md).
import { execSync, spawnSync } from 'node:child_process';
import { mkdirSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';

const here = dirname(fileURLToPath(import.meta.url));
const android = !!process.env.ANDROID;
const base = android ? 'https://appassets.androidplatform.net/index.html'
  : (process.argv[2] || 'http://localhost:5199/').replace(/\/?$/, '/');
const env = { ...process.env };
if (android) {
  // DevTools of the app's WebView, forwarded to a local port
  const sock = execSync('adb shell cat /proc/net/unix', { encoding: 'utf8' }).match(/@(webview_devtools_remote_\d+)/);
  if (!sock) throw new Error('no WebView with DevTools: start a debug build of the app first');
  execSync(`adb forward tcp:9339 localabstract:${sock[1]}`);
  execSync('adb shell settings put system accelerometer_rotation 0');
  env.CDP_PORT = '9339';
}
const turn = (upright) => `sh adb shell settings put system user_rotation ${upright ? 0 : 1}`;
const out = process.argv[3] || join(here, '..', 'build', 'check-layout');
mkdirSync(out, { recursive: true });

// [name, device size (null = desktop browser 1400x900), size after turning]
const PROFILES = android ? [
  ['android-upright', [0, 1]],
  ['android-sideways', [1, 0]],
  ['android-turned', [0, 1], [1, 0]],
  ['android-turned-back', [1, 0], [0, 1]],
] : [
  ['desktop', null],
  ['phone-upright', [393, 852]],
  ['phone-sideways', [852, 393]],
  ['phone-turned', [393, 852], [852, 393]],
  ['phone-turned-back', [852, 393], [393, 852]],
  ['small-phone-upright', [375, 667]],
  ['small-phone-sideways', [667, 375]],
  ['tablet', [1024, 768]],
  ['tablet-upright', [768, 1024]],
  ['tablet-turned', [1024, 768], [768, 1024]],
  // narrow screens without touch: a small desktop browser window, or a
  // phone that reports a mouse (the Android emulator does)
  ['narrow-upright', [393, 852], null, 'mouse'],
  ['narrow-sideways', [852, 393], null, 'mouse'],
  ['narrow-turned', [393, 852], [852, 393], 'mouse'],
];
const only = process.env.ONLY?.split(',');
// [model, keys to run after it opens]
const RUNS = [
  ['bard-renew/lecar.ode', 'i g'],
  ['xpp85/lecar.ode', 'i g'], // four sliders, the 8.5 slider buttons
  ['ode/lorenz.ode', 'i g'],
  ['xpp85/wc.ode', 'i g f a'], // the AUTO window in front
];

const layout = `'LAYOUT ' + JSON.stringify(xppLayout())`;
let failures = 0;
for (const [name, size, turned, input] of PROFILES) {
  if (only && !only.includes(name)) continue;
  const steps = [];
  const device = ([w, h]) => android ? turn(h > w) + ' && sleep 2' : `${input === 'mouse' ? 'screen' : 'device'} ${w} ${h}`;
  if (size) steps.push(device(size));
  // the touch tips card would cover the window (set on the app's own origin)
  steps.push(`eval location.href = ${JSON.stringify(base + '?ode=bard-renew/lecar.ode')}`, 'wait 2000', `eval localStorage.setItem('xpp-tips', '1')`);
  RUNS.forEach(([ode, keys], i) => {
    const tag = `${name}-${i + 1}-${ode.replace(/\W+/g, '_')}`;
    steps.push(`eval location.href = ${JSON.stringify(base + '?ode=' + ode)}`, 'wait 1500',
      `waitfor typeof xppLayout === 'function' && xppLayout().windows.length > 0`, 'wait 2500',
      ...keys.split(' ').flatMap((k) => [`eval xppKeys(${JSON.stringify(k)})`, 'wait 800']), 'wait 2500');
    if (turned && i === 0) steps.push(device(turned), 'wait 1500');
    steps.push('wait 1000', `eval 'RUN ${tag} ' + ${JSON.stringify(ode)}`, `eval ${layout}`, android ? `sh adb exec-out screencap -p > ${join(out, tag + '.png')}` : `shot ${join(out, tag + '.png')}`);
  });
  const r = spawnSync('node', [join(here, 'browser-test.mjs'), android ? '-' : 'about:blank', ...steps], { encoding: 'utf8', timeout: 300_000, env });
  const lines = (r.stdout + r.stderr).split('\n');
  let run = '';
  const problems = [];
  for (const raw of lines) {
    const line = raw.replace(/^"|"$/g, '').replace(/\\"/g, '"').replace(/\\\\/g, '\\');
    if (line.startsWith('RUN ')) run = line.split(' ')[1];
    else if (line.startsWith('LAYOUT ')) {
      const { view, room, windows } = JSON.parse(line.slice(7));
      if (!windows.length) problems.push(`${run}: no XPP window shown`);
      for (const w of windows) {
        for (const c of w.clipped) problems.push(`${run}: "${w.title}" cuts off ${c}`);
        if (w.colours < 3) problems.push(`${run}: "${w.title}" is blank (nothing drawn)`);
        if (w.canvas[0] !== w.w || w.canvas[1] !== w.h)
          problems.push(`${run}: "${w.title}" is ${w.w}x${w.h} but drawn ${w.canvas.join('x')}`);
      }
      // the active window must be on screen without pressing Fit;
      // a phone held upright only fits the width
      const front = windows.find((w) => w.active) ?? windows[0];
      const [l, t, rr, b] = front.page;
      const upright = view[1] > view[0] && (size || android) && input !== 'mouse';
      if (l < -2 || rr > view[0] + 2 || (!upright && (t < -2 || b > view[1] + 2)))
        problems.push(`${run}: "${front.title}" is at ${front.page.join(',')} on a ${view.join('x')} screen`);
      // ...and, when it was shrunk to fit, fills the screen: the width
      // (upright phone) or the width or the height, not shrunk into a corner
      const fw = (rr - l) / room[0], fh = (b - t) / room[1]; // of the room below the page's header
      // (a window shown at its own size is fine: it was not shrunk)
      const scale = (rr - l) / (front.w + 2);
      if (scale < 0.97 && (upright ? fw < 0.85 : Math.max(fw, fh) < 0.7))
        problems.push(`${run}: "${front.title}" fills only ${Math.round(fw * 100)}% x ${Math.round(fh * 100)}% of the ${room.join('x')} room on a ${view.join('x')} screen`);
      // XPP's main window is not squeezed small
      for (const w of windows.filter((w) => w.title.startsWith('XPP Ver')))
        if (w.w < 300 || w.h < 200) problems.push(`${run}: "${w.title}" is only ${w.w}x${w.h}`);
    } else if (/page exception|Error:|timed out/.test(line)) problems.push(`${run || name}: ${line.trim()}`);
  }
  if (r.status !== 0 && !problems.length) problems.push(`${name}: browser-test failed (${r.status})`);
  console.log(`${problems.length ? 'FAIL' : 'ok  '} ${name}`);
  for (const p of problems) console.log('     ' + p);
  failures += problems.length;
}
console.log(failures ? `${failures} problem(s); screenshots in ${out}` : `all good; screenshots in ${out}`);
process.exit(failures ? 1 : 0);
