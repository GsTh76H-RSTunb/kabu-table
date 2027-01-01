// 📋 銘柄リスト(2026-12-31)。オンプレ版の list_hub.py と同じ表を、アプリの中で切り替え・絞り込み・並べ替え・比較する。
// データは list_hub.pwa_data()。列の値・色・絞り込みの当てはまりはMacで計算ずみで、ここでは並べるだけ。
"use strict";
let HV = [], HN = 0, HIO = null, HC = null;   // 今の並び(行)・描いた数・見張り・カードのHTML
const HSEL = [];                              // 選んだ銘柄(比べる用。覚えない)
const HMAP = new Map();
const hs = () => { const p = per("list"); p.hv = p.hv || {}; p.hsub = p.hsub || {}; p.f = p.f || {}; return p; };
const hcol = (n) => cur.cols.findIndex((c) => c.n === n);
const hval = (r, n) => { const i = hcol(n); return i < 0 ? null : r.v[i]; };
const G_ = "#2e9e5b", R_ = "#d9534f", O_ = "#e08a1e";

function hubInit() {
  if (!cur._g) { cur._g = {}; HMAP.clear(); cur.rows.forEach((r) => HMAP.set(r.c, r)); }
  const mk = hubM().k;
  if (!cur._g[mk]) {
    const has = new Set(); cur.rows.forEach((r) => { if (r.m === mk) r.f.forEach((c) => has.add(c)); });
    cur._g[mk] = cur.dg.map((g) => ({ ...g, opts: g.opts.filter((o) => has.has(o[1])) })).filter((g) => g.opts.length);
  }
  cur.groups = cur._g[mk];
}
function hubM() { return cur.mks.find((m) => m.k === ST.mk) || cur.mks[0]; }      // 日本株と米国株は混ぜない
function hubList() { const p = hs(), a = hubM().lists; return a.find((l) => l.n === p.hl) || a[0]; }
function hubSub(l) { const p = hs(); if (!l.s.length) return null; return l.s.find((x) => x.n === p.hsub[l.n]) || l.s.find((x) => x.c.length <= 200) || l.s[0]; }
const hname = (n) => n === "10区分" ? "セクター" : n === "推移" ? "推移(60日)" : hubM().k === "US" ? n.replace("(億円)", "(億ドル)") : n;
function hubView(l) { const p = hs(), m = hubM(), v = p.hv[m.k + l.n]; return (v && (m.views[v] || v === "🔧 自分で選ぶ")) ? v : m.first[l.n]; }
function hubBase() { const l = hubList(), s = hubSub(l); return (s ? s.c : l.c).map((c) => HMAP.get(c)).filter(Boolean); }
function hubCompute() {
  const p = hs(), l = hubList(), s = hubSub(l), ks = words(p.q), gs = fgroups(p.f);
  const qbase = hubBase().filter((r) => ks.every((k) => r.q.includes(k)));
  let v = gs.length ? qbase.filter((r) => fhit(r, gs)) : qbase;
  const so = p.hso;
  const i = so ? hcol(so[0]) : -1;
  if (so && (i >= 0 || so[0] === "銘柄")) {
    const od = (cur.ord || {})[so[0]];      // 結論・セクターは、決まった順で(名前の順にしない)
    const f = (r) => i < 0 ? r.c : od ? (od.includes(r.v[i]) ? od.indexOf(r.v[i]) : null) : cur.cols[i].k === "spark" ? (r.sp.length ? r.sp[r.sp.length - 1] / r.sp[0] : null) : r.v[i];
    const e = (r) => { const x = f(r); return x === null || x === undefined || x === ""; };
    const a = v.filter((r) => !e(r)), b = v.filter(e);
    a.sort((x, y) => { const m = f(x), n = f(y), c = typeof m === "string" ? m.localeCompare(n, "ja") : m - n; return so[1] ? -c : c; });
    v = a.concat(b);
  } else if (s && s.g && Object.keys(s.g).length) {      // ポートフォリオの見出しごとにまとめる
    const ord = [...new Set(s.c.map((c) => s.g[c] || ""))];
    v = v.map((r, n) => [r, n]).sort((a, b) => ord.indexOf(s.g[a[0].c] || "") - ord.indexOf(s.g[b[0].c] || "") || a[1] - b[1]).map((x) => x[0]);
  }
  return { v, qbase };
}
function hubSortable(k, rows) { const i = hcol(k); return i >= 0 && rows.some((r) => r.v[i] !== null && r.v[i] !== undefined && r.v[i] !== ""); }
function hubCols(view, rows) {
  const p = hs(); let names = view === "🔧 自分で選ぶ" ? (p.hcols && p.hcols.length ? p.hcols : hubM().views["📌 まとめ"]) : hubM().views[view];
  const keep = new Set(["結論", "推移", "株価"]);
  if (innerWidth < 700 && view !== "📌 まとめ" && view !== "🔧 自分で選ぶ" && names.includes("きょう見る理由")) names = names.filter((n) => n !== "きょう見る理由"), names.splice(4, 0, "きょう見る理由");   // スマホでは、数字を先に
  return names.map((n) => hcol(n)).filter((i) => i >= 0).filter((i) => {      // 全部空の列は出さない
    const c = cur.cols[i];
    return c.k === "spark" || keep.has(c.n) || rows.some((r) => r.v[i] !== null && r.v[i] !== "");
  });
}
function hnum(c, x) {
  if (x === null || x === undefined || x === "") return "";
  const o = c.d < 0 ? { maximumFractionDigits: 1 } : { minimumFractionDigits: c.d, maximumFractionDigits: c.d };
  return (c.sg && x > 0 ? "+" : "") + Number(x).toLocaleString("ja-JP", o) + c.u;
}
function hcolor(c, x) {
  if (x === null || x === "" || x === undefined) return "";
  if (c.n === "前日比%" && Math.abs(x) < .05) return "";
  if (c.co && x !== 0) return x > 0 ? G_ : R_;
  if (c.n === "損切りまであと%") return x <= 0 ? R_ : x <= 3 ? O_ : "";
  if (c.n === "結論") return cur.word[x] || "";
  if (c.n === "判定") return { "🔴": R_, "🟠": O_, "🟢": G_ }[[...String(x)][0]] || "";
  return "";
}
function hspark(sp, w, h) {
  if (!sp || sp.length < 2) return "";
  const a = Math.min(...sp), b = Math.max(...sp), k = b > a ? (h - 3) / (b - a) : 0;
  return `<svg width="${w}" height="${h}" viewBox="0 0 ${w} ${h}"><polyline fill="none" stroke="#5b9bff" stroke-width="1.3" points="${sp.map((v, i) => `${(i * (w - 2) / (sp.length - 1) + 1).toFixed(1)},${(h - 1.5 - (v - a) * k).toFixed(1)}`).join(" ")}"/></svg>`;
}
function hcell(c, r, i) {
  if (c.k === "spark") return `<span class="hc">${hspark(r.sp, 76, 22)}</span>`;
  const x = r.v[i], col = hcolor(c, x);
  if (c.k === "txt") return `<span class="hc tx"${col ? ` style="color:${col};font-weight:700"` : ""}>${esc(x)}</span>`;
  if (c.n === "前日比%" && Math.abs(x) >= .05) return `<span class="hc nu" style="color:var(--${x > 0 ? "up" : "dn"});font-weight:700;background:rgba(${x > 0 ? "33,195,84" : "255,75,75"},${Math.min(.12 + Math.abs(x) / 14, .45).toFixed(2)})">${hnum(c, x)}</span>`;
  const bar = c.max && x !== null ? `;background:linear-gradient(90deg,rgba(76,141,255,.28) ${Math.max(0, Math.min(100, x / c.max * 100)).toFixed(0)}%,transparent 0)` : "";
  return `<span class="hc nu" style="${col ? "color:" + col : ""}${bar}">${hnum(c, x)}</span>`;
}

