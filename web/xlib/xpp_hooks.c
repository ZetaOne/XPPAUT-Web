/*
 * Small read/set hooks into XPP for the page's touch controls (src/touch.ts):
 * the coordinates under a finger, the parameter list, the three Par/Var
 * sliders (all rows, + / -, and the eq/tr/all/sep/str/sun switches), data as CSV, and the state as a .set file for auto-save.
 *
 * Nothing here runs XPP's numerics directly: the page changes a parameter by
 * moving XPP's own slider with ordinary pointer events, so XPP re-runs the
 * integration from its own event loop exactly as when the slider is dragged
 * by mouse. WebAssembly build only (links against XPP's globals).
 */
#include <emscripten.h>
#include <stdio.h>
#include <string.h>
#include <X11/Xlib.h>
#include "xpplim.h"
#include "init_conds.h"
#include "load_eqn.h" /* MAX_PAR_SLIDERS */
#include "xw.h"
#include "autlim.h"
#include "auto_nox.h"
#include "auto_x11.h"
#include "struct.h"

#define PARAMBOX 1 /* init_conds.c */
#define ICBOX 2

extern Window draw_win;
extern int DLeft, DRight, DTop, DBottom;
extern int IXPLT, IYPLT;
extern int NODE, NUPAR, NEQ, NMarkov, storind;
extern float **storage;
extern char upar_names[MAXPAR][11], uvar_names[MAXODE][12];
extern PAR_SLIDER my_par_slide[MAX_PAR_SLIDERS]; /* 18 since XPPAUT 8.5: rows of three, + / - */
extern int SLIDEEQ, SLIDETRAJ, SLIDEALL, SLIDESEP, SLIDESTR, SLIDESUN, DelayFlag, METHOD;
extern char this_file[];
extern BIFUR Auto;
extern AUTOWIN AutoW;
void get_auto_str(char *xlabel, char *ylabel);

void get_draw_area(void);
void scale_to_real(int i, int j, float *x, float *y);
int get_val(char *name, double *value);
int set_val(char *name, double value);
void redraw_params(void);
void redraw_ics(void);
extern double last_ic[MAXODE];

int xw_slider_where(int k, int *out);

extern GRAPH graph[MAXPOP];

static const char *axis_name(int i)
{
  if (i == 0) return "t";
  if (i > 0 && i <= NEQ) return uvar_names[i - 1];
  return "?";
}

/*
 * The graph point under root coordinates (rx, ry). out: x, y; names: "x\ty"
 * axis names. Returns 1 when the point is inside XPP's current graph area.
 */
/* is d the top-level window `top`, or inside it? (top 0: any window) */
static int xw_inside(xw_drawable *d, XID top)
{
  if (!top) return 1;
  for (; d; d = d->parent)
    if (d->id == top) return 1;
  return 0;
}

/* top: the top-level window under the pointer, so a window stacked behind
   it (AUTO's, say) does not answer for it */
