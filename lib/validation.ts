import type {
  AblationTermVerdict,
  ClassifiedProtocol,
  CvMetrics,
  ValidationSummary,
} from './types.ts';

export interface PricedPeerItem {
  slug: string;
  category: string;
  tvl_usd: number;
  mcap_usd: number;
  change_7d: number | null;
  age_days: number | null;
  chain_count: number;
}

export function clamp(v: number, lo: number, hi: number): number {
  return Math.max(lo, Math.min(hi, v));
}

export function median(values: number[]): number {
  if (values.length === 0) return 0;
  const sorted = [...values].sort((a, b) => a - b);
  const mid = Math.floor(sorted.length / 2);
  return sorted.length % 2 === 1 ? sorted[mid]! : (sorted[mid - 1]! + sorted[mid]!) / 2;
}

export function quantile(values: number[], q: number): number {
  if (values.length === 0) return 0;
  const sorted = [...values].sort((a, b) => a - b);
  const pos = clamp(q, 0, 1) * (sorted.length - 1);
  const lo = Math.floor(pos);
  const hi = Math.ceil(pos);
  if (lo === hi) return sorted[lo]!;
  return sorted[lo]! * (1 - (pos - lo)) + sorted[hi]! * (pos - lo);
}

export function fitHuberSizeCurve(rows: readonly PricedPeerItem[]): { a: number; b: number } {
  const xs = rows.map((p) => Math.log10(p.tvl_usd));
  const ys = rows.map((p) => Math.log10(p.mcap_usd / p.tvl_usd));
  const n = xs.length;
  const meanX = xs.reduce((acc, v) => acc + v, 0) / n;
  const meanY = ys.reduce((acc, v) => acc + v, 0) / n;
  let num = 0;
  let den = 0;
  for (let i = 0; i < n; i++) {
    num += (xs[i]! - meanX) * (ys[i]! - meanY);
    den += (xs[i]! - meanX) ** 2;
  }
  let b = den > 0 ? num / den : -0.4;
  let a = meanY - b * meanX;

  for (let iter = 0; iter < 30; iter++) {
    const residuals = xs.map((x, i) => ys[i]! - (a + b * x));
    const mad = median(residuals.map((r) => Math.abs(r))) / 0.6745 || 0.45;
    const cutoff = 1.345 * mad;
    const weights = residuals.map((r) => {
      const ar = Math.abs(r);
      return ar <= cutoff ? 1 : cutoff / ar;
    });
    const sumW = weights.reduce((acc, w) => acc + w, 0);
    const wx = weights.reduce((acc, w, i) => acc + w * xs[i]!, 0) / sumW;
    const wy = weights.reduce((acc, w, i) => acc + w * ys[i]!, 0) / sumW;
    let wNum = 0;
    let wDen = 0;
    for (let i = 0; i < n; i++) {
      const dx = xs[i]! - wx;
      wNum += weights[i]! * dx * (ys[i]! - wy);
      wDen += weights[i]! * dx * dx;
    }
    if (wDen > 0) {
      b = wNum / wDen;
      a = wy - b * wx;
    }
  }
  return { a, b };
}

export function fitCategoryFactors(
  train: readonly PricedPeerItem[],
  a: number,
  b: number,
  priorStrength = 8,
): Map<string, { n: number; medRes: number; factor: number }> {
  const buckets = new Map<string, number[]>();
  for (const p of train) {
    const res = Math.log10(p.mcap_usd / p.tvl_usd) - (a + b * Math.log10(p.tvl_usd));
    const arr = buckets.get(p.category);
    if (arr) arr.push(res);
    else buckets.set(p.category, [res]);
  }
  const out = new Map<string, { n: number; medRes: number; factor: number }>();
  for (const [cat, vals] of [...buckets.entries()].sort((u, v) => (u[0] < v[0] ? -1 : 1))) {
    const med = median(vals);
    const shrunkLog = med * (vals.length / (vals.length + priorStrength));
    const factor = clamp(Math.pow(10, shrunkLog), 0.65, 1.55);
    out.set(cat, { n: vals.length, medRes: med, factor });
  }
  return out;
}

function fitRidgeSlope(
  xs: readonly number[],
  residuals: readonly number[],
  ridge = 25,
): { meanX: number; slope: number } {
  const meanX = xs.reduce((acc, v) => acc + v, 0) / xs.length;
  const meanR = residuals.reduce((acc, v) => acc + v, 0) / residuals.length;
  let num = 0;
  let den = 0;
  for (let i = 0; i < xs.length; i++) {
    const dx = xs[i]! - meanX;
    num += dx * (residuals[i]! - meanR);
    den += dx * dx;
  }
  return { meanX, slope: den > 0 ? num / (den + ridge) : 0 };
}

