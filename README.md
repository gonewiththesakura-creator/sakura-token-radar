# Sakura Token Launch Radar

[![make.fun · token-radar-01](https://make.fun/badge/token-radar-01.svg)](https://make.fun/bounty/token-radar-01?utm_source=github&utm_medium=readme&utm_campaign=token-radar-01)
[![rank](https://make.fun/badge/token-radar-01/gonewiththesakura-creator/sakura-token-radar/rank.svg)](https://make.fun/bounty/token-radar-01/leaderboard?utm_source=github&utm_medium=readme&utm_campaign=token-radar-01)
[![reward](https://make.fun/badge/token-radar-01/gonewiththesakura-creator/sakura-token-radar/reward.svg)](https://make.fun/bounty/token-radar-01?utm_source=github&utm_medium=readme&utm_campaign=token-radar-01)

An empirical, zero-dependency Token Launch Radar built for the [make.fun](https://make.fun/?utm_source=github&utm_medium=readme&utm_campaign=token-radar-01) `token-radar-01` competition.

## Architecture

- **`lib/classify.ts`**: Audits 100% of the sealed snapshot (`758` protocols) into four mutually exclusive buckets: `watchlist` (40), `early_pre_token` (below-floor & clean sub-protocol candidates), `live_token_peers` (416 already-tokenized protocols), and `excluded_wrappers_bridges_versioned` (bridges, liquid staking/restaking, CEX custody, wrapped/staked assets, and versioned deployments).
- **`lib/valuation.ts`**: Fits a Huber-weighted IRLS log-log size curve (`log10(mcap/tvl) = a + b * log10(tvl)`) over the snapshot's live-token peers with positive market cap, applies empirical Bayesian-shrunk category median residuals, bounded 7-day TVL momentum, operating age without a token, and multi-chain footprint multipliers, and selects comparable live peer benchmarks.
- **`lib/farm_plan.ts`**: Generates concrete, chain- and category-tailored farming playbooks with explicit `$USD` capital/gas budgets and cadence windows.
- **`dashboard/`**: Offline Dark Obsidian interface (`index.html`, `app.css`, `app.js`) with a 758-protocol accounting strip, sortable/filterable radar table, interactive model sensitivity sandbox, protocol valuation waterfall & peer comps detail view, and audited exclusion/peer inspector.

## Run

```bash
MAKEFUN_OUTPUT_DIR=out node main.ts --input /input/snapshot.json
```

## License

[MIT](LICENSE)
