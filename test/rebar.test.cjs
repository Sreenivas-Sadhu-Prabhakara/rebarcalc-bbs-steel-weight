"use strict";
const test = require("node:test");
const assert = require("node:assert/strict");
const R = require("../assets/rebar.js");
const DATA = require("../assets/isdata.js");

const near = (a, b, tol = 1e-9) => assert.ok(Math.abs(a - b) <= tol, `${a} != ${b} (tol ${tol})`);

const empty = () => R.emptyTable();
const trade = () => R.loadTradeDefaults(R.emptyTable());
const verified = () => {
  const t = trade();
  t.bends.forEach((b) => { if (b.multipleOfD !== null) { b.verified = true; b.source = "operator's copy of IS 2502"; } });
  t.hooks.forEach((h) => { if (h.multipleOfD !== null) { h.verified = true; h.source = "operator's copy of IS 2502"; } });
  return t;
};
const cut = (shapeId, d, dims, table) => R.cuttingLength({ shapeId, d, dims, table: table || trade() });

/* ------------------------------------------------------------- rounding */

test("roundHalfUp rounds decimal ties away from zero", () => {
  assert.equal(R.roundHalfUp(0.5, 0), 1);
  assert.equal(R.roundHalfUp(1.5, 0), 2);
  assert.equal(R.roundHalfUp(2.5, 0), 3);          // not banker's rounding: 2.5 -> 3, not 2
  assert.equal(R.roundHalfUp(-2.5, 0), -3);        // away from zero, not toward +inf
  assert.equal(R.roundHalfUp(0.49999, 0), 0);
  assert.equal(R.roundHalfUp(0.0005, 3), 0.001);
  assert.equal(R.roundHalfUp(1.005, 2), 1.01);     // a binary float a hair under the tie
  assert.equal(R.roundHalfUp(2.675, 2), 2.68);
  assert.equal(R.roundHalfUp(1476.5, 0), 1477);    // the cutting-length tie
  assert.ok(Number.isNaN(R.roundHalfUp("12", 0)));
  assert.ok(Number.isNaN(R.roundHalfUp(Infinity, 0)));
});

test("input parsing is strict and never reads junk as zero", () => {
  assert.equal(R.parseMm("1000"), 1000);
  assert.equal(R.parseMm("1,250"), 1250);
  assert.equal(R.parseMm("12.5"), 12.5);
  assert.ok(Number.isNaN(R.parseMm("")));
  assert.ok(Number.isNaN(R.parseMm(" ")));
  assert.ok(Number.isNaN(R.parseMm("-100")));
  assert.ok(Number.isNaN(R.parseMm("1.005")));     // finer than 0.01 mm
  assert.ok(Number.isNaN(R.parseMm("1e3")));
  assert.ok(Number.isNaN(R.parseMm("abc")));
  assert.equal(R.parseCount("4"), 4);
  assert.ok(Number.isNaN(R.parseCount("0")));
  assert.ok(Number.isNaN(R.parseCount("2.5")));
  assert.equal(R.parseMultiple("2.5"), 2.5);
  assert.equal(R.parseMultiple("0"), 0);           // a genuine zero deduction is allowed
  assert.ok(Number.isNaN(R.parseMultiple("")));
});

/* ---------------------------------------------------------- unit weight
   The one formula this tool is allowed to assert, because it is derivable. */

test("unit weight is the derivation, and d^2/162 is its rounded trade form", () => {
  // (pi/4) * d^2 * 7850 / 10^6, written as d^2 / 162.196...
  near(R.exactDivisor(), 4e6 / (Math.PI * 7850));
  near(R.exactDivisor(), 162.196, 1e-3);
  assert.equal(R.DENSITY, 7850);
  assert.equal(R.TRADE_DIVISOR, 162);

  for (const d of DATA.DIAMETERS) {
    near(R.unitWeightKgPerM(d, "exact"), (Math.PI / 4) * d * d * 7850 / 1e6);
    near(R.unitWeightKgPerM(d, "exact"), (d * d) / R.exactDivisor());
    near(R.unitWeightKgPerM(d, "trade"), (d * d) / 162);
    // the trade constant is the heavier of the two, by about 0.12 %
    const diff = R.unitWeightKgPerM(d, "trade") / R.unitWeightKgPerM(d, "exact") - 1;
    assert.ok(diff > 0 && diff < 0.0015, `d=${d} diff ${diff}`);
  }
  near(R.unitWeightKgPerM(12, "trade"), 0.888888888, 1e-8);
  near(R.unitWeightKgPerM(12, "exact"), 0.8878, 1e-4);
  near(R.unitWeightKgPerM(16, "trade"), 256 / 162, 1e-9);

  assert.ok(Number.isNaN(R.unitWeightKgPerM(0, "trade")));
  assert.ok(Number.isNaN(R.unitWeightKgPerM(-12, "trade")));
  assert.ok(Number.isNaN(R.unitWeightKgPerM("12", "trade")));
});

