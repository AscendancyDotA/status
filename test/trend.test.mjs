// Unit test of trend.js – run: bun test test/   (or: node --test test/)
import { test } from "node:test";
import assert from "node:assert/strict";
import { createRequire } from "node:module";
const T = createRequire(import.meta.url)("../trend.js");

const close = (a, b, eps = 1e-9) => assert.ok(Math.abs(a - b) < eps, `${a} != ${b}`);

test("sma: flat series stays flat, warm-up needs half a window", () => {
  const out = T.series(Array(10).fill(5), "sma", 7);
  assert.deepEqual(out.slice(0, 3), [null, null, null]);
  for (const v of out.slice(3)) close(v, 5);
});

test("sma: trailing 7-value mean", () => {
  const v = [1, 2, 3, 4, 5, 6, 7, 8, 9, 10];
  const out = T.series(v, "sma", 7);
  close(out[6], 4); // (1..7)/7
  close(out[9], 7); // (4..10)/7
});

test("sma: missing days are skipped, not zero", () => {
  const v = [10, 10, 10, 10, 10, 10, 10, null, null, null, 10];
  const out = T.series(v, "sma", 7);
  for (const x of out.slice(6)) close(x, 10); // the gap is bridged at 10, never pulled down
});

test("sma: a gap as long as the window breaks the line, then it restarts", () => {
  const v = [4, 4, 4, 4, 4, 4, 4, null, null, null, null, null, null, null, 8, 8, 8, 8];
  const out = T.series(v, "sma", 7);
  close(out[12], 4);
  assert.equal(out[13], null); // window holds only missing days
  assert.equal(out[14], null); // warm-up again
  close(out[17], 8);
});

test("sma: a spike lifts the mean by spike/window only", () => {
  const v = Array(14).fill(10); v[10] = 80;
  const out = T.series(v, "sma", 7);
  close(out[10], 20);
  close(out[13], 20);
});

test("ema: flat, bridging, break after window missing slots", () => {
  for (const x of T.series(Array(8).fill(3), "ema", 3)) close(x, 3);
  const out = T.series([6, 6, null, null, 6], "ema", 3);
  for (const x of out) close(x, 6);
  const br = T.series([6, 6, null, null, null, 2], "ema", 3);
  assert.equal(br[4], null);
  close(br[5], 2);
});

test("emaTime: gaps split segments and never pull towards 0", () => {
  const pts = [];
  for (let t = 0; t < 4 * 3600; t += 900) pts.push([t, 10]);
  for (let t = 9 * 3600; t < 12 * 3600; t += 900) pts.push([t, 20]);
  const segs = T.emaTime(pts, 3600, 2700);
  assert.equal(segs.length, 2);
  for (const [, v] of segs[0]) close(v, 10);
  for (const [, v] of segs[1]) close(v, 20); // restarts at the new level
});

test("emaTime: skips null samples and tracks a step with lag", () => {
  const pts = [[0, 0], [900, null], [1800, 0], [2700, 10], [3600, 10], [4500, 10]];
  const s = T.emaTime(pts, 3600, 2700);
  assert.equal(s.length, 1);
  assert.equal(s[0].length, 5);
  const lastV = s[0].at(-1)[1];
  assert.ok(lastV > 3 && lastV < 10, String(lastV));
});

test("resolve: default only for date-labelled rows with ≥ 10 bars", () => {
  const days = Array.from({ length: 30 }, (_, i) => `${String(i + 1).padStart(2, "0")}.11.`);
  const vals = Array(30).fill(1);
  assert.deepEqual(T.resolve({ labels: days, values: vals }), { kind: "sma", window: 7, label: "Trend 7 T" });
  assert.equal(T.resolve({ labels: days.map((_, h) => `${h} Uhr`), values: vals }), null);
  assert.equal(T.resolve({ labels: days.slice(0, 7), values: vals.slice(0, 7) }), null);
  assert.equal(T.resolve({ labels: days, values: vals, trend: false }), null);
  assert.equal(T.resolve({ labels: days, values: vals, trend: { kind: "none" } }), null);
  assert.deepEqual(T.resolve({ labels: ["a", "b", "c", "d", "e"], values: [1, 2, 3, 4, 5], trend: { kind: "ema", window: 3, unit: "Std" } }), { kind: "ema", window: 3, label: "Trend 3 Std" });
  assert.deepEqual(T.resolve({ labels: days, values: vals, trend: { window: 14, label: "Ø 2 Wochen" } }), { kind: "sma", window: 14, label: "Ø 2 Wochen" });
  assert.equal(T.resolve({ labels: days, values: vals, trend: { window: 30 } }), null); // window must be < bars
  assert.ok(T.resolve({ labels: ["2026-11-01", "2026-11-02", "x"], values: [1, 2, 3], trend: true }) === null); // window 7 ≥ 3 bars
});
