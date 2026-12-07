# XPPAUT-Web

Web port of XPPAUT: the original C source compiled to WebAssembly, with its
Xlib UI reimplemented on an HTML canvas.

**At the start of every session, read `STATUS.md`.** It has the goal, the chosen
approach and why, what is done, the next steps, and open decisions. Keep it
up to date when a step is finished or a decision is made.

Conventions:

- `xppaut/` is upstream XPPAUT 8.5 (8.0 plus Bard's 8.1, 8.2, 8.4 and 8.5 source). Keep edits minimal, mark each with an
  `XPPAUT-Web:` comment, and list it in the Patches table in
  `xppaut/UPSTREAM.md`.
- Check any change to the C build with
  `scripts/compare-batch.sh <runner>` against the desktop build
  (expected: 144 SAME, 9 NOOUT).
- Our own code goes in `web/` (C/Xlib layer) and `src/` (TypeScript front end).
- **Always check the layout on desktop and mobile** after any change to the
  front end (`src/`), the Xlib layer (`web/`) or XPP's source, and before
  every push: start `npx vite --port 5199 --strictPort`, then
  `node scripts/check-layout.mjs` (desktop, phone upright/sideways/turned,
  small phone, tablet; runs a few examples and AUTO, presses Fit, and fails
  if part of a window is cut off, a window is drawn at the wrong size, it
  is off screen after Fit, or the page throws). Look at the screenshots in
  `build/check-layout/` too.
- **Check the Android app the same way** before releasing an APK: install a
  debug build on the emulator (AVD `xpp_test`), open it, then
  `ANDROID=1 node scripts/check-layout.mjs`.
