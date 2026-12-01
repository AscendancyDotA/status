// Trend lines for the status page charts (item 940). Plain JS, no dependencies; used by app.js in the browser
// (window.StatusTrend) and by the unit test (module.exports).
//
// Two kinds, chosen per data shape:
// - 15-minute history (sparks): a time-based EMA, debiased (sum of weights normalised), so it copes with the uneven
//   GitHub cron spacing and needs no warm-up. Causal on purpose: a status page is read at its right edge ("where
//   are we now"), and a centred average would stop half a window before "now".
// - Daily bar rows: trailing mean over the last N days (default 7). Seven days cancel the weekday rhythm exactly
//   (weekend peaks), and "Ø der letzten 7 Tage" is a number the owner can check by hand. EMA is available per row.
// Gaps never count as 0: missing samples (null/undefined/NaN) are skipped. Short gaps are bridged; a gap longer than
// the window (daily) or than `gap` seconds (15-min history) breaks the line.
(function (root) {
  "use strict";
  const ok = (v) => typeof v === "number" && isFinite(v);

  /**
   * Time EMA over [t, v] points (t in seconds, sorted). tau = time constant in seconds.
   * Returns segments of [t, trend] – a new segment starts after a gap > `gap` seconds.
   */
  function emaTime(pts, tau, gap) {
    const segs = [];
    let cur = null, num = 0, den = 0, lt = null;
    for (const p of pts) {
      const t = p[0], v = p[1];
      if (!ok(v) || !ok(t)) continue;
      if (lt == null || t - lt > gap) { cur = []; segs.push(cur); num = 0; den = 0; }
      else { const d = Math.exp(-(t - lt) / tau); num *= d; den *= d; }
      num += v; den += 1; lt = t;
      cur.push([t, num / den]);
    }
    return segs;
  }

  /**
   * Trend over evenly spaced values (one per day/bar). Missing values are skipped and bridged.
   * kind "sma": trailing mean of the non-missing values in the last `window` slots; drawn once at least
   *             ceil(window / 2) of them exist, null when the whole window is empty.
   * kind "ema": alpha = 2 / (window + 1), debiased; a missing slot only decays the weights (the value is carried),
   *             after `window` missing slots in a row the line breaks and restarts.
   * Returns an array of the same length (number or null).
   */
  function series(values, kind, window) {
    const n = values.length, out = new Array(n).fill(null);
    const w = Math.max(1, Math.round(window));
    if (kind === "ema") {
      const d = 1 - 2 / (w + 1);
      let num = 0, den = 0, miss = 0;
      for (let i = 0; i < n; i++) {
        const v = values[i];
        if (ok(v)) { num = num * d + v; den = den * d + 1; miss = 0; }
        else if (den > 0) { num *= d; den *= d; if (++miss >= w) { num = 0; den = 0; } }
        out[i] = den > 0 ? num / den : null;
      }
      return out;
    }
    const warm = Math.ceil(w / 2);
    let sum = 0, cnt = 0, started = false;
    for (let i = 0; i < n; i++) {
      if (ok(values[i])) { sum += values[i]; cnt++; }
      const j = i - w;
      if (j >= 0 && ok(values[j])) { sum -= values[j]; cnt--; }
      if (cnt >= warm) started = true;
      if (!cnt) started = false;
      out[i] = started ? sum / cnt : null;
    }
    return out;
  }

  const DATE_LABEL = /^(\d{1,2}\.\d{1,2}\.(\d{2}|\d{4})?|\d{4}-\d{2}-\d{2})$/;
  const DEFAULT = { kind: "sma", window: 7, unit: "T" };

  /**
   * Resolves the trend settings of an owner bar row.
   * `trend` absent: default (7-day trailing mean) when the labels are dates (DD.MM. / DD.MM.YYYY / YYYY-MM-DD)
   * and there are at least 10 bars – distributions such as "per hour of day" or "per weekday" get no line.
   * `trend: false` = off, `trend: true` = default forced, `trend: {kind, window, unit, label}` = own settings.
   * Returns null (no line) or {kind, window, label}.
   */
  function resolve(row) {
    const t = row && row.trend, labels = (row && row.labels) || [], n = ((row && row.values) || []).length;
    let o;
    if (t === false || t === null || (t && t.kind === "none")) return null;
    if (t === true) o = { ...DEFAULT };
    else if (t && typeof t === "object") o = { ...DEFAULT, ...t };
    else {
      if (n < 10 || !labels.length || !labels.every((l) => DATE_LABEL.test(String(l).trim()))) return null;
      o = { ...DEFAULT };
    }
    const kind = o.kind === "ema" ? "ema" : "sma";
    const window = Math.round(Number(o.window));
    if (!(window >= 2) || window >= n) return null;
    const label = typeof o.label === "string" && o.label ? o.label : `Trend ${window}${o.unit ? " " + o.unit : ""}`;
    return { kind, window, label };
  }

  const last = (arr) => { for (let i = arr.length - 1; i >= 0; i--) if (ok(arr[i])) return arr[i]; return null; };

  const api = { emaTime, series, resolve, last, DATE_LABEL };
  if (typeof module === "object" && module.exports) module.exports = api;
  else root.StatusTrend = api;
})(typeof window !== "undefined" ? window : globalThis);
