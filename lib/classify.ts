import type { AuditBucket, ClassifiedProtocol, SnapshotFile, SnapshotProtocol } from './types.ts';

const EXCLUDED_CATEGORIES = new Set([
  'Bridge',
  'Canonical Bridge',
  'Cross Chain Bridge',
  'Liquid Staking',
  'Liquid Restaking',
  'Restaked BTC',
  'CEX',
  'Stablecoin Wrapper',
]);

const VERSION_SUFFIX_RE = /\s(V\d+(\.\d+)?|v\d+(\.\d+)?|\d+\.\d+)$/;
const WRAPPED_STAKED_RE = /\b(wrapped|staked|staking)\b/i;
const EXCHANGE_PREFIX_RE = /^(Binance|Coinbase|Bybit|Kraken|Bitget|OKX|Bitfinex|Gemini)\b/i;

export function computeAgeDays(asOf: string, listedAt: string | null): number | null {
  if (!listedAt) return null;
  const endMs = Date.parse(`${asOf}T00:00:00Z`);
  const startMs = Date.parse(`${listedAt}T00:00:00Z`);
  if (!Number.isFinite(endMs) || !Number.isFinite(startMs)) return null;
  return Math.max(0, Math.round((endMs - startMs) / 86_400_000));
}

function classifySingle(
  protocol: SnapshotProtocol,
  watchlistSet: Set<string>,
  floorUsd: number,
): { bucket: AuditBucket; reason: string } {
  const hasRecordedToken =
    protocol.gecko_id !== null || protocol.symbol !== null || protocol.mcap_usd !== null;

  if (hasRecordedToken) {
    const label = protocol.symbol ? `symbol ${protocol.symbol}` : 'gecko/mcap record';
    return {
      bucket: 'live_token_peers',
      reason:
        protocol.mcap_usd !== null && protocol.mcap_usd > 0
          ? `Live token (${label}) with reported market cap — used in empirical calibration`
          : `Live token (${label}) without positive market cap — excluded from ranking`,
    };
  }

  if (watchlistSet.has(protocol.slug)) {
    return {
      bucket: 'watchlist',
      reason: `Snapshot watchlist floor (>= $${Math.round(floorUsd / 1_000_000)}M TVL, no recorded token)`,
    };
  }

  if (protocol.category && EXCLUDED_CATEGORIES.has(protocol.category)) {
    return {
      bucket: 'excluded_wrappers_bridges_versioned',
      reason: `Excluded category (${protocol.category}): wrapper, bridge, staking derivative, or CEX`,
    };
  }

  if (VERSION_SUFFIX_RE.test(protocol.name)) {
    return {
      bucket: 'excluded_wrappers_bridges_versioned',
      reason: 'Excluded versioned deployment (V2/v2/x.y suffix on existing protocol line)',
    };
  }

  if (WRAPPED_STAKED_RE.test(protocol.name)) {
    return {
      bucket: 'excluded_wrappers_bridges_versioned',
      reason: 'Excluded wrapped or staked derivative asset product',
    };
  }

  if (EXCHANGE_PREFIX_RE.test(protocol.name)) {
    return {
      bucket: 'excluded_wrappers_bridges_versioned',
      reason: 'Excluded centralized-exchange custody or branded derivative product',
    };
  }

  if (protocol.tvl_usd >= floorUsd) {
    return {
      bucket: 'early_pre_token',
      reason: `Sub-protocol / module >= $${Math.round(floorUsd / 1_000_000)}M TVL with no recorded token`,
    };
  }

  return {
    bucket: 'early_pre_token',
    reason: `Below-floor pre-token candidate ($${(protocol.tvl_usd / 1_000_000).toFixed(1)}M TVL, no recorded token)`,
  };
}

export function classifySnapshot(snapshot: SnapshotFile): ClassifiedProtocol[] {
  const watchlistSet = new Set(snapshot.watchlist);
  return snapshot.protocols.map((protocol) => {
    const { bucket, reason } = classifySingle(protocol, watchlistSet, snapshot.floor_usd);
    return {
      protocol,
      bucket,
      audit_reason: reason,
      age_days: computeAgeDays(snapshot.as_of, protocol.listed_at),
    };
  });
}
