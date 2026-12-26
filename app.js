// 株テーブル(PWA)。データ(data/*.bin)は暗号化されていて、パスコードから作った鍵で開く。
// 開いたタブのデータだけを読み、見えるところだけを少しずつ描く(何百銘柄でも軽い)。表示の状態はこの端末に覚える。
"use strict";
const $ = (s) => document.querySelector(s);
const enc = new TextEncoder();
const LS_KEY = "kt-key", LS_STATE = "kt-state";
const BATCH = 60;
let KEY = null, INDEX = null, KEYINFO = null;
const TABS = new Map();          // id -> データ(読み込み済み)
let cur = null;                  // 今のタブ
let view = [];                   // 今の並び(行の番号)
let shown = 0;                   // 描いた数
let io = null;

// ---------------------------------------------------------------- 状態(この端末に覚える)
const DEF = () => ({ tab: null, vw: "m", sz: "s", per: {} });
let ST = (() => { try { return Object.assign(DEF(), JSON.parse(localStorage.getItem(LS_STATE) || "{}")); } catch (e) { return DEF(); } })();
function save() { try { localStorage.setItem(LS_STATE, JSON.stringify(ST)); } catch (e) {} }
function per(id) { return ST.per[id] || (ST.per[id] = { sort: 0, desc: null, f: {}, q: "", y: 0, x: 0 }); }

// ---------------------------------------------------------------- 暗号
const b64 = (s) => Uint8Array.from(atob(s), (c) => c.charCodeAt(0));
const tob64 = (u) => btoa(String.fromCharCode(...u));
async function derive(pass, info) {
  const base = await crypto.subtle.importKey("raw", enc.encode(pass), "PBKDF2", false, ["deriveBits"]);
  const bits = await crypto.subtle.deriveBits({ name: "PBKDF2", salt: b64(info.salt), iterations: info.iter, hash: "SHA-256" }, base, 256);
  return new Uint8Array(bits);
}
async function aes(raw) { return crypto.subtle.importKey("raw", raw, "AES-GCM", false, ["decrypt"]); }
async function openBin(buf) {
  const u = new Uint8Array(buf);
  return crypto.subtle.decrypt({ name: "AES-GCM", iv: u.slice(0, 12) }, KEY, u.slice(12));
}
async function gunzip(plain) {
  const s = new Blob([plain]).stream().pipeThrough(new DecompressionStream("gzip"));
  return new Response(s).text();
}
async function fetchBin(name) {
  const r = await fetch("data/" + name + "?v=" + encodeURIComponent(KEYINFO.v));
  if (!r.ok) throw new Error(name + " を読めませんでした(" + r.status + ")");
  return JSON.parse(await gunzip(await openBin(await r.arrayBuffer())));
}
async function checkKey(raw) {
  const k = await aes(raw);
  const u = b64(KEYINFO.check);
  try { await crypto.subtle.decrypt({ name: "AES-GCM", iv: u.slice(0, 12) }, k, u.slice(12)); return k; } catch (e) { return null; }
}

// ---------------------------------------------------------------- はじめ
async function start() {
  if ("serviceWorker" in navigator) navigator.serviceWorker.register("sw.js").catch(() => {});
  try {
    const r = await fetch("data/key.json", { cache: "no-store" });
    KEYINFO = await r.json();
  } catch (e) { $("#lockmsg").textContent = "データを読めませんでした。一度、電波のある所で開いてください。"; return; }
  const saved = localStorage.getItem(LS_KEY);
  if (saved && saved.split(":")[1] === KEYINFO.salt) {
    const k = await checkKey(b64(saved.split(":")[0]));
    if (k) { KEY = k; return boot(); }
    localStorage.removeItem(LS_KEY);
  }
  $("#lock").hidden = false;
  $("#pass").focus();
}
$("#lockf").addEventListener("submit", async (ev) => {
  ev.preventDefault();
  $("#lockmsg").textContent = "確かめています…";
  const raw = await derive($("#pass").value, KEYINFO);
  const k = await checkKey(raw);
  if (!k) { $("#lockmsg").textContent = "パスコードが違います。"; return; }
  KEY = k;
  if ($("#remember").checked) localStorage.setItem(LS_KEY, tob64(raw) + ":" + KEYINFO.salt);
  $("#pass").value = "";
  boot();
});
async function boot() {
  $("#lock").hidden = true;
  try { INDEX = await fetchBin("index.bin"); } catch (e) { alert("データを開けませんでした: " + e.message); return; }
  $("#base-css").textContent = INDEX.css || "";
  $("#meta").textContent = INDEX.meta + (navigator.onLine ? "" : "(オフライン: 保存したデータ)");
  $("#hd").hidden = false; $("#scr").hidden = false;
  if (INDEX.inbox_done && OB.length) { const done = new Set(INDEX.inbox_done); const n0 = OB.length; OB = OB.filter((x) => !done.has(x.id)); if (OB.length !== n0) { saveOB(); toast(`📤 ${n0 - OB.length}件がMacに届きました`); } }
  updOB();
  const nav = $("#tabs");
  nav.innerHTML = INDEX.tabs.map((t) => `<button class="btn" data-t="${t.id}">${esc(t.title)}</button>`).join("");
  nav.querySelectorAll("button").forEach((b) => b.addEventListener("click", () => openTab(b.dataset.t)));
  const first = INDEX.tabs.find((t) => t.id === ST.tab) ? ST.tab : INDEX.tabs[0].id;
  await openTab(first, true);
  // ほかのタブも先に読んで保存しておく(電波がなくても全部見られるように)
  setTimeout(() => INDEX.tabs.forEach((t) => fetch("data/" + t.file + "?v=" + encodeURIComponent(KEYINFO.v)).catch(() => {})), 1500);
  // 個別銘柄の画面のファイルも、少しずつ先に読んで保存しておく(電波がなくても開けるように)
  setTimeout(async () => { for (const fn of new Set(Object.values(INDEX.jfiles || {}))) { try { await fetch("data/" + fn + "?v=" + encodeURIComponent(KEYINFO.v)); } catch (e) {} } }, 4000);
}
const esc = (s) => String(s ?? "").replace(/[&<>"]/g, (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;" }[c]));

