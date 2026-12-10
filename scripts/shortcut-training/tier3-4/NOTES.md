# Tier 3 (2-D linear) and Tier 4 (2-D nonlinear): results

Run: `xvfb-run -a ../../../build/native/xppaut P-x.y.ode -script P-x.y.xps -nopause`

- P-3.1 ok: Sing pts 0 +- i (tau=0, Delta=1, centre); from (1,0) after t=0.2 y=-0.199 (clockwise); from (1,2) at t=pi/2 (2.0008, -0.998) = (B, -A); after 2 pi back at (2,0). Key: same.
- P-3.2 ok: -0.5 +- 0.866i, stable spiral; (2,0) -> (0.0013, -0.0005) at t=15. Key: same.
- P-3.3 ok: (a) 2, -3 saddle (b) -3, -1 stable node (c) 1, 3 unstable node (d) -1, -1 degenerate (e) 2, 2 star (f) Sing pts fails (det A=0, "Could not converge to root", caught by try); a start on y=-x stays, an offset 0.01 along (1,1) grows by e^2 (eigenvalues 0, 2) (g) (1,1) stays put (h) 1 +- 2i, y grows from (0.05,0): counter-clockwise. Key: same. Eigenvectors of (a) via sHoot: XPP gives (4,1) for lambda=2 and (1,-1) for lambda=-3; the true ones are (1,1) and (1,-4) (see report: XPP's eigenvectors are the transpose's).
- P-3.4 ok: a=-0.2, 0, 0.2: eigenvalues a +- i; t=20 from (1,0): r=0.018, 1.0, 54.6 = e^(20a). Key: spiral for a != 0, centre at a=0.
- P-3.5 ok: zeta=-0.2: 0.2 +- 0.98i (unstable spiral); 0.5: -0.5 +- 0.87i (stable spiral); 1: -1, -1 (degenerate node); 2: -0.268, -3.732 (stable node). Key: same.
- P-3.6 ok: x(pi/2)=(0.0008, 1.0000), x(1)=(0.540302, 0.841471) = (cos 1, sin 1): counter-clockwise. Key: same.
- P-3.7 ok: -0.5 +- 2i; starts x0 in [-100,100] and (-80,90) all end at the origin (1e-7 at t=40); Monte Carlo over [-100,100]^2 finds only the origin. Key: basin is all of R^2.
- P-3.8 ok: centre A=[1 2; -1 -1]; x(1) from (3,0) = 3 x(1) from (1,0) (4.1453 = 3 x 1.3818, -2.5244 = 3 x -0.8415); Range over x(0) gives nested ellipses. Key: closed orbits come in a continuum.
- P-4.1 ok: Monte Carlo: (0,0) eigenvalues 4, -9 (saddle), (0.5,1) +- 6i (linear centre); closed orbits around it; E=18x-9ln x+4y-4ln y = 20.087178 at start and end. Key: same.
- P-4.2 ok (a, b): Sing pts at origin 0 +- i in both (linear centre, borderline). Key: same.
- P-4.3 ok: eigenvalues +- i for a=-1, 0, 1; r(0.8) from r=0.5: 0.42258, 0.50000, 0.64550 = 1/sqrt(4-1.6a) exactly (r'=ar^3). Key: stable spiral / centre / unstable spiral.
- P-4.4 skipped: a table of statements (P-4.3 already shows the borderline centre case numerically).
- P-4.5 ok: (0,0) 3, 2; (0,2) -1, -2; (3,0) -3, -1; (1,1) 0.414, -2.414 (Delta=-1, saddle); stable manifold drawn; (1.1,1) -> (3,0), (1,1.1) -> (0,2). Key: same. With the default Jacobian epsilon (0.001) the eigenvalues were -3.003, -2.002, 0.4132; with 1e-7 (nUmerics -> sIng pt control) exact.
- P-4.6 ok: alpha=2, beta=gamma=delta=1: (0,0) 2, -1 saddle; (1,2) +- 1.414i centre; E=x-ln x+y-2ln y: 1.99447406 at start and after t=10. Key: same.
- P-4.7 ok: Monte Carlo (+-1,0) +- i sqrt 2 (centres), (0,0) +-1 saddle; the unstable manifold (sHoot) is back at (1.7e-5, -1.6e-5) after t=20: homoclinic. E conserved (P-4.14). Key: same.
- P-4.8 ok: (0,0) +- i centre, (+-pi,0) +-1 saddles; from (0,2) (E=1) the orbit ends at (3.1414, 0.0002): heteroclinic to (pi,0). P-4.8b: the same on the cylinder (@ fold=th), separatrix back to the same saddle. Key: same.
- P-4.9 ok: (0,0) -1, -1 (degenerate stable node, approach tangent to (1,0): y/x -> 0.06), (1,1) 0.414, -2.414 saddle; (1.5,0) -> origin. Key: same.
- P-4.10 ok: from (1,0) after t=2: (-0.41615, 0.90930) = (cos 2, sin 2), still on r=1; origin stays fixed (eigenvalues 1 +- i). Key: same.
- P-4.11 partly: (c) only: Monte Carlo finds (1,1) (0.414, -2.414, index -1) as the only point off the axes; a 4x4 grid of starts all end at (3,0) or (0,2). (a), (b) are proofs.
- P-4.12 ok: origin +- i; forward t=1 from (0.5,0): (0.280757, -0.507155), backward: (0.280757, +0.507155): the mirror image (reversible); saddles (-1,+-1) 0.732, -2.732. Key: genuine centre.
- P-4.13 ok: -0.5 +- 1.936i; only one equilibrium in [-20,20]^2; V=x^2+4y^2 from 25 to 1e-8, decreasing at every step of the run (checked in the written data); all starts go to 0. Key: globally asymptotically stable.
- P-4.14 partly: double well vs its linearisation at the saddle (both +-1): from (0.3,0) at t=5 the nonlinear orbit is at (0.448, -0.307) on E=-0.042975 (bounded, round the centre at x=1), the linear one at (22.26, 22.26) = 0.3 cosh 5. Missing in the linear portrait: the centres at (+-1,0), the homoclinic figure eight, all bounded orbits; the cubic term is under 10% of the linear one only for |x| < 0.32. The "radius of validity" is stated, not computed by XPP.
