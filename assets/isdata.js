/* RebarCalc — THE ONE DATA FILE.
   ============================================================================
   Every bend deduction and hook length this tool uses lives here and nowhere
   else. Change a number here and the whole tool changes.

   WHY THE VALUES SHIP EMPTY
   -------------------------
   Bend deductions and hook lengths are CODE TABLE VALUES. They are read out of
   IS 2502 (Code of practice for bending and fixing of bars for concrete
   reinforcement) and off the engineer's bar bending schedule. They are not
   derived from anything, so there is no way to check a guess. A wrong deduction
   produces wrongly fabricated rebar for a structural element.

   So the deduction and hook rows below ship with `multipleOfD: null` — no
   value. The tool refuses to emit a cutting length for a bar whose bends have
   no value loaded, and says so. It does not quietly treat a missing deduction
   as zero.

   `tradeDefaults` at the bottom holds the multiples widely used on Indian
   sites. They are NOT attributed to IS 2502 and are NOT loaded automatically.
   The operator loads them with one deliberate click, and they stay marked
   unverified until the operator confirms each one against their own copy of the
   standard and the engineer's schedule. The standard governs; this tool does not.

   HOW TO FILL IT IN FOR YOUR WORK
   -------------------------------
   For each row set `multipleOfD` to the deduction (or hook length) in multiples
   of the bar diameter d, write where you got it in `source`, and set
   `verified: true`. The UI's bend table editor writes the same fields, so you
   can do it there instead and your entries stay in that browser.

   The unit weight formula is NOT in this file. It is derived arithmetic
   (see rebar.js) and is checkable from first principles, so it is code.
   ============================================================================ */
(function (root) {
  "use strict";

  var UNVERIFIED = "Common site practice in India. NOT sourced to IS 2502 or any " +
    "published table. Verify against the standard and the engineer's bar bending schedule.";

  /* Nominal bar diameters offered in the diameter dropdown, in mm.
     These are the TMT sizes commonly stocked in India. Your supplier's size
     list governs; the tool accepts any positive diameter you type in. */
  var DIAMETERS = [6, 8, 10, 12, 16, 20, 25, 32, 40];

  /* Conventional density of steel used across the trade for reinforcement
     weight. Used only by the "exact" unit-weight basis. */
  var DENSITY_KG_PER_M3 = 7850;

  function table() {
    return {
      /* Bend deductions, in multiples of the bar diameter d, by bend angle.
         Deduction = (sum of the straight segments measured along their
         centre lines) - (true length of bar round the bend). */
      bends: [
        { angle: 45, label: "45° bend", multipleOfD: null, source: null, verified: false },
        { angle: 90, label: "90° bend", multipleOfD: null, source: null, verified: false },
        { angle: 135, label: "135° bend", multipleOfD: null, source: null, verified: false },
        { angle: 180, label: "180° bend", multipleOfD: null, source: null, verified: false }
      ],
      /* Hook allowances, in multiples of d: the extra bar length a hook adds,
         measured from the end of the straight segment. The bend at the hook
         itself is charged separately from `bends` at the hook's angle. */
      hooks: [
        { id: "hook135", angle: 135, label: "135° stirrup hook", multipleOfD: null, source: null, verified: false },
        { id: "hook180", angle: 180, label: "180° standard (U) hook", multipleOfD: null, source: null, verified: false }
      ]
    };
  }

  /* Loaded only when the operator clicks "Load common trade multiples".
     Never applied on first run. Every value carries UNVERIFIED as its source.

     There is deliberately NO entry for the 180° bend. It is not in the set of
     multiples commonly written on Indian sites, so there is nothing here to
     offer, and a bar with 180° hooks keeps refusing to produce a cutting length
     until the operator enters that deduction themselves. A tool that cannot
     attribute a number should say so, not fill the gap. */
  var TRADE_DEFAULTS = {
    source: UNVERIFIED,
    bends: { 45: 1, 90: 2, 135: 3 },
    hooks: { hook135: 10, hook180: 9 }
  };

  var api = {
    DIAMETERS: DIAMETERS,
    DENSITY_KG_PER_M3: DENSITY_KG_PER_M3,
    UNVERIFIED: UNVERIFIED,
    TRADE_DEFAULTS: TRADE_DEFAULTS,
    emptyTable: table
  };
  if (typeof module === "object" && module.exports) module.exports = api;
  else root.RebarData = api;
})(typeof self !== "undefined" ? self : this);