EMSCRIPTEN_KEEPALIVE int xw_graph_xy(int top, int rx, int ry, double *out, char *names, int nlen)
{
  int ox, oy;
  /* AUTO's bifurcation diagram: the formula of its own pointer readout
     (auto_x11.c, motion in AutoW.canvas) */
  xw_drawable *a = Auto.exist ? xw_lookup(AutoW.canvas) : NULL;
  if (a && xw_viewable(a) && xw_inside(a, (XID)top)) {
    xw_root_origin(a, &ox, &oy);
    int i = rx - ox, j = ry - oy;
    if (i >= Auto.x0 && i <= Auto.x0 + Auto.wid && j >= Auto.y0 && j <= Auto.y0 + Auto.hgt) {
      out[0] = Auto.xmin + (double)(i - Auto.x0) * (Auto.xmax - Auto.xmin) / (double)Auto.wid;
      out[1] = Auto.ymin + (double)(Auto.y0 - j + Auto.hgt) * (Auto.ymax - Auto.ymin) / (double)Auto.hgt;
      char xl[64], yl[64];
      get_auto_str(xl, yl);
      snprintf(names, nlen, "%s\t%s", xl, yl);
      return 1;
    }
  }
  /* any of XPP's graph windows (the main one and those from Makewindow),
     each with its own scale and axes: get_draw_area and scale_to_real
     (graphics.c) for that window, without making it the current graph */
  extern int DCURXs, DCURYs;
  for (int g = 0; g < MAXPOP; g++) {
    GRAPH *gr = &graph[g];
    if (gr->Use != 1 || gr->ThreeDFlag) continue;
    xw_drawable *w = xw_lookup(gr->w);
    if (!w || !xw_viewable(w) || !xw_inside(w, (XID)top)) continue;
    xw_root_origin(w, &ox, &oy);
    int i = rx - ox, j = ry - oy;
    if (i < 0 || j < 0 || i >= w->width || j >= w->height) continue;
    int hc = DCURXs, vc = DCURYs, htic = w->width / 150 > 1 ? w->width / 150 : 1;
    int left = 12 * hc, right = w->width - 3 * hc - htic;
    int bottom = w->height - 1 - vc * 7 / 2, topr = vc * 5 / 2 + 1;
    /* bottom is the larger pixel row (y grows downwards) */
    if (right <= left || bottom <= topr || i < left || i > right || j < topr || j > bottom) return 0;
    out[0] = (gr->xhi - gr->xlo) * (float)(i - left) / (float)(right - left) + gr->xlo;
    out[1] = (gr->yhi - gr->ylo) * (float)(j - bottom) / (float)(topr - bottom) + gr->ylo;
    snprintf(names, nlen, "%s\t%s", axis_name(gr->xv[0]), axis_name(gr->yv[0]));
    return 1;
  }
  return 0;
}

/* "name=value\n" for every parameter, then "@name=value\n" for variables */
EMSCRIPTEN_KEEPALIVE int xw_params(char *buf, int n)
{
  int len = 0;
  buf[0] = 0;
  for (int i = 0; i < NUPAR && len < n - 64; i++) {
    double v = 0;
    get_val(upar_names[i], &v);
    len += snprintf(buf + len, n - len, "%s=%.10g\n", upar_names[i], v);
  }
  for (int i = 0; i < NODE + NMarkov && len < n - 64; i++)
    len += snprintf(buf + len, n - len, "@%s=%.10g\n", uvar_names[i], last_ic[i]);
  return len;
}

/*
 * Set up XPP's Par/Var slider k (0-2) for `name` on [lo, hi] at val, as its
 * own "Set Sliders" dialog does. out: slide window's root x, y, width,
 * height. Returns 0 (bad name or range) or 1.
 */
/* how many sliders XPP shows now (rows of three; + / - change it) */
EMSCRIPTEN_KEEPALIVE int xw_slider_count(void)
{
  return slider_rows() * SLIDERS_PER_ROW;
}

/* XPP's + (delta 1) or - (-1) under the sliders; returns the new count */
EMSCRIPTEN_KEEPALIVE int xw_slider_rows(int delta)
{
  slider_change_rows(delta);
  return xw_slider_count();
}

/* the switches next to the sliders (8.5): out[0..5] = eq, tr, all, sep, str,
   sun as XPP has them; out[6] = eq can be used (not for delay equations or
   maps), out[7] = all/str/sun can (a flow with two variables) */
EMSCRIPTEN_KEEPALIVE void xw_slide_switches(int *out)
{
  extern int NODE, NMarkov;
  out[0] = SLIDEEQ; out[1] = SLIDETRAJ; out[2] = SLIDEALL;
  out[3] = SLIDESEP; out[4] = SLIDESTR; out[5] = SLIDESUN;
  out[6] = DelayFlag == 0 && METHOD != 0;
  out[7] = out[6] && NODE == 2 && NMarkov == 0;
}

/* the mapped window inside d whose label (the text drawn in it) is s */
static xw_drawable *find_label(xw_drawable *d, const char *s)
{
  for (int i = 0; i < d->nchildren; i++) {
    xw_drawable *c = d->children[i];
    if (!c->mapped) continue;
    if (!strcmp(c->label, s)) return c;
    xw_drawable *f = find_label(c, s);
    if (f) return f;
  }
  return 0;
}

/* where switch `which` (0 eq ... 5 sun) is: out = x, y (root coordinates),
   width, height. The page presses it with an ordinary click, so XPP handles
   it in its own event loop (it may compute manifolds, which yields) */
