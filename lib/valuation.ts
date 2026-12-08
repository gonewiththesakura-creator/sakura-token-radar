import type {
  ClassifiedProtocol,
  PeerComp,
  SnapshotProtocol,
  ValuationModel,
  ValuationResult,
} from './types.ts';
import {
  extractPricedPeers,
  fitCategoryFactors,
  fitHuberSizeCurve,
  runValuationValidation,
} from './validation.ts';

export function fitValuationModel(classified: ClassifiedProtocol[]): ValuationModel {
  const peerItems = extractPricedPeers(classified);
  const validation = runValuationValidation(classified);
  const { a, b } = fitHuberSizeCurve(peerItems);
  const catMap = fitCategoryFactors(peerItems, a, b, 8);

  const xs = peerItems.map((p) => Math.log10(p.tvl_usd));
  const ys = peerItems.map((p) => Math.log10(p.mcap_usd / p.tvl_usd));
  const meanY = ys.reduce((acc, v) => acc + v, 0) / ys.length;
  let ssRes = 0;
  let ssTot = 0;
  for (let i = 0; i < xs.length; i++) {
    const pred = a + b * xs[i]!;
    ssRes += (ys[i]! - pred) ** 2;
    ssTot += (ys[i]! - meanY) ** 2;
  }
  const rSquared = ssTot > 0 ? Math.max(0, Math.min(1, 1 - ssRes / ssTot)) : 0;

  const categoryStats: ValuationModel['category_stats'] = {};
  for (const [cat, st] of catMap.entries()) {
    categoryStats[cat] = {
      n: st.n,
      median_log_residual: Number(st.medRes.toFixed(4)),
      factor: Number(st.factor.toFixed(4)),
    };
  }

  const allPricedPeers: PeerComp[] = classified
    .filter(
      (c) =>
        c.bucket === 'live_token_peers' &&
        c.protocol.mcap_usd !== null &&
        c.protocol.mcap_usd > 0 &&
        c.protocol.tvl_usd > 0,
    )
    .map((c) => ({
      slug: c.protocol.slug,
      name: c.protocol.name,
      symbol: c.protocol.symbol,
      category: c.protocol.category,
      tvl_usd: c.protocol.tvl_usd,
      mcap_usd: c.protocol.mcap_usd!,
      mcap_tvl_ratio: Number((c.protocol.mcap_usd! / c.protocol.tvl_usd).toFixed(4)),
    }))
    .sort((u, v) => v.mcap_usd - u.mcap_usd);

  return {
    intercept_a: Number(a.toFixed(6)),
    slope_b: Number(b.toFixed(6)),
    r_squared: Number(rSquared.toFixed(4)),
    peer_count: peerItems.length,
    category_stats: categoryStats,
    all_priced_peers: allPricedPeers,
    validation,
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

export function valueProtocol(item: ClassifiedProtocol, model: ValuationModel): ValuationResult {
  const p = item.protocol;
  const tvl = Math.max(p.tvl_usd, 1);
  const baseLogMult = model.intercept_a + model.slope_b * Math.log10(tvl);
  const baseMultiple = Math.pow(10, baseLogMult);
  const baseValueUsd = tvl * baseMultiple;

  const useCat = model.validation.kept_terms.includes('category_residual');
  const catEntry = p.category ? model.category_stats[p.category] : undefined;
  const categoryFactor = useCat && catEntry ? catEntry.factor : 1.0;

  const vLaunchUsd = Math.max(100_000, Math.round(baseValueUsd * categoryFactor));
  const impliedMultiple = Number((vLaunchUsd / tvl).toFixed(4));

  return {
    v_launch_usd: vLaunchUsd,
    implied_multiple: impliedMultiple,
    breakdown: {
      base_multiple: Number(baseMultiple.toFixed(4)),
      base_value_usd: Math.round(baseValueUsd),
      category_factor: Number(categoryFactor.toFixed(4)),
      kept_terms: model.validation.kept_terms,
    },
    top_peers: selectTopPeers(p, model),
  };
}