function scorePredictions(preds: number[], actuals: number[]): CvMetrics & { logResiduals: number[] } {
  const apes = preds.map((pr, i) => Math.abs(pr - actuals[i]!) / actuals[i]!);
  const ratios = preds.map((pr, i) => pr / actuals[i]!);
  const logResiduals = preds.map((pr, i) => Math.log10(actuals[i]!) - Math.log10(pr));
  const mseLog = logResiduals.reduce((acc, r) => acc + r * r, 0) / logResiduals.length;
  const logActuals = actuals.map((v) => Math.log10(v));
  const meanLogA = logActuals.reduce((acc, v) => acc + v, 0) / logActuals.length;
  const ssTot = logActuals.reduce((acc, v) => acc + (v - meanLogA) ** 2, 0);
  const ssRes = logResiduals.reduce((acc, r) => acc + r * r, 0);
  return {
    median_ratio: Number(median(ratios).toFixed(4)),
    mdape: Number((median(apes) * 100).toFixed(2)),
    log_rmse: Number(Math.sqrt(mseLog).toFixed(4)),
    r2: Number(clamp(1 - ssRes / ssTot, 0, 1).toFixed(4)),
    logResiduals,
  };
}

function evaluateSpec(
  sortedPeers: readonly PricedPeerItem[],
  useCat: boolean,
  extraTerm: 'momentum_7d' | 'operating_age' | 'multi_chain' | null,
): CvMetrics & { logResiduals: number[] } {
  const preds: number[] = [];
  const actuals: number[] = [];

  const featureVal = (p: PricedPeerItem, fallbackAge: number): number => {
    if (extraTerm === 'momentum_7d') return Math.tanh((p.change_7d ?? 0) / 30);
    if (extraTerm === 'operating_age') return Math.log10(1 + (p.age_days ?? fallbackAge));
    if (extraTerm === 'multi_chain') return Math.log10(1 + p.chain_count);
    return 0;
  };

  for (let fold = 0; fold < 5; fold++) {
    const train = sortedPeers.filter((_, i) => i % 5 !== fold);
    const test = sortedPeers.filter((_, i) => i % 5 === fold);
    const { a, b } = fitHuberSizeCurve(train);
    const catMap = fitCategoryFactors(train, a, b, 8);
    const knownAges = train.map((p) => p.age_days).filter((v): v is number => v !== null);
    const medAge = knownAges.length > 0 ? median(knownAges) : 365;

    let slopeFit: { meanX: number; slope: number } | null = null;
    if (extraTerm !== null) {
      const postCatRes = train.map((p) => {
        const baseLog = a + b * Math.log10(p.tvl_usd);
        const catLog = useCat ? Math.log10(catMap.get(p.category)?.factor ?? 1) : 0;
        return Math.log10(p.mcap_usd / p.tvl_usd) - (baseLog + catLog);
      });
      slopeFit = fitRidgeSlope(
        train.map((p) => featureVal(p, medAge)),
        postCatRes,
        25,
      );
    }

    for (const p of test) {
      let logMult = a + b * Math.log10(p.tvl_usd);
      if (useCat) {
        logMult += Math.log10(catMap.get(p.category)?.factor ?? 1);
      }
      if (slopeFit !== null) {
        const adj = clamp(slopeFit.slope * (featureVal(p, medAge) - slopeFit.meanX), -0.15, 0.15);
        logMult += adj;
      }
      preds.push(p.tvl_usd * Math.pow(10, logMult));
      actuals.push(p.mcap_usd);
    }
  }
  return scorePredictions(preds, actuals);
}

export function extractPricedPeers(classified: readonly ClassifiedProtocol[]): PricedPeerItem[] {
  const items: PricedPeerItem[] = [];
  for (const c of classified) {
    const p = c.protocol;
    if (c.bucket === 'live_token_peers' && p.mcap_usd !== null && p.mcap_usd > 0 && p.tvl_usd > 0) {
      items.push({
        slug: p.slug,
        category: p.category ?? 'Uncategorized',
        tvl_usd: p.tvl_usd,
        mcap_usd: p.mcap_usd,
        change_7d: p.change_7d,
        age_days: c.age_days,
        chain_count: Math.max(1, p.chains.length),
      });
    }
  }
  return items.sort((u, v) => (u.slug < v.slug ? -1 : u.slug > v.slug ? 1 : 0));
}

