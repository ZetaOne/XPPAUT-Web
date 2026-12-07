#!/usr/bin/env node
// Layout check on desktop, phone and tablet, upright and sideways, opened
// either way and turned both ways: opens a few examples, runs them (and
// AUTO), and checks, without pressing Fit (what a user sees), that
//   - no part of an XPP window is cut off (a button, slider or graph that
//     sticks out of the window it is in),
//   - no window is blank, and the page shows each at XPP's size,
//   - the active window is whole on the screen, and fills it when it had to
//     be shrunk,
//   - the page threw no errors.
// Screenshots go to the output folder so they can be looked at too.
//
//   node scripts/check-layout.mjs [URL] [OUTDIR]
//   URL     the app (default http://localhost:5199/, e.g. npx vite --port 5199)
//   OUTDIR  screenshots (default build/check-layout)
//   ONLY=phone-upright,desktop   just these runs (names as printed)
//   JOBS=n  browsers at the same time (default: half the CPU cores)
//
//   ANDROID=1 node scripts/check-layout.mjs
//   the same in the Android app, running on the emulator (or a phone) that
//   adb sees: a debug build (DevTools on), turned with adb instead of being
//   emulated. Screenshots are of the device's screen (DevTools screenshots
//   of a WebView leave the canvases out).
//
// How it is quick: each run is one browser that opens each model once and
// then goes through its screen sizes on the same page (as turning a phone
// does); the runs go at the same time; and it waits for XPP to be ready
// (window up, not computing) instead of waiting a fixed time.
//
// Run it after every change to the front end, the Xlib layer or XPP's source,
// before pushing, and on the Android app's web files (see CLAUDE.md).
import { execSync, spawn } from 'node:child_process';
import { mkdirSync } from 'node:fs';
import { cpus } from 'node:os';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';

const here = dirname(fileURLToPath(import.meta.url));
const android = !!process.env.ANDROID;
const base = android ? 'https://appassets.androidplatform.net/index.html'
  : (process.argv[2] || 'http://localhost:5199/').replace(/\/?$/, '/');
const env = { ...process.env, WAITFOR_MS: '60000' };
if (android) {
  // DevTools of the app's WebView, forwarded to a local port
  const sock = execSync('adb shell cat /proc/net/unix', { encoding: 'utf8' }).match(/@(webview_devtools_remote_\d+)/);
  if (!sock) throw new Error('no WebView with DevTools: start a debug build of the app first');
  execSync(`adb forward tcp:9339 localabstract:${sock[1]}`);
  execSync('adb shell settings put system accelerometer_rotation 0');
  env.CDP_PORT = '9339';
}
const out = process.argv[3] || join(here, '..', 'build', 'check-layout');
mkdirSync(out, { recursive: true });

// A run: one browser, touch or mouse, and the screen sizes it goes through
// in order ([name, width, height]). The first size is the one each model is
// opened at; each later one is the phone (or window) turned or resized.
const UP = [393, 852], SIDE = [852, 393];
const RUNS = android ? [
  { name: 'android', input: 'touch', sizes: [['upright', 0, 1], ['turned-sideways', 1, 0], ['turned-upright', 0, 1]] },
  { name: 'android-sideways', input: 'touch', sizes: [['opened-sideways', 1, 0], ['turned-upright', 0, 1]] },
] : [
  { name: 'phone-upright', input: 'touch', sizes: [['opened', ...UP], ['turned-sideways', ...SIDE], ['turned-back', ...UP]] },
  { name: 'phone-sideways', input: 'touch', sizes: [['opened', ...SIDE], ['turned-upright', ...UP], ['turned-back', ...SIDE]] },
  { name: 'small-phone', input: 'touch', sizes: [['upright', 375, 667], ['sideways', 667, 375]] },
  { name: 'tablet', input: 'touch', sizes: [['sideways', 1024, 768], ['turned-upright', 768, 1024], ['turned-back', 1024, 768]] },
  { name: 'tablet-upright', input: 'touch', sizes: [['opened', 768, 1024], ['turned-sideways', 1024, 768]] },
  // without touch: a desktop browser, made narrow, and a phone that reports
  // a mouse (the Android emulator does)
  { name: 'desktop', input: 'mouse', sizes: [['full', 1400, 900], ['narrow-upright', ...UP], ['narrow-sideways', ...SIDE], ['full-again', 1400, 900]] },
  { name: 'narrow', input: 'mouse', sizes: [['opened-upright', ...UP], ['turned-sideways', ...SIDE]] },
];
// [model, keys to run after it opens]
const MODELS = [
  ['bard-renew/lecar.ode', 'i g'],
  ['xpp85/lecar.ode', 'i g'], // four sliders, the 8.5 slider buttons
  ['ode/lorenz.ode', 'i g'],
  ['xpp85/wc.ode', 'i g f a'], // the AUTO window in front
];
const only = process.env.ONLY?.split(',');

const idle = 'waitfor typeof xppIdle === "function" && xppIdle()';
// XPP not computing, and the windows have not moved for 0.6 s: the page
// refits after a change of size, and again if its header then rewraps
const settled = 'waitfor (() => { const L = xppLayout(), k = JSON.stringify([L.room, L.windows.map((w) => w.page)]), now = performance.now();'
  + ' if (k !== window.lastLayout) { window.lastLayout = k; window.layoutSince = now }'
  + ' return xppIdle() && now - window.layoutSince > 600 })()';