EMSCRIPTEN_KEEPALIVE int xw_slide_switch_where(int which, int *out)
{
  static const char *names[] = {"eq", "tr", "all", "sep", "str", "sun"};
  if (which < 0 || which > 5) return 0;
  xw_drawable *w = find_label(xw_root(), names[which]);
  if (!w || !xw_viewable(w)) return 0;
  xw_root_origin(w, &out[0], &out[1]);
  out[2] = w->width;
  out[3] = w->height;
  return 1;
}

EMSCRIPTEN_KEEPALIVE int xw_slider_setup(int k, const char *name, double lo, double hi, double val, int *out)
{
  if (k < 0 || k >= xw_slider_count() || hi <= lo || val < lo || val > hi || strlen(name) >= 20) return 0;
  PAR_SLIDER *p = &my_par_slide[k];
  char nm[20];
  strcpy(nm, name);
  int idx = find_user_name(PARAMBOX, nm);
  if (idx >= 0) p->type = PARAMBOX;
  else if ((idx = find_user_name(ICBOX, nm)) >= 0) p->type = ICBOX;
  else return 0;
  p->index = idx;
  p->val = val;
  p->lo = lo;
  p->hi = hi;
  strcpy(p->parname, nm);
  set_val(p->parname, val);
  if (p->type == ICBOX) last_ic[p->index] = val;
  redraw_params();
  redraw_ics();
  p->use = 1;
  set_slide_pos(p);
  redraw_slide(p);
  return xw_slider_where(k, out);
}

/* where slider k's slide is (root coordinates), and its length (p->l) */
EMSCRIPTEN_KEEPALIVE int xw_slider_where(int k, int *out)
{
  if (k < 0 || k >= MAX_PAR_SLIDERS) return 0;
  PAR_SLIDER *p = &my_par_slide[k];
  xw_drawable *w = xw_lookup(p->slide);
  if (!w || !xw_viewable(w)) return 0;
  xw_root_origin(w, &out[0], &out[1]);
  out[2] = p->l;
  out[3] = w->height;
  return 1;
}

/* what slider k shows: in use, value, low, high; name in `name` */
EMSCRIPTEN_KEEPALIVE int xw_slider_info(int k, double *out, char *name, int nlen)
{
  if (k < 0 || k >= MAX_PAR_SLIDERS) return 0;
  PAR_SLIDER *p = &my_par_slide[k];
  out[0] = p->use;
  out[1] = p->val;
  out[2] = p->lo;
  out[3] = p->hi;
  snprintf(name, nlen, "%s", p->use ? p->parname : "");
  return 1;
}

/* the data XPP holds (as in its Data Viewer) as CSV; returns rows written */
EMSCRIPTEN_KEEPALIVE int xw_write_csv(const char *path)
{
  FILE *f = fopen(path, "w");
  if (!f) return -1;
  fputs("t", f);
  for (int i = 0; i < NEQ; i++) fprintf(f, ",%s", uvar_names[i]);
  fputc('\n', f);
  for (int j = 0; j < storind; j++) {
    fprintf(f, "%.10g", storage[0][j]);
    for (int i = 1; i <= NEQ; i++) fprintf(f, ",%.10g", storage[i][j]);
    fputc('\n', f);
  }
  fclose(f);
  return storind;
}

/* set a parameter, or a variable's initial value (ic), as the Parameters
   and Initial Data windows do; returns 0 for an unknown name */
EMSCRIPTEN_KEEPALIVE int xw_set_value(const char *name, double v, int ic)
{
  char nm[20];
  if (strlen(name) >= sizeof nm) return 0;
  strcpy(nm, name);
  int idx = find_user_name(ic ? ICBOX : PARAMBOX, nm);
  if (idx < 0) return 0;
  if (ic) last_ic[idx] = v;
  else set_val(nm, v);
  redraw_params();
  redraw_ics();
  return 1;
}

/* ---- everything for the page's "Save session" ----------------------------
 * XPP's own exports, written without its file dialogs into `dir`: each graph
 * window as SVG and PostScript (as Graphic stuff -> SVG / Postscript would),
 * the AUTO diagram as SVG and PostScript (as AUTO's File -> SVG / Postscript),
 * the state as a .set file (File -> Write set) and the data as CSV. Called
 * from the page's input queue (XPP waiting for events), and from bye_bye()
 * just before XPP quits, while the windows and the AUTO diagram still exist.
 * Returns the number of files written. */
