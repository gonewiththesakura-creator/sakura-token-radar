import type {
  CalibrationBucket,
  ClassifiedProtocol,
  OddsBreakdown,
  OddsModelSummary,
} from './types.ts';
import { clamp, fitCategoryFactors, fitHuberSizeCurve, median, quantile, type PricedPeerItem } from './validation.ts';

interface LogisticSample {
  slug: string;
  y: 0 | 1;
  tvl_usd: number;
  age_days: number | null;
  chain_count: number;
  change_7d: number | null;
  category: string;
}

export interface FittedOddsModel {
  summary: OddsModelSummary;
  w: number[];
  means: number[];
  stds: number[];
  globalRate: number;
  medAge: number;
  catCounts: Map<string, { pos: number; tot: number }>;
  predictWithContribs: (item: ClassifiedProtocol) => { p_token: number; contribs: OddsBreakdown };
}

function sigmoid(z: number): number {
  const c = clamp(z, -30, 30);
  return 1 / (1 + Math.exp(-c));
}

function logit(p: number): number {
  const c = clamp(p, 1e-4, 1 - 1e-4);
  return Math.log(c / (1 - c));
}

function solveLinear(H: number[][], g: number[]): number[] {
  const m = g.length;
  const A = H.map((row, i) => [...row, g[i]!]);
  for (let i = 0; i < m; i++) {
    let piv = i;
    for (let r = i + 1; r < m; r++) {
      if (Math.abs(A[r]![i]!) > Math.abs(A[piv]![i]!)) piv = r;
    }
    [A[i], A[piv]] = [A[piv]!, A[i]!];
    const diag = A[i]![i] || 1e-9;
    for (let r = i + 1; r < m; r++) {
      const factor = A[r]![i]! / diag;
      for (let c = i; c <= m; c++) {
        A[r]![c]! -= factor * A[i]![c]!;
      }
    }
  }
  const step = new Array<number>(m).fill(0);
  for (let i = m - 1; i >= 0; i--) {
    let sum = A[i]![m]!;
    for (let c = i + 1; c < m; c++) sum -= A[i]![c]! * step[c]!;
    step[i] = sum / (A[i]![i] || 1e-9);
  }
  return step;
}