/* -------------------------------------------------- the empty data file
   Trap: a missing code-table value must be reported, never read as zero. */

test("the shipped table is empty, and a missing deduction is reported not zeroed", () => {
  const t = empty();
  t.bends.forEach((b) => assert.equal(b.multipleOfD, null));
  t.hooks.forEach((h) => assert.equal(h.multipleOfD, null));

  const miss = R.bendDeduction(t, 90, 12);
  assert.equal(miss.ok, false);
  assert.match(miss.reason, /no deduction data for a 90° bend at Ø12 mm/);
  assert.equal(miss.mm, undefined);               // no fallback number of any kind

  const hookMiss = R.hookAllowance(t, "hook135", 8);
  assert.equal(hookMiss.ok, false);
  assert.match(hookMiss.reason, /no hook length loaded/);

  // and the same at the bar level: an L-bend cannot be cut without the 90° value
  const r = cut("l-bend", 12, { A: 1000, B: 500 }, t);
  assert.equal(r.ok, false);
  assert.match(r.reason, /no deduction data for a 90° bend at Ø12 mm/);
  assert.equal(r.mm, undefined);

  // an angle the table has no row for at all is a different, equally loud answer
  const noRow = R.bendDeduction({ bends: [], hooks: [] }, 90, 12);
  assert.equal(noRow.ok, false);
  assert.match(noRow.reason, /has no row for a 90° bend/);
});

test("a bar with no bends still computes on the empty table", () => {
  // Nothing is missing for a straight bar, so refusing it would be a false alarm.
  const r = cut("straight", 12, { L: 4500 }, empty());
  assert.equal(r.ok, true);
  assert.equal(r.mm, 4500);
  assert.equal(r.deductionMm, 0);
  assert.equal(r.hookMm, 0);
});

test("loading the trade multiples does not mark them verified", () => {
  const t = trade();
  const b = R.bendDeduction(t, 90, 12);
  assert.equal(b.ok, true);
  assert.equal(b.verified, false);
  assert.equal(b.source, DATA.UNVERIFIED);
  assert.match(b.source, /NOT sourced to IS 2502/);
});

test("the 180° bend has no trade default, so hooked bars keep refusing", () => {
  // The honesty case: there is no multiple for this one that can be attributed,
  // so even a fully "loaded" table produces no cutting length for it.
  assert.equal(DATA.TRADE_DEFAULTS.bends[180], undefined);
  const r = cut("straight-hook2", 16, { L: 3000 }, trade());
  assert.equal(r.ok, false);
  assert.match(r.reason, /no deduction data for a 180° bend at Ø16 mm/);
});

/* --------------------------------------------------------- cutting length
   cutting length = straight segments + hook allowances - bend deductions */

test("cutting length per bar shape", () => {
  const t = verified();

  // straight: nothing added, nothing deducted
  assert.equal(cut("straight", 20, { L: 6000 }, t).mm, 6000);

  // L-bend, d=12, one 90° bend at 2d = 24 mm: 1000 + 500 - 24
  const l = cut("l-bend", 12, { A: 1000, B: 500 }, t);
  assert.equal(l.ok, true);
  assert.equal(l.straightMm, 1500);
  assert.equal(l.deductionMm, 24);
  assert.equal(l.mm, 1476);

  // U-bar, d=10, two 90° bends at 2d = 20 mm each
  const u = cut("u-bar", 10, { A: 600, B: 300, C: 600 }, t);
  assert.equal(u.straightMm, 1500);
  assert.equal(u.deductionMm, 40);
  assert.equal(u.mm, 1460);

  // crank, d=16, two 45° bends at 1d = 16 mm each
  const c = cut("crank", 16, { A: 2000, B: 700, C: 2000 }, t);
  assert.equal(c.deductionMm, 32);
  assert.equal(c.mm, 4668);

  // rectangular stirrup, 300 x 450 member, 25 cover, d=8:
  //   a = 300 - 50 - 8 = 242, b = 450 - 50 - 8 = 392
  //   2(242+392) = 1268, + 2 hooks at 10d = 160, - 3 x (2d) = 48, - 2 x (3d) = 48
  const s = cut("stirrup-rect", 8, { W: 300, D: 450, cover: 25 }, t);
  assert.equal(s.ok, true);
  assert.equal(s.straightMm, 1268);
  assert.equal(s.hookMm, 160);
  assert.equal(s.deductionMm, 96);
  assert.equal(s.mm, 1332);
  assert.equal(s.segments.length, 4);
  assert.equal(s.bends.length, 5);
  assert.equal(s.hooks.length, 2);
});

