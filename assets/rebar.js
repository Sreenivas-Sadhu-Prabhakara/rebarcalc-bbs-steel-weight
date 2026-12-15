/* RebarCalc — bar bending schedule arithmetic. Pure functions, no DOM, no network.
   Loaded as a browser global (window.Rebar) and as a CommonJS module for `node --test`.

   UNITS. Every length in and out of this file is MILLIMETRES. Weights are
   integer GRAMS internally — a minor unit, so a schedule's totals are exact
   integer addition and never accumulate binary-float dust. Divide by 1000 only
   to display kilograms.

   WHAT IS DERIVED AND WHAT IS A CODE VALUE.
   The unit weight is derived here, from the circular area of the bar and the
   density of steel, so a bar-bender can check it:

       area        = (pi/4) * d^2                   mm^2
       volume / m  = area * 1000 mm                 mm^3
       mass  / m   = volume * density / 10^9        kg      (1 mm^3 = 10^-9 m^3)
                   = (pi/4) * d^2 * 7850 / 10^6     kg/m
                   = d^2 / 162.196...               kg/m

   The trade writes that as d^2/162. The two differ by about 0.12 %, with
   d^2/162 the heavier, so this file offers both and names which one is in use.

   The bend deductions and hook lengths are NOT derived. They are code table
   values, they live in isdata.js, and they ship empty. A bar whose bends have
   no value loaded gets no cutting length — see cuttingLength()'s refusals. */