// ---------------------------------------------------------------- タブ
async function openTab(id, restore) {
  if (cur) rememberScroll();   // 開いた直後(まだ何も出ていない)に 0 で上書きしない
  ST.tab = id; save();
  document.querySelectorAll("#tabs button").forEach((b) => b.classList.toggle("on", b.dataset.t === id));
  const t = INDEX.tabs.find((x) => x.id === id);
  const scr = $("#scr");
  if (!TABS.has(id)) {
    scr.innerHTML = '<div class="empty">読み込み中…</div>';
    try { TABS.set(id, await fetchBin(t.file)); } catch (e) { scr.innerHTML = `<div class="empty">読めませんでした: ${esc(e.message)}</div>`; return; }
  }
  cur = TABS.get(id);
  $("#tab-css").textContent = cur.css || "";
  const list = cur.kind === "list";
  $("#ctl").hidden = !list; $("#fsum").hidden = !list;
  $("#views").hidden = !list || !(cur.views || []).length;
  if (list) setupControls();
  render(true);
}
function setupControls() {
  const p = per(cur.id);
  $("#q").value = p.q || "";
  $("#sort").innerHTML = cur.sorts.map((s, i) => `<option value="${i}">${esc(s[0])}</option>`).join("");
  $("#sort").value = String(p.sort || 0);
  updDir();
  $("#vw-m").classList.toggle("on", ST.vw === "m"); $("#vw-c").classList.toggle("on", ST.vw === "c");
  $("#szs").hidden = ST.vw !== "c";
  document.querySelectorAll("#szs button").forEach((b) => b.classList.toggle("on", b.dataset.sz === ST.sz));
}
function desc() { const p = per(cur.id); return p.desc === null || p.desc === undefined ? !!cur.sorts[p.sort || 0][1] : p.desc; }
function updDir() { $("#dir").textContent = (per(cur.id).sort || 0) === 0 ? "－" : (desc() ? "↓ 大きい順" : "↑ 小さい順"); }

