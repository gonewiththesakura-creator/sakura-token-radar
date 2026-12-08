export interface SnapshotProtocol {
  slug: string;
  name: string;
  category: string | null;
  chains: string[];
  tvl_usd: number;
  change_7d: number | null;
  mcap_usd: number | null;
  listed_at: string | null;
  gecko_id: string | null;
  symbol: string | null;
}

export interface SnapshotFile {
  as_of: string;
  source: string;
  floor_usd: number;
  protocols: SnapshotProtocol[];
  watchlist: string[];
}

export type AuditBucket =
  | 'watchlist'
  | 'early_pre_token'
  | 'live_token_peers'
  | 'excluded_wrappers_bridges_versioned';

export interface ClassifiedProtocol {
  protocol: SnapshotProtocol;
  bucket: AuditBucket;
  audit_reason: string;
  age_days: number | null;
}

export interface ValuationBreakdown {
  base_multiple: number;
  base_value_usd: number;
  category_factor: number;
  momentum_factor: number;
  age_factor: number;
  chain_factor: number;
}

export interface PeerComp {
  slug: string;
  name: string;
  symbol: string | null;
  category: string | null;
  tvl_usd: number;
  mcap_usd: number;
  mcap_tvl_ratio: number;
}

export interface ValuationModel {
  intercept_a: number;
  slope_b: number;
  r_squared: number;
  peer_count: number;
  category_stats: Record<string, { n: number; median_log_residual: number; factor: number }>;
  all_priced_peers: PeerComp[];
}

export interface ValuationResult {
  implied_value_usd: number;
  implied_multiple: number;
  launch_odds_score: number;
  breakdown: ValuationBreakdown;
  top_peers: PeerComp[];
}

export interface BoardRow {
  slug: string;
  name: string;
  rank: number;
  implied_value_usd: number;
  farm_steps: string[];
  bucket: 'watchlist' | 'early_pre_token';
  category: string;
  chains: string[];
  tvl_usd: number;
  change_7d: number | null;
  listed_at: string | null;
  age_days: number | null;
  implied_multiple: number;
  launch_odds_score: number;
  audit_reason: string;
  breakdown: ValuationBreakdown;
  top_peers: PeerComp[];
}

export interface AuditSummary {
  total_indexed: number;
  watchlist_count: number;
  early_pre_token_count: number;
  ranked_count: number;
  live_token_peers_count: number;
  priced_peers_count: number;
  excluded_count: number;
}
