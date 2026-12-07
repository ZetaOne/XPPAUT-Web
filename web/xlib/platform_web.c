/*
 * XPPAUT-Web Xlib layer: browser platform (Emscripten + Asyncify).
 *
 * The page (src/xpp.ts) owns a window manager: one panel with a <canvas>
 * per top-level X window. All calls between JS and C are synchronous and
 * happen while XPP is waiting:
 *
 *   C -> JS  Module.xppPresent()     repaint dirty top-levels, sync panels
 *   C -> JS  Module.xppDrainInput()  deliver queued mouse/keyboard input by
 *                                    calling the exported xw_input_* functions
 *   then     emscripten_sleep()      give the browser a turn (Asyncify)
 */
#include <emscripten.h>
#include <stdio.h>
#include <stdlib.h>
#include <string.h>
#include <unistd.h>
#include <X11/Xlib.h>
#include "xw.h"

EM_JS(void, js_present, (void), { if (Module.xppPresent) Module.xppPresent(); });
EM_JS(void, js_drain_input, (void), { if (Module.xppDrainInput) Module.xppDrainInput(); });
EM_JS(void, js_bell, (void), { if (Module.xppBell) Module.xppBell(); });
EM_JS(void, js_busy, (int busy), { if (Module.xppBusy) Module.xppBusy(busy); });
EM_JS(void, js_open_help, (void), { if (Module.xppOpenHelp) Module.xppOpenHelp(); });

/* called by XPP's File/Help (patched xpp_hlp in menudrive.c) */
void xppweb_open_help(void) { js_open_help(); }
EM_JS(void, js_toplevel_changed, (Window w), { if (Module.xppToplevelChanged) Module.xppToplevelChanged(w); });
EM_JS(void, js_cursor, (Window w, int shape), { if (Module.xppCursor) Module.xppCursor(w, shape); });
EM_JS(int, js_screen_width, (void), { return Module.xppScreenWidth ? Module.xppScreenWidth() : 1280; });
EM_JS(int, js_screen_height, (void), { return Module.xppScreenHeight ? Module.xppScreenHeight() : 1024; });

static double last_yield;

static void yield(int ms)
{
  js_present();
  emscripten_sleep(ms);
  js_drain_input();
  last_yield = emscripten_get_now();
}

void xw_platform_wait(void)
{
  js_busy(0); /* XPP is waiting for input */
  js_drain_input();
  if (xw_queue_length()) return;
  yield(10);
}

/* called by xpp_next_event() (patched pop_list.c) while a script waits
   (wait, speed, pause between keys): give the page a turn of up to ms,
   returning early when input arrives */
void xppweb_script_wait(int ms)
{
  js_busy(0);
  js_drain_input();
  if (xw_queue_length()) return;
  yield(ms < 1 ? 1 : (ms > 50 ? 50 : ms));
}

void xw_platform_poll(void)
{
  /* XPending/XFlush are called constantly during long computations; let
     the browser paint and take input about 30 times a second */
  if (xw_no_yield) return; /* Save session is writing files */
  if (emscripten_get_now() - last_yield > 33) {
    js_busy(1); /* XPP is computing and only polling for input */
    yield(0);
  }
}

void xw_platform_bell(void) { js_bell(); }
void xw_platform_toplevel_changed(Window w) { js_toplevel_changed(w); }
void xw_platform_cursor(Window w, int shape) { js_cursor(w, shape); }
int xw_platform_screen_width(void) { return js_screen_width(); }
int xw_platform_screen_height(void) { return js_screen_height(); }

/* geometry for the page's window manager: x, y, width, height, mapped */
EMSCRIPTEN_KEEPALIVE int xw_toplevel_info(Window w, int *out)
{
  xw_drawable *t = xw_lookup(w);
  if (!t || t->parent != xw_root()) return 0;
  out[0] = t->x;
  out[1] = t->y;
  out[2] = t->width;
  out[3] = t->height;
  out[4] = t->mapped;
  return 1;
}

/* Layout check (scripts/check-layout.mjs): the mapped windows inside
   top-level w that stick out of their parent by more than 2 pixels, i.e.
   parts of XPP's layout that are cut off. Written to buf as lines
   "label x,y wxh in pwxph"; returns how many. */
static int clip_walk(xw_drawable *p, char *buf, int n, int *used)
{
  int count = 0;
  for (int i = 0; i < p->nchildren; i++) {
    xw_drawable *c = p->children[i];
    if (!c->mapped) continue;
    int r = c->x + c->width + 2 * c->border_width, b = c->y + c->height + 2 * c->border_width;
    if (r > p->width + 2 || b > p->height + 2) {
      count++;
      if (*used < n - 1)
        *used += snprintf(buf + *used, n - *used, "%s %d,%d %dx%d in %dx%d\n",
                          c->label[0] ? c->label : "-", c->x, c->y, c->width, c->height,
                          p->width, p->height);
    }
    count += clip_walk(c, buf, n, used);
  }
  return count;
}

EMSCRIPTEN_KEEPALIVE int xw_clipped(Window w, char *buf, int n)
{
  xw_drawable *t = xw_lookup(w);
  int used = 0;
  if (n > 0) buf[0] = 0;
  if (!t || !t->is_window) return 0;
  return clip_walk(t, buf, n, &used);
}

/* ---- files XPP writes ---------------------------------------------------
   Linked with -Wl,--wrap=fopen -Wl,--wrap=fclose: XPP's calls come here.
   When a file opened for writing is closed, tell the page (Module.xppFileWritten
   with the absolute path) so it can download it or save it to a folder. */
FILE *__real_fopen(const char *path, const char *mode);
int __real_fclose(FILE *f);

EM_JS(void, js_file_written, (const char *path), {
  if (Module.xppFileWritten) Module.xppFileWritten(UTF8ToString(path));
});

#define MAX_OPEN 64
static struct { FILE *f; char *path; } writing[MAX_OPEN];

FILE *__wrap_fopen(const char *path, const char *mode)
{
  FILE *f = __real_fopen(path, mode);
  if (f && path && mode && (strchr(mode, 'w') || strchr(mode, 'a') || strchr(mode, '+'))) {
    char full[1024];
    if (path[0] == '/') snprintf(full, sizeof full, "%s", path);
    else {
      char cwd[512];
      if (!getcwd(cwd, sizeof cwd)) strcpy(cwd, "/");
      snprintf(full, sizeof full, "%s/%s", strcmp(cwd, "/") ? cwd : "", path);
    }
    for (int i = 0; i < MAX_OPEN; i++)
      if (!writing[i].f) {
        writing[i].f = f;
        writing[i].path = strdup(full);
        break;
      }
  }
  return f;
}

int __wrap_fclose(FILE *f)
{
  int r = __real_fclose(f);
  for (int i = 0; i < MAX_OPEN; i++)
    if (f && writing[i].f == f) {
      js_file_written(writing[i].path);
      free(writing[i].path);
      writing[i].f = NULL;
      writing[i].path = NULL;
      break;
    }
  return r;
}