#include "struct.h"
#include "graphics.h"
#include "many_pops.h"
#include "my_svg.h"
#include "my_ps.h"
#include "autevd.h"
#include "lunch-new.h"
#include "adj2.h"
#include "arrayplot.h"
#include "integrate.h"
#include "load_eqn.h"
#include <time.h>
#include <sys/stat.h>
#include <stdlib.h>
#include <libgen.h>
#include <ctype.h>

extern GRAPH graph[MAXPOP], *MyGraph;
extern int current_pop, PS_Color, METHOD, MaxPoints;
extern DIAGRAM *bifd;
void draw_svg_axes(void);
void draw_ps_axes(void);
void set_normal_scale(void);
void add_ps_point(double *par, double per, double *uhigh, double *ulow, double *ubar,
                  double a, int type, int flg, int lab, int npar, int icp1, int icp2,
                  int flag2, double *evr, double *evi);

static void auto_points(void)
{
  for (DIAGRAM *d = bifd; d; d = d->next) {
    int type = get_bif_type(d->ibr, d->ntot, d->lab);
    add_ps_point(d->par, d->per, d->uhi, d->ulo, d->ubar, d->norm, type, d->ntot != 1,
                 d->lab, d->nfpar, d->icp1, d->icp2, d->flag2, d->evr, d->evi);
  }
}

extern int NAutoPar;
extern char this_auto_file[];
int save_diagram(FILE *fp, int n);

/* AUTO File > Write pts (write_pts in diagram.c), without its dialog:
   the points of the diagram as plotted, "x y1 y2 type branch flag" */
static int write_diagram_dat(const char *path)
{
  FILE *fp = fopen(path, "w");
  if (!fp) return 0;
  for (DIAGRAM *d = bifd; d; d = d->next) {
    double x, y1, y2, par1 = d->par[d->icp1], par2 = 0;
    if (d->icp2 < NAutoPar) par2 = d->par[d->icp2];
    if (check_plot_type(d->flag2, d->icp1, d->icp2) == 1) {
      auto_xy_plot(&x, &y1, &y2, par1, par2, d->per, d->uhi, d->ulo, d->ubar, d->norm);
      fprintf(fp, "%g %g %g %d %d %d\n", x, y1, y2,
              get_bif_type(d->ibr, d->ntot, d->lab), abs(d->ibr), d->flag2);
    }
  }
  fclose(fp);
  return 1;
}

/* AUTO File > All info (write_info_out in diagram.c), without its dialog */
static int write_allinfo(const char *path)
{
  FILE *fp = fopen(path, "w");
  if (!fp) return 0;
  for (DIAGRAM *d = bifd; d; d = d->next) {
    double par1 = d->par[d->icp1], par2 = par1;
    if (d->icp2 < NAutoPar) par2 = d->par[d->icp2];
    fprintf(fp, "%d %d %d %g %g %g ", get_bif_type(d->ibr, d->ntot, d->lab), d->ibr,
            d->flag2, par1, par2, d->per);
    for (int i = 0; i < NODE; i++) fprintf(fp, "%g ", d->uhi[i]);
    for (int i = 0; i < NODE; i++) fprintf(fp, "%g ", d->ulo[i]);
    for (int i = 0; i < NODE; i++) fprintf(fp, "%g %g ", d->evr[i], d->evi[i]);
    fprintf(fp, "\n");
  }
  fclose(fp);
  return 1;
}

/* AUTO File > Save diagram (save_auto in auto_nox.c), without its dialog:
   loads back with File > Load diagram */
static int write_auto_file(const char *path)
{
  FILE *fp = fopen(path, "w");
  if (!fp) return 0;
  save_auto_numerics(fp);
  save_auto_graph(fp);
  if (save_diagram(fp, NODE) == 1) save_q_file(fp);
  fclose(fp);
  return 1;
}

static int write_set(const char *path)
{
  FILE *fp = fopen(path, "w");
  if (!fp) return 0;
  time_t t = time(0);
  fprintf(fp, "## Set file for %s on %s", this_file, ctime(&t));
  io_int(&NEQ, fp, 0, "Number of equations and auxiliaries");
  io_int(&NUPAR, fp, 0, "Number of parameters");
  io_numerics(0, fp);
  if (METHOD == 6) io_int(&MaxPoints, fp, 0, "Max points for volterra"); /* VOLTERRA */
  io_exprs(0, fp);
  io_graph(0, fp);
  dump_transpose_info(fp, 0);
  dump_h_stuff(fp, 0);
  dump_aplot(fp, 0);
  dump_torus(fp, 0);
  dump_range(fp, 0);
  dump_eqn(fp);
  fclose(fp);
  return 1;
}