(function (root) {
  "use strict";

  var DATA = (typeof module === "object" && module.exports)
    ? require("./isdata.js")
    : root.RebarData;

  var DENSITY = DATA.DENSITY_KG_PER_M3;      /* 7850 kg/m3, conventional for steel */
  var TRADE_DIVISOR = 162;                   /* d^2/162, as the trade writes it */

  /* ---------------------------------------------------------------- rounding

     ROUNDING RULE, stated once and applied everywhere:
       - a cutting length rounds to the nearest whole MILLIMETRE;
       - a row's weight rounds to the nearest whole GRAM;
       - ties round half away from zero (0.5 -> 1, -0.5 -> -1);
       - a column total is the sum of the ALREADY ROUNDED rows, so a printed
         schedule adds up exactly down the page.
     Quantities here become an order and then money, so the rule is fixed and
     tested at the tie, not left to the display layer. */
  function roundHalfUp(x, dp) {
    if (typeof x !== "number" || !isFinite(x)) return NaN;
    var f = Math.pow(10, dp || 0);
    var sign = x < 0 ? -1 : 1;
    var a = Math.abs(x) * f;
    /* A decimal tie such as 2.675 is a hair UNDER .5 once stored as a binary
       float. Nudge by a relative epsilon so the decimal value decides the tie,
       not its binary approximation. */
    var nudged = a + Math.max(a, 1) * 1e-12;
    return sign * Math.floor(nudged + 0.5) / f;
  }

  /* ------------------------------------------------------------ strict input

     Parsing is strict and loud: junk returns NaN and the caller refuses the
     row. Nothing here silently reads a blank or a typo as zero. */
  function parseMm(str) {
    var s = String(str == null ? "" : str).trim().replace(/,/g, "");
    if (!/^\d*(?:\.\d*)?$/.test(s) || s === "" || s === ".") return NaN;
    var dot = s.indexOf(".");
    if (dot >= 0 && s.length - dot - 1 > 2) return NaN;   /* mm to 0.01 at most */
    return parseFloat(s);
  }

  function parseMultiple(str) {
    var s = String(str == null ? "" : str).trim();
    if (!/^\d*(?:\.\d*)?$/.test(s) || s === "" || s === ".") return NaN;
    var dot = s.indexOf(".");
    if (dot >= 0 && s.length - dot - 1 > 3) return NaN;
    return parseFloat(s);
  }

  function parseCount(str) {
    var s = String(str == null ? "" : str).trim().replace(/,/g, "");
    if (!/^\d+$/.test(s)) return NaN;
    var n = parseInt(s, 10);
    return n > 0 ? n : NaN;
  }

  /* -------------------------------------------------------------- unit weight */

  var BASES = {
    trade: { id: "trade", label: "d² / 162", note: "the constant the trade uses" },
    exact: { id: "exact", label: "(π/4)·d²·ρ / 10⁶", note: "derived from area and density" }
  };

  /* The divisor the derivation actually gives: 4*10^6 / (pi * 7850) = 162.196... */
  function exactDivisor() { return 4e6 / (Math.PI * DENSITY); }

  function unitWeightKgPerM(dMm, basis) {
    if (typeof dMm !== "number" || !isFinite(dMm) || dMm <= 0) return NaN;
    if (basis === "exact") return (Math.PI / 4) * dMm * dMm * DENSITY / 1e6;
    return dMm * dMm / TRADE_DIVISOR;
  }

  /* ------------------------------------------------------- table lookups
     A miss is reported, never read as zero. This is the whole point of the
     empty-by-default data file: "no value loaded" and "a deduction of nothing"
     are different answers and the tool must not confuse them. */

  function bendDeduction(table, angle, dMm) {
    var rows = (table && table.bends) || [];
    var row = null, i;
    for (i = 0; i < rows.length; i++) { if (rows[i].angle === angle) { row = rows[i]; break; } }
    if (!row) {
      return { ok: false, reason: "this tool's bend table has no row for a " + angle + "° bend" };
    }
    if (typeof row.multipleOfD !== "number" || !isFinite(row.multipleOfD) || row.multipleOfD < 0) {
      return {
        ok: false,
        reason: "no deduction data for a " + angle + "° bend at Ø" + dMm +
          " mm — enter it in the bend table from IS 2502 or the bar bending schedule"
      };
    }
    return {
      ok: true, mm: row.multipleOfD * dMm, multipleOfD: row.multipleOfD,
      label: row.label, verified: row.verified === true, source: row.source || null
    };
  }

  function hookAllowance(table, hookId, dMm) {
    var rows = (table && table.hooks) || [];
    var row = null, i;
    for (i = 0; i < rows.length; i++) { if (rows[i].id === hookId) { row = rows[i]; break; } }
    if (!row) {
      return { ok: false, reason: "this tool's hook table has no row for “" + hookId + "”" };
    }
    if (typeof row.multipleOfD !== "number" || !isFinite(row.multipleOfD) || row.multipleOfD < 0) {
      return {
        ok: false,
        reason: "no hook length loaded for the " + row.label + " at Ø" + dMm +
          " mm — enter it in the bend table from IS 2502 or the bar bending schedule"
      };
    }
    return {
      ok: true, mm: row.multipleOfD * dMm, multipleOfD: row.multipleOfD, angle: row.angle,
      label: row.label, verified: row.verified === true, source: row.source || null
    };
  }

  /* ------------------------------------------------------------------ shapes

     A shape is: the dimensions the user enters, how those become straight
     segments measured along the bar's centre line, which bends the bar turns
     through, and which hooks sit on its ends. Nothing here is a code value —
     it is the geometry of the bar as the user has drawn it. The tool's own
     stirrup convention is stated in `convention` and shown in the UI. */

  var SHAPES = [
    {
      id: "straight", name: "Straight bar", sketch: "—",
      dims: [{ key: "L", label: "Length" }],
      bends: [], hooks: [],
      segments: function (v) { return [{ label: "Length", mm: v.L }]; }
    },
    {
      id: "straight-hook2", name: "Straight bar, hook each end", sketch: "⊃—⊂",
      dims: [{ key: "L", label: "Length between hooks" }],
      bends: [180, 180], hooks: ["hook180", "hook180"],
      segments: function (v) { return [{ label: "Length", mm: v.L }]; }
    },
    {
      id: "l-bend", name: "L-bend — one 90° bend", sketch: "└",
      dims: [{ key: "A", label: "Leg A" }, { key: "B", label: "Leg B" }],
      bends: [90], hooks: [],
      segments: function (v) { return [{ label: "Leg A", mm: v.A }, { label: "Leg B", mm: v.B }]; }
    },
    {
      id: "u-bar", name: "U-bar / open stirrup — two 90° bends", sketch: "⊔",
      dims: [{ key: "A", label: "Leg A" }, { key: "B", label: "Base B" }, { key: "C", label: "Leg C" }],
      bends: [90, 90], hooks: [],
      segments: function (v) {
        return [{ label: "Leg A", mm: v.A }, { label: "Base B", mm: v.B }, { label: "Leg C", mm: v.C }];
      }
    },
    {
      id: "crank", name: "Cranked / bent-up bar — two 45° bends", sketch: "╱‾╲",
      dims: [{ key: "A", label: "Straight A" }, { key: "B", label: "Crank length B" }, { key: "C", label: "Straight C" }],
      bends: [45, 45], hooks: [],
      segments: function (v) {
        return [{ label: "Straight A", mm: v.A }, { label: "Crank B", mm: v.B }, { label: "Straight C", mm: v.C }];
      },
      convention: "Enter the crank leg B as the length along the inclined bar, not the vertical rise."
    },
    {
      id: "stirrup-rect", name: "Rectangular stirrup — closed, two hooks", sketch: "▭",
      dims: [
        { key: "W", label: "Member width" },
        { key: "D", label: "Member depth" },
        { key: "cover", label: "Clear cover" }
      ],
      bends: [90, 90, 90, 135, 135], hooks: ["hook135", "hook135"],
      convention: "This tool measures the stirrup on its own centre line: " +
        "a = W − 2·cover − d and b = D − 2·cover − d, " +
        "cutting length = 2(a + b) + 2 hooks − 3×(90°) − 2×(135°). " +
        "Some schedules measure outside-to-outside instead. The drawing governs — " +
        "check which convention yours uses before cutting.",
      segments: function (v, dMm) {
        var a = v.W - 2 * v.cover - dMm;
        var b = v.D - 2 * v.cover - dMm;
        if (a <= 0 || b <= 0) {
          return {
            ok: false,
            reason: "clear cover " + v.cover + " mm on both faces plus the Ø" + dMm +
              " mm bar leaves no stirrup: a = " + v.W + " − 2×" + v.cover + " − " + dMm +
              " = " + a + " mm, b = " + v.D + " − 2×" + v.cover + " − " + dMm + " = " + b + " mm"
          };
        }
        return [
          { label: "Side a", mm: a }, { label: "Side b", mm: b },
          { label: "Side a", mm: a }, { label: "Side b", mm: b }
        ];
      }
    }
  ];

  function shapeById(id) {
    for (var i = 0; i < SHAPES.length; i++) { if (SHAPES[i].id === id) return SHAPES[i]; }
    return null;
  }

  /* -------------------------------------------------------- cutting length

       cutting length = straight segments + hook allowances - bend deductions

     Returns {ok:true, ...} or {ok:false, reason, missing}. It never returns a
     number it had to guess at: every refusal says why, naming the dimension or
     the missing table value. */
  function cuttingLength(req) {
    req = req || {};
    var shape = shapeById(req.shapeId);
    if (!shape) return { ok: false, reason: "unknown bar shape “" + req.shapeId + "”" };

    var d = req.d;
    if (typeof d !== "number" || !isFinite(d) || d <= 0) {
      return { ok: false, reason: "bar diameter must be a positive number of millimetres" };
    }

    var dims = req.dims || {}, v = {}, i, k;
    for (i = 0; i < shape.dims.length; i++) {
      k = shape.dims[i].key;
      var x = dims[k];
      if (typeof x !== "number" || !isFinite(x) || x <= 0) {
        return {
          ok: false, field: k,
          reason: shape.dims[i].label + " must be a positive length in mm" +
            (x === 0 ? " (0 was entered)" : "")
        };
      }
      v[k] = x;
    }

    var segs = shape.segments(v, d);
    if (segs && segs.ok === false) return { ok: false, reason: segs.reason };

    /* Collect EVERY missing table value before refusing, so the operator sees
       the whole gap in one go instead of one row per attempt. */
    var missing = [], bends = [], hooks = [], unverified = [];
    for (i = 0; i < shape.bends.length; i++) {
      var bd = bendDeduction(req.table, shape.bends[i], d);
      if (!bd.ok) { if (missing.indexOf(bd.reason) < 0) missing.push(bd.reason); continue; }
      bends.push(bd);
      if (!bd.verified && unverified.indexOf(bd.label) < 0) unverified.push(bd.label);
    }
    for (i = 0; i < shape.hooks.length; i++) {
      var hk = hookAllowance(req.table, shape.hooks[i], d);
      if (!hk.ok) { if (missing.indexOf(hk.reason) < 0) missing.push(hk.reason); continue; }
      hooks.push(hk);
      if (!hk.verified && unverified.indexOf(hk.label) < 0) unverified.push(hk.label);
    }
    if (missing.length) return { ok: false, reason: missing.join("; "), missing: missing };

    var straightMm = 0, hookMm = 0, deductionMm = 0;
    for (i = 0; i < segs.length; i++) straightMm += segs[i].mm;
    for (i = 0; i < hooks.length; i++) hookMm += hooks[i].mm;
    for (i = 0; i < bends.length; i++) deductionMm += bends[i].mm;

    /* A straight segment has to survive being bent. If a leg is no longer than
       the largest deduction charged against the bar, the bar cannot be bent as
       entered — refuse it rather than emit a number a fabricator would cut to. */
    var maxDed = 0;
    for (i = 0; i < bends.length; i++) if (bends[i].mm > maxDed) maxDed = bends[i].mm;
    if (maxDed > 0) {
      for (i = 0; i < segs.length; i++) {
        if (segs[i].mm <= maxDed) {
          return {
            ok: false,
            reason: segs[i].label + " is " + segs[i].mm + " mm, which is not longer than the " +
              roundHalfUp(maxDed, 2) + " mm bend deduction charged at Ø" + d +
              " mm — this bar cannot be bent as entered"
          };
        }
      }
    }

    var rawMm = straightMm + hookMm - deductionMm;
    var mm = roundHalfUp(rawMm, 0);
    if (!(mm > 0)) {
      return {
        ok: false,
        reason: "cutting length works out at " + roundHalfUp(rawMm, 2) + " mm (" + straightMm +
          " straight + " + roundHalfUp(hookMm, 2) + " hooks − " + roundHalfUp(deductionMm, 2) +
          " deductions) — the deductions exceed the bar, so nothing can be cut"
      };
    }

    return {
      ok: true, shape: shape, d: d, segments: segs, bends: bends, hooks: hooks,
      straightMm: straightMm, hookMm: hookMm, deductionMm: deductionMm,
      rawMm: rawMm, mm: mm, unverified: unverified
    };
  }

  /* ------------------------------------------------------------- schedule

     Aggregates a bar bending schedule into per-diameter steel weight — the
     number that becomes a steel order. Rows that cannot be computed are kept
     and counted; they are NEVER dropped quietly and never counted as zero
     weight, because a schedule that silently omits a bar reads as complete
     when it is not. */
  function schedule(req) {
    req = req || {};
    var rows = req.rows || [], table = req.table, basis = req.basis === "exact" ? "exact" : "trade";
    var out = [], byD = {}, order = [];
    var totalGrams = 0, totalBars = 0, computed = 0, failed = 0;
    var unverified = [], i, j;

    for (i = 0; i < rows.length; i++) {
      var r = rows[i];
      var nos = r.nos;
      if (typeof nos !== "number" || !isFinite(nos) || nos <= 0 || Math.floor(nos) !== nos) {
        out.push({ ok: false, mark: r.mark, reason: "number of bars must be a whole number of 1 or more" });
        failed++;
        continue;
      }
      var cl = cuttingLength({ shapeId: r.shapeId, d: r.d, dims: r.dims, table: table });
      if (!cl.ok) { out.push({ ok: false, mark: r.mark, reason: cl.reason, missing: cl.missing }); failed++; continue; }

      var uw = unitWeightKgPerM(cl.d, basis);
      var totalMm = cl.mm * nos;
      /* grams = cutting mm x bars x kg/m. (mm/1000 m) x (1000 g/kg) cancels,
         so the millimetre figure multiplies the kg/m figure directly. */
      var grams = roundHalfUp(cl.mm * nos * uw, 0);

      out.push({
        ok: true, mark: r.mark, shapeId: r.shapeId, shapeName: cl.shape.name, d: cl.d,
        nos: nos, cuttingMm: cl.mm, totalMm: totalMm, unitWeightKgPerM: uw, grams: grams,
        straightMm: cl.straightMm, hookMm: cl.hookMm, deductionMm: cl.deductionMm,
        unverified: cl.unverified
      });
      for (j = 0; j < cl.unverified.length; j++) {
        if (unverified.indexOf(cl.unverified[j]) < 0) unverified.push(cl.unverified[j]);
      }

      if (!byD[cl.d]) { byD[cl.d] = { d: cl.d, unitWeightKgPerM: uw, bars: 0, totalMm: 0, grams: 0 }; order.push(cl.d); }
      byD[cl.d].bars += nos;
      byD[cl.d].totalMm += totalMm;
      byD[cl.d].grams += grams;           /* integers: exact, and the column adds up */
      totalGrams += grams;
      totalBars += nos;
      computed++;
    }

    order.sort(function (a, b) { return a - b; });
    var perDiameter = [];
    for (i = 0; i < order.length; i++) perDiameter.push(byD[order[i]]);

    return {
      rows: out, perDiameter: perDiameter, totalGrams: totalGrams, totalBars: totalBars,
      computed: computed, failed: failed, basis: basis,
      unverified: unverified, draft: unverified.length > 0 || failed > 0
    };
  }

  /* --------------------------------------------------------------- helpers */

  function kg(grams) { return grams / 1000; }
  function metres(mm) { return roundHalfUp(mm / 1000, 3); }

  /* Fills an empty table from isdata.js's trade defaults. Everything it writes
     is stamped unverified — loading them is not verifying them. */
  function loadTradeDefaults(table) {
    var t = table, i;
    for (i = 0; i < t.bends.length; i++) {
      var bv = DATA.TRADE_DEFAULTS.bends[t.bends[i].angle];
      if (typeof bv === "number") {
        t.bends[i].multipleOfD = bv;
        t.bends[i].source = DATA.TRADE_DEFAULTS.source;
        t.bends[i].verified = false;
      }
    }
    for (i = 0; i < t.hooks.length; i++) {
      var hv = DATA.TRADE_DEFAULTS.hooks[t.hooks[i].id];
      if (typeof hv === "number") {
        t.hooks[i].multipleOfD = hv;
        t.hooks[i].source = DATA.TRADE_DEFAULTS.source;
        t.hooks[i].verified = false;
      }
    }
    return t;
  }

  var api = {
    DENSITY: DENSITY, TRADE_DIVISOR: TRADE_DIVISOR, BASES: BASES, SHAPES: SHAPES,
    roundHalfUp: roundHalfUp, parseMm: parseMm, parseMultiple: parseMultiple, parseCount: parseCount,
    exactDivisor: exactDivisor, unitWeightKgPerM: unitWeightKgPerM,
    bendDeduction: bendDeduction, hookAllowance: hookAllowance,
    shapeById: shapeById, cuttingLength: cuttingLength, schedule: schedule,
    kg: kg, metres: metres, loadTradeDefaults: loadTradeDefaults,
    emptyTable: DATA.emptyTable, DIAMETERS: DATA.DIAMETERS, UNVERIFIED: DATA.UNVERIFIED
  };
  if (typeof module === "object" && module.exports) module.exports = api;
  else root.Rebar = api;
})(typeof self !== "undefined" ? self : this);
