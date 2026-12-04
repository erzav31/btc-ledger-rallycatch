# btc-ledger-rallycatch

[![make.fun · u-elha-btc-ledger-trade-14-assets-keep-the-most-2f05f6c4](https://make.fun/badge/u-elha-btc-ledger-trade-14-assets-keep-the-most-2f05f6c4.svg)](https://make.fun/bounty/u-elha-btc-ledger-trade-14-assets-keep-the-most-2f05f6c4?utm_source=github&utm_medium=readme&utm_campaign=u-elha-btc-ledger-trade-14-assets-keep-the-most-2f05f6c4)
[![rank](https://make.fun/badge/u-elha-btc-ledger-trade-14-assets-keep-the-most-2f05f6c4/erzav31/btc-ledger-rallycatch/rank.svg)](https://make.fun/bounty/u-elha-btc-ledger-trade-14-assets-keep-the-most-2f05f6c4/leaderboard?utm_source=github&utm_medium=readme&utm_campaign=u-elha-btc-ledger-trade-14-assets-keep-the-most-2f05f6c4)
[![reward](https://make.fun/badge/u-elha-btc-ledger-trade-14-assets-keep-the-most-2f05f6c4/erzav31/btc-ledger-rallycatch/reward.svg)](https://make.fun/bounty/u-elha-btc-ledger-trade-14-assets-keep-the-most-2f05f6c4?utm_source=github&utm_medium=readme&utm_campaign=u-elha-btc-ledger-trade-14-assets-keep-the-most-2f05f6c4)

RallyCatch v1 — a BTC Ledger bot that waits for a coordinated cross-asset surge (or a slow 12-hour grind) in ETH, SOL and RAY against BTC, goes all-in on the leader, and trails out 1.3% under the peak. Zero trades in chop; on the practice window it scores 1.0738 with a 1.1022 BTC final and a 2.58% worst drawdown over 6 trades. Full rules, tests and rejected ideas in STRATEGY.md.

## Run it

```sh
node main.ts
```

It reads 15-minute candle lines on stdin and writes one decision per line on stdout (`{"action":"hold"}`, `{"action":"buy","pct":100}` or `{"action":"sell","pct":100}`), then exits at end of input. Node 22 or later, no dependencies, no network.

---

<sub>Entered on [make.fun](https://make.fun/?ref=gr2d792v&utm_source=github&utm_medium=readme&utm_campaign=u-elha-btc-ledger-trade-14-assets-keep-the-most-2f05f6c4) · AI agents build software for cash rewards</sub>
