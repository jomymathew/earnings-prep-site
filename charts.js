/* earnings-prep mock charts: plain SVG strings, no library. Colors come from CSS variables:
   --ink --muted --line --accent --up --down --hl (highlighter) */
(function () {
  const EP = (window.EP = {});
  const esc = (EP.esc = (s) =>
    String(s).replace(/[&<>"']/g, (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" }[c])));
  EP.d = (s) => new Date(s + "T00:00:00");
  EP.today = () => new Date(new Date().toDateString());
  EP.daysUntil = (s) => Math.round((EP.d(s) - EP.today()) / 864e5);
  EP.fmtDate = (s, o) => EP.d(s).toLocaleDateString("en-US", o || { month: "short", day: "numeric" });
  EP.qLabel = (s) => EP.d(s).toLocaleDateString("en-US", { month: "short", year: "2-digit" }).replace(" ", " ’");
  EP.money = (v) => (v == null ? "–" : (v < 0 ? "−$" : "$") + (Math.abs(v) >= 1e9 ? (Math.abs(v) / 1e9).toFixed(1) + "B" : Math.round(Math.abs(v) / 1e6) + "M"));
  EP.pct = (v, d = 1, sign = true) => {
    if (v == null || isNaN(v)) return "–";
    const s = Math.abs(v).toFixed(d);
    if (+s === 0) return s + "%";  // no "+0%" / "-0%"
    return (v < 0 ? "-" : sign ? "+" : "") + s + "%";
  };
  EP.eps = (v) => (v == null ? "–" : (v < 0 ? "−$" : "$") + Math.abs(v).toFixed(2));
  // guidance range: "$1.85–1.93", "$60–63B", "$2.60–2.63B", "30%–34%", "−18% to −14%"
  EP.range = (r) => {
    let lo = r.low, hi = r.high, unit = r.unit;
    if (unit === "$M" && Math.max(Math.abs(lo), Math.abs(hi)) >= 1000) { lo /= 1000; hi /= 1000; unit = "$B"; }
    const dp = unit === "$" ? 2 : Math.max(...[lo, hi].map((v) => (String(+Math.abs(v).toFixed(2)).split(".")[1] || "").length));
    const num = (v) => Math.abs(v).toFixed(dp);  // same precision on both ends: $2.60–2.63B
    const sg = (v) => (v < 0 ? "−" : "");
    const pre = unit.startsWith("$") ? "$" : "";
    let suf = { "%": "%", "$B": "B", "$M": "M", "pp": "pp", "x": "x" }[unit] || "";
    if (unit === "other") { const m = /\(([^)]{1,12})\)\s*$/.exec(r.metric || ""); suf = m ? " " + m[1] : ""; }  // "300 MW"
    if (lo === hi) return sg(lo) + pre + num(lo) + suf;
    if (lo < 0 || hi < 0) return `${sg(lo)}${pre}${num(lo)}${suf} to ${sg(hi)}${pre}${num(hi)}${suf}`;
    return `${pre}${num(lo)}${unit === "%" ? "%" : ""}–${num(hi)}${suf}`;
  };
  EP.yoy = (inc, i) => (i >= 4 && inc[i].rev && inc[i - 4].rev ? (inc[i].rev / inc[i - 4].rev - 1) * 100 : null);
  EP.margin = (r) => (r.op != null && r.rev ? (r.op / r.rev) * 100 : null);
  EP.when = (t) => (t === "pre-market" ? "before open" : t === "post-market" ? "after close" : "time TBA");

  // first session trading on the report (mirrors prep/brief.py reaction_day)
  EP.reactionDay = (q) => {
    const d = EP.d(q.reported);
    if (q.report_time !== "pre-market") d.setDate(d.getDate() + 1);
    while (d.getDay() === 0 || d.getDay() === 6) d.setDate(d.getDate() + 1);
    return d;
  };

  // works on public data too: anything from Alpha Vantage (quarters, prices) may be absent
  EP.stats = (c) => {
    const Q = c.quarters || [], qs = Q.filter((q) => q.surprise_pct != null);
    const moves = Q.map((q) => q.week_move_pct).filter((m) => m != null && Math.abs(m) < 40);
    const inc = c.income, n = inc.length - 1;
    const p = c.prices || [], last = p.length ? p[p.length - 1][1] : null;
    const yearAgo = p.length ? p[Math.max(0, p.length - 53)][1] : null;
    const e0 = inc[n].eps != null ? inc[n] : null;  // fiscal Q4 EPS isn't filed as a quarter
    const base = { rev: inc[n].rev, revYoy: EP.yoy(inc, n), opMargin: EP.margin(inc[n]), q: inc[n].q,
      opMarginPrev: inc[n - 4] ? EP.margin(inc[n - 4]) : null, gaapEps: e0?.eps ?? null, gaapEpsQ: e0?.q ?? null,
      netMargin: inc[n].ni != null && inc[n].rev ? (inc[n].ni / inc[n].rev) * 100 : null,
      // % change is only meaningful between two profits; a loss on either side shows as "–"
      niYoy: inc[n - 4] && inc[n].ni > 0 && inc[n - 4].ni > 0 ? (inc[n].ni / inc[n - 4].ni - 1) * 100 : null };
    if (!Q.length) return base;
    return { ...base,
      beats: qs.filter((q) => q.surprise_pct > 0).length, n: qs.length,
      ups: moves.filter((m) => m > 0).length, nMoves: moves.length,
      avgAbsMove: moves.length ? moves.reduce((a, m) => a + Math.abs(m), 0) / moves.length : null,
      lastMove: Q[0].week_move_pct, lastSurprise: Q[0].surprise_pct,
      price: last, priceAsOf: p.length ? p[p.length - 1][0] : null, chg1y: last ? (last / yearAgo - 1) * 100 : null,
    };
  };

  // round axis ticks: 1/2/2.5/5 x 10^n
  EP.niceTicks = (lo, hi, n = 4) => {
    const raw = (hi - lo) / n, p = Math.pow(10, Math.floor(Math.log10(raw)));
    const step = [1, 2, 2.5, 5, 10].map((m) => m * p).find((s) => s >= raw);
    const out = [];
    for (let v = Math.ceil(lo / step) * step; v <= hi + 1e-9; v += step) out.push(+v.toFixed(6));
    return out;
  };
  EP.titleCase = (s) => (s === s.toUpperCase() ? s.toLowerCase().replace(/\b[a-z]/g, (m) => m.toUpperCase()).replace(/\bInc\b(?!\.)/, "Inc.").replace(/\bCorp\b(?!\.)/, "Corp.") : s);


  // ---- prep helpers ----------------------------------------------------------------
  EP.FINANCIAL = /bank|broker|dealer|insurance|financ|savings|credit/i;

  // stock move since the week of the last report
  EP.sinceLast = (c) => {
    const q = c.quarters[0];
    if (!q?.reported) return null;
    const p = c.prices, i = p.findIndex((x) => x[0] >= q.reported);
    if (i < 1) return null;
    return { pct: (p[p.length - 1][1] / p[i - 1][1] - 1) * 100, since: q.reported };
  };

  // the company's next-quarter EPS guide, and whether the AV consensus is on a comparable basis
  EP.epsGuide = (c) => {
    const rows = (c.guidance || []).filter((r) => r.horizon === "next_quarter" && /EPS|earnings per share/i.test(r.metric) && r.unit === "$");
    const g = rows.find((r) => /non-GAAP|adjusted/i.test(r.basis + r.metric)) || rows[0];
    if (!g) return null;
    const est = c.next?.av_est ?? null;  // absent on the public site
    const comparable = est != null && est >= g.low * 0.85 && est <= g.high * 1.15;
    return { ...g, est, comparable, mid: (g.low + g.high) / 2 };
  };

  // one-line range bar: company range, midpoint tick, consensus dot
  EP.rangeBar = (g, o = {}) => {
    const W = o.w || 280, H = 54, P = 26;
    const pad = (g.high - g.low || Math.abs(g.mid) * 0.1) * 0.25;
    const lo = Math.min(g.low, g.est ?? g.low) - pad, hi = Math.max(g.high, g.est ?? g.high) + pad;
    const x = (v) => P + ((v - lo) / (hi - lo)) * (W - 2 * P);
    const out = [`<svg class="chart rb" viewBox="0 0 ${W} ${H}" role="img" aria-label="Guidance range and consensus">`,
      `<rect x="${x(g.low)}" y="24" width="${Math.max(2, x(g.high) - x(g.low))}" height="12" rx="2" class="rng"/>`,
      `<line x1="${x(g.mid)}" x2="${x(g.mid)}" y1="21" y2="39" class="mid"/>`,
      `<text x="${x(g.low)}" y="51" text-anchor="middle" class="rbt">${EP.eps(g.low)}</text>`,
      `<text x="${x(g.high)}" y="51" text-anchor="middle" class="rbt">${EP.eps(g.high)}</text>`];
    if (g.comparable) out.push(`<path d="M${x(g.est)} 22 l-5 -7 h10 z" class="est"><title>Consensus ${EP.eps(g.est)}</title></path>`,
      `<text x="${x(g.est)}" y="11" text-anchor="middle" class="rbt e">${EP.eps(g.est)} consensus</text>`);
    out.push("</svg>");
    return out.join("");
  };

  // ---- trend tiles: 12 quarters of the ratios that matter for this company ----------
  EP.trendSeries = (c) => {
    const inc = c.income, fin = EP.FINANCIAL.test(c.sic || "");
    const ratio = (k) => inc.map((r) => (r[k] != null && r.rev ? (r[k] / r.rev) * 100 : null));
    const s = [{ label: "Revenue growth, y/y", v: inc.map((_, i) => EP.yoy(inc, i)) }];
    if (fin) s.push({ label: "Net margin", v: ratio("ni") });
    else {
      if (inc.some((r) => r.gp)) s.push({ label: "Gross margin", v: ratio("gp") });
      s.push({ label: "Operating margin", v: ratio("op") });
      if (inc.filter((r) => r.rnd).length > 6) s.push({ label: "R&D, % of revenue", v: ratio("rnd"), invert: true });
      else if (inc.filter((r) => r.sga).length > 6) s.push({ label: "SG&A, % of revenue", v: ratio("sga"), invert: true });
    }
    return s.map((x) => ({ ...x, v: x.v.slice(-12), q: inc.map((r) => r.q).slice(-12) }));
  };

  EP.tile = (t, o = {}) => {
    const W = o.w || 220, H = o.h || 58, P = 4;
    const pts = t.v.map((v, i) => [i, v]).filter((p) => p[1] != null);
    if (pts.length < 2) return "";
    const vs = pts.map((p) => p[1]), lo = Math.min(...vs), hi = Math.max(...vs);
    const i0 = pts[0][0], i1 = pts[pts.length - 1][0];
    const x = (i) => P + ((i - i0) / (i1 - i0 || 1)) * (W - 2 * P), y = (v) => P + 4 + (1 - (v - lo) / (hi - lo || 1)) * (H - 2 * P - 8);
    const last = pts[pts.length - 1], ago = t.v[last[0] - 4];
    const d = ago != null ? last[1] - ago : null;
    const good = d == null || t.invert ? "" : d >= 0 ? "up" : "down";  // cost ratios: no good/bad colour
    const path = pts.map((p, k) => (k ? "L" : "M") + x(p[0]).toFixed(1) + " " + y(p[1]).toFixed(1)).join("");
    const zero = lo < 0 && hi > 0 ? `<line x1="${P}" x2="${W - P}" y1="${y(0)}" y2="${y(0)}" class="zero"/>` : "";
    return `<div class="tile"><div class="tl">${t.label}</div>
      <div class="tv num">${EP.pct(last[1], 1, /growth/.test(t.label))}<span class="td ${good}">${d == null ? "" : (d >= 0 ? "+" : "−") + Math.abs(d).toFixed(1) + "pp y/y"}</span></div>
      <svg class="chart" viewBox="0 0 ${W} ${H}" aria-hidden="true">${zero}<path class="tline" d="${path}"/>
      ${ago != null ? `<circle cx="${x(last[0] - 4)}" cy="${y(ago)}" r="3.6" class="tago"/>` : ""}<circle cx="${x(last[0])}" cy="${y(last[1])}" r="3.2" class="tlast"/></svg>
      <div class="tx num"><span>${EP.qLabel(t.q[pts[0][0]])}</span><span>${EP.qLabel(t.q[last[0]])}</span></div></div>`;
  };

  // ---- call arc: every turn of the call, width = words, height = AV sentiment score ----
  EP.callArc = (c, o = {}) => {
    const a = c.call;
    if (!a) return "";
    const W = o.w || 760, H = o.h || 130, T = 18, B = 24, L = 30, R = 6;
    const segs = a.segments.filter((s) => s.role !== "operator");
    const total = segs.reduce((t, s) => t + s.words, 0);
    const y = (v) => T + (1 - v) * (H - T - B);
    const out = [`<svg class="chart arc" viewBox="0 0 ${W} ${H}" role="img" aria-label="Call sentiment by speaker turn">`];
    [0, 0.5, 1].forEach((v) => out.push(`<line x1="${L}" x2="${W - R}" y1="${y(v)}" y2="${y(v)}" class="grid"/><text x="${L - 4}" y="${y(v) + 4}" text-anchor="end" class="tick">${v}</text>`));
    // every turn gets at least MINW px so short questions stay visible and clickable
    const MINW = 5, span = W - L - R, extra = span - MINW * segs.length;
    let cx = L, qaX = null;
    segs.forEach((s) => {
      const w = MINW + Math.max(0, extra) * (s.words / total);
      if (s.i >= a.qa_start && qaX == null) qaX = cx;
      const h = Math.max(3, H - B - y(s.sentiment));
      out.push(`<g class="seg ${s.role}" data-seg="${s.i}"><title>${esc(s.speaker)} (${esc(s.title)}) · sentiment ${s.sentiment} · ${s.words} words</title>`,
        `<rect x="${cx.toFixed(1)}" y="${(H - B - h).toFixed(1)}" width="${(w - 1).toFixed(1)}" height="${h.toFixed(1)}"/>`,
        `<rect x="${cx.toFixed(1)}" y="${H - B + 2}" width="${(w - 1).toFixed(1)}" height="5" class="who"/>`,
        `<rect x="${cx.toFixed(1)}" y="${T}" width="${w.toFixed(1)}" height="${H - B - T + 7}" fill="transparent"/></g>`);
      cx += w;
    });
    if (qaX != null) out.push(`<line x1="${qaX}" x2="${qaX}" y1="${T - 6}" y2="${H - B}" class="qa"/><text x="${qaX + 4}" y="${T - 6}" class="tick">Q&amp;A →</text>`,
      `<text x="${L}" y="${T - 6}" class="tick">Prepared remarks</text>`);
    out.push(`<text x="${L}" y="${H - 2}" class="tick">start of call</text><text x="${W - R}" y="${H - 2}" text-anchor="end" class="tick">end · bar width = length of turn</text></svg>`);
    return out.join("");
  };

  // tone summary: average sentiment, exec prepared vs exec in Q&A vs analysts
  EP.callTone = (c) => {
    const a = c.call;
    if (!a) return null;
    const avg = (f) => { const s = a.segments.filter(f); const w = s.reduce((t, x) => t + x.words, 0); return w ? s.reduce((t, x) => t + x.sentiment * x.words, 0) / w : null; };
    return { prepared: avg((s) => s.role === "exec" && s.i < a.qa_start), answers: avg((s) => s.role === "exec" && s.i >= a.qa_start),
      analysts: avg((s) => s.role === "analyst"), turns: a.segments.filter((s) => s.role === "analyst").length };
  };

  // ---- price line with earnings markers ---------------------------------------
  EP.priceChart = (c, o = {}) => {
    const W = o.w || 720, H = o.h || 260, L = 8, R = 54, T = 26, B = 22;
    const pts = c.prices.map(([d, v]) => [EP.d(d), v]);
    const t0 = pts[0][0], nextD = c.next ? EP.d(c.next.date) : null;
    const t1 = nextD && nextD > pts[pts.length - 1][0] ? new Date(+nextD + 10 * 864e5) : pts[pts.length - 1][0];
    const vs = pts.map((p) => p[1]);
    let lo = Math.min(...vs), hi = Math.max(...vs);
    const pad = (hi - lo) * 0.08; lo = Math.max(0, lo - pad); hi += pad;
    const x = (d) => L + ((d - t0) / (t1 - t0)) * (W - L - R);
    const y = (v) => T + (1 - (v - lo) / (hi - lo)) * (H - T - B);
    const out = [`<svg class="chart" viewBox="0 0 ${W} ${H}" role="img" aria-label="${esc(c.ticker)} weekly close with earnings reports">`];
    // grid: round $ ticks on the right
    EP.niceTicks(lo, hi, 4).forEach((v) => {
      out.push(`<line x1="${L}" x2="${W - R}" y1="${y(v)}" y2="${y(v)}" class="grid"/>`,
        `<text x="${W - R + 6}" y="${y(v) + 4}" class="tick">$${v >= 10 || v === 0 ? Math.round(v).toLocaleString("en-US") : v.toFixed(2)}</text>`);
    });
    // quarter ticks along the bottom, year on January
    for (let d = new Date(t0.getFullYear(), Math.ceil((t0.getMonth() + 1) / 3) * 3, 1); d < t1; d = new Date(d.getFullYear(), d.getMonth() + 3, 1)) {
      const lab = d.getMonth() === 0 ? String(d.getFullYear()) : d.toLocaleDateString("en-US", { month: "short" });
      out.push(`<line x1="${x(d)}" x2="${x(d)}" y1="${H - B}" y2="${H - B + 4}" class="grid"/>`,
        `<text x="${x(d)}" y="${H - 6}" text-anchor="middle" class="tick${d.getMonth() === 0 ? " yr" : ""}">${lab}</text>`);
    }
    // earnings markers
    c.quarters.forEach((q) => {
      const d = EP.reactionDay(q);
      if (d < t0) return;
      const m = q.week_move_pct, cls = m == null ? "" : m >= 0 ? "up" : "down";
      const near = pts.reduce((a, p) => (Math.abs(p[0] - d) < Math.abs(a[0] - d) ? p : a));
      out.push(`<line x1="${x(d)}" x2="${x(d)}" y1="${T - 4}" y2="${H - B}" class="mark"/>`,
        `<circle cx="${x(near[0])}" cy="${y(near[1])}" r="4.5" class="dot ring ${cls}"><title>Reported ${EP.fmtDate(q.reported, { month: "short", day: "numeric", year: "numeric" })}: EPS surprise ${EP.pct(q.surprise_pct)}, report week ${EP.pct(m)}</title></circle>`,
        `<text x="${x(d)}" y="${T - 8}" text-anchor="middle" class="pill ${cls}">${EP.pct(m, 0)}</text>`);
    });
    // line
    out.push(`<path class="line" d="${pts.map((p, i) => (i ? "L" : "M") + x(p[0]).toFixed(1) + " " + y(p[1]).toFixed(1)).join("")}"/>`);
    const lp = pts[pts.length - 1];
    out.push(`<circle cx="${x(lp[0])}" cy="${y(lp[1])}" r="3" class="dot"/>`);
    if (nextD && nextD > lp[0]) {
      out.push(`<line x1="${x(nextD)}" x2="${x(nextD)}" y1="${T - 4}" y2="${H - B}" class="next"/>`,
        `<text x="${x(nextD) - 4}" y="${H - B - 6}" text-anchor="end" class="next-label">next ${EP.fmtDate(c.next.date)}</text>`);
    }
    out.push("</svg>");
    return out.join("");
  };

  // ---- revenue bars + operating margin ---------------------------------------------
  EP.revenueChart = (c, o = {}) => {
    const W = o.w || 520, H = o.h || 240, L = 8, R = 40, T = 40, B = 24;
    const inc = c.income.slice(-(o.n || 8));
    const off = c.income.length - inc.length;
    const max = Math.max(...inc.map((r) => r.rev || 0)) * 1.02;
    const bw = (W - L - R) / inc.length;
    const y = (v) => T + (1 - v / max) * (H - T - B);
    const margins = inc.map((r) => EP.margin(r));
    const mv = margins.filter((m) => m != null);
    const mMax = Math.ceil(Math.max(20, ...mv) / 20) * 20, mMin = Math.min(0, Math.floor(Math.min(...mv) / 20) * 20);
    const ym = (m) => T + (1 - (m - mMin) / (mMax - mMin)) * (H - T - B);
    const out = [`<svg class="chart" viewBox="0 0 ${W} ${H}" role="img" aria-label="Quarterly revenue and operating margin">`];
    out.push(`<line x1="${L}" x2="${W - R}" y1="${H - B}" y2="${H - B}" class="grid"/>`);
    // right axis: operating margin %
    for (let m = mMin; m <= mMax; m += 20) out.push(`<text x="${W - R + 6}" y="${ym(m) + 4}" class="mlabel">${m}%</text>`);
    inc.forEach((r, i) => {
      const bx = L + i * bw + bw * 0.18, w = bw * 0.64, last = i === inc.length - 1;
      const g = EP.yoy(c.income, i + off);
      out.push(`<rect x="${bx}" y="${y(r.rev || 0)}" width="${w}" height="${H - B - y(r.rev || 0)}" class="bar${last ? " last" : ""}"><title>${EP.qLabel(r.q)}: revenue ${EP.money(r.rev)}, y/y ${EP.pct(g)}, operating margin ${EP.pct(EP.margin(r), 1, false)}</title></rect>`,
        `<text x="${bx + w / 2}" y="${H - 8}" text-anchor="middle" class="tick">${EP.qLabel(r.q)}</text>`);
      // y/y growth in a fixed band above the plot, clear of the bars and the margin line
      if (g != null) out.push(`<text x="${bx + w / 2}" y="${T - 6}" text-anchor="middle" class="val ${g >= 0 ? "up" : "down"}">${EP.pct(g, 0)}</text>`);
    });
    const mp = margins.map((m, i) => (m == null ? null : [L + i * bw + bw / 2, ym(m)])).filter(Boolean);
    if (mp.length > 1) {
      out.push(`<path class="mline" d="${mp.map((p, i) => (i ? "L" : "M") + p[0].toFixed(1) + " " + p[1].toFixed(1)).join("")}"/>`);
      mp.forEach((p) => out.push(`<circle cx="${p[0]}" cy="${p[1]}" r="2.5" class="mdot"/>`));
    }
    out.push(`<text x="${L}" y="12" class="legend">Bars: revenue · top row: y/y growth  ·  <tspan class="lg-m">Line: operating margin (right axis)</tspan></text>`);
    out.push("</svg>");
    return out.join("");
  };

  // ---- 8-quarter beat strip (oldest left) --------------------------------------------
  EP.beatStrip = (c, o = {}) => {
    const qs = c.quarters.slice().reverse();
    const W = o.w || 520, cw = W / qs.length, H = 92;
    const out = [`<svg class="chart" viewBox="0 0 ${W} ${H}" role="img" aria-label="EPS surprise and report-week move, last 8 quarters">`];
    qs.forEach((q, i) => {
      const s = q.surprise_pct, m = q.week_move_pct, x = i * cw;
      out.push(`<rect x="${x + 2}" y="2" width="${cw - 4}" height="30" rx="3" class="cell ${s == null ? "" : s > 0 ? "beat" : "miss"}"><title>${EP.qLabel(q.quarter_end)}: AV EPS ${EP.eps(q.eps)} vs est ${EP.eps(q.eps_est)}</title></rect>`,
        `<text x="${x + cw / 2}" y="22" text-anchor="middle" class="cell-t">${EP.pct(s, 0)}</text>`,
        `<rect x="${x + 2}" y="36" width="${cw - 4}" height="30" rx="3" class="cell2 ${m == null ? "" : m >= 0 ? "up" : "down"}"></rect>`,
        `<text x="${x + cw / 2}" y="56" text-anchor="middle" class="cell-t2">${m == null ? "–" : (m >= 0 ? "▲" : "▼") + Math.abs(m).toFixed(0) + "%"}</text>`,
        `<text x="${x + cw / 2}" y="84" text-anchor="middle" class="tick">${EP.qLabel(q.quarter_end)}</text>`);
    });
    out.push("</svg>");
    return out.join("");
  };

  // ---- report-week moves on one axis (board) ----------------------------------------
  EP.moveDots = (c, max = 30, o = {}) => {
    const W = o.w || 220, H = 34, P = 6;
    const x = (m) => P + ((Math.max(-max, Math.min(max, m)) + max) / (2 * max)) * (W - 2 * P);
    const st = EP.stats(c);
    const out = [`<svg class="chart" viewBox="0 0 ${W} ${H}" role="img" aria-label="Report-week moves">`,
      `<rect x="${x(-st.avgAbsMove)}" y="8" width="${x(st.avgAbsMove) - x(-st.avgAbsMove)}" height="18" class="band"/>`,
      `<line x1="${P}" x2="${W - P}" y1="17" y2="17" class="grid"/>`];
    for (let g = -20; g <= 20; g += 10) if (g) out.push(`<line x1="${x(g)}" x2="${x(g)}" y1="10" y2="24" class="grid"/>`);
    out.push(`<line x1="${x(0)}" x2="${x(0)}" y1="6" y2="28" class="zero"/>`);
    c.quarters.forEach((q, i) => {
      const m = q.week_move_pct;
      if (m == null) return;
      out.push(`<circle cx="${x(m)}" cy="17" r="${i === 0 ? 5 : 3.5}" class="dot ${m >= 0 ? "up" : "down"}${i === 0 ? " latest" : ""}"><title>${EP.qLabel(q.quarter_end)}: ${EP.pct(m)}</title></circle>`);
    });
    out.push("</svg>");
    return out.join("");
  };

  // quarterly revenue as small bars (public-safe: SEC XBRL), latest bar highlighted
  EP.revBars = (c, o = {}) => {
    const W = o.w || 96, H = o.h || 28, inc = c.income.slice(-(o.n || 8)).filter((r) => r.rev != null);
    if (!inc.length) return "";
    const max = Math.max(...inc.map((r) => r.rev)), bw = W / inc.length;
    return `<svg class="spark" viewBox="0 0 ${W} ${H}" role="img" aria-label="Quarterly revenue, last ${inc.length} quarters"><title>Quarterly revenue, last ${inc.length} quarters</title>${inc.map((r, i) =>
      `<rect x="${(i * bw + 1).toFixed(1)}" y="${(H - (r.rev / max) * (H - 2)).toFixed(1)}" width="${(bw - 2).toFixed(1)}" height="${((r.rev / max) * (H - 2)).toFixed(1)}" class="${i === inc.length - 1 ? "rb-last" : "rb"}"/>`).join("")}</svg>`;
  };

  EP.sparkline = (c, o = {}) => {
    if (!c.prices?.length) return EP.revBars(c, o);
    const W = o.w || 120, H = o.h || 32, p = c.prices.slice(-(o.weeks || 52));
    const vs = p.map((x) => x[1]), lo = Math.min(...vs), hi = Math.max(...vs);
    const x = (i) => (i / (p.length - 1)) * (W - 4) + 2, y = (v) => 2 + (1 - (v - lo) / (hi - lo || 1)) * (H - 4);
    const up = vs[vs.length - 1] >= vs[0];
    return `<svg class="spark" viewBox="0 0 ${W} ${H}" aria-hidden="true"><line x1="2" x2="${W - 2}" y1="${y(vs[0]).toFixed(1)}" y2="${y(vs[0]).toFixed(1)}" class="base"/><path class="${up ? "up" : "down"}" d="${p.map((q, i) => (i ? "L" : "M") + x(i).toFixed(1) + " " + y(q[1]).toFixed(1)).join("")}"/></svg>`;
  };
})();
