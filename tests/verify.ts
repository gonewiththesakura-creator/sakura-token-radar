import assert from 'node:assert/strict';
import { spawn } from 'node:child_process';
import { readdirSync, readFileSync, statSync } from 'node:fs';
import { createServer } from 'node:http';
import { extname, join, resolve } from 'node:path';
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

async function checkBrowserDrift(outDir: string): Promise<{ driftCount: number; maxDriftPct: number; total: number }> {
  const mime: Record<string, string> = { '.html': 'text/html', '.css': 'text/css', '.js': 'application/javascript', '.json': 'application/json' };
  const server = createServer((req, res) => {
    const reqPath = decodeURIComponent((req.url || '/').split('?')[0]!);
    const rel = reqPath === '/' ? 'dashboard/index.html' : reqPath.replace(/^\/+/, '');
    const full = resolve(outDir, rel);
    if (!full.startsWith(resolve(outDir))) { res.writeHead(403).end(); return; }
    try {
      const body = readFileSync(full);
      res.writeHead(200, { 'Content-Type': mime[extname(full)] || 'application/octet-stream' }).end(body);
    } catch {
      res.writeHead(404).end();
    }
  });
  await new Promise<void>((r) => server.listen(0, '127.0.0.1', r));
  const addr = server.address();
  const port = typeof addr === 'object' && addr ? addr.port : 0;

  try {
    const py = `
import json, sys
from playwright.sync_api import sync_playwright
errs, failed = [], []
with sync_playwright() as p:
    b = p.chromium.launch(headless=True)
    pg = b.new_page(viewport={'width': 1440, 'height': 900})
    pg.on('console', lambda m: errs.append(m.text) if m.type == 'error' else None)
    pg.on('pageerror', lambda e: errs.append(str(e)))
    pg.on('requestfailed', lambda r: failed.append(r.url))
    pg.goto('http://127.0.0.1:${port}/dashboard/index.html', wait_until='networkidle')
    pg.wait_for_selector('tr.data-row')
    drift = pg.evaluate('window.__LIVE_DRIFT__')
    b.close()
assert not errs, f'Chromium console/page errors: {errs}'
assert not failed, f'Chromium failed requests: {failed}'
print(json.dumps(drift))
`;
    const out = await new Promise<string>((res, rej) => {
      const proc = spawn('python', ['-c', py], { stdio: ['ignore', 'pipe', 'pipe'] });
      let stdout = '', stderr = '';
      proc.stdout.on('data', (d) => (stdout += d));
      proc.stderr.on('data', (d) => (stderr += d));
      proc.on('close', (code) => (code === 0 ? res(stdout.trim()) : rej(new Error(stderr || stdout))));
    });
    return JSON.parse(out);
  } finally {
    server.close();
  }
}