function fitLogisticCore(
  train: readonly LogisticSample[],
  lambda = 4.0,
  iters = 25,
  initW?: number[],
): {
  w: number[];
  means: number[];
  stds: number[];
  globalRate: number;
  medAge: number;
  catCounts: Map<string, { pos: number; tot: number }>;
  predictRaw: (s: LogisticSample, isTrainRow: boolean) => { prob: number; zParts: number[] };
} {
  const globalRate = train.reduce((acc, r) => acc + r.y, 0) / train.length;
  const ages = train.map((r) => r.age_days).filter((v): v is number => v !== null);
  const medAge = ages.length > 0 ? median(ages) : 365;
  const catCounts = new Map<string, { pos: number; tot: number }>();
  for (const r of train) {
    const cur = catCounts.get(r.category) ?? { pos: 0, tot: 0 };
    cur.pos += r.y;
    cur.tot += 1;
    catCounts.set(r.category, cur);
  }

  const featuresOf = (r: LogisticSample, isTrainRow: boolean): number[] => {
    const tvl = Math.log10(1 + r.tvl_usd);
    const age = Math.log10(1 + (r.age_days ?? medAge));
    const chains = Math.log10(1 + r.chain_count);
    const flow = clamp(r.change_7d ?? 0, -50, 100);
    const st = catCounts.get(r.category) ?? { pos: 0, tot: 0 };
    const pos = isTrainRow ? st.pos - r.y : st.pos;
    const tot = isTrainRow ? st.tot - 1 : st.tot;
    const rate = (pos + 8 * globalRate) / (tot + 8);
    return [tvl, age, chains, flow, logit(rate)];
  };

  const rawX = train.map((r) => featuresOf(r, true));
  const d = rawX[0]!.length;
  const means = new Array<number>(d).fill(0);
  const stds = new Array<number>(d).fill(0);
  for (const row of rawX) {
    for (let j = 0; j < d; j++) means[j]! += row[j]! / rawX.length;
  }
  for (const row of rawX) {
    for (let j = 0; j < d; j++) stds[j]! += (row[j]! - means[j]!) ** 2 / rawX.length;
  }
  for (let j = 0; j < d; j++) stds[j] = Math.sqrt(stds[j]!) || 1;

  const X = rawX.map((row) => [1, ...row.map((v, j) => (v - means[j]!) / stds[j]!)]);
  const w = initW ? [...initW] : new Array<number>(d + 1).fill(0);
  if (!initW) w[0] = logit(globalRate);

  for (let it = 0; it < iters; it++) {
    const g = new Array<number>(d + 1).fill(0);
    const H = Array.from({ length: d + 1 }, () => new Array<number>(d + 1).fill(0));
    for (let i = 0; i < X.length; i++) {
      const xi = X[i]!;
      let z = 0;
      for (let j = 0; j <= d; j++) z += w[j]! * xi[j]!;
      const p = sigmoid(z);
      const err = p - train[i]!.y;
      const wt = p * (1 - p) + 1e-6;
      for (let j = 0; j <= d; j++) {
        g[j]! += err * xi[j]!;
        for (let k = 0; k <= d; k++) H[j]![k]! += wt * xi[j]! * xi[k]!;
      }
    }
    for (let j = 1; j <= d; j++) {
      g[j]! += lambda * w[j]!;
      H[j]![j]! += lambda;
    }
    const step = solveLinear(H, g);
    for (let j = 0; j <= d; j++) w[j]! -= step[j]!;
  }

  return {
    w,
    means,
    stds,
    globalRate,
    medAge,
    catCounts,
    predictRaw: (r, isTrainRow) => {
      const f = featuresOf(r, isTrainRow);
      const zParts = f.map((v, j) => w[j + 1]! * ((v - means[j]!) / stds[j]!));
      const z = w[0]! + zParts.reduce((acc, v) => acc + v, 0);
      return { prob: sigmoid(z), zParts };
    },
  };
}

function buildLogisticSamples(classified: readonly ClassifiedProtocol[]): LogisticSample[] {
  const out: LogisticSample[] = [];
  for (const c of classified) {
    if (c.bucket === 'excluded_wrappers_bridges_versioned') continue;
    const p = c.protocol;
    out.push({
      slug: p.slug,
      y: c.bucket === 'live_token_peers' ? 1 : 0,
      tvl_usd: p.tvl_usd,
      age_days: c.age_days,
      chain_count: Math.max(1, p.chains.length),
      change_7d: p.change_7d,
      category: p.category ?? 'Uncategorized',
    });
  }
  return out.sort((u, v) => (u.slug < v.slug ? -1 : u.slug > v.slug ? 1 : 0));
}

function computeRocAuc(probs: readonly number[], ys: readonly (0 | 1)[]): number {
  const pairs = probs.map((p, i) => ({ p, y: ys[i]! })).sort((a, b) => b.p - a.p);
  const totPos = ys.filter((y) => y === 1).length;
  const totNeg = ys.length - totPos;
  if (totPos === 0 || totNeg === 0) return 0.5;
  let posSoFar = 0;
  let aucSum = 0;
  for (const item of pairs) {
    if (item.y === 1) posSoFar += 1;
    else aucSum += posSoFar;
  }
  return aucSum / (totPos * totNeg);
}

