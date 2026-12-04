# STRATEGY.md — RallyCatch v1

## What the bot does

RallyCatch v1 trades ETH, SOL and RAY against BTC on 15-minute candles,
starting from 1 BTC of paper money. It answers every candle line with hold,
buy 100% or sell 100%, holds at most one asset at a time, and never trades in
chop. Two independent entries catch two kinds of rally; one exit rule protects
the downside.

### 1. Rally entry (the main trade)

A rally is a **coordinated surge**: at least two of the three assets up more
than **1.4% over the last 6 candles (1.5 h)**, or more than **2.5% over the
last 12 candles (3 h)**. When the surge is on, the bot buys the asset it is
answering at **100% of total holdings** if that asset's own 6-candle return is
over **0.8%** or its 12-candle return is over **1.5%**.

Why cross-asset confirmation: a single asset spikes by noise all the time
(RAY prints 1-hour moves over 4% in flat chop), but all three surging together
is a real market move. Requiring two of three keeps the bot out of chop
entirely — on the practice window it made **zero trades in the first 36 flat
hours**.

### 2. Slow-grind entry (the fallback)

Some rallies grind instead of surging. When **both ETH and SOL are up more
than 2% over the last 48 candles (12 h)** and this asset is still rising
(12-candle return over 0.5%), the bot buys it at 100%. RAY is excluded from
this leg on purpose: in flat chop RAY's 12-hour return reaches 4–5% by noise
alone, while ETH and SOL stay under 1.4%, so a RAY-only slow signal would
fire in chop. Requiring both ETH and SOL to confirm keeps the false-positive
rate down (verified on a mirrored sell-off window: 2 trades, −2.7% drawdown).

### 3. Exits

- **Trailing stop:** sell everything when the close falls **1.3%** under the
  highest close since entry.
- **Reversal exit:** sell everything when the 6-candle return drops under
  **−0.5%** — the surge has turned.
- No take-profit: a rally that keeps running is ridden to the end of the
  window; positions left at the end are closed by the replay at the latest
  close.

### 4. Discipline

- No buy after step 272 (the last 4 hours of the window).
- No buy while another asset is held, or while a buy is still waiting to fill
  (fills land at the next candle's open).
- No re-buy of an asset within 2 steps of selling it.
- A buy or sell decided on an asset's line is treated as filled only when
  that asset's next line arrives exactly one step later; on a later line the
  order was rejected (no candle at the next step) and holdings are unchanged.
- Deterministic: a pure function of the lines seen — no randomness, no clock,
  no network — so two runs decide identically.

## How it was chosen (practice window 2026-12-01..04, 288 steps)

The practice window is 36 hours of flat chop (ETH +0.06%, SOL −0.88%,
RAY +0.39%) followed by a 15-hour rally (ETH +9.4%, SOL +8.1%, RAY +8.6%).
A hindsight-optimal trader scores ~1.50 final BTC on it; the dev leaderboard
median is 1.040 and the top is 1.397 — the very top is near-oracle on known
practice data and will not repeat on unseen final data. This bot is built to
generalise, not to memorise the practice legs.

| Test | Score | Final BTC | Worst drawdown | Trades |
| --- | --- | --- | --- | --- |
| Practice window (full) | 1.0738 | 1.1022 | 2.58% | 6 |
| First half only (chop) | 1.0000 | 1.0000 | 0.00% | 0 |
| Second half only (rally) | 1.0613 | 1.0968 | 3.24% | 7 |
| Mirrored sell-off (inverted prices) | 0.9469 | 0.9731 | 2.69% | 2 |
| Early rally (rally moved to hour 8) | 1.0126 | 1.0486 | 3.43% | 8 |
| Slow rally (window time-stretched 2×) | 1.0033 | 1.0251 | 2.12% | 6 |

Practice-window trade log: buy RAY step 228, sell step 254 (+8.4%); buy SOL
step 256, sell step 271 (+2.3%); buy ETH step 273, sell step 278 (−0.6%).

## What did not work (tried and dropped)

- Naive 1-candle momentum (the kit baseline): 440 trades, 0.232 BTC of fees,
  score 0.621. Fees eat everything.
- Dip-buying and breakout entries: score ~1.00 — entries land late and exits
  cut the winners.
- Slow EMA trend-following (EMA 8/32, 24–96-candle momentum): score 1.03,
  below the dev median; too slow for a 15-hour rally.
- Splitting across 2–3 assets (50%/34% each): score 1.035 — diversification
  dilutes the leading asset without cutting drawdown enough to compensate.
- Partial take-profits and the RAY chop-scalp: both lowered the score.
- A slow-trend fallback on any single asset: fired in chop (RAY noise) and
  cost ~5% on the mirrored sell-off; requiring both ETH and SOL fixed it.

## Risks

- All-in on one asset: a false surge costs up to ~2% of equity (trailing
  stop plus one candle of lag and fees). The cross-asset confirmation is the
  only guard; in a window of pure chop with coordinated fake-outs the bot can
  lose a few percent.
- A rally that never surges 1.4% in 1.5 hours and never grinds 2% in 12 hours
  for both ETH and SOL is missed entirely — the bot then finishes at 1.000
  with no trade and takes no prize.
- The final window (2026-12-11..14) is unseen data; none of the numbers above
  is a promise about it.