#include "nullcline.h"
#include "surface.h"
#include <unistd.h>
extern int NULL_HERE, num_x_n, num_y_n, n_nstore, DF_FLAG, DFSuppress, PltFmtFlag;
extern float *X_n, *Y_n;
extern NCLINES *ncperm;
extern CURVE frz[MAXFRZ];

static int empty_file(const char *path)
{
  struct stat st;
  if (stat(path, &st) == 0 && st.st_size > 0) return 0;
  unlink(path);
  return 1;
}

/* the data of graph window i, as XPP writes it (the window must be the
   current one): Graphic stuff > Export data, the direction field arrows
   and the frozen curves */
static int write_graph_data(const char *dir, int i)
{
  char fn[1024];
  int n = 0;
  FILE *fp;
  /* Export data: x and each plotted y (x y z for a 3D view) */
  snprintf(fn, sizeof fn, "%s/graph-%d-curve.dat", dir, i + 1);
  if ((fp = fopen(fn, "w"))) {
    export_data(fp);
    fclose(fp);
    if (!empty_file(fn)) n++;
  }
  /* direction field arrows "x y x_end y_end": XPP writes them to
     dirfields.dat in the current folder, so do that inside dir */
  if ((DF_FLAG == 1 || DF_FLAG == 4) && PltFmtFlag == 0) {
    char cwd[1024];
    if (getcwd(cwd, sizeof cwd) && chdir(dir) == 0) {
      DFSuppress = 1;
      redraw_dfield();
      DFSuppress = 0; /* redraw_dfield leaves it set when the field does not apply */
      snprintf(fn, sizeof fn, "graph-%d-dirfield.dat", i + 1);
      if (rename("dirfields.dat", fn) == 0 && !empty_file(fn)) n++;
      if (chdir(cwd) != 0) chdir("/");
    }
  }
  /* frozen curves of this window: x y (x y z for 3D) */
  for (int k = 0; k < MAXFRZ; k++) {
    CURVE *c = &frz[k];
    if (c->use != 1 || c->w != graph[i].w || c->len <= 0) continue;
    char name[16];
    int m = 0;
    for (const char *s = c->name; *s && m < 10; s++)
      name[m++] = (isalnum((unsigned char)*s) || *s == '-') ? *s : '_';
    name[m] = 0;
    snprintf(fn, sizeof fn, "%s/graph-%d-frozen-%02d%s%s.dat", dir, i + 1, k + 1, m ? "-" : "", name);
    if (!(fp = fopen(fn, "w"))) continue;
    for (int j = 0; j < c->len; j++) {
      if (c->type > 0 && c->zv) fprintf(fp, "%g %g %g\n", c->xv[j], c->yv[j], c->zv[j]);
      else fprintf(fp, "%g %g\n", c->xv[j], c->yv[j]);
    }
    fclose(fp);
    n++;
  }
  return n;
}

/* Nullcline > Save (save_the_nullclines), without its dialogs: the current
   nullclines, and each frozen set as nullclines-frozen-K.dat */
static int write_nullclines(const char *dir)
{
  char fn[1024];
  int n = 0;
  FILE *fp;
  if (!NULL_HERE) return 0;
  snprintf(fn, sizeof fn, "%s/nullclines.dat", dir);
  if ((fp = fopen(fn, "w"))) {
    dump_clines(fp, X_n, num_x_n, Y_n, num_y_n);
    fclose(fp);
    if (!empty_file(fn)) n++;
  }
  if (n_nstore == 0) return n;
  int k = 1;
  for (NCLINES *z = ncperm; z && (z->nmx || z->nmy); z = z->n, k++) {
    snprintf(fn, sizeof fn, "%s/nullclines-frozen-%d.dat", dir, k);
    if (!(fp = fopen(fn, "w"))) break;
    dump_clines(fp, z->xn, z->nmx, z->yn, z->nmy);
    fclose(fp);
    n++;
  }
  return n;
}

