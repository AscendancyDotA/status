// Offline fake data for test/demo.html: replaces fetch() so app.js renders without the server, GitHub or a key.
// Seeded, so screenshots are reproducible. Covers: spikes, a flat series, a 5 h outage gap, a 2 h gap in the last
// 24 h, missing days (null) in owner bar rows, a hint with EMA, trend:false, and non-date rows (no default trend).
(function () {
  "use strict";
  // Local only: on the published site (same origin as the real page) a fake key would overwrite the owner's key.
  if (!(location.protocol === "file:" || /^(localhost|127\.0\.0\.1)$/.test(location.hostname))) {
    document.documentElement.innerHTML = "<p>Testseite – nur lokal öffnen (file:// oder localhost).</p>";
    throw new Error("demo is local only");
  }
  let seed = 940;
  const rnd = () => ((seed = (seed * 1103515245 + 12345) % 2147483648) / 2147483648);
  const now = Math.floor(Date.now() / 1000 / 900) * 900;
  const DAY = 86400;
  const iso = (t) => new Date(t * 1000).toISOString().slice(0, 10);

  // 15-minute history, 8 days
  const rows = [];
  const gapA = [now - 2 * DAY - 5 * 3600, now - 2 * DAY]; // 5 h outage two days ago
  const gapB = [now - 9 * 3600, now - 7 * 3600]; // 2 h hole in the last 24 h
  for (let t = now - 8 * DAY; t < now; t += 900) {
    if ((t > gapA[0] && t < gapA[1]) || (t > gapB[0] && t < gapB[1])) continue;
    const h = new Date(t * 1000).getUTCHours() + 1;
    const evening = Math.max(0, Math.sin(((h - 12) / 12) * Math.PI)); // peak around 18-19 h
    const growth = 1 + (t - (now - 8 * DAY)) / (8 * DAY) * 0.6;
    const players = Math.round(evening * 9 * growth + rnd() * 3 + (rnd() < 0.02 ? 14 : 0));
    const cpu = 6 + evening * 10 + rnd() * 4 + (rnd() < 0.03 ? 45 + rnd() * 30 : 0);
    rows.push({
      t, up: { host: 1, binokel: 1, teamspeak: 1 },
      m: {
        "binokel.players": players,
        "binokel.tables": 3, // flat
        "binokel.db": Math.round(48e6 + (t - (now - 8 * DAY)) * 6), // slowly growing database (bytes)
        "teamspeak.clients": rnd() < 0.1 ? 2 : 0,
        "host.cpu": Math.round(cpu * 10) / 10,
        "host.load": Math.round((0.3 + evening * 0.8 + rnd() * 0.3) * 10) / 10,
        "host.mem": Math.round((41 + (t - (now - 8 * DAY)) / DAY * 0.4 + rnd()) * 10) / 10,
        "host.disk": 37.2,
        "host.tx": 3e9 + (t - (now - 8 * DAY)) * 9000,
        "host.rx": 1e9 + (t - (now - 8 * DAY)) * 3000,
      },
    });
  }
  const byDay = {};
  for (const r of rows) (byDay[iso(r.t)] ||= []).push(r);
  const summary = { files: Object.keys(byDay).sort(), days: {} };
  for (let i = 89; i >= 0; i--) {
    const d = iso(now - i * DAY);
    if (i > 60) continue; // history starts 60 days ago
    const n = 96, down = i === 2 ? 20 : i === 17 ? 3 : 0;
    summary.days[d] = { host: [n - down, n], binokel: [n - down, n], teamspeak: [n, n] };
  }
  const last = rows[rows.length - 1].m;
  const liveDoc = {
    t: now + 300,
    services: [
      { id: "binokel", name: "Binokel", desc: "Spielserver", state: "up", link: "#", linkLabel: "Spielen", metrics: [
        { key: "players", label: "Verbindungen", value: last["binokel.players"], spark: true },
        { key: "tables", label: "Tische offen", value: 3, spark: true },
        { key: "matches", label: "Partien gesamt", value: 18234 },
        { key: "db", label: "Datenbank", value: last["binokel.db"], spark: true, unit: "B" },
      ] },
      { id: "teamspeak", name: "TeamSpeak", desc: "Sprachserver", state: "up", metrics: [{ key: "clients", label: "Nutzer online", value: 0, spark: true }] },
    ],
    host: {
      cpus: 4, cpuPct: last["host.cpu"], load: [last["host.load"], 0.7, 0.6], memUsed: 10.1e9, memTotal: 24e9,
      diskUsed: 17e9, diskTotal: 46e9, uptimeS: 12 * DAY + 3 * 3600,
      egress: { ok: true, month: "2026-12", tx: last["host.tx"], rx: last["host.rx"], allowance: 10e12, pct: 0.06, projected: 2e11, projectedPct: 2, warn: false, warnPct: 70, basisHours: 30, since: now - 30 * 3600 },
    },
  };

  // owner document: 30 daily bars
  const days = Array.from({ length: 30 }, (_, i) => iso(now - (29 - i) * DAY));
  const short = (d) => `${d.slice(8)}.${d.slice(5, 7)}.`;
  const labels = days.map(short);
  const wd = (d) => new Date(d + "T12:00:00Z").getUTCDay();
  const matches = days.map((d, i) => Math.round((8 + i * 0.7) * ([0, 6].includes(wd(d)) ? 1.8 : 1) + rnd() * 5 + (i === 12 ? 60 : 0)));
  const players = days.map((d, i) => ([18, 19, 20].includes(i) ? null : Math.round(4 + i * 0.15 + rnd() * 3 + ([0, 6].includes(wd(d)) ? 3 : 0))));
  const accounts = days.map((_, i) => (i === 25 ? null : Math.round(rnd() * 4 + (i > 22 ? 6 : 1))));
  const flat = days.map(() => 5);
  const funcs = days.map((_, i) => (i < 9 ? null : Math.round(20 + 10 * Math.sin(i / 2.5) + rnd() * 8)));
  const owner = {
    docs: [{
      id: "wirtshaus", title: "Binokel – Spielbetrieb (Testdaten)", at: now,
      sections: [
        { title: "Verlauf (30 Tage)", items: [
          { type: "bars", title: "Partien pro Tag", labels, values: matches },
          { type: "bars", title: "Spieler pro Tag (3 Tage ohne Daten)", labels, values: players, sum: false },
          { type: "bars", title: "Neue Konten pro Tag (1 Tag ohne Daten)", labels, values: accounts },
          { type: "bars", title: "Gleichbleibend", labels, values: flat, note: "Flache Reihe: Trend = 5." },
        ] },
        { title: "Käufe (type: series)", items: [
          { type: "tiles", title: "Kacheln mit Überschrift", note: "und einem Satz darunter", tiles: [{ v: 3, l: "Käufe", s: "7,97 €" }, { v: 0, l: "Stripe", s: "0,00 €" }] },
          { type: "series", title: "Käufe", unit: "€", labels, series: [
            { name: "Google Play", values: days.map((_, i) => (i % 9 === 4 ? 4.99 : 0)) },
            { name: "Windows", values: days.map((_, i) => (i === 13 ? 1.99 : i === 22 ? 9.99 : 0)), base: 1.99 },
            { name: "Stripe", values: days.map(() => 0) },
          ] },
          { type: "series", title: "Eine Reihe", labels, series: [{ name: "angesehen", values: days.map((_, i) => (i === 25 ? 50 : i % 4)) }] },
          { type: "series", title: "Noch nichts", labels, series: [{ name: "angesehen", values: days.map(() => 0) }] },
        ] },
        { title: "Plätze (type: ranks)", items: [
          { type: "ranks", title: "Verlauf", labels, rows: [
            { label: "Binokel", sub: "„binokel“", values: days.map((_, i) => (i < 4 ? 5 : i < 12 ? 3 : 2)), of: days.map(() => 30) },
            { label: "Schnapsen", sub: "„schnapsen“", values: days.map((_, i) => (i < 8 ? 0 : i === 15 ? null : Math.max(9, 24 - i))), of: days.map(() => 20) },
            { label: "Gaigel (ein Tag)", sub: "„gaigel“", values: days.map((_, i) => (i === days.length - 1 ? 3 : null)), of: days.map(() => 50) },
            { label: "Skat", sub: "„skat“", values: days.map(() => 0), of: days.map(() => 30) },
          ] },
        ] },
        { title: "Funktionen (Hinweise im JSON)", items: [
          { type: "bars", title: "Funktion genutzt – trend {kind: ema, window: 3}", labels, values: funcs, trend: { kind: "ema", window: 3, unit: "T" } },
          { type: "bars", title: "Ohne Trend – trend: false", labels, values: matches, trend: false },
          { type: "bars", title: "Uhrzeit (keine Datums-Beschriftung → kein Trend)", labels: Array.from({ length: 24 }, (_, h) => `${h} Uhr`), values: Array.from({ length: 24 }, (_, h) => Math.round(Math.max(0, Math.sin(((h - 8) / 16) * Math.PI)) * 40 + rnd() * 5)) },
        ] },
      ],
    }],
  };

  const json = (o) => new Response(JSON.stringify(o), { status: 200, headers: { "content-type": "application/json" } });
  window.fetch = async (url) => {
    url = String(url);
    if (url.endsWith("status.json")) return json(liveDoc);
    if (url.endsWith("private.json")) return json(owner);
    if (url.endsWith("summary.json")) return json(summary);
    if (url.endsWith("latest.json")) return json({ fetched: now, doc: liveDoc });
    const m = url.match(/days\/(\d{4}-\d{2}-\d{2})\.json$/);
    if (m) return json(byDay[m[1]] || []);
    return new Response("", { status: 404 });
  };
  window.STATUS_CONFIG = {
    liveUrl: "fake://status.json", historyBase: "fake://data/", privateUrl: "fake://private.json",
    privateRefreshMs: 3600e3, refreshMs: 3600e3, historyRefreshMs: 3600e3,
  };
  // a fake owner key (not a real one) so the owner section renders
  try { localStorage.setItem("status.ownerKey", "0123456789abcdef0123456789abcdef"); } catch {}
})();
