import { cpSync, existsSync, mkdirSync, readdirSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { dirname, join, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';
import { classifySnapshot } from './lib/classify.ts';
import { buildFarmPlan, computeFarmEconomics } from './lib/farm_plan.ts';
import { fitOddsModel, runBootstrapRanks } from './lib/odds.ts';
import type { AuditSummary, BoardRow, SnapshotFile } from './lib/types.ts';
import { extractPricedPeers } from './lib/validation.ts';
import { fitValuationModel, valueProtocol } from './lib/valuation.ts';
import { buildDossier } from './vendor/makefun-board.ts';

function parseArgs(argv: string[]): { inputPath: string; skipDossier: boolean } {
  let inputPath = '/input/snapshot.json';
  let skipDossier = false;
  for (let i = 0; i < argv.length; i++) {
    const arg = argv[i];
    if (arg === '--input' && i + 1 < argv.length) {
      inputPath = argv[++i]!;
    } else if (arg === '--skip-dossier') {
      skipDossier = true;
    }
  }
  return { inputPath, skipDossier };
}

function copyCleanDir(src: string, dest: string): void {
  if (existsSync(dest)) rmSync(dest, { recursive: true, force: true });
  mkdirSync(dest, { recursive: true });
  for (const entry of readdirSync(src, { withFileTypes: true })) {
    if (entry.name.startsWith('.')) continue;
    const from = join(src, entry.name);
    const to = join(dest, entry.name);
    if (entry.isDirectory()) {
      copyCleanDir(from, to);
    } else if (entry.isFile()) {
      cpSync(from, to);
    }
  }
}

function main(): void {
  const { inputPath, skipDossier } = parseArgs(process.argv.slice(2));
  const rootDir = dirname(fileURLToPath(import.meta.url));
  const outDir = resolve(process.env.MAKEFUN_OUTPUT_DIR || '/output');
  mkdirSync(outDir, { recursive: true });

  const snapshot: SnapshotFile = JSON.parse(readFileSync(resolve(inputPath), 'utf8'));
  const classified = classifySnapshot(snapshot);
  const valModel = fitValuationModel(classified);
  const oddsModel = fitOddsModel(classified);

  const candidates = classified.filter(
    (c) => c.bucket === 'watchlist' || c.bucket === 'early_pre_token',
  );
  const livePeers = classified.filter((c) => c.bucket === 'live_token_peers');
  const excluded = classified.filter((c) => c.bucket === 'excluded_wrappers_bridges_versioned');

  const prelim = candidates.map((item) => {
    const p = item.protocol;
    const val = valueProtocol(item, valModel);
    const odds = oddsModel.predictWithContribs(item);
    const expectedValueUsd = Math.max(10_000, Math.round(val.v_launch_usd * odds.p_token));
    const econ = computeFarmEconomics(item, expectedValueUsd, odds.p_token, 1000);
    const farmSteps = buildFarmPlan(item, expectedValueUsd, odds.p_token, econ);
    return { item, val, odds, expectedValueUsd, econ, farmSteps, tvl: p.tvl_usd, slug: p.slug };
  });

  prelim.sort((a, b) => {
    if (b.expectedValueUsd !== a.expectedValueUsd) return b.expectedValueUsd - a.expectedValueUsd;
    if (b.tvl !== a.tvl) return b.tvl - a.tvl;
    return a.slug < b.slug ? -1 : a.slug > b.slug ? 1 : 0;
  });

  const pointRanks = new Map<string, number>();
  const pointEvs = new Map<string, number>();
  prelim.forEach((entry, idx) => {
    pointRanks.set(entry.slug, idx + 1);
    pointEvs.set(entry.slug, entry.expectedValueUsd);
  });

  const bootMap = runBootstrapRanks(
    candidates,
    extractPricedPeers(classified),
    classified,
    oddsModel,
    valModel.validation.kept_terms.includes('category_residual'),
    pointRanks,
    pointEvs,
    200,
  );

  const rows: BoardRow[] = prelim.map((entry, idx) => {
    const p = entry.item.protocol;
    const boot = bootMap.get(p.slug)!;
    return {
      slug: p.slug,
      name: p.name,
      rank: idx + 1,
      rank_p10: boot.rank_p10,
      rank_p90: boot.rank_p90,
      implied_value_usd: entry.expectedValueUsd,
      v_launch_usd: entry.val.v_launch_usd,
      p_token: entry.odds.p_token,
      expected_value_usd: entry.expectedValueUsd,
      ev_p10: boot.ev_p10,
      ev_p90: boot.ev_p90,
      farm_steps: entry.farmSteps,
      bucket: entry.item.bucket === 'watchlist' ? 'watchlist' : 'early_pre_token',
      category: p.category ?? 'Uncategorized',
      chains: p.chains,
      tvl_usd: p.tvl_usd,
      change_7d: p.change_7d,
      listed_at: p.listed_at,
      age_days: entry.item.age_days,
      implied_multiple: entry.val.implied_multiple,
      audit_reason: entry.item.audit_reason,
      breakdown: entry.val.breakdown,
      odds_breakdown: entry.odds.contribs,
      farm_economics: entry.econ,
      top_peers: entry.val.top_peers,
    };
  });

  const watchlistCount = candidates.filter((c) => c.bucket === 'watchlist').length;
  const earlyCount = candidates.length - watchlistCount;
  const audit: AuditSummary = {
    total_indexed: snapshot.protocols.length,
    watchlist_count: watchlistCount,
    early_pre_token_count: earlyCount,
    ranked_count: rows.length,
    live_token_peers_count: livePeers.length,
    priced_peers_count: valModel.peer_count,
    excluded_count: excluded.length,
  };

  const boardPayload = {
    as_of: snapshot.as_of,
    source: snapshot.source,
    floor_usd: snapshot.floor_usd,
    audit,
    model: {
      intercept_a: valModel.intercept_a,
      slope_b: valModel.slope_b,
      r_squared: valModel.r_squared,
      peer_count: valModel.peer_count,
      validation: valModel.validation,
      odds: oddsModel.summary,
    },
    rows,
  };

  writeFileSync(join(outDir, 'board.json'), JSON.stringify(boardPayload) + '\n', 'utf8');

  const radarData = {
    as_of: snapshot.as_of,
    source: snapshot.source,
    floor_usd: snapshot.floor_usd,
    audit,
    model: {
      intercept_a: valModel.intercept_a,
      slope_b: valModel.slope_b,
      r_squared: valModel.r_squared,
      peer_count: valModel.peer_count,
      category_stats: valModel.category_stats,
      validation: valModel.validation,
      odds: oddsModel.summary,
      scatter_peers: valModel.all_priced_peers.map((p) => ({
        slug: p.slug,
        name: p.name,
        symbol: p.symbol,
        category: p.category ?? 'Uncategorized',
        tvl_usd: p.tvl_usd,
        mcap_usd: p.mcap_usd,
        ratio: p.mcap_tvl_ratio,
      })),
    },
    rows,
    live_peers: livePeers
      .map((c) => ({
        slug: c.protocol.slug,
        name: c.protocol.name,
        symbol: c.protocol.symbol,
        category: c.protocol.category ?? 'Uncategorized',
        chains: c.protocol.chains,
        tvl_usd: c.protocol.tvl_usd,
        mcap_usd: c.protocol.mcap_usd,
        change_7d: c.protocol.change_7d,
        listed_at: c.protocol.listed_at,
        age_days: c.age_days,
        audit_reason: c.audit_reason,
      }))
      .sort((a, b) => (b.mcap_usd ?? 0) - (a.mcap_usd ?? 0) || b.tvl_usd - a.tvl_usd || (a.slug < b.slug ? -1 : 1)),
    excluded: excluded
      .map((c) => ({
        slug: c.protocol.slug,
        name: c.protocol.name,
        category: c.protocol.category ?? 'Uncategorized',
        chains: c.protocol.chains,
        tvl_usd: c.protocol.tvl_usd,
        change_7d: c.protocol.change_7d,
        listed_at: c.protocol.listed_at,
        audit_reason: c.audit_reason,
      }))
      .sort((a, b) => b.tvl_usd - a.tvl_usd || (a.slug < b.slug ? -1 : 1)),
  };

  writeFileSync(
    join(outDir, 'data.js'),
    `window.__RADAR_DATA__ = ${JSON.stringify(radarData)};\n`,
    'utf8',
  );

  copyCleanDir(join(rootDir, 'dashboard'), join(outDir, 'dashboard'));
  const srcShots = join(rootDir, 'screenshots');
  if (existsSync(srcShots)) {
    copyCleanDir(srcShots, join(outDir, 'screenshots'));
  }

  if (!skipDossier) {
    const dossier = buildDossier(outDir, {
      text_max_bytes: 65_536,
      screenshots: { max: 4, max_bytes: 524_288 },
      dashboard: { max_files: 400, max_bytes: 4_194_304 },
    });
    writeFileSync(join(outDir, 'dossier.json'), dossier);
  }
}

main();