EMSCRIPTEN_KEEPALIVE int xw_export_session(const char *dir)
{
  char fn[1024];
  int n = 0;
  xw_no_yield = 1; /* the page reads the files as soon as this returns */
  mkdir(dir, 0777);
  /* graph windows: make each the current one in turn, as XPP's expose
     handler does, then put everything back */
  int cp = current_pop;
  Window keep = draw_win;
  for (int i = 0; i < MAXPOP; i++) {
    if (!graph[i].Use) continue;
    current_pop = i;
    MyGraph = &graph[i];
    draw_win = graph[i].w;
    get_draw_area();
    snprintf(fn, sizeof fn, "%s/graph-%d.svg", dir, i + 1);
    if (svg_init(fn, PS_Color)) { svg_restore(); n++; }
    get_draw_area();
    snprintf(fn, sizeof fn, "%s/graph-%d.ps", dir, i + 1);
    if (ps_init(fn, PS_Color)) { ps_restore(); n++; }
    get_draw_area();
    n += write_graph_data(dir, i);
  }
  /* the nullclines (Nullcline > Save), current set and frozen ones */
  n += write_nullclines(dir);
  draw_win = keep;
  MyGraph = &graph[cp];
  current_pop = cp;
  get_draw_area();
  /* the surface view of the array plot (XPPAUT 8.2), if it is open */
  n += surface_export(dir);
  /* the AUTO diagram, if AUTO has computed anything */
  if (bifd && bifd->next) {
    snprintf(fn, sizeof fn, "%s/auto-diagram.svg", dir);
    if (svg_init(fn, PS_Color)) { draw_svg_axes(); auto_points(); svg_end(); n++; }
    snprintf(fn, sizeof fn, "%s/auto-diagram.ps", dir);
    if (ps_init(fn, PS_Color)) { draw_ps_axes(); auto_points(); ps_end(); n++; }
    set_normal_scale();
    /* the files AUTO's File menu writes, under the names it suggests */
    snprintf(fn, sizeof fn, "%s/diagram.dat", dir);
    n += write_diagram_dat(fn);
    snprintf(fn, sizeof fn, "%s/allinfo.dat", dir);
    n += write_allinfo(fn);
    snprintf(fn, sizeof fn, "%s/%s.auto", dir, basename(this_auto_file));
    n += write_auto_file(fn);
  }
  snprintf(fn, sizeof fn, "%s/state.set", dir);
  n += write_set(fn);
  snprintf(fn, sizeof fn, "%s/data.csv", dir);
  if (xw_write_csv(fn) >= 0) n++;
  xw_no_yield = 0;
  return n;
}

/* bye_bye() calls this first (xppaut/main.c): the page's Save session after
   quitting still gets the figures, the AUTO diagram and the state */
void xw_before_quit(void)
{
  extern int Xup;
  if (!Xup) return;
  xw_export_session("/xw-session-quit");
}

/* The page's Scripts menu: the next File -> Do script runs `name` (a file in
   XPP's folder) instead of opening the file selector (patched xpp_script.c) */
EMSCRIPTEN_KEEPALIVE void xw_pick_script(const char *name)
{
  extern char xppweb_script_pick[];
  snprintf(xppweb_script_pick, 300, "%s", name);
}

/* A PNG from RGBA pixels, drawn at twice the size (sharp on phones), written
   to XPP's folder; the page then downloads it like any file XPP writes */
EM_JS(int, js_write_png, (const uint8_t *rgba, int w, int h, const char *name), {
  try {
    if (typeof document === 'undefined') return -1;
    const src = document.createElement('canvas');
    src.width = w;
    src.height = h;
    src.getContext('2d').putImageData(new ImageData(new Uint8ClampedArray(HEAPU8.buffer, rgba, w * h * 4).slice(), w, h), 0, 0);
    const c = document.createElement('canvas');
    c.width = 2 * w;
    c.height = 2 * h;
    const g = c.getContext('2d');
    g.imageSmoothingEnabled = false;
    g.drawImage(src, 0, 0, 2 * w, 2 * h);
    const url = c.toDataURL('image/png');
    const bin = atob(url.slice(url.indexOf(',') + 1));
    const a = new Uint8Array(bin.length);
    for (let i = 0; i < bin.length; i++) a[i] = bin.charCodeAt(i);
    let p = UTF8ToString(name);
    if (p.charAt(0) !== String.fromCharCode(47)) {
      let d = FS.cwd();
      if (d.charAt(d.length - 1) !== String.fromCharCode(47)) d += String.fromCharCode(47);
      p = d + p;
    }
    FS.writeFile(p, a);
    if (Module.xppFileWritten) Module.xppFileWritten(p);
    return 1;
  } catch (e) {
    return -1;
  }
});