async function run(): Promise<void> {
  const root = process.cwd();
  const outDir = join(root, process.env.MAKEFUN_OUTPUT_DIR || 'out');
  const snapshotPath = process.env.SNAPSHOT_PATH || 'd:/aliveGEMINI/bounties/makefun/token-radar-01-kit/input/snapshot.json';

  const snapshot: SnapshotFile = JSON.parse(readFileSync(snapshotPath, 'utf8'));
  const board = JSON.parse(readFileSync(join(outDir, 'board.json'), 'utf8'));

  // 1. 758 accounting
  const a = board.audit;
  assert.equal(a.total_indexed, 758);
  assert.equal(a.watchlist_count, 40);
  assert.equal(a.watchlist_count + a.early_pre_token_count, a.ranked_count);
  assert.equal(a.ranked_count + a.live_token_peers_count + a.excluded_count, 758);

  // 2. Dual Holdout & Placebos & Logistic invariants
  const val = board.model.validation;
  assert.equal(val.cv_folds, 5);
  assert.equal(val.n_peers, 128);
  assert.ok(val.final_cv.mdape < val.baseline.mdape);
  assert.ok(val.final_cv.log_rmse < val.baseline.log_rmse);
  assert.ok(val.walk_forward.model_miss < val.walk_forward.naive_miss);
  assert.ok(val.walk_forward.model_miss < val.walk_forward.const_miss);
  assert.ok(val.walk_forward.model_log_rmse < val.walk_forward.naive_log_rmse);
  assert.equal(val.placebos.length, 2);
  assert.equal(val.placebos_rejected, 2);
  const tc = board.model.termCourt;
  assert.equal(tc.v_launch.length, 6);
  assert.equal(tc.p_token.length, 7);
  assert.equal(board.model.keep_category, false);
  assert.equal(tc.v_launch.filter((r: any) => r.status === 'DROPPED').length, 3);

  const odds = board.model.odds;
  assert.equal(odds.dataset_n, 612);
  assert.ok(odds.cv_roc_auc >= 0.825 && odds.cv_roc_auc < 1.0, `cv_roc_auc ${odds.cv_roc_auc}`);
  assert.ok(odds.wf_roc_auc >= 0.72 && odds.wf_roc_auc < 1.0, `wf_roc_auc ${odds.wf_roc_auc}`);
  assert.ok(Number.isFinite(odds.cv_brier) && odds.cv_brier > 0 && odds.cv_brier <= 0.16, `cv_brier ${odds.cv_brier}`);
  assert.equal(odds.calibration_buckets.length, 5);

  // 3. Board rows, watchlist coverage, bootstrap rank CIs, farm economics
  const rows = board.rows;
  assert.equal(rows.length, 196);
  const snapSlugs = new Set(snapshot.protocols.map((p) => p.slug));
  const rowSlugs = new Set<string>();
  let prevVal = Infinity;
  const distinctVals = new Set<number>();
  const validVerdicts = new Set(['Strong Farm', 'Selective', 'Watch', 'Skip']);

  for (let i = 0; i < rows.length; i++) {
    const r = rows[i];
    assert.ok(snapSlugs.has(r.slug));
    assert.ok(!rowSlugs.has(r.slug));
    rowSlugs.add(r.slug);
    assert.equal(r.rank, i + 1);
    assert.equal(r.implied_value_usd, r.expected_value_usd);
    assert.ok(r.rank_p10 >= 1 && r.rank_p10 <= r.rank && r.rank <= r.rank_p90 && r.rank_p90 <= rows.length);
    assert.ok(r.ev_p10 <= r.expected_value_usd && r.expected_value_usd <= r.ev_p90);
    assert.ok(r.p_token > 0 && r.p_token < 1);
    assert.ok(Number.isSafeInteger(r.implied_value_usd) && r.implied_value_usd > 0);
    assert.ok(r.implied_value_usd <= prevVal);
    prevVal = r.implied_value_usd;
    distinctVals.add(r.implied_value_usd);

    const fe = r.farm_economics;
    assert.equal(fe.slice_usd, 1000);
    assert.ok(Number.isFinite(fe.net_profit_usd) && Number.isFinite(fe.net_per_hour_usd) && fe.break_even_fdv_usd > 0);
    assert.ok(validVerdicts.has(fe.verdict));

    assert.ok(Array.isArray(r.farm_steps) && r.farm_steps.length >= 3 && r.farm_steps.length <= 12);
    for (const s of r.farm_steps) {
      const t = s.trim();
      assert.ok(t.length >= 20 && t.length <= 600 && t.includes('$'));
    }
  }
  assert.ok(distinctVals.size > 1);
  for (const wlSlug of snapshot.watchlist) assert.ok(rowSlugs.has(wlSlug));

  // 4. Dashboard < 64 KB, includes model.js, zero external URLs
  const dashDir = join(outDir, 'dashboard');
  const dashFiles = readdirSync(dashDir);
  for (const reqFile of ['index.html', 'app.css', 'model.js', 'app.js']) assert.ok(dashFiles.includes(reqFile));
  let dashBytes = 0;
  for (const f of dashFiles) {
    const full = join(dashDir, f);
    dashBytes += statSync(full).size;
    assert.equal(/https?:\/\//i.test(readFileSync(full, 'utf8')), false, `external URL in ${f}`);
  }
  assert.ok(dashBytes <= 62_500, `dashboard/ size ${dashBytes} > 62500`);

  // 5. Screenshots & zero-truncation dossier
  const shotsDir = join(outDir, 'screenshots');
  const shotFiles = readdirSync(shotsDir).sort();
  assert.deepEqual(shotFiles, ['1-board.jpg', '2-detail.jpg', '3-filtered.jpg']);
  for (const f of shotFiles) {
    const buf = readFileSync(join(shotsDir, f));
    assert.ok(buf.length <= 350_000);
    const dims = readJpegDimensions(buf);
    assert.equal(dims.width, 1440);
    assert.equal(dims.height, 900);
  }

  const dossierBuf = readFileSync(join(outDir, 'dossier.json'));
  const rebuilt = buildDossier(outDir, { text_max_bytes: 65_536, screenshots: { max: 4, max_bytes: 524_288 }, dashboard: { max_files: 400, max_bytes: 4_194_304 } });
  assert.equal(Buffer.compare(dossierBuf, Buffer.from(rebuilt)), 0);
  assert.ok(dossierBuf.length < 1_572_864, `dossier.json ${dossierBuf.length} >= 1572864`);
  const dossierObj = JSON.parse(dossierBuf.toString('utf8'));
  assert.equal(dossierObj.text.includes('[Cut at'), false);
  assert.equal(dossierObj.text.includes('not shown'), false);
  assert.equal(dossierObj.text.includes('left out'), false);
  assert.ok(dossierObj.text.includes('### model.js'));

  // 6. Live browser-vs-Node 0.00% drift inside Chromium
  const drift = await checkBrowserDrift(outDir);
  assert.equal(drift.driftCount, 0, `browser drift detected: ${JSON.stringify(drift)}`);
  assert.equal(drift.maxDriftPct, 0);
  assert.equal(drift.total, 196);

  console.log(JSON.stringify({
    ok: true,
    audit: a,
    dashBytes,
    dossierBytes: dossierBuf.length,
    dossierTextBytes: Buffer.byteLength(dossierObj.text, 'utf8'),
    liveDrift: drift,
    wf_miss: val.walk_forward.model_miss,
    naive_miss: val.walk_forward.naive_miss,
    cv_mdape: val.final_cv.mdape,
    cv_roc_auc: odds.cv_roc_auc,
    wf_roc_auc: odds.wf_roc_auc,
    placebos_rejected: val.placebos_rejected,
  }));
}

run();