export function fitOddsModel(classified: readonly ClassifiedProtocol[]): FittedOddsModel {
  const samples = buildLogisticSamples(classified);
  const lambda = 4.0;

  // 5-fold deterministic CV
  const cvProbs: number[] = [];
  const cvYs: (0 | 1)[] = [];
  for (let fold = 0; fold < 5; fold++) {
    const train = samples.filter((_, i) => i % 5 !== fold);
    const test = samples.filter((_, i) => i % 5 === fold);
    const m = fitLogisticCore(train, lambda, 25);
    for (const r of test) {
      cvProbs.push(m.predictRaw(r, false).prob);
      cvYs.push(r.y);
    }
  }

  const rocAuc = computeRocAuc(cvProbs, cvYs);
  const brier = cvProbs.reduce((acc, p, i) => acc + (p - cvYs[i]!) ** 2, 0) / cvProbs.length;
  const logLoss =
    -cvProbs.reduce(
      (acc, p, i) => acc + (cvYs[i]! * Math.log(clamp(p, 1e-6, 1)) + (1 - cvYs[i]!) * Math.log(clamp(1 - p, 1e-6, 1))),
      0,
    ) / cvProbs.length;

  // 5 equal-width probability calibration buckets
  const calBuckets: CalibrationBucket[] = [];
  const edges = [0, 0.2, 0.4, 0.6, 0.8, 1.01];
  for (let b = 0; b < 5; b++) {
    const lo = edges[b]!;
    const hi = edges[b + 1]!;
    const idx: number[] = [];
    for (let i = 0; i < cvProbs.length; i++) {
      if (cvProbs[i]! >= lo && cvProbs[i]! < hi) idx.push(i);
    }
    const n = idx.length;
    const meanPred = n > 0 ? idx.reduce((acc, k) => acc + cvProbs[k]!, 0) / n : (lo + Math.min(1, hi)) / 2;
    const actualRate = n > 0 ? idx.reduce((acc, k) => acc + cvYs[k]!, 0) / n : 0;
    calBuckets.push({
      bin_label: `${Math.round(lo * 100)}-${Math.round(Math.min(1, hi) * 100)}%`,
      mean_pred: Number(meanPred.toFixed(3)),
      actual_rate: Number(actualRate.toFixed(3)),
      n,
    });
  }

  const full = fitLogisticCore(samples, lambda, 25);
  const liveCount = samples.filter((s) => s.y === 1).length;
  const preCount = samples.length - liveCount;

  const summary: OddsModelSummary = {
    dataset_n: samples.length,
    live_count: liveCount,
    pre_token_count: preCount,
    lambda,
    weights: {
      bias: Number(full.w[0]!.toFixed(4)),
      log_tvl: Number(full.w[1]!.toFixed(4)),
      log_age: Number(full.w[2]!.toFixed(4)),
      log_chains: Number(full.w[3]!.toFixed(4)),
      change_7d: Number(full.w[4]!.toFixed(4)),
      cat_live_logit: Number(full.w[5]!.toFixed(4)),
    },
    cv_roc_auc: Number(rocAuc.toFixed(4)),
    cv_brier: Number(brier.toFixed(4)),
    cv_log_loss: Number(logLoss.toFixed(4)),
    calibration_buckets: calBuckets,
  };

  return {
    summary,
    w: full.w,
    means: full.means,
    stds: full.stds,
    globalRate: full.globalRate,
    medAge: full.medAge,
    catCounts: full.catCounts,
    predictWithContribs: (item: ClassifiedProtocol) => {
      const p = item.protocol;
      const sample: LogisticSample = {
        slug: p.slug,
        y: item.bucket === 'live_token_peers' ? 1 : 0,
        tvl_usd: p.tvl_usd,
        age_days: item.age_days,
        chain_count: Math.max(1, p.chains.length),
        change_7d: p.change_7d,
        category: p.category ?? 'Uncategorized',
      };
      const { prob, zParts } = full.predictRaw(sample, false);
      return {
        p_token: Number(clamp(prob, 0.01, 0.99).toFixed(4)),
        contribs: {
          tvl_contrib: Number(zParts[0]!.toFixed(3)),
          age_contrib: Number(zParts[1]!.toFixed(3)),
          chain_contrib: Number(zParts[2]!.toFixed(3)),
          flow_contrib: Number(zParts[3]!.toFixed(3)),
          category_contrib: Number(zParts[4]!.toFixed(3)),
        },
      };
    },
  };
}

