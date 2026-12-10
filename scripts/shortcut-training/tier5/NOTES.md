# Tier 5 — limit cycles and closed-orbit theory

Run: `xvfb-run -a build/native/xppaut P-5.n.ode -script P-5.n.xps` (desktop build).
Results checked from the terminal (Sing pts eigenvalues, `auto list`) and the
data files written with the Data browser / AUTO File menu (deleted afterwards).

| id | status | XPP result vs Key |
|---|---|---|
| P-5.1 | ok | k=1: all starts (r=0.25..1.75) end on r=1 (stable). k=2: backward from r=1.5 ends on r=1 (unstable). k=3: r<1 decays to 0, r>1 comes to r=1.03 (attracting from outside). k=4: backward from 1.5 ends at r=1.03 (repelling outside; inside attracts). k=5: every circle keeps its r (centre, no limit cycle). Matches. |
| P-5.2 | ok | Origin eigenvalues 1 +- i (unstable spiral); all starts end on r=1; Poincare period 6.283 (2 pi). Matches. |
| P-5.3 | ok | From r=0.5 r rises to 0.983 by t=60 (slow, ~1/t); backward from r=1.5 ends at 1.015; from r=1.1, r grows (1.34 at t=6, blows up at t=7.6). Half-stable as in Key. |
| P-5.4 | ok | Fixed points (1,1) eigenvalues -0.5 +- 1.32i (stable spiral), (2,0) and (0,0) saddles; a 5x5 grid of starts in x,y>0 all end at (1,1); aux div(g f)=-1/y<0 throughout. No closed orbits, as in Key. |
| P-5.5 | ok | (0,0) eigenvalues -0.5 +- 0.866i (stable spiral), (1,0) saddle (0.618, -1.618); starts in the basin all end at (0,0). Matches Key (stable spiral + saddle, no cycles). |
| P-5.6 | ok | Lotka-Volterra (alpha=1, beta=1.5, gamma=0.5, delta=0.75): fixed point (2,2) eigenvalues +- 1.2247i; H constant on every orbit (start = end to 6 digits), closed orbits of period ~5.15: a centre, so Dulac (div(g f)=0) is inconclusive. Matches. |
| P-5.7 | ok | Fixed points (0,0), (0,pi): saddles, eigenvalues +-1; V=x sin y never decreases along any of 5 runs (0 decreasing steps). No closed orbits. Matches. |
| P-5.8 | ok | mu=0.5: returns of the 2 pi stroboscopic map from r=0.3..2 all converge to r=1.1956; on the cycle r ranges 0.765..1.211, inside the annulus (0.707, 1.225). Matches. |
| P-5.9 | ok | Fixed point (0.53, 1.51) eigenvalues 0.125 +- 0.579i (unstable); cycle period 10.8. AUTO in b (a=0.07): Hopf at b=0.31357 and 0.87276 (Key formula: 0.3136, 0.8727); periodic branch joins them. Hopf curve in (a,b): agrees with b^2=(1-2a+-sqrt(1-8a))/2 to 8e-5, top at a=0.1249 (1/8). |
| P-5.10 | ok | mu=0.1: origin eigenvalues 0.05 +- 0.9987i; max x on the cycle 2.0001; for mu=0.05..0.3: 1.999 ... 2.0009 (amplitude 2); period 6.286-6.288 vs 2 pi(1+mu^2/16)=6.2857. Matches. |
| P-5.11 | ok | Lienard plane, origin an unstable node (9.90, 0.10). Periods: mu=10: 19.08, 30: 50.54, 50: 82.51; T/mu = 1.91, 1.68, 1.65 falls towards 3-2 ln 2 = 1.614 (with the 7.01 mu^(-1/3) correction: 19.4, 50.7, 82.6). Matches. |
| P-5.12 | ok | Origin eigenvalues 0.5 +- 0.866i; starts x=0.1..3 (inside and outside) all reach the same cycle, max x = 2.0086 from each: the unique stable cycle Lienard's theorem gives. Conditions themselves are pen and paper. |
| P-5.13 | ok | Slow flow R'=mu R/2 (1-R^2/4) integrated next to van der Pol (mu=0.05): R follows the true amplitude r within 0.033 (O(mu)) for t in 0..200, both go to 2. Derivation itself is pen and paper. |
| P-5.14 | ok | AUTO: cycle at mu=1 (user point), period 6.28319, multipliers 1.00125 and 3.49986e-6 (Key e^{-4 pi}=3.487e-6). Poincare map from x=2: first return 1.0000013 (Key P(2)=1+1.31e-6), then 1. Matches. |
| P-5.15 | ok | Theorem is pen and paper; numeric check: Duffing with g=0 (planar) - section points collapse to the fixed point (1,0) (eigenvalues -0.125 +- 1.41i); with g=0.3 (forced, 3-D) 268 section points scattered over x in (-1.31, 1.35), not repeating (chaos). |