function steps(run) {
  const st = [];
  const size = ([, w, h]) => android
    ? `sh adb shell settings put system user_rotation ${h > w ? 0 : 1} && sleep 2`
    : `${run.input === 'mouse' ? 'screen' : 'device'} ${w} ${h}`;
  st.push(size(run.sizes[0]));
  // the touch tips card would cover the window (set on the app's own origin)
  st.push(`eval location.href = ${JSON.stringify(base + '?ode=' + MODELS[0][0])}`, 'wait 500', idle,
    `eval localStorage.setItem('xpp-tips', '1')`);
  MODELS.forEach(([ode, keys], m) => {
    if (m) st.push(size(run.sizes[0]), 'wait 300');
    // the new page, not the one before it
    // (the page tidies its address, so mark the old page instead)
    st.push(`eval window.oldPage = 1; location.href = ${JSON.stringify(base + '?ode=' + ode)}`, 'wait 300',
      `waitfor !window.oldPage && typeof xppIdle === "function" && xppIdle()`);
    for (const k of keys.split(' ')) st.push(`eval xppKeys(${JSON.stringify(k)})`, 'wait 250', idle);
    run.sizes.forEach((sz, i) => {
      const tag = `${run.name}-${sz[0]}-${m + 1}-${ode.replace(/\W+/g, '_')}`;
      if (i) st.push(size(sz));
      st.push('wait 300', settled, `eval 'RUN ${tag}'`, `eval 'LAYOUT ' + JSON.stringify(xppLayout())`,
        android ? `sh adb exec-out screencap -p > ${join(out, tag + '.png')}` : `shot ${join(out, tag + '.png')}`);
    });
  });
  return st;
}

function judge(text, run) {
  const problems = [];
  let tag = '';
  for (const raw of text.split('\n')) {
    const line = raw.replace(/^"|"$/g, '').replace(/\\"/g, '"').replace(/\\\\/g, '\\');
    if (line.startsWith('RUN ')) tag = line.split(' ')[1];
    else if (line.startsWith('LAYOUT ')) {
      const { view, room, windows } = JSON.parse(line.slice(7));
      if (!windows.length) problems.push(`${tag}: no XPP window shown`);
      for (const w of windows) {
        for (const c of w.clipped) problems.push(`${tag}: "${w.title}" cuts off ${c}`);
        if (w.colours < 3) problems.push(`${tag}: "${w.title}" is blank (nothing drawn)`);
        if (w.canvas[0] !== w.w || w.canvas[1] !== w.h)
          problems.push(`${tag}: "${w.title}" is ${w.w}x${w.h} but drawn ${w.canvas.join('x')}`);
      }
      const front = windows.find((w) => w.active) ?? windows[0];
      if (!front) continue;
      // the active window must be on screen; a touch phone held upright only
      // fits the width (pan down with two fingers)
      const [l, t, rr, b] = front.page;
      const upright = view[1] > view[0] && run.input === 'touch' && Math.min(...view) < 600;
      if (l < -2 || rr > view[0] + 2 || (!upright && (t < -2 || b > view[1] + 2)))
        problems.push(`${tag}: "${front.title}" is at ${front.page.join(',')} on a ${view.join('x')} screen`);
      // ...and, when it was shrunk to fit, fills the room below the page's
      // header: the width (upright phone) or the width or the height
      const fw = (rr - l) / room[0], fh = (b - t) / room[1];
      const scale = (rr - l) / (front.w + 2);
      if (scale < 0.97 && (upright ? fw < 0.85 : Math.max(fw, fh) < 0.7))
        problems.push(`${tag}: "${front.title}" fills only ${Math.round(fw * 100)}% x ${Math.round(fh * 100)}% of the ${room.join('x')} room on a ${view.join('x')} screen`);
      // XPP's main window is not squeezed small
      for (const w of windows.filter((w) => w.title.startsWith('XPP Ver')))
        if (w.w < 300 || w.h < 200) problems.push(`${tag}: "${w.title}" is only ${w.w}x${w.h}`);
    } else if (/page exception|browser-test:|timed out/.test(line)) problems.push(`${tag || run.name}: ${line.trim()}`);
  }
  return problems;
}

function go(run) {
  return new Promise((resolve) => {
    const p = spawn('node', [join(here, 'browser-test.mjs'), android ? '-' : 'about:blank', ...steps(run)], { env });
    let text = '';
    p.stdout.on('data', (d) => (text += d));
    p.stderr.on('data', (d) => (text += d));
    const timer = setTimeout(() => p.kill(), 600_000);
    p.on('close', (code) => {
      clearTimeout(timer);
      const problems = judge(text, run);
      if (code !== 0 && !problems.length) problems.push(`${run.name}: browser-test failed (${code})`);
      resolve(problems);
    });
  });
}

const t0 = Date.now();
const todo = RUNS.filter((r) => !only || only.includes(r.name));
// at the same time: as many browsers as there are cores to spare (each runs
// its own XPP); the Android device can only do one at a time
const width = android ? 1 : Math.max(1, Math.min(todo.length, +(process.env.JOBS || Math.floor(cpus().length / 2))));
let failures = 0, next = 0;
await Promise.all(Array.from({ length: width }, async () => {
  while (next < todo.length) {
    const run = todo[next++];
    const problems = await go(run);
    console.log(`${problems.length ? 'FAIL' : 'ok  '} ${run.name} (${run.sizes.map((s) => s[0]).join(' -> ')})`);
    for (const p of problems) console.log('     ' + p);
    failures += problems.length;
  }
}));
const secs = Math.round((Date.now() - t0) / 1000);
console.log(failures ? `${failures} problem(s) in ${secs} s; screenshots in ${out}` : `all good in ${secs} s; screenshots in ${out}`);
process.exit(failures ? 1 : 0);
