import type { ClassifiedProtocol, ValuationResult } from './types.ts';

interface GasProfile {
  primaryChain: string;
  tier: 'l1_high' | 'l2_low' | 'alt_low';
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

function getGasProfile(chains: string[], tvlUsd: number): GasProfile {
  const lowL2 = chains.find((c) => LOW_FEE_L2S.has(c));
  const altLow = chains.find((c) => ALT_LOW_CHAINS.has(c));
  const primary = lowL2 ?? altLow ?? chains[0] ?? 'Ethereum';

  if (primary === 'Ethereum') {
    const ticket = tvlUsd >= 150_000_000 ? '$2,500–$5,000' : '$1,200–$2,500';
    return {
      primaryChain: 'Ethereum',
      tier: 'l1_high',
      txCost: '$12–$32 L1 gas round-trip',
      ticketSize: ticket,
      batchHint: 'Execute during <12 gwei UTC off-peak windows (~$12–$32 L1 gas total, <1.5% of principal)',
    };
  }

  if (lowL2) {
    const ticket = tvlUsd >= 150_000_000 ? '$500–$1,500' : '$200–$600';
    return {
      primaryChain: lowL2,
      tier: 'l2_low',
      txCost: '$0.15–$1.20 L2 gas total',
      ticketSize: ticket,
      batchHint: `Route via ${lowL2} canonical bridge/native pools to keep gas friction under $1.20`,
    };
  }

  const ticket = tvlUsd >= 150_000_000 ? '$400–$1,200' : '$150–$500';
  return {
    primaryChain: primary,
    tier: 'alt_low',
    txCost: '$0.05–$0.60 network fees',
    ticketSize: ticket,
    batchHint: `Use native ${primary} RPC transactions with sub-$0.25 execution fees`,
  };
}

function categoryAction(category: string | null, name: string, profile: GasProfile): string[] {
  const cat = (category ?? '').toLowerCase();
  const c = profile.primaryChain;

  if (cat.includes('dex')) {
    return [
      `Seed ${profile.ticketSize} in concentrated LP or active AMM pools on ${name} (${c}); budget ${profile.txCost} and sustain liquidity for 21–45 days.`,
      `Route 6–10 organic spot swaps of $75–$250 each across 4 weekly checkpoints on ${name} (${profile.batchHint}; total slippage + gas ~$4–$18).`,
    ];
  }

  if (cat.includes('perp') || cat.includes('derivatives') || cat.includes('options')) {
    return [
      `Deposit ${profile.ticketSize} USDC margin into ${name} on ${c} and execute $5,000–$15,000 cumulative hedged volume over 14–30 days (~$8–$22 taker/gas cost).`,
      `Maintain an active vault LP or maker limit order on ${name} across 3 consecutive weekly epochs (minimum 72h dwell per epoch, ${profile.txCost}).`,
    ];
  }

  if (cat.includes('lending') || cat.includes('cdp')) {
    return [
      `Supply ${profile.ticketSize} core collateral (ETH/USDC/LST) on ${name} (${c}) and borrow 30%–45% LTV stablecoins to accrue dual-sided usage for 30 days (${profile.txCost}).`,
      `Repay and re-size collateral once every 10–14 days across 3 checkpoints so on-chain history reflects active credit management (~$2–$14 total fees).`,
    ];
  }

  if (cat.includes('rwa') || cat.includes('basis') || cat.includes('risk') || cat.includes('allocator') || cat.includes('yield')) {
    return [
      `Allocate ${profile.ticketSize} into ${name}'s flagship yield or curated vault on ${c} for at least 30–60 days to capture full epoch weighting (${profile.txCost}).`,
      `Compound or roll vault receipts at 14-day intervals and hold any receipt/PT token in your main wallet through 2+ monthly snapshots (${profile.batchHint}).`,
    ];
  }

  if (cat.includes('prediction')) {
    return [
      `Fund ${profile.ticketSize} on ${name} (${c}) and place 8–12 balanced limit orders across distinct expiry markets over 30 days (~$3–$12 spread + gas cost).`,
      `Keep open positions through settlement and claim payouts directly on-chain weekly to establish verified user volume (${profile.txCost}).`,
    ];
  }

  if (cat.includes('restaking') || cat.includes('farm') || cat.includes('privacy')) {
    return [
      `Commit ${profile.ticketSize} into ${name}'s primary ${c} deposit contract and hold untouched across a 21–45 day verification window (${profile.txCost}).`,
      `Interact across two distinct protocol actions (deposit + reward/epoch claim or delegate) spaced 14 days apart (${profile.batchHint}).`,
    ];
  }

  return [
    `Deploy ${profile.ticketSize} into ${name}'s core ${c} pool or smart contract and maintain continuous balance for 21–45 days (${profile.txCost}).`,
    `Perform 3–4 spaced interactions (deposit, rebalance, partial claim) over 4 weeks to avoid single-tx sybil filters (${profile.batchHint}).`,
  ];
}

export function buildFarmPlan(item: ClassifiedProtocol, val: ValuationResult): string[] {
  const p = item.protocol;
  const profile = getGasProfile(p.chains, p.tvl_usd);
  const actions = categoryAction(p.category, p.name, profile);

  const flowStep =
    p.change_7d !== null && p.change_7d < -5
      ? `Stagger entry in 2 tranches 7 days apart ($0–$2 extra gas): 7d TVL flow is ${p.change_7d.toFixed(1)}%, so verify pool utilization before committing full ${profile.ticketSize}.`
      : p.change_7d !== null && p.change_7d > 10
        ? `Enter early with ${profile.ticketSize} before dilution accelerates (7d TVL grew +${p.change_7d.toFixed(1)}%): review cap utilization and hold 21+ days (${profile.txCost}).`
        : `Verify TVL stability and smart-contract caps prior to committing ${profile.ticketSize}; keep position active across at least 2 bi-weekly checkpoints (${profile.txCost}).`;

  const multiChainStep =
    p.chains.length > 1
      ? `Diversify 15%–25% of activity onto secondary chain ${p.chains.find((c) => c !== profile.primaryChain) ?? p.chains[0]} (cost ~$1–$6) over 2–4 weeks to qualify for cross-chain multipliers.`
      : `Track implied EV ($${(val.implied_value_usd / 1_000_000).toFixed(2)}M est. MCAP, ${val.launch_odds_score}/100 readiness) every 14 days; exit if TGE dilution exceeds 3% APR cost.`;

  const steps = [...actions, flowStep, multiChainStep].map((s) => s.trim());

  // Enforce strict 20..600 trimmed char bounds per step
  return steps.map((s) => (s.length > 590 ? `${s.slice(0, 587)}...` : s));
}