// ---------------------------------------------------------------- 並べる・絞る
// 絞り込み: 段(グループ)ごとに選んだ札の配列。段の中は「どれか」、段どうしは「全部」(オンプレ版と同じ。2026-12-01)
const fv = (x) => Array.isArray(x) ? x : (x ? [x] : []);
const fgroups = (f, skip) => Object.entries(f || {}).filter(([g, c]) => g !== skip && fv(c).length).map(([, c]) => fv(c));
const fhit = (r, gs) => gs.every((a) => a.some((c) => r.f.includes(c)));
function compute() {
  const p = per(cur.id), rows = cur.rows;
  const q = (p.q || "").trim().toLowerCase();
  const fs = fgroups(p.f);
  let idx = [];
  for (let i = 0; i < rows.length; i++) {
    const r = rows[i];
    if (q && !r.q.includes(q)) continue;
    if (fs.length && !fhit(r, fs)) continue;
    idx.push(i);
  }
  const k = p.sort || 0;
  const pfSel = fv((p.f || {}).pf);
  if (k === 0 && pfSel.length === 1 && rows.some((r) => r.gs)) {   // 1つのポートフォリオを選んだら、その見出しごとにまとめる
    const ord = new Map(), lab = (r) => (r.gs && r.gs[pfSel[0]]) || r.g || "";
    idx.forEach((i) => { const l = lab(rows[i]); if (!ord.has(l)) ord.set(l, ord.size); });
    idx = idx.map((i, n) => [i, n]).sort((a, b) => (ord.get(lab(rows[a[0]])) - ord.get(lab(rows[b[0]]))) || (a[1] - b[1])).map((x) => x[0]);
  }
  if (k > 0) {
    const d = desc();
    const have = idx.filter((i) => rows[i].s[k] !== null && rows[i].s[k] !== "");
    const none = idx.filter((i) => rows[i].s[k] === null || rows[i].s[k] === "");
    have.sort((a, b) => { const x = rows[a].s[k], y = rows[b].s[k]; const c = typeof x === "string" ? x.localeCompare(y, "ja") : x - y; return d ? -c : c; });
    idx = have.concat(none);
  }
  return idx;
}
function fsummary() {
  const p = per(cur.id);
  const names = [];
  for (const g of cur.groups) {
    const sel = fv((p.f || {})[g.id]);
    const ns = sel.map((c) => (g.opts.find((x) => x[1] === c) || [])[0]).filter(Boolean);
    if (ns.length) names.push(g.label + ": " + ns.join("・"));
  }
  $("#fsum").innerHTML = names.map((n) => `<span>${esc(n)}</span>`).join("");
  $("#fbtn").textContent = names.length ? `絞り込み(${names.length})` : "絞り込み";
  $("#fbtn").classList.toggle("on", names.length > 0);
}

// ---------------------------------------------------------------- 目的別のビュー(ワンタップで並べ替え+絞り込み)
const fkey = (f) => JSON.stringify(Object.entries(f || {}).map(([g, c]) => [g, fv(c).slice().sort()]).filter(([, c]) => c.length).sort());
const hasPf = () => (cur.groups || []).some((g) => g.id === "pf");   // ポートフォリオのタブ: 目的別を押しても、選んだポートフォリオは残す
function drawViews() {
  const vs = cur.views || [], box = $("#views");
  if (!vs.length) { box.innerHTML = ""; return; }
  const p = per(cur.id);
  const keepPf = (v) => hasPf() && !(v.f && "pf" in v.f);
  const cmpF = (v) => { const a = Object.assign({}, p.f || {}); if (keepPf(v)) delete a.pf; return a; };
  const on = (v) => (p.sort || 0) === v.s && fkey(cmpF(v)) === fkey(v.f) && (v.d === null || v.d === undefined || desc() === v.d);
  box.innerHTML = '<span class="vlab">目的別</span>' + vs.map((v, i) => `<button class="btn${on(v) ? " on" : ""}" data-v="${i}">${esc(v.n)}</button>`).join("")
    + `<button class="btn${(p.sort || 0) === 0 && fkey(p.f) === "[]" ? " on" : ""}" data-v="-1">すべて</button>`;
  box.querySelectorAll("button").forEach((b) => b.addEventListener("click", () => {
    const pp = per(cur.id), k = +b.dataset.v;
    if (k < 0) { pp.sort = 0; pp.desc = null; pp.f = {}; }
    else {
      const v = vs[k], pf = keepPf(v) ? (pp.f || {}).pf : undefined;
      pp.sort = v.s; pp.desc = (v.d === null || v.d === undefined) ? null : v.d;
      pp.f = Object.fromEntries(Object.entries(v.f || {}).map(([g, c]) => [g, fv(c)]));
      if (pf && fv(pf).length) pp.f.pf = fv(pf);
    }
    pp.y = 0; save(); setupControls(); render(false); $("#scr").scrollTop = 0;
  }));
}