test("a fractional cutting length rounds to the nearest whole millimetre", () => {
  const t = verified();
  t.bends.find((b) => b.angle === 90).multipleOfD = 2.5;   // 2.5d
  // d=25 -> 62.5 mm per bend; 1000 + 500 - 62.5 = 1437.5 -> 1438 (half away from zero)
  const r = cut("l-bend", 25, { A: 1000, B: 500 }, t);
  near(r.rawMm, 1437.5);
  assert.equal(r.mm, 1438);
});

test("the tool's stirrup convention is stated, not assumed", () => {
  const s = R.shapeById("stirrup-rect");
  assert.match(s.convention, /centre line/);
  assert.match(s.convention, /drawing governs/);
});

/* ---------------------------------------------------------- refusals
   A bar that cannot be fabricated must be refused with a reason, never
   emitted as a number someone would cut to. */

test("impossible dimensions are refused with a reason", () => {
  const t = verified();

  // cover eats the whole member: a and b come out non-positive
  const tight = cut("stirrup-rect", 8, { W: 300, D: 450, cover: 150 }, t);
  assert.equal(tight.ok, false);
  assert.match(tight.reason, /leaves no stirrup/);
  assert.match(tight.reason, /a = 300 − 2×150 − 8 = -8 mm/);
  assert.equal(tight.mm, undefined);

  // a leg no longer than the bend deduction charged against it
  const stubby = cut("l-bend", 12, { A: 1000, B: 20 }, t);
  assert.equal(stubby.ok, false);
  assert.match(stubby.reason, /Leg B is 20 mm/);
  assert.match(stubby.reason, /24 mm bend deduction/);
  assert.match(stubby.reason, /cannot be bent as entered/);

  // exactly equal to the deduction is still refused (boundary)
  assert.equal(cut("l-bend", 12, { A: 1000, B: 24 }, t).ok, false);
  assert.equal(cut("l-bend", 12, { A: 1000, B: 25 }, t).ok, true);

  // deductions larger than the bar itself
  const over = verified();
  over.bends.find((b) => b.angle === 180).multipleOfD = 6;   // 6d per bend
  over.hooks.find((h) => h.id === "hook180").multipleOfD = 0;
  const neg = cut("straight-hook2", 12, { L: 100 }, over);    // 100 - 2 x 72 = -44
  assert.equal(neg.ok, false);
  assert.match(neg.reason, /deductions exceed the bar/);
  assert.equal(neg.mm, undefined);

  // missing, zero and negative dimensions
  assert.match(cut("l-bend", 12, { A: 1000 }, t).reason, /Leg B must be a positive length in mm/);
  assert.match(cut("l-bend", 12, { A: 1000, B: 0 }, t).reason, /\(0 was entered\)/);
  assert.equal(cut("l-bend", 12, { A: 1000, B: -5 }, t).ok, false);
  assert.equal(cut("l-bend", 0, { A: 1000, B: 500 }, t).ok, false);
  assert.match(cut("no-such-shape", 12, {}, t).reason, /unknown bar shape/);
});

/* ----------------------------------------------------------- schedule */

const SCHEDULE = [
  { mark: "B1", shapeId: "straight", d: 16, dims: { L: 4500 }, nos: 4 },
  { mark: "B2", shapeId: "l-bend", d: 16, dims: { A: 3000, B: 600 }, nos: 6 },
  { mark: "S1", shapeId: "stirrup-rect", d: 8, dims: { W: 300, D: 450, cover: 25 }, nos: 30 }
];

test("steel weight totals per diameter across a schedule", () => {
  const out = R.schedule({ rows: SCHEDULE, table: verified(), basis: "trade" });
  assert.equal(out.failed, 0);
  assert.equal(out.computed, 3);

  // row weights: grams = cutting mm x bars x kg/m, rounded to the gram
  const uw16 = 256 / 162, uw8 = 64 / 162;
  assert.equal(out.rows[0].cuttingMm, 4500);
  assert.equal(out.rows[0].grams, R.roundHalfUp(4500 * 4 * uw16, 0));
  assert.equal(out.rows[1].cuttingMm, 3568);               // 3600 - 2d(32)
  assert.equal(out.rows[2].cuttingMm, 1332);

  // one line per diameter, ascending, each carrying its own unit weight
  assert.deepEqual(out.perDiameter.map((p) => p.d), [8, 16]);
  near(out.perDiameter[0].unitWeightKgPerM, uw8);
  assert.equal(out.perDiameter[0].bars, 30);
  assert.equal(out.perDiameter[1].bars, 10);
  assert.equal(out.perDiameter[1].totalMm, 4500 * 4 + 3568 * 6);

  // the printed column adds up exactly: totals are the sum of the rounded rows
  const rowSum = out.rows.filter((r) => r.ok).reduce((a, r) => a + r.grams, 0);
  const diaSum = out.perDiameter.reduce((a, p) => a + p.grams, 0);
  assert.equal(rowSum, out.totalGrams);
  assert.equal(diaSum, out.totalGrams);
  assert.equal(Number.isInteger(out.totalGrams), true);    // integer grams, no float dust
  assert.equal(out.totalBars, 40);
  assert.equal(R.kg(out.totalGrams), out.totalGrams / 1000);
});

