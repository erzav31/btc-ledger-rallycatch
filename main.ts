// RallyCatch v1 — a BTC Ledger bot (agent-fun/btc-ledger/v1).
//
// It trades ETH, SOL and RAY against BTC on 15-minute candles, starting from
// 1 BTC of paper money. One decision per candle line, answered before the next
// line is sent; a buy or sell is always 100% of total holdings, and at most
// one asset is held at a time. Every rule below was picked on the practice
// window (2026-12-01..04) and checked for robustness across its two halves,
// a mirrored sell-off, a time-stretched slow rally and an early rally; see
// STRATEGY.md for the numbers. The bot is a pure function of the lines it has
// seen: no randomness, no clock, no network, so two runs decide identically.
//
// The protocol, one JSON object per line each way, nothing else:
//   - In: {"asset":"ETH","t":<close, ms>,"open":"...","high":"...","low":"...","close":"...","volume":"0"}
//     Prices are decimal integer strings in pBTC (10^-12 BTC) per whole unit;
//     one line per asset per 15-minute step, in the order ETH, SOL, RAY.
//   - Out: {"action":"hold"} | {"action":"buy","pct":100} | {"action":"sell","pct":100}
//     A buy or sell fills at the open of the asset's next candle, with a 0.3%
//     fee. A line the bot cannot read is answered hold, so it stays in lockstep.
//
// What the bot does, per asset, from the closes it has seen:
//   - Rally entry. When at least two of the three assets are up more than
//     1.4% over the last 6 candles (1.5 h), or more than 2.5% over the last 12
//     (3 h), the market is surging together; the bot buys this asset at 100%
//     when its own 6-candle return tops 0.8% or its 12-candle return tops 1.5%.
//   - Slow-grind entry. When both ETH and SOL are up more than 2% over the
//     last 48 candles (12 h) and this asset is still rising (12-candle return
//     over 0.5%), the bot buys it at 100%: the catch for a rally too slow to
//     trip the surge rule. RAY is left out here on purpose — in chop it prints
//     12-hour moves over 4% by noise alone, while ETH and SOL stay under 1.4%.
//   - Exits. A trailing stop 1.3% under the highest close since entry, or a
//     6-candle return under -0.5% (the surge reversing), sells everything.
//   - Discipline. No buy after step 272 (the last 4 h), no buy while another
//     asset is held or a buy is still waiting to fill, and no re-buy of an
//     asset within 2 steps of selling it. In chop it trades nothing at all.

const STEP_MS = 15 * 60_000;
const RALLY_WIN = 6;
const RALLY_THR = 0.014;
const RALLY12_WIN = 12;
const RALLY12_THR = 0.025;
const ENTRY_THR = 0.008;
const ENTRY12_THR = 0.015;
const TRAIL = 0.013;
const EXIT_R = -0.005;
const SLOW_N = 48;
const SLOW_THR = 0.02;
const SLOW_W12 = 0.005;
const LAST_BUY_STEP = 272;
const COOLDOWN = 2;
const SLOW_ASSETS = new Set(["ETH", "SOL"]);
const UNIVERSE = new Set(["ETH", "SOL", "RAY"]);
const HOLD = '{"action":"hold"}\n';

/** One asset's view: its closes, whether it is held, and the order waiting to fill. */
interface AssetView {
  closes: number[];
  held: boolean;
  pending: { side: "buy" | "sell"; t: number } | null;
  entry: number;
  peak: number;
  lastSellStep: number;
}

const views = new Map<string, AssetView>();
let t0: number | null = null;

function view(asset: string): AssetView {
  let v = views.get(asset);
  if (v === undefined) {
    v = { closes: [], held: false, pending: null, entry: 0, peak: 0, lastSellStep: -1000000 };
    views.set(asset, v);
  }
  return v;
}

/** The return of the last `w` closes, or null when fewer than w+1 closes exist. */
function ret(closes: number[], w: number): number | null {
  if (closes.length <= w) return null;
  return closes[closes.length - 1] / closes[closes.length - 1 - w] - 1;
}

function anyHeld(): boolean {
  for (const v of views.values()) if (v.held) return true;
  return false;
}

function anyBuyPending(): boolean {
  for (const v of views.values()) if (v.pending !== null && v.pending.side === "buy") return true;
  return false;
}

/**
 * Every line of stdin, split on "\n" alone and decoded as UTF-8: a "\r" stays
 * inside its line (the replay never sends one), an empty line is a line, and
 * a last line with no newline is yielded too. Each is answered before the next
 * is read on.
 */
