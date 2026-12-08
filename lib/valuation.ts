import type {
  ClassifiedProtocol,
  PeerComp,
  SnapshotProtocol,
  ValuationModel,
  ValuationResult,
} from './types.ts';

function clamp(v: number, lo: number, hi: number): number {
  return Math.max(lo, Math.min(hi, v));
}

function median(values: number[]): number {
  const sorted = [...values].sort((a, b) => a - b);
  const mid = Math.floor(sorted.length / 2);
  return sorted.length % 2 === 1 ? sorted[mid]! : (sorted[mid - 1]! + sorted[mid]!) / 2;
}

export function fitValuationModel(classified: ClassifiedProtocol[]): ValuationModel {
  const priced: PeerComp[] = [];
  for (const item of classified) {
    const p = item.protocol;
    if (item.bucket === 'live_token_peers' && p.mcap_usd !== null && p.mcap_usd > 0 && p.tvl_usd > 0) {
      priced.push({
        slug: p.slug,
        name: p.name,
        symbol: p.symbol,
        category: p.category,
        tvl_usd: p.tvl_usd,
        mcap_usd: p.mcap_usd,
        mcap_tvl_ratio: p.mcap_usd / p.tvl_usd,
      });
    }
  }

  const xs = priced.map((p) => Math.log10(p.tvl_usd));
  const ys = priced.map((p) => Math.log10(p.mcap_tvl_ratio));

  const n = xs.length;
  const meanX = xs.reduce((a, b) => a + b, 0) / n;
  const meanY = ys.reduce((a, b) => a + b, 0) / n;
  let num = 0;
  let den = 0;
  for (let i = 0; i < n; i++) {
    num += (xs[i]! - meanX) * (ys[i]! - meanY);
    den += (xs[i]! - meanX) ** 2;
  }
  let b = den > 0 ? num / den : -0.4;
  let a = meanY - b * meanX;

  // Huber IRLS (k = 1.345 * MAD) for robustness against extreme MCAP/TVL outliers
  for (let iter = 0; iter < 30; iter++) {
    const residuals = xs.map((x, i) => ys[i]! - (a + b * x));
    const absRes = residuals.map((r) => Math.abs(r));
    const mad = median(absRes) / 0.6745 || 0.45;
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

  let ssRes = 0;
  let ssTot = 0;
  for (let i = 0; i < n; i++) {
    const pred = a + b * xs[i]!;
    ssRes += (ys[i]! - pred) ** 2;
    ssTot += (ys[i]! - meanY) ** 2;
  }
  const rSquared = ssTot > 0 ? clamp(1 - ssRes / ssTot, 0, 1) : 0;

  // Empirical Bayesian-shrunk category median residuals
  const catResiduals = new Map<string, number[]>();
  for (let i = 0; i < n; i++) {
    const cat = priced[i]!.category ?? 'Uncategorized';
    const res = ys[i]! - (a + b * xs[i]!);
    const bucket = catResiduals.get(cat);
    if (bucket) bucket.push(res);
    else catResiduals.set(cat, [res]);
  }

  const categoryStats: ValuationModel['category_stats'] = {};
  const priorStrength = 8;
  for (const [cat, vals] of [...catResiduals.entries()].sort((u, v) => (u[0] < v[0] ? -1 : 1))) {
    const med = median(vals);
    const shrunkLog = med * (vals.length / (vals.length + priorStrength));
    const factor = clamp(Math.pow(10, shrunkLog), 0.65, 1.55);
    categoryStats[cat] = {
      n: vals.length,
      median_log_residual: Number(med.toFixed(4)),
      factor: Number(factor.toFixed(4)),
    };
  }

  return {
    intercept_a: Number(a.toFixed(6)),
    slope_b: Number(b.toFixed(6)),
    r_squared: Number(rSquared.toFixed(4)),
    peer_count: n,
    category_stats: categoryStats,
    all_priced_peers: priced.sort((u, v) => v.mcap_usd - u.mcap_usd),
  };
}

function selectTopPeers(protocol: SnapshotProtocol, model: ValuationModel): PeerComp[] {
  const cat = protocol.category;
  const sameCat = model.all_priced_peers.filter((p) => p.category === cat);
  const defiPool = model.all_priced_peers.filter(
    (p) => p.category !== 'CEX' && p.category !== 'Canonical Bridge' && p.category !== 'Bridge',
  );
  const pool = sameCat.length >= 2 ? sameCat : defiPool.length >= 3 ? defiPool : model.all_priced_peers;
  const targetLog = Math.log10(Math.max(protocol.tvl_usd, 1));
  return [...pool]
    .sort((a, b) => {
      const da = Math.abs(Math.log10(a.tvl_usd) - targetLog);
      const db = Math.abs(Math.log10(b.tvl_usd) - targetLog);
      if (da !== db) return da - db;
      return a.slug < b.slug ? -1 : 1;
    })
    .slice(0, 3);
}

export function valueProtocol(
  item: ClassifiedProtocol,
  model: ValuationModel,
  floorUsd: number,
): ValuationResult {
  const p = item.protocol;
  const tvl = Math.max(p.tvl_usd, 1);
  const baseLogMult = model.intercept_a + model.slope_b * Math.log10(tvl);
  const baseMultiple = Math.pow(10, baseLogMult);
  const baseValueUsd = tvl * baseMultiple;

  const catEntry = p.category ? model.category_stats[p.category] : undefined;
  const categoryFactor = catEntry ? catEntry.factor : 1.0;

  // Bounded smooth 7d TVL momentum adjustment: [0.78, 1.32]
  const c7 = p.change_7d ?? 0;
  const momentumFactor =
    p.change_7d === null ? 0.97 : 1 + 0.27 * Math.tanh(c7 / 28);

  // Protocol operating maturity without a token: [0.92, 1.24]
  const ageDays = item.age_days ?? 180;
  const ageFactor = 0.92 + 0.32 * clamp(Math.log1p(ageDays / 90) / Math.log1p(12), 0, 1);

  // Multi-chain liquidity footprint: [1.00, 1.18]
  const chainCount = Math.max(1, p.chains.length);
  const chainFactor = 1 + 0.18 * (1 - Math.exp(-(chainCount - 1) / 3.5));

  const rawValue =
    baseValueUsd * categoryFactor * momentumFactor * ageFactor * chainFactor;
  const impliedValueUsd = Math.max(100_000, Math.round(rawValue));
  const impliedMultiple = Number((impliedValueUsd / tvl).toFixed(4));

  // TGE readiness score (0..100) from empirical TVL scale, operating track record, momentum, footprint
  const tvlScore = 34 * clamp(Math.log10(tvl / 5_000_000) / Math.log10(floorUsd * 8 / 5_000_000), 0, 1);
  const ageScore = 24 * clamp((ageDays - 60) / 540, 0, 1);
  const flowScore = 22 * (0.5 + 0.5 * Math.tanh(c7 / 22));
  const chainScore = 12 * clamp((chainCount - 1) / 5, 0, 1);
  const catBoost = 8 * clamp((categoryFactor - 0.6) / 1.2, 0, 1);
  const launchOddsScore = Math.round(clamp(tvlScore + ageScore + flowScore + chainScore + catBoost, 8, 97));

  return {
    implied_value_usd: impliedValueUsd,
    implied_multiple: impliedMultiple,
    launch_odds_score: launchOddsScore,
    breakdown: {
      base_multiple: Number(baseMultiple.toFixed(4)),
      base_value_usd: Math.round(baseValueUsd),
      category_factor: Number(categoryFactor.toFixed(4)),
      momentum_factor: Number(momentumFactor.toFixed(4)),
      age_factor: Number(ageFactor.toFixed(4)),
      chain_factor: Number(chainFactor.toFixed(4)),
    },
    top_peers: selectTopPeers(p, model),
  };
}
