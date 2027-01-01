// 株テーブル(PWA)のサービスワーカー: 画面のファイルは保存したものを使い、データ(data/)は通信できれば新しいもの・できなければ保存したもの
const V = "20270102011622";
const SHELL = "kt-shell-" + V;
const DATA = "kt-data";
const LIB = "kt-lib-1";   // グラフの部品(plotly)。データの更新では消さない
const FILES = ["./", "index.html", "app.js", "hub.js", "app.css", "manifest.webmanifest", "icon-180.png", "icon-192.png", "icon-512.png"];
const LAZY = ["plotly.min.js"];   // グラフの部品(大きいので、初めて使うときに保存)
self.addEventListener("install", (ev) => {
  ev.waitUntil(caches.open(SHELL).then((c) => c.addAll(FILES)).then(() => self.skipWaiting()));
});
self.addEventListener("activate", (ev) => {
  ev.waitUntil(caches.keys().then((ks) => Promise.all(ks.filter((k) => k !== SHELL && k !== DATA && k !== LIB).map((k) => caches.delete(k)))).then(() => self.clients.claim()));
});
self.addEventListener("fetch", (ev) => {
  const u = new URL(ev.request.url);
  if (ev.request.method !== "GET" || u.origin !== location.origin) return;
  if (u.pathname.includes("/data/")) {
    ev.respondWith(fetch(ev.request).then((r) => {
      if (r.ok) { const cp = r.clone(); caches.open(DATA).then((c) => c.put(u.pathname, cp)); }
      return r;
    }).catch(() => caches.open(DATA).then((c) => c.match(u.pathname)).then((r) => r || Response.error())));
    return;
  }
  if (LAZY.some((f) => u.pathname.endsWith("/" + f))) {
    ev.respondWith(caches.open(LIB).then((c) => c.match(ev.request, { ignoreSearch: true }).then((r) => r || fetch(ev.request).then((n) => { if (n.ok) c.put(ev.request, n.clone()); return n; }))));
    return;
  }
  ev.respondWith(caches.match(ev.request, { ignoreSearch: true }).then((r) => r || fetch(ev.request)));
});