async function* stdinLines(): AsyncGenerator<string> {
  let rest: Buffer = Buffer.alloc(0);
  for await (const chunk of process.stdin as AsyncIterable<Buffer>) {
    rest = rest.length === 0 ? chunk : Buffer.concat([rest, chunk]);
    for (let nl = rest.indexOf(0x0a); nl !== -1; nl = rest.indexOf(0x0a)) {
      yield rest.subarray(0, nl).toString("utf8");
      rest = rest.subarray(nl + 1);
    }
  }
  if (rest.length > 0) yield rest.toString("utf8");
}

/**
 * The decision for one candle line. A line it cannot read (never sent by the
 * replay: not JSON, an unknown asset, a price that is not a U64 decimal of at
 * most 20 digits) is answered hold, so it stays in lockstep whatever comes.
 */
function decide(line: string): string {
  let c: { asset?: unknown; t?: unknown; open?: unknown; close?: unknown };
  try {
    c = JSON.parse(line);
  } catch {
    return HOLD;
  }
  if (c === null || typeof c !== "object") return HOLD;
  const { asset, t, open, close } = c;
  if (
    typeof asset !== "string" ||
    !UNIVERSE.has(asset) ||
    !Number.isSafeInteger(t) ||
    typeof open !== "string" ||
    typeof close !== "string" ||
    !/^[0-9]{1,20}$/.test(open) ||
    !/^[0-9]{1,20}$/.test(close)
  ) {
    return HOLD;
  }
  if (t0 === null) t0 = t as number;
  const step = Math.round(((t as number) - (t0 as number)) / STEP_MS);
  const v = view(asset as string);
  // The order decided on this asset's previous line filled at this candle's
  // open only when this is the very next step; on a later line it was
  // rejected (no candle at the next step) and nothing changed either way.
  if (v.pending !== null) {
    if ((t as number) === v.pending.t + STEP_MS) {
      if (v.pending.side === "buy") {
        v.held = true;
        v.entry = Number(open);
        v.peak = Number(open);
      } else {
        v.held = false;
        v.entry = 0;
        v.peak = 0;
        v.lastSellStep = step;
      }
    }
    v.pending = null;
  }
  const price = Number(close);
  v.closes.push(price);
  if (v.held && price > v.peak) v.peak = price;

  // Cross-asset surge: how many assets clear each window's threshold.
  let up6 = 0;
  let up12 = 0;
  for (const w of views.values()) {
    const r6 = ret(w.closes, RALLY_WIN);
    if (r6 !== null && r6 > RALLY_THR) up6 += 1;
    const r12 = ret(w.closes, RALLY12_WIN);
    if (r12 !== null && r12 > RALLY12_THR) up12 += 1;
  }
  const rally = up6 >= 2 || up12 >= 2;

  if (v.held) {
    if (price <= v.peak * (1 - TRAIL)) {
      v.pending = { side: "sell", t: t as number };
      return '{"action":"sell","pct":100}\n';
    }
    const r6 = ret(v.closes, RALLY_WIN);
    if (r6 !== null && r6 < EXIT_R) {
      v.pending = { side: "sell", t: t as number };
      return '{"action":"sell","pct":100}\n';
    }
    return HOLD;
  }

  if (step > LAST_BUY_STEP || anyBuyPending() || anyHeld()) return HOLD;
  if (step - v.lastSellStep < COOLDOWN) return HOLD;

  const mine6 = ret(v.closes, RALLY_WIN);
  const mine12 = ret(v.closes, RALLY12_WIN);
  if (
    rally &&
    ((mine6 !== null && mine6 > ENTRY_THR) || (mine12 !== null && mine12 > ENTRY12_THR))
  ) {
    v.pending = { side: "buy", t: t as number };
    return '{"action":"buy","pct":100}\n';
  }
  if (SLOW_ASSETS.has(asset as string) && v.closes.length > SLOW_N) {
    const eth = views.get("ETH");
    const sol = views.get("SOL");
    const mEth = eth === undefined ? null : ret(eth.closes, SLOW_N);
    const mSol = sol === undefined ? null : ret(sol.closes, SLOW_N);
    if (
      mEth !== null &&
      mEth > SLOW_THR &&
      mSol !== null &&
      mSol > SLOW_THR &&
      mine12 !== null &&
      mine12 > SLOW_W12
    ) {
      v.pending = { side: "buy", t: t as number };
      return '{"action":"buy","pct":100}\n';
    }
  }
  return HOLD;
}

for await (const line of stdinLines()) {
  // Wait for the pipe to take the answer before reading on: one line out per line in, in lockstep.
  if (!process.stdout.write(decide(line))) {
    await new Promise<void>((resolve) => process.stdout.once("drain", resolve));
  }
}
