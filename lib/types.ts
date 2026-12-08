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
  kept_terms: string[];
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

export interface CvMetrics {
  median_ratio: number;
  mdape: number;
  log_rmse: number;
  r2: number;
}

export interface AblationTermVerdict {
  term: 'category_residual' | 'momentum_7d' | 'operating_age' | 'multi_chain';
  label: string;
  cv_mdape_before: number;
  cv_mdape_after: number;
  cv_log_rmse_before: number;
  cv_log_rmse_after: number;
  cv_median_ratio_after: number;
  delta_mdape: number;
  delta_log_rmse: number;
  kept: boolean;
  reason: string;
}

export interface ValidationSummary {
  cv_folds: number;
  n_peers: number;
  baseline: CvMetrics;
  final_cv: CvMetrics;
  split_sample: {
    train_n: number;
    test_n: number;
    median_ratio: number;
    mdape: number;
    log_rmse: number;
  };
  p10_log_residual: number;
  p90_log_residual: number;
  ablation: AblationTermVerdict[];
  kept_terms: string[];
  dropped_terms: string[];
}

export interface ValuationModel {
  intercept_a: number;
  slope_b: number;
  r_squared: number;
  peer_count: number;
  category_stats: Record<string, { n: number; median_log_residual: number; factor: number }>;
  all_priced_peers: PeerComp[];
  validation: ValidationSummary;
}

export interface ValuationResult {
  v_launch_usd: number;
  implied_multiple: number;
  breakdown: ValuationBreakdown;
  top_peers: PeerComp[];
}

export interface OddsBreakdown {
  tvl_contrib: number;
  age_contrib: number;
  chain_contrib: number;
  flow_contrib: number;
  category_contrib: number;
}

export interface CalibrationBucket {
  bin_label: string;
  mean_pred: number;
  actual_rate: number;
  n: number;
}

export interface OddsModelSummary {
  dataset_n: number;
  live_count: number;
  pre_token_count: number;
  lambda: number;
  weights: {
    bias: number;
    log_tvl: number;
    log_age: number;
    log_chains: number;
    change_7d: number;
    cat_live_logit: number;
  };
  cv_roc_auc: number;
  cv_brier: number;
  cv_log_loss: number;
  calibration_buckets: CalibrationBucket[];
}

export type FarmVerdict = 'Strong Farm' | 'Selective' | 'Watch' | 'Skip';

export interface FarmEconomics {
  slice_usd: number;
  primary_chain: string;
  gas_tier: 'l1_high' | 'l2_low' | 'alt_low';
  pool_share_pct: number;
  airdrop_pct: number;
  activity_mult: number;
  gross_reward_usd: number;
  gas_cost_usd: number;
  opp_cost_usd: number;
  est_hours: number;
  net_profit_usd: number;
  net_per_hour_usd: number;
  break_even_fdv_usd: number;
  verdict: FarmVerdict;
}

export interface BoardRow {
  slug: string;
  name: string;
  rank: number;
  rank_p10: number;
  rank_p90: number;
  implied_value_usd: number;
  v_launch_usd: number;
  p_token: number;
  expected_value_usd: number;
  ev_p10: number;
  ev_p90: number;
  farm_steps: string[];
  bucket: 'watchlist' | 'early_pre_token';
  category: string;
  chains: string[];
  tvl_usd: number;
  change_7d: number | null;
  listed_at: string | null;
  age_days: number | null;
  implied_multiple: number;
  audit_reason: string;
  breakdown: ValuationBreakdown;
  odds_breakdown: OddsBreakdown;
  farm_economics: FarmEconomics;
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