// ---------------------------------------------------------------- 描く
function render(restore) {
  const scr = $("#scr");
  if (io) { io.disconnect(); io = null; }
  if (cur.kind !== "list") { scr.innerHTML = `<div class="pin">${cur.html}</div>`; drawPlots(scr); restoreScroll(); return; }
  fsummary(); drawViews();
  view = compute(); shown = 0;
  $("#cnt").textContent = `${view.length}/${cur.rows.length}銘柄`;
  const top = cur.top ? `<div class="pin">${cur.top}</div>` : "";
  const foot = cur.foot ? `<div class="pin foot">${esc(cur.foot)}</div>` : "";
  if (ST.vw === "m") {
    const head = `<div class="mrh" style="grid-template-columns:${cur.tmpl}">` + cur.cols.map((c) => `<span>${esc(c)}</span>`).join("") + "</div>";
    scr.innerHTML = top + `<div class="mxw"><div id="body">${head}</div></div><div id="sent" class="more2"></div>` + foot;
  } else {
    scr.innerHTML = top + `<div id="body" class="cgrid ${ST.sz}"></div><div id="sent" class="more2"></div>` + foot;
  }
  if (!view.length) { $("#sent").textContent = "当てはまる銘柄がありません"; return; }
  more();
  io = new IntersectionObserver((es) => { if (es.some((x) => x.isIntersecting)) more(); }, { root: scr, rootMargin: "900px" });
  io.observe($("#sent"));
  if (restore !== false) restoreScroll();
}
function more() {
  if (shown >= view.length) { $("#sent").textContent = view.length > BATCH ? "ここまで" : ""; return; }
  const body = $("#body"), rows = cur.rows, grouped = (per(cur.id).sort || 0) === 0;
  const pfSel = fv((per(cur.id).f || {}).pf);   // 選んでいるポートフォリオが1つなら、その見出しで分ける
  const gl = (r) => (pfSel.length === 1 && r.gs && r.gs[pfSel[0]]) || r.g;
  const end = Math.min(view.length, shown + BATCH);
  let h = "";
  for (let k = shown; k < end; k++) {
    const i = view[k], r = rows[i];
    if (grouped && gl(r) && (k === 0 || gl(rows[view[k - 1]]) !== gl(r))) {
      const n = view.filter((j) => gl(rows[j]) === gl(r)).length;
      h += ST.vw === "m" ? `<div class="mgh">${esc(gl(r))}<span>${n}銘柄</span></div>` : `<div class="cgh">${esc(gl(r))}<span>${n}銘柄</span></div>`;
    }
    h += ST.vw === "m" ? `<div class="mr" data-i="${i}" style="grid-template-columns:${cur.tmpl}">${r.m}</div>` : `<div class="cd" data-i="${i}">${r.c}</div>`;
  }
  body.insertAdjacentHTML("beforeend", h);
  shown = end;
  $("#sent").textContent = shown < view.length ? `…あと ${view.length - shown}銘柄` : (view.length > BATCH ? "ここまで" : "");
}
// 保存したスクロール位置まで描いてから戻す
function restoreScroll() {
  const scr = $("#scr"), p = per(ST.tab);
  const y = p.y || 0;
  let guard = 0;
  while (cur.kind === "list" && shown < view.length && scr.scrollHeight < y + scr.clientHeight * 2 && guard++ < 100) more();
  requestAnimationFrame(() => { scr.scrollTop = y; scr.scrollLeft = p.x || 0; });
}
let st = null;
function rememberScroll() { if (!ST.tab || !cur || $("#scr").hidden) return; const scr = $("#scr"); const p = per(ST.tab); p.y = scr.scrollTop; p.x = scr.scrollLeft; save(); }
$("#scr").addEventListener("scroll", () => { clearTimeout(st); st = setTimeout(rememberScroll, 250); }, { passive: true });
document.addEventListener("visibilitychange", () => { if (document.hidden) rememberScroll(); });
window.addEventListener("pagehide", rememberScroll);