function hubRender(restore) {
  hubInit();
  const p = hs(), l = hubList(), s = hubSub(l), view = hubView(l), scr = $("#scr");
  if (HIO) { HIO.disconnect(); HIO = null; }
  const { v, qbase } = hubCompute();
  HV = v; HN = 0;
  const card = p.hshape === "c", idx = hubCols(view, v);
  const b = (on, attr, t) => `<button class="btn${on ? " on" : ""}" ${attr}>${t}</button>`;
  const vs = Object.keys(hubM().views).concat(["🔧 自分で選ぶ"]);
  const help = l.s.length && s && hubM().help[s.n] ? `<div class="hnote">${esc(hubM().help[s.n])}</div>` : "";
  const top = `<div class="pin hub">
    ${mkRow()}
    <div class="hrw">${hubM().lists.map((x) => b(x === l, `data-hl="${esc(x.n)}"`, esc(x.t || x.n) + (x.s.length ? "" : ` <i>${x.c.length}</i>`))).join("")}</div>
    ${l.s.length ? `<div class="hrw sb">${l.s.map((x) => b(x === s, `data-hs="${esc(x.n)}"`, `${esc(x.n)} <i>${x.c.length}${x.d ? `(${x.d > 0 ? "+" : ""}${x.d})` : ""}</i>`)).join("")}</div>${help}` : ""}
    ${hubM().top[l.n] || ""}
    <div class="hrw vw">${vs.map((x) => b(x === view, `data-hv="${esc(x)}"`, esc(x))).join("")}</div>
    ${cur.vtop[view] || ""}
    ${toolRow(view === "🔧 自分で選ぶ" ? b(false, 'data-hk="1"', "🔧 項目を選ぶ") : "")}
    ${chipRow(qbase)}${fsumRow()}
    <div class="hnote"><b>${v.length}銘柄</b>${v.length < hubBase().length ? `(全${hubBase().length}のうち)` : ""}・${card ? "カードを押すとカルテ" : "行を押すとカルテ・見出しで並べ替え・左の□で比べる"}</div></div>`;
  const foot = `<div id="hsent" class="more2"></div>${(l.n === "💼 保有" && hubM().k === "JP" && cur.tools) ? `<div class="pin"><details class="exp"><summary>🧮 持ち株の道具(株数を変えたら・作戦を比べる・決めた値段)</summary><div class="expb">${cur.tools}</div></details></div>` : ""}${hubM().foot[l.n] ? `<div class="pin">${hubM().foot[l.n]}</div>` : ""}
    <div class="pin foot">${hubM().k === "JP" ? "★・メモ・段階・ポートフォリオに入れるのは、カルテの上の「Macに送る」から。" : ""}保有の登録・ポートフォリオの作成や取り込みはオンプレ版で。</div>`;
  if (card) scr.innerHTML = top + `<div id="hbody" class="cgrid ${ST.sz}"></div>` + foot;
  else {
    const so = p.hso || [];
    const tm = "9.4rem " + idx.map((i) => cur.cols[i].w + "rem").join(" ");
    const ar = (n) => so[0] === n ? (so[1] ? " ↓" : " ↑") : "";
    scr.innerHTML = top + `<div class="mxw"><div id="hbody" class="hbd" style="--ht:${tm}"><div class="hr hh"><span class="hc nm" data-ho="銘柄">銘柄${ar("銘柄")}</span>${idx.map((i) => { const c = cur.cols[i]; return `<span class="hc${c.k === "num" ? " nu" : ""}${so[0] === c.n ? " on" : ""}" data-ho="${esc(c.n)}">${esc(hname(c.n))}${ar(c.n)}</span>`; }).join("")}</div></div></div>` + foot;
  }
  scr._idx = idx;
  hubBar();
  if (!v.length) { $("#hsent").textContent = hubBase().length ? "当てはまる銘柄がありません。条件をゆるめてください。" : l.n === "👀 きょう見る" ? "きょう見る理由がある銘柄はありません" : "銘柄がありません"; }
  else {
    if (card && !HC) { hubCards(); return; }
    hubMore();
    HIO = new IntersectionObserver((es) => { if (es.some((x) => x.isIntersecting)) hubMore(); }, { root: scr, rootMargin: "900px" });
    HIO.observe($("#hsent"));
  }
  if (restore !== false) {
    const y = p.y || 0; let g = 0;
    while (HN < HV.length && scr.scrollHeight < y + scr.clientHeight * 2 && g++ < 100) hubMore();
    requestAnimationFrame(() => { scr.scrollTop = y; scr.scrollLeft = p.x || 0; });
  }
}
async function hubCards() {
  $("#hsent").textContent = "カードを読み込み中…";
  try { HC = await fetchBin(INDEX.hubcards); } catch (e) { HC = { h: {}, f: {} }; toast("くわしいカードを読めなかったので、簡単なカードで出します。電波のある所で開き直してください。"); }
  if (cur && cur.kind === "hub") hubRender(false);
}
// くわしいカードは、保有・お気に入り・ポートフォリオの銘柄だけMacで作ってある。ほかの銘柄は、表の数字から同じ形のカードをここで作る(2027-01-01)
function hubCard(r) {
  const g = (n) => { const v = hval(r, n); return v === null || v === undefined || v === "" ? null : v; }, N_ = "#8a8f98", us = r.m === "US";
  const w = g("結論"), wc = (cur.word || {})[w] || N_, px = g("株価"), ch = g("前日比%"), buy = g("買い合計"), ex = g("エグジット点");
  const f = (v, d) => Number(v).toLocaleString("ja-JP", { minimumFractionDigits: d, maximumFractionDigits: d });
  const pill = (t, c) => `<span style="display:inline-block;font-size:.74rem;font-weight:700;color:${c};background:${c}22;padding:1px 7px;border-radius:8px;margin:2px 4px 2px 0;white-space:nowrap">${esc(t)}</span>`;
  const bar = (t, v, m, c) => `<div>${t} ${f(v, 0)}/${m}<div style="height:6px;border-radius:3px;background:rgba(128,128,128,.22)"><div style="width:${Math.max(0, Math.min(100, v / m * 100)).toFixed(0)}%;height:100%;border-radius:3px;background:${c}"></div></div></div>`;
  const os = (v) => v <= 25 ? G_ : v >= 75 ? R_ : N_, ps = [];
  if (g("RSI") !== null) ps.push(pill("RSI " + f(g("RSI"), 0), os(g("RSI"))));
  if (g("StochRSI") !== null) ps.push(pill("StRSI " + f(g("StochRSI"), 0), os(g("StochRSI"))));
  if (g("制度倍率") !== null) ps.push(pill("倍率 " + f(g("制度倍率"), 2), g("制度倍率") <= 5 ? G_ : O_));
  if (g("PBRの位置%") !== null) ps.push(pill("PBR 下位" + f(g("PBRの位置%"), 0) + "%", g("PBRの位置%") <= 20 ? G_ : g("PBRの位置%") >= 80 ? R_ : N_));
  if (g("理論乖離%") !== null) ps.push(pill("理論株価まで " + (g("理論乖離%") > 0 ? "+" : "") + f(g("理論乖離%"), 0) + "%", g("理論乖離%") >= 10 ? G_ : g("理論乖離%") <= -10 ? O_ : N_));
  if (g("10区分") !== null) ps.push(pill(String(g("10区分")).replace(/\(.*$/, ""), "#8e5bd9"));
  return `<div style="padding:.55rem .8rem;border-radius:12px;background:rgba(128,128,128,.08);border:1px solid rgba(128,128,128,.2);border-left:4px solid ${wc}">
    <div style="display:flex;justify-content:space-between;align-items:baseline;gap:.4rem"><span style="font-weight:800;white-space:nowrap;overflow:hidden;text-overflow:ellipsis">${esc(r.c)} ${esc(r.n)}</span><span style="font-size:.78rem;font-weight:800;color:${wc};white-space:nowrap">${esc(w || "")}</span></div>
    <div class="vdr" style="color:${wc}">${esc(g("結論の理由") || "")}</div>
    <div style="display:flex;align-items:baseline;gap:.4rem;margin:.1rem 0 .25rem"><span style="font-size:1.2rem;font-weight:800">${px === null ? "－" : us ? "$" + f(px, 2) : hnum({ d: -1, u: "円" }, px)}</span>${ch === null ? "" : `<span style="font-size:.8rem;font-weight:700;color:${ch > 0 ? G_ : ch < 0 ? R_ : N_}">${ch > 0 ? "▲" : ch < 0 ? "▼" : ""}${f(Math.abs(ch), 1)}%</span>`}</div>
    <div style="display:grid;grid-template-columns:1fr 1fr;gap:.5rem;font-size:.7rem;opacity:.85">${buy === null ? "<div></div>" : bar("買い", buy, 19, G_)}${ex === null ? "<div></div>" : ex > 0 ? bar("売り", ex, 9, R_) : '<div style="opacity:.7">売りサインなし</div>'}</div>
    <div style="margin-top:.25rem">${ps.join("")}</div>
    <div style="margin-top:.4rem"><a href="${esc(r.u)}" target="_blank" rel="noopener" style="display:inline-block;font-size:.72rem;font-weight:700;padding:2px 9px;border-radius:8px;text-decoration:none;white-space:nowrap;border:1px solid #8a8f9866;color:#8a8f98;background:#8a8f981a">📊 TradingView ↗</a></div></div>`;
}
function hubMore() {
  const body = $("#hbody"); if (!body || !cur || cur.kind !== "hub") return;
  const p = hs(), l = hubList(), s = hubSub(l), idx = $("#scr")._idx, card = p.hshape === "c";
  const end = Math.min(HV.length, HN + BATCH), gr = s && s.g && !p.hso && Object.keys(s.g).length ? s.g : null;
  let h = "";
  for (let k = HN; k < end; k++) {
    const r = HV[k];
    if (gr) { const g = gr[r.c] || "見出しなし"; if (k === 0 || (gr[HV[k - 1].c] || "見出しなし") !== g) h += `<div class="${card ? "cgh" : "mgh"}">${esc(g)}<span>${HV.filter((x) => (gr[x.c] || "見出しなし") === g).length}銘柄</span></div>`; }
    if (card) { const key = r.m + ":" + r.c, x = (l.n === "💼 保有" && HC.h[key]) || HC.f[key]; h += `<div class="cd" data-h="${r.c}">${x || hubCard(r)}</div>`; }
    else h += `<div class="hr" data-h="${r.c}"><span class="hc nm"><input type="checkbox" data-hx="${r.c}"${HSEL.includes(r.c) ? " checked" : ""} aria-label="比べる"><span><b>${esc(r.n || r.c)}</b><i>${esc(r.c)} ${r.in}</i></span></span>${idx.map((i) => hcell(cur.cols[i], r, i)).join("")}</div>`;
  }
  body.insertAdjacentHTML("beforeend", h);
  HN = end;
  $("#hsent").textContent = HN < HV.length ? `…あと ${HV.length - HN}銘柄` : HV.length > BATCH ? "ここまで" : "";
}
function hubBar() {      // 選んだ銘柄の帯(下)
  let e = $("#hbar");
  if (!e) { e = document.createElement("div"); e.id = "hbar"; document.body.appendChild(e); }
  e.hidden = !(cur && cur.kind === "hub" && HSEL.length);
  e.innerHTML = `<span>${HSEL.length}銘柄を選択中</span><button class="btn${HSEL.length > 1 ? " on" : ""}" data-hcmp="1">${HSEL.length > 1 ? "⚖️ 比べる" : "カルテを開く"}</button><button class="btn" data-hclr="1">全部外す</button>`;
}

// ---------------------------------------------------------------- カルテ(1銘柄)・比べる
function hchart(r) {
  const sp = r.sp; if (!sp || sp.length < 3) return '<div class="empty">グラフにする株価がありません</div>';
  const W = 640, H = 230, RR = 128, p = sp[sp.length - 1], ln = r.ln || [];
  let lo = Math.min(...sp, ...ln.map((x) => x[0])), hi = Math.max(...sp, ...ln.map((x) => x[0])); const pad = (hi - lo) * .07 || p * .01; lo -= pad; hi += pad;
  const y = (v) => 6 + (H - 12) * (hi - v) / (hi - lo), x = (i) => 4 + (W - RR - 8) * i / (sp.length - 1);
  const f = (v) => v.toLocaleString("ja-JP", { maximumFractionDigits: v < 1000 ? 1 : 0 });
  const lab = ln.map(([v, t, c]) => [y(v), `${t} ${f(v)}`, c, 0]).concat([[y(p), `● ${f(p)}`, "currentColor", 1]]).sort((a, b) => a[0] - b[0]);
  let last = -99; const yy = lab.map((q) => (last = Math.max(q[0], last + 17))); let over = Math.max(0, last - (H - 8)); for (let i = yy.length - 1; i >= 0 && over > 0; i--) { yy[i] -= over; if (i && yy[i] - yy[i - 1] < 17) over = 17 - (yy[i] - yy[i - 1]); else over = 0; }
  return `<svg viewBox="0 0 ${W} ${H}" style="width:100%;height:auto;display:block;background:rgba(128,128,128,.05);border-radius:8px">${ln.map(([v, , c]) => `<line x1="4" x2="${W - RR}" y1="${y(v)}" y2="${y(v)}" stroke="${c}" stroke-width="1.6" stroke-dasharray="5 4"/>`).join("")}
    <polyline fill="none" stroke="currentColor" stroke-width="2.4" points="${sp.map((v, i) => `${x(i).toFixed(1)},${y(v).toFixed(1)}`).join(" ")}"/>${lab.map((q, i) => `<text x="${W - RR + 6}" y="${(yy[i] + 5).toFixed(1)}" font-size="14" font-weight="${q[3] ? 800 : 600}" fill="${q[2]}">${esc(q[1])}</text>`).join("")}</svg><div class="hnote">直近60営業日の終値。横の線は、今の株価から25%以内のものだけ。</div>`;
}
function hubKarte(code) {
  const r = HMAP.get(code); if (!r) return;
  const key = r.m + ":" + r.c, g = (n) => hval(r, n), C = (n) => cur.cols[hcol(n)], F = (n) => { const c = C(n), x = g(n); if (!c || x === null || x === "" || x === undefined) return ""; const t = c.k === "num" ? hnum(c, x) : esc(x), k = hcolor(c, x); return k ? `<b style="color:${k}">${t}</b>` : t; };
  const yen = r.m === "JP" ? "円" : "ドル";
  const inn = r.in.replace("💼", " 💼保有").replace("★", " ★お気に入り") .replace(/📁+/, "") + cur.mks.flatMap((m) => (m.lists.find((q) => q.n === "📁 ポートフォリオ") || { s: [] }).s).filter((s) => s.c.includes(r.c)).map((s) => " 📁" + s.n).join("");
  const word = g("判定") || (g("結論") ? g("結論") + (g("結論の理由") ? `(${g("結論の理由")})` : "") : "");
  const tr = (k, v) => v ? `<tr><td>${k}</td><td>${v}</td></tr>` : "";
  const hold = r.in.includes("💼") ? `<table class="hkt">${tr("損益", F("損益%") + (g("損益額") !== null ? ` (${F("損益額")}${yen})` : ""))}${tr("取得単価 × 株数", `${F("取得単価")} × ${F("株数")}`)}${tr("損切り", `${F("損切り")}(あと ${F("損切りまであと%")})`)}${tr("決めた値段", F("決めた値段"))}${tr("資金に対して", F("資金比%"))}${tr("すること", F("すること"))}</table>` : "";
  const fav = r.in.includes("★") ? `<table class="hkt">${["段階", "追加後%", "TOPIX比%", "S&P500比%", "目標まで%", "メモ", "入れた理由"].map((n) => tr(n, F(n))).join("")}</table>` : "";
  const cells = ["前日比%", "1か月%", "3か月%", "RSI", "StochRSI", "25日線乖離%", "75日線乖離%", "買い合計", "エグジット点", "PBRの位置%", "買いの目安まで%", "理論乖離%", "PER", "PBR", "配当利回り%", "ROE%", "売上成長率%", "制度倍率", "買い残/出来高(日)", "空売り比率%", "空売り残÷出来高(日)", "決算まで(日)", "売買前"].map((n) => [n, F(n)]).filter((x) => x[1]).map(([n, v]) => `<div><small>${esc(n)}</small>${v}</div>`).join("");
  const has = (INDEX.jfiles || {})[key];
  showSheet(`${r.c} ${r.n}`, `<div class="hk"><div class="hkh"><b>${F("株価")}${yen}</b> ${F("前日比%")} <b style="color:${hcolor(C(g("判定") ? "判定" : "結論"), g("判定") || g("結論")) || "inherit"}">${esc(word)}</b><small>${esc(inn)}</small></div>
    ${F("ひとこと") ? `<div class="hnote">${F("ひとこと")}・${F("業種")} ${F("業種の状態")}</div>` : ""}
    <p>${has ? `<a class="btn on" data-jump="${esc(key)}">📈 個別銘柄の画面(長いグラフ・割安・需給)</a> ` : ""}<a class="btn" href="${esc(r.u)}" target="_blank" rel="noopener">📊 TradingView ↗</a></p>
    <h4>👀 きょう見る理由</h4>${(r.w || []).map(([p, t]) => `<div style="${p <= 1 ? "font-weight:700" : ""}">${esc(t)}</div>`).join("") || '<div class="hnote">特になし</div>'}
    ${hchart(r)}${hold}${fav}
    ${r.ch ? `<h4>🔎 日々の変化</h4>${r.ch.map(([d, h]) => `<div class="hkd"><small>${d}</small>${h || "<small>変化なし</small>"}</div>`).join("")}` : ""}
    <h4>🔢 数字</h4><div class="hkg">${cells}</div></div>`, key);
}
function hubCompare() {
  const rs = HSEL.slice(0, 8).map((c) => HMAP.get(c)).filter(Boolean), pal = ["#5b9bff", "#e0a030", "#2fae74", "#e07bb0", "#a78bfa", "#2fb8c0", "#b98f45", "#f08a7a"];
  const n = 60, ys = rs.map((r) => r.sp.slice(-n).map((v, i, a) => (v / a[0] - 1) * 100));
  const all = ys.flat(), W = 640, H = 240; let lo = Math.min(0, ...all), hi = Math.max(0, ...all); const pd = (hi - lo) * .06 || 1; lo -= pd; hi += pd;
  const y = (v) => H - (v - lo) / (hi - lo) * H, x = (i, m) => 40 + (W - 46) * (n - m + i) / (n - 1);
  const step = [1, 2, 5, 10, 20, 50, 100, 200].find((k) => (hi - lo) / k <= 6) || 500, tk = []; for (let k = Math.ceil(lo / step) * step; k <= hi; k += step) tk.push(k);
  const svg = `<svg viewBox="0 0 ${W} ${H}" style="width:100%;height:auto;background:rgba(128,128,128,.05);border-radius:8px">${tk.map((k) => `<line x1="40" x2="${W}" y1="${y(k)}" y2="${y(k)}" stroke="currentColor" opacity="${k ? .12 : .4}"/><text x="35" y="${y(k) + 4}" font-size="12" text-anchor="end" fill="currentColor" opacity=".6">${k > 0 ? "+" : ""}${k}%</text>`).join("")}${ys.map((a, j) => `<polyline fill="none" stroke="${pal[j]}" stroke-width="2.4" points="${a.map((v, i) => `${x(i, a.length).toFixed(1)},${y(v).toFixed(1)}`).join(" ")}"/>`).join("")}</svg>`;
  const lg = rs.map((r, j) => `<a data-hopen="${r.c}" style="color:${pal[j]}">● ${esc(r.n || r.c)}</a>`).join(" ");
  const body = cur.cmp.map((k) => { const i = hcol(k); if (i < 0) return ""; const c = cur.cols[i]; if (!rs.some((r) => r.v[i] !== null && r.v[i] !== "")) return ""; return `<tr><th>${esc(k)}</th>${rs.map((r) => { const q = hcolor(c, r.v[i]); return `<td${q ? ` style="color:${q}"` : ""}>${c.k === "num" ? hnum(c, r.v[i]) : esc(r.v[i])}</td>`; }).join("")}</tr>`; }).join("");
  const ret = rs.map((r) => r.sp.slice(1).map((v, i) => v / r.sp[i] - 1)); const cor = (a, b) => { const m = Math.min(a.length, b.length); a = a.slice(-m); b = b.slice(-m); const A = a.reduce((s, v) => s + v, 0) / m, B = b.reduce((s, v) => s + v, 0) / m; let q = 0, u = 0, w = 0; for (let i = 0; i < m; i++) { q += (a[i] - A) * (b[i] - B); u += (a[i] - A) ** 2; w += (b[i] - B) ** 2; } return m > 20 && u && w ? q / Math.sqrt(u * w) : null; };
  const ps = []; for (let i = 0; i < rs.length; i++) for (let j = i + 1; j < rs.length; j++) { if (rs[i].m !== rs[j].m) continue; const c = cor(ret[i], ret[j]); if (c !== null && c >= .6) ps.push([c, rs[i].n, rs[j].n]); } ps.sort((a, b) => b[0] - a[0]);
  showSheet(`⚖️ 比べる(${rs.length}銘柄)`, `<div class="hk"><div class="hlg">${lg}</div>${svg}<div class="hnote">60営業日前を0とした値動き。名前を押すとカルテ。${ps.length ? "<br>値動きが似ている組: " + ps.slice(0, 4).map((p) => `${esc(p[1])} と ${esc(p[2])}(${p[0].toFixed(2)})`).join("、") + "。両方持つと、分散になりにくい。" : ""}${HSEL.length > 8 ? "<br>比べるのは8銘柄までです。" : ""}</div>
    <div style="overflow-x:auto"><table class="hct"><tr><th></th>${rs.map((r, j) => `<th style="color:${pal[j]}">${esc(r.c)}<br>${esc(r.n)}</th>`).join("")}</tr>${body}</table></div></div>`);
}
function hubPick() {      // 🔧 項目を選ぶ
  const p = hs(), on = p.hcols && p.hcols.length ? p.hcols : hubM().views["📌 まとめ"].slice();
  showSheet("🔧 出す項目(選んだ順に並びます)", `<div class="fgo">${cur.cols.map((c) => { const k = on.indexOf(c.n); return `<button class="btn${k >= 0 ? " on" : ""}" data-hp="${esc(c.n)}">${k >= 0 ? k + 1 + ". " : ""}${esc(c.n)}</button>`; }).join("")}</div>`);
}

// ---------------------------------------------------------------- 押した時
const hgo = () => { hs().y = 0; hs().x = 0; save(); hubRender(false); $("#scr").scrollTop = 0; $("#scr").scrollLeft = 0; };
const hkeep = () => keepRender();
document.addEventListener("click", (ev) => {
  if (!cur || cur.kind !== "hub") return;
  const t = ev.target, q = (a) => t.closest(`[data-${a}]`), p = hs(), l = hubList();
  let e;
  if (t.closest("[data-hx]")) return;      // チェックは change で
  if ((e = q("hl"))) { p.hl = e.dataset.hl; hgo(); document.querySelectorAll(".hrw:not(.qk) .btn.on").forEach((o) => { const w = o.parentElement; w.scrollLeft = o.offsetLeft - w.offsetLeft - (w.clientWidth - o.offsetWidth) / 2; }); return; }
  if ((e = q("hs"))) { p.hsub[l.n] = e.dataset.hs; p.y = 0; return hkeep(); }
  if ((e = q("hv"))) { p.hv[hubM().k + l.n] = e.dataset.hv; p.x = 0; hkeep(); $("#scr").scrollLeft = 0; return; }
  if ((e = q("ho"))) { const n = e.dataset.ho; let d; (cur.sg || []).forEach((g) => g.o.forEach((o) => { if (o[1] === n) d = o[2]; })); toggleSort(n, d); return hkeep(); }
  if (q("hk")) return hubPick();
  if ((e = q("hp"))) { const on = p.hcols && p.hcols.length ? p.hcols : hubM().views["📌 まとめ"].slice(), n = e.dataset.hp; p.hcols = on.includes(n) ? on.filter((x) => x !== n) : on.concat([n]); const y = $("#sheetb").scrollTop; hkeep(); hubPick(); $("#sheetb").scrollTop = y; return; }
  if (q("hcmp")) return HSEL.length > 1 ? hubCompare() : hubKarte(HSEL[0]);
  if (q("hclr")) { HSEL.length = 0; document.querySelectorAll("[data-hx]").forEach((x) => { x.checked = false; }); return hubBar(); }
  if ((e = q("hopen"))) return hubKarte(e.dataset.hopen);
  if (t.closest("a") || t.closest("summary")) return;
  if ((e = q("h"))) hubKarte(e.dataset.h);
});
document.addEventListener("change", (ev) => {
  const x = ev.target.closest && ev.target.closest("[data-hx]"); if (!x) return;
  const c = x.dataset.hx, i = HSEL.indexOf(c);
  if (x.checked && i < 0) HSEL.push(c); if (!x.checked && i >= 0) HSEL.splice(i, 1);
  hubBar();
});