export function runValuationValidation(classified: readonly ClassifiedProtocol[]): ValidationSummary {
  const sortedPeers = extractPricedPeers(classified);
  const baseEval = evaluateSpec(sortedPeers, false, null);
  let curMdape = baseEval.mdape;
  let curLogRmse = baseEval.log_rmse;
  let curEval = baseEval;
  let useCat = false;

  const ablation: AblationTermVerdict[] = [];
  const keptTerms: string[] = ['size_curve'];
  const droppedTerms: string[] = [];

  // Step 1: Test Bayesian Category Median Residual
  const catEval = evaluateSpec(sortedPeers, true, null);
  const catKept = catEval.log_rmse < curLogRmse - 0.001 && catEval.mdape <= curMdape;
  ablation.push({
    term: 'category_residual',
    label: 'Bayesian Category Residual',
    cv_mdape_before: curMdape,
    cv_mdape_after: catEval.mdape,
    cv_log_rmse_before: curLogRmse,
    cv_log_rmse_after: catEval.log_rmse,
    cv_median_ratio_after: catEval.median_ratio,
    delta_mdape: Number((catEval.mdape - curMdape).toFixed(2)),
    delta_log_rmse: Number((catEval.log_rmse - curLogRmse).toFixed(4)),
    kept: catKept,
    reason: catKept
      ? 'Strictly reduced both held-out MdAPE and log-RMSE; retained in V|launch'
      : 'Did not jointly improve held-out MdAPE and log-RMSE; dropped',
  });
  if (catKept) {
    useCat = true;
    curMdape = catEval.mdape;
    curLogRmse = catEval.log_rmse;
    curEval = catEval;
    keptTerms.push('category_residual');
  } else {
    droppedTerms.push('category_residual');
  }

  // Step 2-4: Individually test remaining candidate terms against current gated best
  const candidates: Array<{ term: 'momentum_7d' | 'operating_age' | 'multi_chain'; label: string }> = [
    { term: 'momentum_7d', label: '7d TVL Momentum' },
    { term: 'operating_age', label: 'Operating Age' },
    { term: 'multi_chain', label: 'Multi-Chain Footprint' },
  ];

  for (const cand of candidates) {
    const res = evaluateSpec(sortedPeers, useCat, cand.term);
    const keep = res.log_rmse < curLogRmse - 0.001 && res.mdape <= curMdape;
    ablation.push({
      term: cand.term,
      label: cand.label,
      cv_mdape_before: curMdape,
      cv_mdape_after: res.mdape,
      cv_log_rmse_before: curLogRmse,
      cv_log_rmse_after: res.log_rmse,
      cv_median_ratio_after: res.median_ratio,
      delta_mdape: Number((res.mdape - curMdape).toFixed(2)),
      delta_log_rmse: Number((res.log_rmse - curLogRmse).toFixed(4)),
      kept: keep,
      reason: keep
        ? 'Strictly reduced held-out MdAPE and log-RMSE; retained in V|launch'
        : `Dropped by CV gate (MdAPE delta ${res.mdape - curMdape >= 0 ? '+' : ''}${(res.mdape - curMdape).toFixed(2)}%, log-RMSE delta ${res.log_rmse - curLogRmse >= 0 ? '+' : ''}${(res.log_rmse - curLogRmse).toFixed(4)}); signal routed to P(token)`,
    });
    if (keep) keptTerms.push(cand.term);
    else droppedTerms.push(cand.term);
  }

  // Deterministic 60/40 split-sample confirmation on final gated spec
  const splitTrain = sortedPeers.filter((_, i) => i % 5 < 3);
  const splitTest = sortedPeers.filter((_, i) => i % 5 >= 3);
  const splitCurve = fitHuberSizeCurve(splitTrain);
  const splitCats = fitCategoryFactors(splitTrain, splitCurve.a, splitCurve.b, 8);
  const splitPreds = splitTest.map((p) => {
    const base = p.tvl_usd * Math.pow(10, splitCurve.a + splitCurve.b * Math.log10(p.tvl_usd));
    return base * (useCat ? (splitCats.get(p.category)?.factor ?? 1) : 1);
  });
  const splitScores = scorePredictions(splitPreds, splitTest.map((p) => p.mcap_usd));

  return {
    cv_folds: 5,
    n_peers: sortedPeers.length,
    baseline: {
      median_ratio: baseEval.median_ratio,
      mdape: baseEval.mdape,
      log_rmse: baseEval.log_rmse,
      r2: baseEval.r2,
    },
    final_cv: {
      median_ratio: curEval.median_ratio,
      mdape: curEval.mdape,
      log_rmse: curEval.log_rmse,
      r2: curEval.r2,
    },
    split_sample: {
      train_n: splitTrain.length,
      test_n: splitTest.length,
      median_ratio: splitScores.median_ratio,
      mdape: splitScores.mdape,
      log_rmse: splitScores.log_rmse,
    },
    p10_log_residual: Number(quantile(curEval.logResiduals, 0.1).toFixed(4)),
    p90_log_residual: Number(quantile(curEval.logResiduals, 0.9).toFixed(4)),
    ablation,
    kept_terms: keptTerms,
    dropped_terms: droppedTerms,
  };
}