// ---------------------------------------------------------------- グラフ(オンプレ版と同じ plotly のグラフ。部品は初めて要るときに読む)
let plotlyP = null;
function loadPlotly() {
  if (window.Plotly) return Promise.resolve();
  if (!plotlyP) plotlyP = new Promise((ok, ng) => { const s = document.createElement("script"); s.src = "plotly.min.js"; s.onload = ok; s.onerror = ng; document.head.appendChild(s); });
  return plotlyP;
}
function _lum(c) {   // 色の明るさ(0〜1)。#rgb・#rrggbb・rgb()・white だけ見る
  if (typeof c !== "string") return null;
  c = c.trim().toLowerCase();
  if (c === "white") return 1;
  let r, g, b, m;
  if ((m = c.match(/^#([0-9a-f]{3})$/))) [r, g, b] = [...m[1]].map((h) => parseInt(h + h, 16));
  else if ((m = c.match(/^#([0-9a-f]{6})/))) [r, g, b] = [0, 2, 4].map((i) => parseInt(m[1].substr(i, 2), 16));
  else if ((m = c.match(/^rgba?\(\s*(\d+)\s*,\s*(\d+)\s*,\s*(\d+)/))) [r, g, b] = [m[1], m[2], m[3]].map(Number);
  else return null;
  return (0.299 * r + 0.587 * g + 0.114 * b) / 255;
}
function isDarkText(fg) { const l = _lum(fg); return l !== null && l < 0.5; }
function lightLines(data, fg) {
  for (const tr of data) {
    if (tr.line && (_lum(tr.line.color) || 0) > 0.82) tr.line.color = fg;
    if (tr.marker && typeof tr.marker.color === "string" && (_lum(tr.marker.color) || 0) > 0.82) tr.marker.color = fg;
  }
}
function drawPlots(root) {
  // 閉じた折りたたみ・選んでいない区分の中は、幅が測れないので開いたときに描く(2026-12-25)
  const els = [...root.querySelectorAll(".plt:not(.done)")].filter((el) => !el.closest("details:not([open])") && !el.closest(".pkp:not(.on)"));
  if (!els.length) return;
  loadPlotly().then(() => {
    const fg = getComputedStyle(document.body).color;
    for (const el of els) {
      if (!el.isConnected || el.classList.contains("done")) continue;
      el.classList.add("done");
      let sp; try { sp = JSON.parse(el.querySelector("script").textContent); } catch (e) { continue; }
      const lay = Object.assign({}, sp.layout || {}, { paper_bgcolor: "rgba(0,0,0,0)", plot_bgcolor: "rgba(0,0,0,0)", autosize: true });
      lay.font = Object.assign({ size: 11 }, lay.font || {}, { color: fg });
      for (const k of Object.keys(lay)) if (/^[xy]axis\d*$/.test(k)) lay[k] = Object.assign({ gridcolor: "rgba(128,128,128,.18)", zerolinecolor: "rgba(128,128,128,.3)" }, lay[k]);
      lay.width = undefined;
      lay.margin = Object.assign({}, lay.margin || {}); if ((lay.margin.l || 0) < 48) lay.margin.l = 48;   // 左の目盛りの数字が切れないように
      if (isDarkText(fg)) lightLines(sp.data || [], fg);   // 明るい画面では、白っぽい線(日経平均の終値など)を文字の色に(2026-12-25)
      const box = document.createElement("div"); el.appendChild(box);
      try { Plotly.newPlot(box, sp.data || [], lay, { displayModeBar: false, responsive: true, staticPlot: true }); } catch (e) {}
    }
  }).catch(() => { els.forEach((el) => { el.innerHTML = '<div class="empty">グラフは電波のある所で1度開くと見られます</div>'; }); });
}

document.addEventListener("toggle", (ev) => { if (ev.target.tagName === "DETAILS" && ev.target.open) drawPlots(ev.target); }, true);
document.addEventListener("click", (ev) => {   // 切り替えボタン(10区分の図の「全部・情報技術・…」)
  const b = ev.target.closest && ev.target.closest(".pkb button");
  if (!b) return;
  const pk = b.closest(".pk"), i = +b.dataset.pk;
  [...b.parentElement.children].forEach((x) => x.classList.toggle("on", x === b));
  [...pk.children].filter((x) => x.classList.contains("pkp")).forEach((x, j) => x.classList.toggle("on", j === i));
  drawPlots(pk);
});

// ---------------------------------------------------------------- 詳細
// 「📈 個別銘柄の推移」(オンプレ版と同じ画面)の詳細。k = "JP:コード"
// 全部の日本株の分を40銘柄ずつのファイル(j0.bin…)に分けてあり、開いたときに読む(2026-12-01)
const JCH = new Map();
async function stockRow(k) {
  const fn = (INDEX.jfiles || {})[k];
  if (!fn) return null;
  if (!JCH.has(fn)) { try { JCH.set(fn, await fetchBin(fn)); } catch (e) { return null; } }
  const v = JCH.get(fn)[k.split(":")[1]];
  return v ? { t: v[0], d: v[1] } : null;
}
function showSheet(title, body, code) {
  $("#sheett").textContent = title || "";
  $("#sheeta").innerHTML = code ? actBar(code) : "";
  $("#sheetb").innerHTML = body || '<div class="empty">詳細はありません</div>';
  $("#sheetb").scrollTop = 0;
  $("#sheet").hidden = false;
  drawPlots($("#sheetb"));
}
async function openJump(code, head) {
  let k = code.includes(":") ? code : "JP:" + code;
  if (!code.includes(":") && !(INDEX.jfiles || {})[k] && (INDEX.jfiles || {})["US:" + code]) k = "US:" + code;   // 米国株のティッカー(2026-12-17)
  if (!code.includes(":") && !/^[0-9]/.test(code) && !(INDEX.jfiles || {})[k]) k = "US:" + code;
  const sr = await stockRow(k);
  if (sr) return showSheet(sr.t || k, (head || "") + (sr.d || ""), k);
  for (const t of TABS.values()) {   // 読み込み済みのタブで、その銘柄の詳細を探す
    const r = (t.rows || []).find((x) => x.k === k && x.d);
    if (r) return showSheet(r.t || k, (head || "") + r.d, k);
    const d = (t.dets || {})[k];
    if (d) return showSheet(d[0], (head || "") + d[1], k);
  }
  showSheet(k.split(":")[1], (head || "") + '<div class="empty">この銘柄の詳細はPWAにはありません。オンプレ版の「📈 個別銘柄」で見てください。</div>');
}
document.addEventListener("click", (ev) => {   // 外のサイト(TradingViewなど)へのリンクは、いつも新しいタブで開く(2026-12-01)
  const a = ev.target.closest("a[href]");
  if (!a || a.hasAttribute("data-jump")) return;
  let u; try { u = new URL(a.getAttribute("href"), location.href); } catch (e) { return; }
  if (!/^https?:$/.test(u.protocol) || u.origin === location.origin) return;
  ev.preventDefault(); ev.stopPropagation();
  window.open(u.href, "_blank", "noopener");
}, true);
document.addEventListener("click", (ev) => {   // オンプレ版の「📈 個別銘柄の推移」へのリンク(表のコード・お気に入りの札など)
  const a = ev.target.closest("[data-jump]");
  if (!a) return;
  ev.preventDefault(); ev.stopPropagation();
  openJump(a.dataset.jump);
}, true);
$("#scr").addEventListener("click", async (ev) => {
  if (ev.target.closest("a") || ev.target.closest("summary")) return;   // TradingViewのリンク・折りたたみは、そのまま
  const tk = ev.target.closest("[data-k]");       // 「今日」のタブなど: 銘柄の行を押すと、その銘柄の詳細
  if (tk && cur.kind !== "list") {
    const sr = await stockRow(tk.dataset.k);
    if (sr) return showSheet(sr.t, sr.d, tk.dataset.k);
    const d = (cur.dets || {})[tk.dataset.k];
    if (!d) return;
    return showSheet(d[0] || tk.dataset.k, d[1], tk.dataset.k);
  }
  const el = ev.target.closest("[data-i]");
  if (!el || cur.kind !== "list") return;
  const r = cur.rows[+el.dataset.i];
  const nm = el.querySelector(".nm");
  const title = r.t || (nm ? nm.textContent.replace(/\s+/g, " ").trim() : "");
  if (r.j) return openJump(r.j, r.d);
  showSheet(title, r.d, r.k);
});
const closeSheet = () => { $("#sheet").hidden = true; $("#sheetb").innerHTML = ""; $("#sheeta").innerHTML = ""; };
$("#sheetx").addEventListener("click", closeSheet);
$("#sheet .sheetbg").addEventListener("click", closeSheet);

// ---------------------------------------------------------------- 操作
let qt = null;
$("#q").addEventListener("input", () => { clearTimeout(qt); qt = setTimeout(() => { per(cur.id).q = $("#q").value; per(cur.id).y = 0; save(); render(false); $("#scr").scrollTop = 0; }, 250); });
$("#sort").addEventListener("change", () => { const p = per(cur.id); p.sort = +$("#sort").value; p.desc = null; p.y = 0; save(); updDir(); render(false); $("#scr").scrollTop = 0; });
$("#dir").addEventListener("click", () => { const p = per(cur.id); if (!(p.sort > 0)) return; p.desc = !desc(); p.y = 0; save(); updDir(); render(false); $("#scr").scrollTop = 0; });
$("#vw-m").addEventListener("click", () => { ST.vw = "m"; save(); setupControls(); per(cur.id).y = 0; render(false); });
$("#vw-c").addEventListener("click", () => { ST.vw = "c"; save(); setupControls(); per(cur.id).y = 0; render(false); });
document.querySelectorAll("#szs button").forEach((b) => b.addEventListener("click", () => { ST.sz = b.dataset.sz; save(); setupControls(); render(false); }));
$("#reset").addEventListener("click", () => {
  if (!confirm("並べ替え・絞り込み・検索・スクロール位置・表示の形を、最初の状態に戻しますか?")) return;
  const tab = ST.tab; ST = DEF(); ST.tab = tab; save();
  if (cur && cur.kind === "list") setupControls();
  render(false); $("#scr").scrollTop = 0;
});
// 絞り込みの画面
$("#fbtn").addEventListener("click", () => { drawFilters(); $("#fpanel").hidden = false; });
const closeF = () => { $("#fpanel").hidden = true; };
$("#fx").addEventListener("click", closeF);
$("#fpanel .sheetbg").addEventListener("click", closeF);
$("#fclear").addEventListener("click", () => { per(cur.id).f = {}; per(cur.id).y = 0; save(); drawFilters(); render(false); });
function drawFilters() {
  const p = per(cur.id), rows = cur.rows;
  $("#fbody").innerHTML = cur.groups.map((g) => {
    const oth = fgroups(p.f, g.id);
    const base = rows.filter((r) => fhit(r, oth));
    const sel = fv((p.f || {})[g.id]);
    const chips = [`<button class="btn${sel.length ? "" : " on"}" data-g="${g.id}" data-c="">すべて</button>`].concat(
      g.opts.map(([n, c]) => { const k = base.filter((r) => r.f.includes(c)).length; return `<button class="btn${sel.includes(c) ? " on" : ""}" data-g="${g.id}" data-c="${c}">${esc(n)}<i>${k}</i></button>`; }));
    return `<div class="fg"><div class="fgl">${esc(g.label)}</div><div class="fgo">${chips.join("")}</div></div>`;
  }).join("") + '<div class="fnote" style="font-size:.7rem;opacity:.6">同じ段の中はいくつでも選べて「どれか」に当てはまる銘柄、段をまたぐと「全部」に当てはまる銘柄を出します(オンプレ版と同じ)。もう一度押すと外れます。数字は、ほかの段の条件で絞ったときの銘柄数。</div>';
  $("#fbody").querySelectorAll("button[data-g]").forEach((b) => b.addEventListener("click", () => {
    const pp = per(cur.id), g = b.dataset.g, c = b.dataset.c;
    pp.f = pp.f || {};
    let sel = fv(pp.f[g]).slice();
    if (!c) sel = [];
    else sel = sel.includes(c) ? sel.filter((x) => x !== c) : sel.concat([c]);
    if (sel.length) pp.f[g] = sel; else delete pp.f[g];
    pp.y = 0; save(); drawFilters(); render(false); $("#scr").scrollTop = 0;
  }));
}
// ---------------------------------------------------------------- 外出先からの追加(Macに送る。2026-12-01)
// 押すと iPhone・iPad のショートカット「株テーブルに送る」が、iCloud の Claude/株テーブル/受け箱.txt に1行書き足す。
// Macは、ダッシュボードを開いたとき・毎日の更新のときに読んで反映する(inbox.py)。届くまで「📤 送信待ち」に残る。
const LS_OUT = "kt-outbox";
const ACT = { fav: "★ お気に入り", watch: "👀 気になる", aim: "🎯 狙い中", pf: "📁 ポートフォリオ", memo: "📝 メモ" };
let OB = (() => { try { return JSON.parse(localStorage.getItem(LS_OUT) || "[]"); } catch (e) { return []; } })();
function saveOB() { try { localStorage.setItem(LS_OUT, JSON.stringify(OB)); } catch (e) {} updOB(); }
function updOB() { const b = $("#outb"); if (!b) return; b.hidden = !OB.length; b.textContent = `📤 送信待ち ${OB.length}`; }
function toast(t, ms) { const el = $("#toast"); el.textContent = t; el.hidden = false; clearTimeout(toast.t); toast.t = setTimeout(() => { el.hidden = true; }, ms || 3500); }
function actBar(k) {
  const code = String(k).includes(":") ? String(k).split(":")[1] : String(k);
  if (String(k).startsWith("US:") || !/^[0-9][0-9A-Z]{3}$/.test(code)) return "";
  const pfs = (INDEX && INDEX.pfs) || [];
  return `<span class="lab">Macに送る</span>` + ["fav", "watch", "aim", "memo"].map((a) => `<button class="btn" data-ob="${a}" data-code="${code}">${ACT[a]}</button>`).join("")
    + `<select data-obpf="${code}"><option value="">📁 ポートフォリオに入れる…</option>${pfs.map((n) => `<option>${esc(n)}</option>`).join("")}<option value="__new">＋ 新しいポートフォリオ…</option></select>`;
}
function now() { const d = new Date(), z = (n) => String(n).padStart(2, "0"); return `${d.getFullYear()}-${z(d.getMonth() + 1)}-${z(d.getDate())} ${z(d.getHours())}:${z(d.getMinutes())}:${z(d.getSeconds())}`; }
function clean(s) { return String(s || "").replace(/[\t\r\n]+/g, " ").trim(); }
function shortcutUrl(text) { return "shortcuts://run-shortcut?name=" + encodeURIComponent((INDEX && INDEX.shortcut) || "株テーブルに送る") + "&input=text&text=" + encodeURIComponent(text); }
function send(code, act, tgt, memo) {
  const id = Date.now().toString(36) + Math.random().toString(36).slice(2, 6);
  const it = { id, t: now(), code, act, tgt: clean(tgt), memo: clean(memo) };
  it.line = [it.id, it.t, it.code, it.act, it.tgt, it.memo].join("\t");
  OB.push(it); saveOB();
  toast(`${code} を「${ACT[act]}${tgt ? " " + tgt : ""}」でMacに送ります(ショートカットが開きます)`);
  setTimeout(() => { location.href = shortcutUrl(it.line); }, 350);
}
document.addEventListener("click", (ev) => {
  const b = ev.target.closest("[data-ob]");
  if (!b) return;
  ev.preventDefault(); ev.stopPropagation();
  const code = b.dataset.code || clean(($("#ibcode") || {}).value).toUpperCase();
  if (!/^[0-9][0-9A-Z]{3}$/.test(code)) { toast("4けたのコードを入れてください(例: 7203、285A)"); return; }
  let memo = "";
  if (b.dataset.ob === "memo") { memo = prompt(`${code} のメモ(例: 2,400円割れで検討 / RSI30以下)`) || ""; if (!memo.trim()) return; }
  else if (b.dataset.ob !== "fav") memo = "";
  send(code, b.dataset.ob, "", memo);
}, true);
document.addEventListener("change", (ev) => {
  const s = ev.target.closest("select[data-obpf], select#ibpf");
  if (!s || !s.value) return;
  const code = s.dataset.obpf || clean(($("#ibcode") || {}).value).toUpperCase();
  let pf = s.value;
  s.value = "";
  if (!/^[0-9][0-9A-Z]{3}$/.test(code)) { toast("4けたのコードを入れてください(例: 7203、285A)"); return; }
  if (pf === "__new") { pf = clean(prompt("新しいポートフォリオの名前") || ""); if (!pf) return; }
  send(code, "pf", pf, "");
}, true);
$("#addb").addEventListener("click", () => {
  const pfs = (INDEX && INDEX.pfs) || [];
  showSheet("＋ 外出先から追加(Macに送る)", `<div class="ibf"><p>銘柄のコード: <input id="ibcode" inputmode="text" autocapitalize="characters" placeholder="7203" maxlength="4"></p>
    <p>${["fav", "watch", "aim", "memo"].map((a) => `<button class="btn" data-ob="${a}">${ACT[a]}</button>`).join(" ")}
    <select id="ibpf"><option value="">📁 ポートフォリオに入れる…</option>${pfs.map((n) => `<option>${esc(n)}</option>`).join("")}<option value="__new">＋ 新しいポートフォリオ…</option></select></p>
    <p style="font-size:.78rem;opacity:.7">PWAにない銘柄も、コードで送れます。銘柄の詳細を開いたときは、上の「Macに送る」の札からも送れます。<br>
    押すとショートカット「株テーブルに送る」が開いて、iCloud Drive の Claude/株テーブル/受け箱.txt に書き足します。Macでダッシュボードを開くか、毎日の更新で反映され、次のPWAの更新で「📤 送信待ち」から消えます。</p></div>`);
  setTimeout(() => { const i = $("#ibcode"); if (i) i.focus(); }, 200);
});
$("#outb").addEventListener("click", () => {
  const rows = OB.map((x, i) => `<div class="obl"><b>${esc(x.code)}</b> ${esc(ACT[x.act] || x.act)}${x.tgt ? " " + esc(x.tgt) : ""}${x.memo ? " ・ " + esc(x.memo) : ""}<br>
    <small>${esc(x.t)} に送った</small> <button class="btn sm" data-obre="${i}">もう一度送る</button> <button class="btn sm" data-obdel="${i}">消す</button></div>`).join("");
  showSheet(`📤 Macへの送信待ち(${OB.length}件)`, `<p style="font-size:.8rem;opacity:.75">Macで反映されると、次のPWAの更新で自動で消えます。ショートカットがうまく動かないときは「ファイルで送る」→「"ファイル"に保存」→ iCloud Drive › Claude › 株テーブル › 受け箱 に保存してください。</p>
    ${rows}<p><button class="btn" id="obfile">📄 まとめてファイルで送る</button> <button class="btn" id="obcopy">📋 文字をコピー</button></p>`);
});
document.addEventListener("click", async (ev) => {
  const re = ev.target.closest("[data-obre]"), del = ev.target.closest("[data-obdel]");
  if (re) { location.href = shortcutUrl(OB[+re.dataset.obre].line); return; }
  if (del) { OB.splice(+del.dataset.obdel, 1); saveOB(); $("#outb").click(); if (!OB.length) closeSheet(); return; }
  if (ev.target.id === "obfile") {
    const txt = OB.map((x) => x.line).join("\n") + "\n";
    const name = "kabu_" + now().replace(/[-: ]/g, "") + ".txt";
    try {
      const f = new File([txt], name, { type: "text/plain" });
      if (navigator.canShare && navigator.canShare({ files: [f] })) { await navigator.share({ files: [f], title: name }); return; }
    } catch (e) { if (e && e.name === "AbortError") return; }
    try { await navigator.clipboard.writeText(txt); toast("ファイルで送れないので、文字をコピーしました"); } catch (e) { toast("送れませんでした"); }
  }
  if (ev.target.id === "obcopy") { try { await navigator.clipboard.writeText(OB.map((x) => x.line).join("\n")); toast("コピーしました"); } catch (e) { toast("コピーできませんでした"); } }
});

window.addEventListener("online", () => { if (INDEX) $("#meta").textContent = INDEX.meta; });
window.addEventListener("offline", () => { if (INDEX) $("#meta").textContent = INDEX.meta + "(オフライン: 保存したデータ)"; });
start();
