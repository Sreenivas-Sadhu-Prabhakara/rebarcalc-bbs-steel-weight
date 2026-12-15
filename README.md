# RebarCalc — bar bending schedule & steel weight

Cutting lengths, bend deductions and steel weight per diameter for RCC bar bending
schedules. A single page that runs in a browser, offline, with no account and no server.

**Live tool:** https://sreenivas-sadhu-prabhakara.github.io/rebarcalc-bbs-steel-weight/

Part of **[Open MSME](https://sreenivas-sadhu-prabhakara.github.io/openmsme/)** — open-source
software for micro and small businesses in India and the Philippines.

---

## What it does

You type in the bar shapes and dimensions from your drawing. It gives you:

- the **cutting length** of each bar: `straight segments + hook allowances − bend deductions`,
- the **unit weight** of each diameter, **derived** from the bar's area and the density of steel,
- the **total steel weight per diameter** — the number you put on a steel order,
- a **printable bar bending schedule** that fits A4.

Six bar shapes: straight, straight with a hook at each end, L-bend, U-bar / open stirrup,
cranked (bent-up) bar, and a closed rectangular stirrup computed from the member size and
the clear cover.

Everything stays in **millimetres**, with the unit printed on every column. Weights are held
as whole **grams** inside the tool, so a schedule's totals are exact integer addition rather
than accumulated floating-point error.

## Who it's for

RCC contractors, bar-benders and site engineers who today work the cutting lengths and the
steel order out by hand, and lose 5–10 % of an expensive TMT order to over-ordering.

## The named rules, and what this tool does with each

| Named rule | What this tool does | Status |
|---|---|---|
| **IS 1786** — high strength deformed steel bars and wires for concrete reinforcement | Named as the standard that governs the bar itself. The tool **derives** unit weight from geometry and density rather than reading a tabulated mass. | No value from the standard is quoted. |
| **IS 2502** — code of practice for bending and fixing of bars for concrete reinforcement | Supplies the **bend deductions** and **hook lengths** the tool needs. The tool holds a table for them and **ships it empty**; you enter the values from your own copy and record where each came from. | **Not supplied.** Operator-entered, operator-verified. |
| Minimum mandrel diameter / bend radius, lap length, development length, cover | **Not implemented.** The tool never checks or suggests any of them. | Out of scope. |

No clause number, table number or tabulated value from either standard appears anywhere in
this repository. Both standards are named because they govern this work — get the numbers
from the standard itself.

### Unit weight is derived, so you can check it

```
cross-section area   = (π/4) × d²                     mm²
volume of one metre  = area × 1000 mm                 mm³
mass of one metre    = volume × 7850 kg/m³ ÷ 10⁹      kg     (1 mm³ = 10⁻⁹ m³)
                     = (π/4) × d² × 7850 ÷ 10⁶        kg/m
                     = d² ÷ 162.196                   kg/m
```

The trade rounds that divisor to 162 and writes it **d²/162**. The two differ by about
**0.12 %**, with `d²/162` the heavier — roughly 12 kg on a 10-tonne order. Both are selectable
and the schedule names which one it used. `ρ = 7850 kg/m³` is the conventional density of
steel for reinforcement weight.

### Bend deductions are not derived, so the tool refuses to guess

A bend deduction is a code value. There is no way to check a guess at one, and a wrong
deduction means wrongly fabricated rebar for a structural element. So every deduction and
hook length lives in **one file**, [`assets/isdata.js`](assets/isdata.js), and ships with **no
values at all**.

- A bar that turns through a bend you have not entered gets **no cutting length**. The tool
  names the angle and the diameter and says so. It never reads a missing deduction as zero,
  and it never drops the bar from the schedule quietly.
- A **"Load common trade multiples"** button fills in the multiples widely used on Indian
  sites. They are **not attributed to IS 2502** or to any published table, they are stamped
  UNVERIFIED, and the output stays stamped **DRAFT** until you tick each value off against
  the standard yourself.
- There is deliberately **no** trade multiple for the 180° bend, because none can be
  attributed. Bars with 180° hooks keep refusing until you enter it.
- The values you enter, and the note of where each came from, **print with the schedule**, so
  the person at the bending yard can see what the numbers rest on.

### The closed stirrup convention

Schedules differ on how a stirrup is measured. This tool measures it **on the stirrup's own
centre line**:

```
a = width − 2 × cover − d
b = depth − 2 × cover − d
cutting length = 2 (a + b) + 2 hooks − 3 × (90° deduction) − 2 × (135° deduction)
```

Some schedules measure outside-to-outside, and some charge four 90° corners instead of three
plus two hook bends. **This is the tool's own stated convention, not a published one.** Check
which convention your drawing uses before relying on the figure.

### Rounding

Cutting lengths round to the nearest whole **millimetre**; weights to the nearest whole
**gram**; ties round **half away from zero**. Column totals are the sum of the already rounded
rows, so a printed schedule adds up exactly down the page. The rule is tested at the tie,
because these quantities become a steel order and then money.

## Install and run

It is one static page — no build step, no dependencies, no network.

```sh
git clone https://github.com/Sreenivas-Sadhu-Prabhakara/rebarcalc-bbs-steel-weight.git
cd rebarcalc-bbs-steel-weight
open index.html          # or: python3 -m http.server 8000  and visit localhost:8000
```

Run the tests (Node 18+, no packages to install):

```sh
node --test
```

The tests cover the unit-weight derivation against first principles, the cutting length of
every shape, the refusals (missing table value, unbendable leg, deductions larger than the
bar, bad counts), per-diameter aggregation, and the rounding rule at its boundary.

## Scope and accuracy — what this tool does **not** do

- **It does not design anything.** Bar size, spacing, cover, lap length, development length,
  curtailment and anchorage are the structural engineer's. This tool takes them as given.
  **Your drawing and bar bending schedule govern, not this tool.**
- **It does not supply IS 2502 values.** No bend deduction, hook length, mandrel diameter or
  minimum bend radius is shipped with it.
- **It does not vary the deduction by bar size.** In practice the deduction follows the
  mandrel, and the mandrel is larger for larger bars. This tool applies one multiple of `d`
  per bend angle across every diameter. If your standard gives different multiples by bar
  size, run the schedule once per group of sizes.
- **It does not price steel**, add rolling-margin tolerance, add a wastage or lap allowance,
  or optimise cutting from stock lengths. The weight is the net weight of the bars as
  scheduled.
- **It does not check your drawing**, and it cannot tell you a bar is missing from the
  schedule you typed.
- **It is not tamper-evident and keeps no audit trail.** It is a calculator, not a register.

## Your data

Nothing leaves the browser: no server, no account, no analytics, no network call of any kind.
Your bend table and schedule are saved in **local storage of this browser on this machine
only** — they are not synced to your phone, to another laptop, or to anyone else. Clearing
site data deletes them. Anyone who can use this browser profile on this machine can read them.

## Layout

```
index.html           the tool
assets/isdata.js     THE ONE DATA FILE — bend deductions and hook lengths (ships empty)
assets/rebar.js      pure arithmetic: cutting length, unit weight, schedule totals
assets/app.js        DOM wiring only
assets/tool.css      layout, including the A4 print rules
test/rebar.test.cjs  node --test
```

## Licence

MIT — see [LICENSE](LICENSE).
