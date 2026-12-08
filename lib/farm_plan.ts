import type { ClassifiedProtocol, FarmEconomics, FarmVerdict } from './types.ts';

interface GasProfile {
  primaryChain: string;
  tier: 'l1_high' | 'l2_low' | 'alt_low';
  gasUsd: number;
  txCost: string;
  ticketSize: string;
  batchHint: string;
}

const LOW_FEE_L2S = new Set([
  'Base',
  'Arbitrum',
  'Optimism',
  'Linea',
  'Scroll',
  'Blast',
  'Mantle',
  'Mode',
  'Polygon',
  'Monad',
  'Sonic',
  'Hyperliquid L1',
  'Unichain',
  'Ink',
  'Abstract',
  'MegaETH',
  'Plasma',
  'Berachain',
  'Katana',
]);

const ALT_LOW_CHAINS = new Set(['Solana', 'Sui', 'Aptos', 'Sei', 'TON', 'Near', 'Avalanche', 'BNB', 'Binance']);

function getGasProfile(chains: string[], sliceUsd: number): GasProfile {
  const lowL2 = chains.find((c) => LOW_FEE_L2S.has(c));
  const altLow = chains.find((c) => ALT_LOW_CHAINS.has(c));
  const primary = lowL2 ?? altLow ?? chains[0] ?? 'Ethereum';
  const sliceLabel = `$${sliceUsd.toLocaleString('en-US')}`;

  if (primary === 'Ethereum') {
    return {
      primaryChain: 'Ethereum',
      tier: 'l1_high',
      gasUsd: 24,
      txCost: '$18–$28 L1 gas round-trip',
      ticketSize: sliceLabel,
      batchHint: 'Batch approve+deposit under <12 gwei UTC off-peak (~$24 total L1 gas)',
    };
  }

  if (lowL2) {
    return {
      primaryChain: lowL2,
      tier: 'l2_low',
      gasUsd: 1.2,
      txCost: '$0.30–$1.20 L2 gas total',
      ticketSize: sliceLabel,
      batchHint: `Execute natively on ${lowL2} to keep 90d gas friction near $1.20`,
    };
  }

  return {
    primaryChain: primary,
    tier: 'alt_low',
    gasUsd: 0.45,
    txCost: '$0.10–$0.45 network fees',
    ticketSize: sliceLabel,
    batchHint: `Use native ${primary} RPC transactions (~$0.45 total 90d fees)`,
  };
}

function getCategoryParams(category: string | null): {
  airdropPct: number;
  activityMult: number;
  estHours: number;
} {
  const cat = (category ?? '').toLowerCase();
  if (cat.includes('perp') || cat.includes('derivatives') || cat.includes('options') || cat.includes('prediction')) {
    return { airdropPct: 0.065, activityMult: 2.8, estHours: 3.5 };
  }
  if (cat.includes('dex')) {
    return { airdropPct: 0.055, activityMult: 2.6, estHours: 3.2 };
  }
  if (cat.includes('lending') || cat.includes('cdp')) {
    return { airdropPct: 0.055, activityMult: 2.0, estHours: 2.5 };
  }
  if (cat.includes('rwa') || cat.includes('basis') || cat.includes('risk') || cat.includes('allocator') || cat.includes('yield')) {
    return { airdropPct: 0.045, activityMult: 1.3, estHours: 1.5 };
  }
  return { airdropPct: 0.05, activityMult: 1.7, estHours: 2.0 };
}

export function computeFarmEconomics(
  item: ClassifiedProtocol,
  expectedValueUsd: number,
  pToken: number,
  sliceUsd = 1000,
): FarmEconomics {
  const p = item.protocol;
  const profile = getGasProfile(p.chains, sliceUsd);
  const { airdropPct, activityMult, estHours } = getCategoryParams(p.category);

  const poolShare = sliceUsd / (Math.max(p.tvl_usd, 1) + sliceUsd);
  const grossReward = expectedValueUsd * airdropPct * poolShare * activityMult;
  const oppCost = sliceUsd * 0.05 * (90 / 365); // 90d 5% APY benchmark
  const netProfit = grossReward - profile.gasUsd - oppCost;
  const netPerHour = netProfit / estHours;

  const denom = airdropPct * poolShare * activityMult * Math.max(pToken, 0.01);
  const breakEvenFdv = Math.round((profile.gasUsd + oppCost) / denom);

  let verdict: FarmVerdict = 'Skip';
  if (netProfit >= 25 && netPerHour >= 8) verdict = 'Strong Farm';
  else if (netProfit > 0 && netPerHour >= 2) verdict = 'Selective';
  else if (netProfit > -8) verdict = 'Watch';

  return {
    slice_usd: sliceUsd,
    primary_chain: profile.primaryChain,
    gas_tier: profile.tier,
    pool_share_pct: Number((poolShare * 100).toFixed(6)),
    airdrop_pct: Number((airdropPct * 100).toFixed(2)),
    activity_mult: activityMult,
    gross_reward_usd: Number(grossReward.toFixed(2)),
    gas_cost_usd: Number(profile.gasUsd.toFixed(2)),
    opp_cost_usd: Number(oppCost.toFixed(2)),
    est_hours: estHours,
    net_profit_usd: Number(netProfit.toFixed(2)),
    net_per_hour_usd: Number(netPerHour.toFixed(2)),
    break_even_fdv_usd: breakEvenFdv,
    verdict,
  };
}

