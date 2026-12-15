/* RebarCalc — DOM wiring only. Every number is computed in rebar.js; every bend
   deduction and hook length comes from isdata.js or the operator. No network. */
(function () {
  "use strict";
  var R = window.Rebar, DATA = window.RebarData;
  var $ = function (id) { return document.getElementById(id); };
  var KEY = "omsme-rebarcalc";

  /* The bend table is the operator's data: it survives a reload, in this
     browser on this machine only. Stated in the UI; nothing is synced. */
  var T = R.emptyTable();
  var marks = 0;
  /* Nothing is written back until the saved state has been read in, or the
     first render would overwrite the operator's schedule with an empty one. */
  var booted = false;

  function save() {
    if (!booted) return;
    try {
      localStorage.setItem(KEY, JSON.stringify({
        table: T, job: $("job").value, basis: $("basis").value, rows: readRows(true)
      }));
    } catch (e) { /* private mode / quota: the tool still works, just not across reloads */ }
  }

  function restore() {
    var raw;
    try { raw = localStorage.getItem(KEY); } catch (e) { return false; }
    if (!raw) return false;
    var s;
    try { s = JSON.parse(raw); } catch (e) { return false; }   // corrupt blob: start clean
    if (!s || typeof s !== "object") return false;
    if (s.table && s.table.bends && s.table.hooks) {
      /* Merge by angle/id so a stored blob from an older version cannot drop or
         invent a row: the row set always comes from isdata.js. */
      var fresh = R.emptyTable(), i, j;
      for (i = 0; i < fresh.bends.length; i++) {
        for (j = 0; j < s.table.bends.length; j++) {
          if (s.table.bends[j].angle === fresh.bends[i].angle) { copyVal(fresh.bends[i], s.table.bends[j]); }
        }
      }
      for (i = 0; i < fresh.hooks.length; i++) {
        for (j = 0; j < s.table.hooks.length; j++) {
          if (s.table.hooks[j].id === fresh.hooks[i].id) { copyVal(fresh.hooks[i], s.table.hooks[j]); }
        }
      }
      T = fresh;
    }
    if (typeof s.job === "string") $("job").value = s.job;
    if (s.basis === "exact" || s.basis === "trade") $("basis").value = s.basis;
    if (s.rows && s.rows.length) { s.rows.forEach(addRow); return true; }
    return false;
  }

  function copyVal(dst, src) {
    var m = typeof src.multipleOfD === "number" && isFinite(src.multipleOfD) && src.multipleOfD >= 0
      ? src.multipleOfD : null;
    dst.multipleOfD = m;
    dst.source = typeof src.source === "string" ? src.source : null;
    dst.verified = m !== null && src.verified === true;
  }

  /* ------------------------------------------------- 1. bend table editor */

  function bendRow(row, kind) {
    var tr = document.createElement("tr");
    var val = row.multipleOfD === null ? "" : String(row.multipleOfD);

    var c1 = document.createElement("td");
    c1.appendChild(document.createTextNode(row.label));
    var badge = document.createElement("span");
    c1.appendChild(badge);
    tr.appendChild(c1);

    var c2 = document.createElement("td");
    c2.className = "num";
    var inp = document.createElement("input");
    inp.type = "text"; inp.inputMode = "decimal"; inp.value = val; inp.className = "mult";
    inp.setAttribute("aria-label", row.label + " value, multiples of d");
    inp.placeholder = "—";
    c2.appendChild(inp);
    tr.appendChild(c2);

    var c3 = document.createElement("td");
    var src = document.createElement("input");
    src.type = "text"; src.value = row.source || ""; src.className = "src"; src.maxLength = 160;
    src.placeholder = "IS 2502 / bar bending schedule / engineer";
    src.setAttribute("aria-label", row.label + " source");
    c3.appendChild(src);
    tr.appendChild(c3);

    var c4 = document.createElement("td");
    c4.className = "mid";
    var chk = document.createElement("input");
    chk.type = "checkbox"; chk.checked = row.verified === true;
    chk.setAttribute("aria-label", "I have checked " + row.label + " against the standard");
    c4.appendChild(chk);
    tr.appendChild(c4);

    function paint() {
      var has = row.multipleOfD !== null;
      badge.className = "badge " + (!has ? "none" : row.verified ? "ok" : "unver");
      badge.textContent = !has ? "no value" : row.verified ? "verified" : "unverified";
      inp.classList.toggle("bad", inp.value.trim() !== "" && isNaN(R.parseMultiple(inp.value)));
      chk.disabled = !has;
      if (!has) chk.checked = false;
    }

    inp.addEventListener("input", function () {
      var s = inp.value.trim();
      var m = s === "" ? null : R.parseMultiple(s);
      if (s !== "" && isNaN(m)) { paint(); return; }   // keep the old value, flag the typo
      row.multipleOfD = m;
      if (m === null) { row.verified = false; }
      paint(); refresh();
    });
    src.addEventListener("input", function () { row.source = src.value.trim() || null; paint(); refresh(); });
    chk.addEventListener("change", function () { row.verified = chk.checked; paint(); refresh(); });

    paint();
    return tr;
  }

  function renderBendTable() {
    var tb = $("bend-rows");
    tb.textContent = "";
    T.bends.forEach(function (b) { tb.appendChild(bendRow(b, "bend")); });
    T.hooks.forEach(function (h) { tb.appendChild(bendRow(h, "hook")); });
  }

  /* --------------------------------------------------- 2. schedule editor */

  function dimCell(td, shapeId, keep) {
    var shape = R.shapeById(shapeId);
    td.textContent = "";
    shape.dims.forEach(function (d) {
      var w = document.createElement("span");
      w.className = "dim";
      var lab = document.createElement("label");
      lab.textContent = d.label;
      var inp = document.createElement("input");
      inp.type = "text"; inp.inputMode = "decimal"; inp.dataset.key = d.key;
      inp.value = (keep && keep[d.key] != null) ? keep[d.key] : "";
      inp.setAttribute("aria-label", d.label + " in mm");
      inp.addEventListener("input", refresh);
      lab.appendChild(inp);
      w.appendChild(lab);
      td.appendChild(w);
    });
  }

  function addRow(seed) {
    seed = seed || {};
    marks++;
    var tr = document.createElement("tr");

    function cell(cls) { var td = document.createElement("td"); if (cls) td.className = cls; tr.appendChild(td); return td; }
    function text(td, val, ph, w) {
      var i = document.createElement("input");
      i.type = "text"; i.value = val == null ? "" : val; i.placeholder = ph || "";
      if (w) i.className = w;
      i.addEventListener("input", refresh);
      td.appendChild(i);
      return i;
    }

    var mk = text(cell("mk"), seed.mark != null ? seed.mark : "B" + marks, "B1");
    mk.maxLength = 12;
    mk.setAttribute("aria-label", "Bar mark");

    var selTd = cell("shp");
    var sel = document.createElement("select");
    sel.setAttribute("aria-label", "Bar shape");
    R.SHAPES.forEach(function (s) {
      var o = document.createElement("option");
      o.value = s.id; o.textContent = s.sketch + "  " + s.name;
      sel.appendChild(o);
    });
    sel.value = R.shapeById(seed.shapeId) ? seed.shapeId : "straight";
    selTd.appendChild(sel);

    var dTd = cell("num dia");
    var dIn = text(dTd, seed.d, "12");
    dIn.setAttribute("list", "dias");
    dIn.inputMode = "decimal";
    dIn.setAttribute("aria-label", "Bar diameter in mm");

    var dimsTd = cell("dims");
    dimCell(dimsTd, sel.value, seed.dims);

    var barsIn = text(cell("num sm"), seed.bars != null ? seed.bars : "1", "1");
    barsIn.inputMode = "numeric";
    barsIn.setAttribute("aria-label", "Bars per member");
    var memIn = text(cell("num sm"), seed.members != null ? seed.members : "1", "1");
    memIn.inputMode = "numeric";
    memIn.setAttribute("aria-label", "Number of members");

    var rm = document.createElement("button");
    rm.type = "button"; rm.className = "rm"; rm.textContent = "Remove";
    rm.setAttribute("aria-label", "Remove this bar mark");
    rm.addEventListener("click", function () { tr.parentNode.removeChild(tr); refresh(); });
    cell("mid").appendChild(rm);

    sel.addEventListener("change", function () {
      var keep = {};
      dimsTd.querySelectorAll("input").forEach(function (i) { keep[i.dataset.key] = i.value; });
      dimCell(dimsTd, sel.value, keep);
      refresh();
    });

    $("sched-rows").appendChild(tr);
    refresh();
  }

  /* Reads the editor. `forSave` keeps the raw text; otherwise values are parsed
     and a bad or blank field becomes NaN, which rebar.js refuses by name. */
  function readRows(forSave) {
    var trs = $("sched-rows").querySelectorAll("tr"), out = [];
    Array.prototype.forEach.call(trs, function (tr) {
      var ins = tr.querySelectorAll("input"), sel = tr.querySelector("select");
      var mark = ins[0].value.trim();
      var dText = tr.querySelector(".dia input").value.trim();
      var dimIns = tr.querySelectorAll(".dims input");
      var sm = tr.querySelectorAll(".sm input");
      var dimsRaw = {}, blank = dText === "";
      Array.prototype.forEach.call(dimIns, function (i) {
        dimsRaw[i.dataset.key] = i.value.trim();
        if (i.value.trim() !== "") blank = false;
      });
      if (forSave) {
        out.push({ mark: mark, shapeId: sel.value, d: dText, dims: dimsRaw, bars: sm[0].value.trim(), members: sm[1].value.trim() });
        return;
      }
      var dims = {};
      Object.keys(dimsRaw).forEach(function (k) { dims[k] = R.parseMm(dimsRaw[k]); });
      var bars = R.parseCount(sm[0].value), members = R.parseCount(sm[1].value);
      out.push({
        mark: mark || "(unnamed)", shapeId: sel.value, d: R.parseMm(dText), dims: dims,
        nos: bars * members, blank: blank, tr: tr
      });
    });
    return out;
  }

  /* ------------------------------------------------------- 3. the output */

  function fmtKg(g) { return (g / 1000).toFixed(3); }
  function fmtM(mm) { return R.metres(mm).toFixed(3); }

  function note(cls, title, body) {
    var d = document.createElement("div");
    d.className = "note " + cls;
    var b = document.createElement("b");
    b.textContent = title;
    d.appendChild(b);
    d.appendChild(document.createTextNode(" " + body));
    return d;
  }

  function refresh() {
    var all = readRows(false);
    var active = all.filter(function (r) { return !r.blank; });
    var basis = $("basis").value;
    var out = R.schedule({ rows: active, table: T, basis: basis });

    /* -- status: a failure is never allowed to read as a clean result -- */
    var st = $("status");
    st.textContent = "";

    if (out.failed > 0) {
      var box = note("bad", out.failed + (out.failed === 1 ? " bar mark has" : " bar marks have") +
        " no cutting length.", "They are excluded from every total below — this schedule is incomplete.");
      var ul = document.createElement("ul");
      out.rows.forEach(function (r) {
        if (r.ok) return;
        var li = document.createElement("li");
        li.appendChild(document.createTextNode(r.mark + ": " + r.reason));
        ul.appendChild(li);
      });
      box.appendChild(ul);
      st.appendChild(box);
    }
    if (out.unverified.length) {
      st.appendChild(note("warn-note", "DRAFT — " + out.unverified.length + " value" +
        (out.unverified.length === 1 ? "" : "s") + " in use " +
        (out.unverified.length === 1 ? "is" : "are") + " unverified (" + out.unverified.join(", ") + ").",
        "Check each one against IS 2502 and the engineer's bar bending schedule, then tick it in step 1. " +
        "Until then this schedule prints as DRAFT and must not be used to cut steel."));
    } else if (out.computed > 0 && out.failed === 0) {
      st.appendChild(note("ok-note", "Every bend value this schedule uses is marked verified by you.",
        "The drawing still governs — check the cutting lengths against it before cutting."));
    }
    var pending = all.length - active.length;
    if (pending > 0) {
      st.appendChild(note("", pending + (pending === 1 ? " line is" : " lines are") + " still blank.",
        "Blank lines are not counted anywhere below."));
    }

    /* -- headline -- */
    var draft = out.draft;
    $("draft-stamp").hidden = !draft;
    $("bbs-draft").hidden = !draft;
    $("bbs-head").hidden = out.computed === 0;
    if (out.computed === 0) {
      $("total-kg").textContent = "—";
      $("total-sub").textContent = all.length === 0
        ? "Add a bar mark to begin."
        : "No bar mark on this schedule has a cutting length yet.";
    } else {
      $("total-kg").textContent = fmtKg(out.totalGrams) + " kg";
      $("total-sub").textContent = out.totalBars + " bars across " + out.perDiameter.length +
        " diameter" + (out.perDiameter.length === 1 ? "" : "s") + ", " +
        R.BASES[out.basis].label + (out.failed ? " — excludes " + out.failed + " uncomputed" : "");
    }

    /* -- per diameter -- */
    var pd = $("perdia-rows");
    pd.textContent = "";
    if (!out.perDiameter.length) {
      pd.appendChild(emptyRow(5));
    } else {
      out.perDiameter.forEach(function (p) {
        pd.appendChild(tr([
          ["num", "Ø" + p.d], ["num", String(p.bars)], ["num", fmtM(p.totalMm)],
          ["num", p.unitWeightKgPerM.toFixed(4)], ["num", fmtKg(p.grams)]
        ]));
      });
      var allM = 0;
      out.perDiameter.forEach(function (p) { allM += p.totalMm; });
      var t = tr([["", "Total"], ["num", String(out.totalBars)], ["num", fmtM(allM)], ["num", ""],
        ["num", fmtKg(out.totalGrams) + " kg"]]);
      t.className = "total";
      pd.appendChild(t);
    }

    /* -- the BBS -- */
    var bt = $("bbs-rows");
    bt.textContent = "";
    if (!out.computed) {
      bt.appendChild(emptyRow(10));
    } else {
      out.rows.forEach(function (r) {
        if (!r.ok) {
          var bad = tr([["", r.mark], ["span9", "no cutting length — " + r.reason]]);
          bad.className = "failrow";
          bad.cells[1].colSpan = 9;
          bt.appendChild(bad);
          return;
        }
        bt.appendChild(tr([
          ["", r.mark], ["", R.shapeById(r.shapeId).sketch + " " + r.shapeName], ["num", String(r.d)],
          ["num", String(r.nos)], ["num", String(R.roundHalfUp(r.straightMm, 2))],
          ["num", r.hookMm ? "+" + R.roundHalfUp(r.hookMm, 2) : "—"],
          ["num", r.deductionMm ? "−" + R.roundHalfUp(r.deductionMm, 2) : "—"],
          ["num", String(r.cuttingMm)], ["num", fmtM(r.totalMm)], ["num", fmtKg(r.grams)]
        ]));
      });
    }
    var tf = $("bbs-foot");
    tf.textContent = "";
    if (out.computed) {
      var allMm = 0;
      out.perDiameter.forEach(function (p) {
        allMm += p.totalMm;
        /* The label spans two columns: at A4 the mark column alone is too
           narrow and the word breaks across lines in print. */
        var f = tr([["", "Ø" + p.d + " subtotal", 2], ["num", "Ø" + p.d], ["num", String(p.bars)],
          ["", "", 4], ["num", fmtM(p.totalMm)], ["num", fmtKg(p.grams)]]);
        f.className = "sub";
        tf.appendChild(f);
      });
      var g = tr([["", "Total steel", 3], ["num", String(out.totalBars)], ["", "", 4],
        ["num", fmtM(allMm)], ["num", fmtKg(out.totalGrams) + " kg"]]);
      g.className = "total";
      tf.appendChild(g);
    }

    /* -- provenance printed with the schedule -- */
    var used = [];
    T.bends.concat(T.hooks).forEach(function (row) {
      if (row.multipleOfD === null) return;
      used.push(row.label + " = " + row.multipleOfD + "d (" + (row.verified ? "verified: " : "UNVERIFIED: ") +
        (row.source || "no source recorded") + ")");
    });
    $("print-source").textContent = used.length
      ? " Bend data in use — " + used.join("; ") + ". Unit weight basis: " + R.BASES[out.basis].label + "."
      : " No bend or hook values are loaded in this tool.";

    /* -- shape conventions for whichever shapes are on the schedule -- */
    var convs = [];
    active.forEach(function (r) {
      var s = R.shapeById(r.shapeId);
      if (s && s.convention && convs.indexOf(s.convention) < 0) convs.push(s.convention);
    });
    $("shape-conv").textContent = convs.join(" ");

    save();
  }

  function emptyRow(n) {
    var t = document.createElement("tr");
    var td = document.createElement("td");
    td.colSpan = n; td.className = "empty"; td.textContent = "—";
    t.appendChild(td);
    return t;
  }

  /* cells: [class, text, colSpan?] */
  function tr(cells) {
    var t = document.createElement("tr");
    cells.forEach(function (c) {
      var td = document.createElement("td");
      if (c[0] && c[0] !== "span9") td.className = c[0];
      if (c[2]) td.colSpan = c[2];
      td.textContent = c[1];
      t.appendChild(td);
    });
    return t;
  }

  /* ------------------------------------------------------------ controls */

  $("load-trade").addEventListener("click", function () {
    R.loadTradeDefaults(T);
    renderBendTable();
    $("trade-note").textContent = "Loaded the multiples commonly used on Indian sites. " +
      "They are NOT from IS 2502 and are NOT verified — " + DATA.UNVERIFIED +
      " There is deliberately no value for the 180° bend, because none can be attributed; " +
      "enter it yourself if your bars have 180° hooks.";
    refresh();
  });

  $("clear-table").addEventListener("click", function () {
    T = R.emptyTable();
    renderBendTable();
    $("trade-note").textContent = "Cleared. No bend deduction or hook length is loaded, so any bar with a bend will be refused a cutting length until you enter one.";
    refresh();
  });

  $("add-row").addEventListener("click", function () { addRow(); });

  $("load-example").addEventListener("click", function () {
    $("sched-rows").textContent = "";
    marks = 0;
    R.loadTradeDefaults(T);
    renderBendTable();
    $("job").value = "Worked example — plinth beam 300 × 450";
    [
      { mark: "B1", shapeId: "straight", d: "16", dims: { L: "4500" }, bars: "4", members: "1" },
      { mark: "B2", shapeId: "l-bend", d: "16", dims: { A: "3000", B: "600" }, bars: "6", members: "1" },
      { mark: "S1", shapeId: "stirrup-rect", d: "8", dims: { W: "300", D: "450", cover: "25" }, bars: "30", members: "1" },
      { mark: "B3", shapeId: "straight-hook2", d: "12", dims: { L: "3000" }, bars: "2", members: "1" }
    ].forEach(addRow);
    $("trade-note").textContent = "The example also loaded the common trade multiples, which are " +
      "UNVERIFIED — that is why the result is stamped DRAFT. Bar mark B3 has 180° hooks and " +
      "stays refused, because this tool has no 180° bend deduction to offer.";
    refresh();
  });

  function setBasisNote() {
    $("basis-note").textContent = $("basis").value === "exact"
      ? "Unit weight = (π/4)·d²·7850/10⁶ kg/m, i.e. d²/162.196 — the derivation itself."
      : "Unit weight = d²/162 kg/m — the trade's rounded form of the same derivation, about 0.12 % heavier.";
  }
  $("basis").addEventListener("change", function () { setBasisNote(); refresh(); });

  $("job").addEventListener("input", save);
  $("print").addEventListener("click", function () { window.print(); });

  /* ---------------------------------------------------------- first run */

  DATA.DIAMETERS.forEach(function (d) {
    var o = document.createElement("option");
    o.value = String(d);
    $("dias").appendChild(o);
  });

  var restored = restore();
  renderBendTable();
  setBasisNote();
  if (!restored) addRow();
  booted = true;
  refresh();
})();
