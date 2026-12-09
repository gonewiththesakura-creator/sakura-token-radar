import { cpSync, existsSync, mkdirSync, readdirSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { createRequire } from 'node:module';
import { dirname, join, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';
import type { SnapshotFile } from './lib/types.ts';
import { buildDossier } from './vendor/makefun-board.ts';

const require = createRequire(import.meta.url);
const { runRadarPipeline } = require('./dashboard/model.js') as {
  runRadarPipeline: (snapshot: SnapshotFile, opts?: { sliceUsd?: number; replicates?: number }) => Record<string, any>;
};

function parseArgs(argv: string[]): { inputPath: string; skipDossier: boolean } {
  let inputPath = '/input/snapshot.json';
  let skipDossier = false;
  for (let i = 0; i < argv.length; i++) {
    const arg = argv[i];
    if (arg === '--input' && i + 1 < argv.length) inputPath = argv[++i]!;
    else if (arg === '--skip-dossier') skipDossier = true;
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
    if (entry.isDirectory()) copyCleanDir(from, to);
    else if (entry.isFile()) cpSync(from, to);
  }
}

function main(): void {
  const { inputPath, skipDossier } = parseArgs(process.argv.slice(2));
  const rootDir = dirname(fileURLToPath(import.meta.url));
  const outDir = resolve(process.env.MAKEFUN_OUTPUT_DIR || '/output');
  mkdirSync(outDir, { recursive: true });

  const snapshot: SnapshotFile = JSON.parse(readFileSync(resolve(inputPath), 'utf8'));
  const result = runRadarPipeline(snapshot, { sliceUsd: 1000, replicates: 200 });

  const boardPayload = {
    as_of: result.as_of,
    source: result.source,
    floor_usd: result.floor_usd,
    audit: result.audit,
    model: {
      intercept_a: result.model.intercept_a,
      slope_b: result.model.slope_b,
      r_squared: result.model.r_squared,
      peer_count: result.model.peer_count,
      keep_category: result.model.keep_category,
      validation: result.model.validation,
      odds: result.model.odds,
      termCourt: result.model.termCourt,
    },
    rows: result.rows,
  };

  writeFileSync(join(outDir, 'board.json'), JSON.stringify(boardPayload) + '\n', 'utf8');

  // Embed snapshot inside data.js so dashboard/app.js runs dashboard/model.js live and checks 0.00% drift
  const radarData = {
    ...result,
    snapshot,
  };
  writeFileSync(join(outDir, 'data.js'), `window.__RADAR_DATA__ = ${JSON.stringify(radarData)};\n`, 'utf8');

  copyCleanDir(join(rootDir, 'dashboard'), join(outDir, 'dashboard'));
  const srcShots = join(rootDir, 'screenshots');
  if (existsSync(srcShots)) copyCleanDir(srcShots, join(outDir, 'screenshots'));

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