/* "shot fig.png" / "shot auto fig.png" in a script (patched xpp_script.c):
   the graph, or AUTO's diagram, as on screen. 1 saved, 0 no AUTO diagram,
   -1 could not write */
int xppweb_shot_png(int auto_diagram, const char *file)
{
  Window win = draw_win;
  if (auto_diagram) {
    if (!Auto.exist) return 0;
    win = AutoW.canvas;
  }
  XFlush(xw_display);
  int w = 0, h = 0;
  uint8_t *rgba = xw_render(win, &w, &h);
  if (!rgba || w <= 0 || h <= 0) return -1;
  return js_write_png(rgba, w, h, file);
}

/* ---- what XPP is doing, for the Shortcuts page (src/shortcuts) ------------------------
   run_the_commands (menudrive.c) and pop_up_list (pop_list.c) call the two functions
   below; xw_context gives the page the command that ran last, the menus that are
   open, the left menu (XPP, NUMERICS or FILE) and the line XPP asks on. */
typedef struct { int com; char seq[5]; } xw_kbs;
extern xw_kbs kbs[400];            /* kbs.h: command number -> its keys ("ucc") */
extern int help_menu;              /* MAIN_HELP 0, FILE_HELP 1, NUM_HELP 2 */
extern Window command_pop;         /* the line at the top: "Command:" or a question */
static int xw_last_com = -1, xw_com_count = 0, xw_asking = 0;

/* new_string (ggets.c): XPP waits for an answer on its command line */
void xw_ask(int on)
{
  xw_asking = on;
}
static const char *xw_pops[8];
static int xw_pop_depth = 0;

static char xw_last_seq[8] = "";

void xw_command_run(int com)
{
  xw_last_com = com;
  xw_last_seq[0] = 0;
  xw_com_count++;
}

/* a command known by its keys ("fa": the File menu, main.c) */
void xw_command_keys(const char *seq)
{
  snprintf(xw_last_seq, sizeof xw_last_seq, "%s", seq);
  xw_last_com = -1;
  xw_com_count++;
}

void xw_popup_open(const char *title)
{
  if (xw_pop_depth < 8) xw_pops[xw_pop_depth] = title;
  xw_pop_depth++;
}

void xw_popup_close(void)
{
  if (xw_pop_depth > 0) xw_pop_depth--;
}

/* Lines "key=value": count (commands run so far), com (keys of the last one, or
   #number), menu (0 1 2), pops (open menus, outermost first, separated by |),
   ask (the text of XPP's command line). Returns the length. */
EMSCRIPTEN_KEEPALIVE int xw_context(char *out, int max)
{
  char seq[16] = "", pops[256] = "", ask[256] = "";
  int i, n;
  if (xw_last_seq[0]) snprintf(seq, sizeof seq, "%s", xw_last_seq);
  else if (xw_last_com >= 0) {
    snprintf(seq, sizeof seq, "#%d", xw_last_com);
    for (i = 0; i < 400; i++)
      if (kbs[i].com == xw_last_com && kbs[i].seq[0]) { snprintf(seq, sizeof seq, "%s", kbs[i].seq); break; }
    if (xw_last_com == 14) snprintf(seq, sizeof seq, "ip"); /* M_IP, Initialconds -> Periodic: not in kbs.h */
  }
  for (i = 0; i < xw_pop_depth && i < 8; i++) {
    size_t l = strlen(pops);
    snprintf(pops + l, sizeof pops - l, "%s%s", i ? "|" : "", xw_pops[i] ? xw_pops[i] : "");
  }
  if (command_pop && xw_asking) {
    xw_window_text(command_pop, ask, sizeof ask);
    for (i = 0; ask[i]; i++) if (ask[i] == '\n') ask[i] = ' ';
  }
  n = snprintf(out, max, "count=%d\ncom=%s\nmenu=%d\npops=%s\nask=%s\n", xw_com_count, seq, help_menu, pops, ask);
  return n < max ? n : max - 1;
}