function categoryAction(category: string | null, name: string, profile: GasProfile): string[] {
  const cat = (category ?? '').toLowerCase();
  const c = profile.primaryChain;

  if (cat.includes('dex')) {
    return [
      `Seed ${profile.ticketSize} in concentrated LP on ${name} (${c}); budget ${profile.txCost} and sustain liquidity for 30–60 days.`,
      `Route 6–10 organic spot swaps ($75–$200 each) across 4 weekly checkpoints on ${name} (${profile.batchHint}; slippage + gas ~$4–$14).`,
    ];
  }

  if (cat.includes('perp') || cat.includes('derivatives') || cat.includes('options')) {
    return [
      `Deposit ${profile.ticketSize} USDC margin into ${name} (${c}) and clear $5,000–$15,000 hedged volume over 30 days (~$8–$20 taker + ${profile.txCost}).`,
      `Maintain maker limit orders or vault LP across 4 weekly epochs (72h minimum dwell per epoch; ${profile.batchHint}).`,
    ];
  }

  if (cat.includes('lending') || cat.includes('cdp')) {
    return [
      `Supply ${profile.ticketSize} core collateral on ${name} (${c}) and borrow 30%–40% LTV stablecoins for 45–90 days (${profile.txCost}).`,
      `Re-size or repay 10% every 14 days across 3 checkpoints to build organic credit history (${profile.batchHint}).`,
    ];
  }

  if (cat.includes('rwa') || cat.includes('basis') || cat.includes('risk') || cat.includes('allocator') || cat.includes('yield')) {
    return [
      `Allocate ${profile.ticketSize} into ${name}'s flagship curated vault on ${c} for 45–90 days (${profile.txCost}).`,
      `Roll or claim vault receipts every 14–21 days through 2+ monthly snapshots (${profile.batchHint}).`,
    ];
  }

  if (cat.includes('prediction')) {
    return [
      `Fund ${profile.ticketSize} on ${name} (${c}) and place 8–12 balanced limit orders across distinct expiry markets over 30–60 days (~$4–$12 spread + gas).`,
      `Hold positions to settlement and claim payouts weekly to establish non-sybil user history (${profile.txCost}).`,
    ];
  }

  return [
    `Deploy ${profile.ticketSize} into ${name}'s core ${c} contract and hold across a 30–60 day epoch window (${profile.txCost}).`,
    `Perform 3–4 spaced interactions (deposit, rebalance, claim) over 4 weeks (${profile.batchHint}).`,
  ];
}

export function buildFarmPlan(
  item: ClassifiedProtocol,
  expectedValueUsd: number,
  pToken: number,
  econ: FarmEconomics,
): string[] {
  const p = item.protocol;
  const profile = getGasProfile(p.chains, econ.slice_usd);
  const actions = categoryAction(p.category, p.name, profile);

  const fmtM = (v: number): string => (v >= 1e9 ? `$${(v / 1e9).toFixed(2)}B` : `$${(v / 1e6).toFixed(1)}M`);
  const netSign = econ.net_profit_usd >= 0 ? '+' : '-';
  const econStep =
    `At $${econ.slice_usd.toLocaleString('en-US')} capital (${econ.pool_share_pct.toFixed(4)}% pool share), 90d costs are $${econ.gas_cost_usd.toFixed(2)} gas + $${econ.opp_cost_usd.toFixed(2)} (5% APY opp) for ${netSign}$${Math.abs(econ.net_profit_usd).toFixed(2)} net (${netSign}$${Math.abs(econ.net_per_hour_usd).toFixed(2)}/hr, break-even FDV ${fmtM(econ.break_even_fdv_usd)}): Verdict ${econ.verdict}.`;

  const flowStep =
    p.change_7d !== null && p.change_7d < -5
      ? `7d TVL flow is ${p.change_7d.toFixed(1)}% (outflow): stagger ${profile.ticketSize} entry across 2 tranches 7 days apart ($0.50–$2 extra gas) after checking pool utilization.`
      : `Expected Launch Value ${fmtM(expectedValueUsd)} (${Math.round(pToken * 100)}% P(token)): audit TVL dilution bi-weekly over 30–90 days and exit if break-even FDV exceeds $300M (est. gas <$${econ.gas_cost_usd.toFixed(0)}).`;

  const steps = [...actions, econStep, flowStep].map((s) => s.trim());
  return steps.map((s) => (s.length > 590 ? `${s.slice(0, 587)}...` : s));
}