function mulberry32(seed: number): () => number {
  let a = seed >>> 0;
  return () => {
    a = (a + 0x6d2b79f5) >>> 0;
    let t = Math.imul(a ^ (a >>> 15), 1 | a);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

export interface BootstrapInterval {
  rank_p10: number;
  rank_p90: number;
  ev_p10: number;
  ev_p90: number;
}

export function runBootstrapRanks(
  candidates: readonly ClassifiedProtocol[],
  pricedPeers: readonly PricedPeerItem[],
  classified: readonly ClassifiedProtocol[],
  fullOdds: FittedOddsModel,
  useCatInValuation: boolean,
  pointRanks: ReadonlyMap<string, number>,
  pointEvs: ReadonlyMap<string, number>,
  replicates = 200,
): Map<string, BootstrapInterval> {
  const rng = mulberry32(20261114);
  const allSamples = buildLogisticSamples(classified);
  const nPeers = pricedPeers.length;
  const nSamples = allSamples.length;

  const candSamples: LogisticSample[] = candidates.map((c) => ({
    slug: c.protocol.slug,
    y: 0,
    tvl_usd: c.protocol.tvl_usd,
    age_days: c.age_days,
    chain_count: Math.max(1, c.protocol.chains.length),
    change_7d: c.protocol.change_7d,
    category: c.protocol.category ?? 'Uncategorized',
  }));

  const rankArrays = new Map<string, number[]>();
  const evArrays = new Map<string, number[]>();
  for (const c of candidates) {
    rankArrays.set(c.protocol.slug, []);
    evArrays.set(c.protocol.slug, []);
  }

  for (let b = 0; b < replicates; b++) {
    const bootPeers: PricedPeerItem[] = new Array(nPeers);
    for (let i = 0; i < nPeers; i++) {
      bootPeers[i] = pricedPeers[Math.floor(rng() * nPeers)]!;
    }
    const curve = fitHuberSizeCurve(bootPeers);
    const catMap = fitCategoryFactors(bootPeers, curve.a, curve.b, 8);

    const bootLogSamples: LogisticSample[] = new Array(nSamples);
    for (let i = 0; i < nSamples; i++) {
      bootLogSamples[i] = allSamples[Math.floor(rng() * nSamples)]!;
    }
    const oddsBoot = fitLogisticCore(bootLogSamples, 4.0, 8, fullOdds.w);

    const scored = candidates.map((c, idx) => {
      const p = c.protocol;
      const tvl = Math.max(p.tvl_usd, 1);
      const baseV = tvl * Math.pow(10, curve.a + curve.b * Math.log10(tvl));
      const catFactor = useCatInValuation ? (catMap.get(p.category ?? 'Uncategorized')?.factor ?? 1) : 1;
      const vLaunch = Math.max(100_000, baseV * catFactor);
      const pTok = clamp(oddsBoot.predictRaw(candSamples[idx]!, false).prob, 0.01, 0.99);
      return { slug: p.slug, ev: Math.round(vLaunch * pTok), tvl };
    });

    scored.sort((u, v) => v.ev - u.ev || v.tvl - u.tvl || (u.slug < v.slug ? -1 : 1));
    for (let r = 0; r < scored.length; r++) {
      const item = scored[r]!;
      rankArrays.get(item.slug)!.push(r + 1);
      evArrays.get(item.slug)!.push(item.ev);
    }
  }

  const out = new Map<string, BootstrapInterval>();
  for (const c of candidates) {
    const slug = c.protocol.slug;
    const ranks = rankArrays.get(slug)!;
    const evs = evArrays.get(slug)!;
    const ptRank = pointRanks.get(slug)!;
    const ptEv = pointEvs.get(slug)!;
    const p10Rank = Math.round(quantile(ranks, 0.1));
    const p90Rank = Math.round(quantile(ranks, 0.9));
    const p10Ev = Math.round(quantile(evs, 0.1));
    const p90Ev = Math.round(quantile(evs, 0.9));
    out.set(slug, {
      rank_p10: Math.min(ptRank, p10Rank),
      rank_p90: Math.max(ptRank, p90Rank),
      ev_p10: Math.min(ptEv, p10Ev),
      ev_p90: Math.max(ptEv, p90Ev),
    });
  }
  return out;
}