test("weight rounds half up at the gram boundary", () => {
  // d=9 on the trade constant is exactly 0.5 kg/m (81/162), so a 1 mm bar
  // weighs exactly 0.5 g - the tie the rounding rule has to decide.
  near(R.unitWeightKgPerM(9, "trade"), 0.5, 1e-12);
  const one = R.schedule({ rows: [{ mark: "T", shapeId: "straight", d: 9, dims: { L: 1 }, nos: 1 }], table: empty() });
  assert.equal(one.rows[0].grams, 1);                      // 0.5 g -> 1 g
  const three = R.schedule({ rows: [{ mark: "T", shapeId: "straight", d: 9, dims: { L: 3 }, nos: 1 }], table: empty() });
  assert.equal(three.rows[0].grams, 2);                    // 1.5 g -> 2 g
  const two = R.schedule({ rows: [{ mark: "T", shapeId: "straight", d: 9, dims: { L: 2 }, nos: 1 }], table: empty() });
  assert.equal(two.rows[0].grams, 1);                      // 1.0 g exactly
});

test("the unit-weight basis changes the totals and is reported", () => {
  const rows = [{ mark: "B1", shapeId: "straight", d: 16, dims: { L: 12000 }, nos: 10 }];
  const tr = R.schedule({ rows, table: empty(), basis: "trade" });
  const ex = R.schedule({ rows, table: empty(), basis: "exact" });
  assert.equal(tr.basis, "trade");
  assert.equal(ex.basis, "exact");
  assert.ok(tr.totalGrams > ex.totalGrams);                // d^2/162 is the heavier form
  assert.ok((tr.totalGrams / ex.totalGrams - 1) < 0.0015);
});

test("a row that cannot be computed is kept, counted and excluded from the totals", () => {
  // The dangerous bug class: a schedule that quietly drops a bar reads complete.
  const rows = SCHEDULE.concat([
    { mark: "B3", shapeId: "l-bend", d: 12, dims: { A: 1000, B: 10 }, nos: 8 },      // unbendable
    { mark: "B4", shapeId: "straight-hook2", d: 12, dims: { L: 3000 }, nos: 4 },     // no 180° data
    { mark: "B5", shapeId: "straight", d: 12, dims: { L: 1000 }, nos: 0 }            // bad count
  ]);
  const out = R.schedule({ rows, table: trade(), basis: "trade" });
  assert.equal(out.computed, 3);
  assert.equal(out.failed, 3);
  assert.equal(out.rows.length, 6);                        // nothing dropped
  assert.equal(out.rows[3].ok, false);
  assert.equal(out.rows[3].mark, "B3");
  assert.match(out.rows[4].reason, /no deduction data for a 180° bend/);
  assert.match(out.rows[5].reason, /whole number of 1 or more/);
  // 12 mm appears nowhere in the totals, and is not there as a reassuring zero
  assert.deepEqual(out.perDiameter.map((p) => p.d), [8, 16]);
  assert.equal(out.draft, true);
});

test("output is DRAFT while any value in use is unverified", () => {
  const unver = R.schedule({ rows: SCHEDULE, table: trade() });
  assert.equal(unver.failed, 0);
  assert.equal(unver.draft, true);
  assert.ok(unver.unverified.length > 0);
  assert.ok(unver.unverified.indexOf("90° bend") >= 0);

  const ok = R.schedule({ rows: SCHEDULE, table: verified() });
  assert.equal(ok.draft, false);
  assert.deepEqual(ok.unverified, []);

  // a schedule of straight bars touches no table value at all
  const plain = R.schedule({ rows: [SCHEDULE[0]], table: empty() });
  assert.equal(plain.draft, false);
  assert.deepEqual(plain.unverified, []);
});

test("lengths stay in millimetres and convert once for display", () => {
  assert.equal(R.metres(1332), 1.332);
  assert.equal(R.metres(4500 * 4), 18);
  assert.equal(R.metres(1), 0.001);
  assert.equal(R.metres(1476.5), 1.477);                   // same half-up rule
  assert.equal(R.kg(1332), 1.332);
  const out = R.schedule({ rows: SCHEDULE, table: verified() });
  out.rows.forEach((r) => { if (r.ok) assert.equal(Number.isInteger(r.cuttingMm), true); });
});
