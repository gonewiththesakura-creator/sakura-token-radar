import assert from 'node:assert/strict';
import { readdirSync, readFileSync, statSync } from 'node:fs';
import { join } from 'node:path';
import type { SnapshotFile } from '../lib/types.ts';
import { buildDossier } from '../vendor/makefun-board.ts';

function readJpegDimensions(buf: Buffer): { width: number; height: number } {
  assert.equal(buf[0], 0xff);
  assert.equal(buf[1], 0xd8);
  let i = 2;
  while (i < buf.length) {
    if (buf[i] !== 0xff) break;
    const marker = buf[i + 1]!;
    if (marker === 0xc0 || marker === 0xc2) {
      return { height: buf.readUInt16BE(i + 5), width: buf.readUInt16BE(i + 7) };
    }
    i += 2 + buf.readUInt16BE(i + 2);
  }
  throw new Error('Could not parse JPEG SOF dimensions');
}

function run(): void {
  const root = process.cwd();
  const outDir = join(root, process.env.MAKEFUN_OUTPUT_DIR || 'out');
  const snapshotPath =
    process.env.SNAPSHOT_PATH || 'd:/aliveGEMINI/bounties/makefun/token-radar-01-kit/input/snapshot.json';

  const snapshot: SnapshotFile = JSON.parse(readFileSync(snapshotPath, 'utf8'));
  const board = JSON.parse(readFileSync(join(outDir, 'board.json'), 'utf8'));

  // 1. 758 accounting
  const a = board.audit;
  assert.equal(a.total_indexed, 758);
  assert.equal(a.watchlist_count, 40);
  assert.equal(a.watchlist_count + a.early_pre_token_count, a.ranked_count);
  assert.equal(a.ranked_count + a.live_token_peers_count + a.excluded_count, 758);

  // 2. Held-out CV & Logistic invariants
  const val = board.model.validation;
  assert.equal(val.cv_folds, 5);
  assert.equal(val.n_peers, 128);
  assert.ok(val.final_cv.mdape < val.baseline.mdape, 'CV gate must improve MdAPE');
  assert.ok(val.final_cv.log_rmse < val.baseline.log_rmse, 'CV gate must improve log-RMSE');
  assert.ok(val.ablation.length === 4);
  assert.ok(val.split_sample.train_n > 0 && val.split_sample.test_n > 0);

  const odds = board.model.odds;
  assert.equal(odds.dataset_n, 612);
  assert.ok(odds.cv_roc_auc > 0.5 && odds.cv_roc_auc < 1.0, `unexpected ROC AUC ${odds.cv_roc_auc}`);
  assert.ok(Number.isFinite(odds.cv_brier) && odds.cv_brier > 0 && odds.cv_brier < 0.25);
  assert.equal(odds.calibration_buckets.length, 5);

  // 3. Board rows, watchlist coverage, bootstrap rank CIs, farm economics
  const rows = board.rows;
  assert.ok(Array.isArray(rows) && rows.length === 196);
  const snapSlugs = new Set(snapshot.protocols.map((p) => p.slug));
  const rowSlugs = new Set<string>();
  let prevVal = Infinity;
  const distinctVals = new Set<number>();
  const validVerdicts = new Set(['Strong Farm', 'Selective', 'Watch', 'Skip']);

  for (let i = 0; i < rows.length; i++) {
    const r = rows[i];
    assert.ok(snapSlugs.has(r.slug), `unknown slug ${r.slug}`);
    assert.ok(!rowSlugs.has(r.slug), `duplicate slug ${r.slug}`);
    rowSlugs.add(r.slug);
    assert.equal(r.rank, i + 1);
    assert.equal(r.implied_value_usd, r.expected_value_usd);
    assert.ok(r.rank_p10 >= 1 && r.rank_p10 <= r.rank && r.rank <= r.rank_p90 && r.rank_p90 <= rows.length);
    assert.ok(r.ev_p10 <= r.expected_value_usd && r.expected_value_usd <= r.ev_p90);
    assert.ok(r.p_token > 0 && r.p_token < 1);
    assert.ok(Number.isSafeInteger(r.implied_value_usd) && r.implied_value_usd > 0);
    assert.ok(r.implied_value_usd <= prevVal, `non-monotonic at rank ${r.rank}`);
    prevVal = r.implied_value_usd;
    distinctVals.add(r.implied_value_usd);

    const fe = r.farm_economics;
    assert.equal(fe.slice_usd, 1000);
    assert.ok(Number.isFinite(fe.net_profit_usd) && Number.isFinite(fe.net_per_hour_usd));
    assert.ok(fe.break_even_fdv_usd > 0);
    assert.ok(validVerdicts.has(fe.verdict));

    assert.ok(Array.isArray(r.farm_steps) && r.farm_steps.length >= 3 && r.farm_steps.length <= 12);
    for (const s of r.farm_steps) {
      const trimmed = s.trim();
      assert.ok(trimmed.length >= 20 && trimmed.length <= 600);
      assert.ok(trimmed.includes('$'));
    }
  }
  assert.ok(distinctVals.size > 1);
  for (const wlSlug of snapshot.watchlist) {
    assert.ok(rowSlugs.has(wlSlug), `missing watchlist slug ${wlSlug}`);
  }

  // 4. Dashboard < 64 KB & zero external URLs
  const dashDir = join(outDir, 'dashboard');
  const dashFiles = readdirSync(dashDir);
  assert.ok(dashFiles.includes('index.html'));
  assert.ok(dashFiles.some((f) => f.endsWith('.css')));
  assert.ok(dashFiles.some((f) => f.endsWith('.js')));
  let dashBytes = 0;
  for (const f of dashFiles) {
    const full = join(dashDir, f);
    dashBytes += statSync(full).size;
    const txt = readFileSync(full, 'utf8');
    assert.equal(/https?:\/\//i.test(txt), false, `external URL found in dashboard/${f}`);
  }
  assert.ok(dashBytes < 65_536, `dashboard/ size ${dashBytes} >= 65536`);

  // 5. Screenshots dimensions & dossier size
  const shotsDir = join(outDir, 'screenshots');
  const shotFiles = readdirSync(shotsDir).sort();
  assert.deepEqual(shotFiles, ['1-board.jpg', '2-detail.jpg', '3-filtered.jpg']);
  for (const f of shotFiles) {
    const buf = readFileSync(join(shotsDir, f));
    assert.ok(buf.length <= 350_000, `${f} size ${buf.length} > 350000`);
    const dims = readJpegDimensions(buf);
    assert.equal(dims.width, 1440);
    assert.equal(dims.height, 900);
  }

  const dossierBuf = readFileSync(join(outDir, 'dossier.json'));
  const rebuilt = buildDossier(outDir, {
    text_max_bytes: 65_536,
    screenshots: { max: 4, max_bytes: 524_288 },
    dashboard: { max_files: 400, max_bytes: 4_194_304 },
  });
  assert.equal(Buffer.compare(dossierBuf, Buffer.from(rebuilt)), 0, 'dossier mismatch');
  assert.ok(dossierBuf.length < 1_572_864);
  const dossierObj = JSON.parse(dossierBuf.toString('utf8'));
  assert.equal(dossierObj.text.includes('[Cut at'), false, 'dashboard text was truncated in dossier');

  console.log(
    JSON.stringify({
      ok: true,
      audit: a,
      dashBytes,
      dossierBytes: dossierBuf.length,
      cv_mdape: val.final_cv.mdape,
      cv_roc_auc: odds.cv_roc_auc,
      cv_brier: odds.cv_brier,
      screenshots: shotFiles.map((f) => ({ name: f, bytes: statSync(join(shotsDir, f)).size })),
    }),
  );
}

run();
