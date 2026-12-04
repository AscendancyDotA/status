// Exporter smoke test: database size metric (file + -wal, missing file → null) – run: bun test test/   (or: node --test test/)
// Starts exporter/exporter.ts with bun on a free local port and a temp config; skipped when bun is not installed.
import { test } from "node:test";
import assert from "node:assert/strict";
import { spawn, spawnSync } from "node:child_process";
import { mkdtempSync, writeFileSync, rmSync } from "node:fs";
import { tmpdir } from "node:os";
import { join, dirname } from "node:path";
import { fileURLToPath } from "node:url";
import { createServer } from "node:net";

const root = join(dirname(fileURLToPath(import.meta.url)), "..");
const hasBun = spawnSync("bun", ["--version"]).status === 0;
const freePort = () => new Promise((res) => { const s = createServer().listen(0, "127.0.0.1", () => { const p = s.address().port; s.close(() => res(p)); }); });

test("exporter: metric with `file` reports database size in bytes, null when missing", { skip: !hasBun && "bun not installed" }, async () => {
  const dir = mkdtempSync(join(tmpdir(), "status-exp-"));
  const db = join(dir, "game.sqlite");
  writeFileSync(db, Buffer.alloc(4096));
  writeFileSync(db + "-wal", Buffer.alloc(1000));
  writeFileSync(join(dir, "plain.sqlite"), Buffer.alloc(2048)); // no -wal file
  const port = await freePort(), deadPort = await freePort();
  writeFileSync(join(dir, "config.json"), JSON.stringify({
    listen: "127.0.0.1", port, cacheMs: 0,
    services: [{
      id: "binokel", name: "Binokel", type: "http", url: `http://127.0.0.1:${deadPort}/health`, timeoutMs: 500,
      metrics: [
        { key: "matches", path: "matches", label: "Partien gesamt" },
        { key: "db", file: db, label: "Datenbank", spark: true },
        { key: "plain", file: join(dir, "plain.sqlite"), label: "Ohne WAL" },
        { key: "gone", file: join(dir, "missing.sqlite"), label: "Fehlt" },
      ],
    }],
  }));
  const p = spawn("bun", [join(root, "exporter", "exporter.ts")], { env: { ...process.env, STATUS_CONFIG: join(dir, "config.json") }, stdio: "ignore" });
  try {
    let doc = null;
    for (let i = 0; i < 50 && !doc; i++) {
      try { doc = await (await fetch(`http://127.0.0.1:${port}/status.json`)).json(); } catch { await new Promise((r) => setTimeout(r, 200)); }
    }
    assert.ok(doc, "exporter did not answer");
    const s = doc.services.find((x) => x.id === "binokel");
    const m = Object.fromEntries(s.metrics.map((x) => [x.key, x]));
    assert.equal(s.state, "down"); // nothing listens on the health port …
    assert.equal(m.matches.value, null);
    assert.deepEqual(m.db, { key: "db", label: "Datenbank", value: 5096, spark: true, unit: "B" }); // … the file is still measured
    assert.equal(m.plain.value, 2048);
    assert.equal(m.gone.value, null);
  } finally {
    p.kill();
    rmSync(dir, { recursive: true, force: true });
  }
});
