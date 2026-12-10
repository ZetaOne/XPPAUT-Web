# Training scripts for the Shortcuts page

Problems of tiers 1-6 of a nonlinear-dynamics problem set (1-D flows and
bifurcations, 2-D linear and nonlinear systems, limit cycles, 2-D
bifurcations), each solved in XPP with a script, the way a person would at
the keyboard. Each `.xps` runs on its own and ends with `quit`:

    xppaut P-2.3.ode -script P-2.3.xps

`NOTES.md` in each folder says, per problem, what XPP gave against the
expected answer.

`node scripts/learn-shortcuts.mjs` reads the order of the commands in these
scripts and writes `src/shortcuts/learned.ts`: for each command, the commands
that came next and in how many scripts. The Shortcuts page suggests those
first (seen in two scripts or more), then its own list. Add scripts here and
run it again to improve the suggestions.
