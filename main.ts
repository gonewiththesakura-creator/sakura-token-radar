import { cpSync, existsSync, mkdirSync, readdirSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { dirname, join, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';
import { classifySnapshot } from './lib/classify.ts';
import { buildFarmPlan } from './lib/farm_plan.ts';
import type { AuditSummary, BoardRow, SnapshotFile } from './lib/types.ts';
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
  const model = fitValuationModel(classified);

  const candidates = classified.filter(
    (c) => c.bucket === 'watchlist' || c.bucket === 'early_pre_token',
  );
  const livePeers = classified.filter((c) => c.bucket === 'live_token_peers');
  const excluded = classified.filter((c) => c.bucket === 'excluded_wrappers_bridges_versioned');

  const unrankedRows: Omit<BoardRow, 'rank'>[] = candidates.map((item) => {
    const p = item.protocol;
    const val = valueProtocol(item, model, snapshot.floor_usd);
    const farmSteps = buildFarmPlan(item, val);
    return {
      slug: p.slug,
      name: p.name,
      implied_value_usd: val.implied_value_usd,
      farm_steps: farmSteps,
      bucket: item.bucket === 'watchlist' ? 'watchlist' : 'early_pre_token',
      category: p.category ?? 'Uncategorized',
      chains: p.chains,
      tvl_usd: p.tvl_usd,
      change_7d: p.change_7d,
      listed_at: p.listed_at,
      age_days: item.age_days,
      implied_multiple: val.implied_multiple,
      launch_odds_score: val.launch_odds_score,
      audit_reason: item.audit_reason,
      breakdown: val.breakdown,
      top_peers: val.top_peers,
    };
  });

  unrankedRows.sort((a, b) => {
    if (b.implied_value_usd !== a.implied_value_usd) return b.implied_value_usd - a.implied_value_usd;
    if (b.tvl_usd !== a.tvl_usd) return b.tvl_usd - a.tvl_usd;
    return a.slug < b.slug ? -1 : a.slug > b.slug ? 1 : 0;
  });

  const rows: BoardRow[] = unrankedRows.map((row, idx) => ({
    ...row,
    rank: idx + 1,
  }));

  const watchlistCount = candidates.filter((c) => c.bucket === 'watchlist').length;
  const earlyCount = candidates.length - watchlistCount;
  const audit: AuditSummary = {
    total_indexed: snapshot.protocols.length,
    watchlist_count: watchlistCount,
    early_pre_token_count: earlyCount,
    ranked_count: rows.length,
    live_token_peers_count: livePeers.length,
    priced_peers_count: model.peer_count,
    excluded_count: excluded.length,
  };

  const boardPayload = {
    as_of: snapshot.as_of,
    source: snapshot.source,
    floor_usd: snapshot.floor_usd,
    audit,
    model: {
      intercept_a: model.intercept_a,
      slope_b: model.slope_b,
      r_squared: model.r_squared,
      peer_count: model.peer_count,
    },
    rows,
  };

  writeFileSync(join(outDir, 'board.json'), JSON.stringify(boardPayload, null, 2) + '\n', 'utf8');

  const radarData = {
    as_of: snapshot.as_of,
    source: snapshot.source,
    floor_usd: snapshot.floor_usd,
    audit,
    model: {
      intercept_a: model.intercept_a,
      slope_b: model.slope_b,
      r_squared: model.r_squared,
      peer_count: model.peer_count,
      category_stats: model.category_stats,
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
