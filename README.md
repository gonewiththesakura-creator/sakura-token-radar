# Sakura Token Launch Radar

[![make.fun · token-radar-01](https://make.fun/badge/token-radar-01.svg)](https://make.fun/bounty/token-radar-01?utm_source=github&utm_medium=readme&utm_campaign=token-radar-01)
[![rank](https://make.fun/badge/token-radar-01/gonewiththesakura-creator/sakura-token-radar/rank.svg)](https://make.fun/bounty/token-radar-01/leaderboard?utm_source=github&utm_medium=readme&utm_campaign=token-radar-01)
[![reward](https://make.fun/badge/token-radar-01/gonewiththesakura-creator/sakura-token-radar/reward.svg)](https://make.fun/bounty/token-radar-01?utm_source=github&utm_medium=readme&utm_campaign=token-radar-01)

An empirical, zero-dependency Token Launch Radar built for the [make.fun](https://make.fun/?utm_source=github&utm_medium=readme&utm_campaign=token-radar-01) `token-radar-01` competition.

## Unified Architecture

- **`dashboard/model.js`**: Single deterministic engine executed identically by `main.ts` (Node) and `dashboard/app.js` (browser, verifying `0.00%` drift live):
  - **758-Protocol Audit (`classifySnapshot`)**: `40` Watchlist + `156` Early Pre-Token = `196` Ranked (protocols that record no token) | `416` Live Peers (`128` priced) | `146` Excluded Wrappers/Bridges/Versioned.
  - **Conditional `V|launch` (`fitHuberSizeCurve` + `fitCategoryFactors`)**: Huber-IRLS log-log curve with Bayesian-shrunk category residuals (`5-fold CV MdAPE 84.06%`, `Walk-Forward Miss 3.073x vs 4.912x naive TVL`).
  - **Empirical `P(token)` & Bootstrap CI (`fitOddsModel` + `runBootstrapRanks`)**: L2-regularized Newton-IRLS logistic regression over TVL, 7d flow, operating age, chain count, and LOO category live rate (`5-fold ROC AUC 0.819`, `Brier 0.157`, `WF AUC 0.584`), `2/2` shuffled placebos rejected, and `B=200` bootstrap `rank_p10..rank_p90`.
  - **Pro-Rata Farm Economics (`computeFarmEconomics` + `buildFarmPlan`)**: `$1K / $5K / $10K` slice pool share, chain-aware gas, 90-day 5% APY opportunity cost, net `$/hr`, break-even FDV, and costed/timed playbooks.
- **`dashboard/` (`index.html`, `app.css`, `model.js`, `app.js`)**: Dark Obsidian UI (`< 64 KB` total so 100% fits untruncated in `dossier.json`) with inline SVG log-log scatter, expandable row playbooks, Evidence Court, and CSV export.

## Run

```bash
MAKEFUN_OUTPUT_DIR=out node main.ts --input /input/snapshot.json
```

## License

[MIT](LICENSE)
