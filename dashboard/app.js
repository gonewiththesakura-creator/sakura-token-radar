(function () {
  'use strict';

  const D = window.__RADAR_DATA__;
  if (!D) {
    document.getElementById('main-content').textContent = 'Missing ../data.js payload.';
    return;
  }

  const PAGE_SIZE = 14;
  const params = new URLSearchParams(window.location.search);

  const state = {
    view: params.get('view') || 'board',
    tab: params.get('tab') || 'ranked',
    slug: params.get('slug') || D.rows[0].slug,
    search: params.get('q') || '',
    cat: params.get('cat') || 'ALL',
    chain: params.get('chain') || 'ALL',
    verdict: params.get('verdict') || 'ALL',
    sliceUsd: Number(params.get('slice') || '1000'),
    sortKey: params.get('sort') || 'rank',
    sortDir: params.get('dir') || 'asc',
    page: Math.max(1, Number(params.get('page') || '1')),
  };

  if (state.view === 'filtered') {
    if (!params.get('verdict') && !params.get('cat') && !params.get('chain')) {
      state.verdict = 'HIGH';
    }
    if (!params.get('slice')) state.sliceUsd = 10000;
  }

  function esc(v) {
    return String(v == null ? '' : v).replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;').replace(/"/g, '&quot;');
  }

  function fmtUsd(n, dec) {
    if (n == null || !Number.isFinite(n)) return '—';
    const abs = Math.abs(n), s = n < 0 ? '-' : '';
    if (abs >= 1e9) return s + '$' + (abs / 1e9).toFixed(dec ?? 2) + 'B';
    if (abs >= 1e6) return s + '$' + (abs / 1e6).toFixed(dec ?? 1) + 'M';
    if (abs >= 1e3) return s + '$' + (abs / 1e3).toFixed(0) + 'K';
    return s + '$' + Math.round(abs).toLocaleString('en-US');
  }

  function fmtSignedUsd(n) {
    const s = n >= 0 ? '+' : '-';
    return s + '$' + Math.abs(n).toFixed(Math.abs(n) >= 100 ? 0 : 1);
  }

  function fmtPct(v) {
    if (v == null || !Number.isFinite(v)) return '<span class="neu">—</span>';
    const cls = v > 0.05 ? 'pos' : v < -0.05 ? 'neg' : 'neu';
    return '<span class="' + cls + ' mono">' + (v > 0 ? '+' : '') + v.toFixed(1) + '%</span>';
  }

  function sliceEcon(row) {
    const e = row.farm_economics;
    const S = state.sliceUsd;
    if (S === e.slice_usd) return e;
    const share = S / (Math.max(row.tvl_usd, 1) + S);
    const gross = row.expected_value_usd * (e.airdrop_pct / 100) * share * e.activity_mult;
    const opp = S * 0.05 * (90 / 365);
    const net = gross - e.gas_cost_usd - opp;
    const hr = net / e.est_hours;
    const denom = (e.airdrop_pct / 100) * share * e.activity_mult * Math.max(row.p_token, 0.01);
    const beFdv = Math.round((e.gas_cost_usd + opp) / denom);
    let verdict = 'Skip';
    if (net >= 25 && hr >= 8) verdict = 'Strong Farm';
    else if (net > 0 && hr >= 2) verdict = 'Selective';
    else if (net > -8) verdict = 'Watch';
    return {
      slice_usd: S,
      primary_chain: e.primary_chain,
      pool_share_pct: share * 100,
      airdrop_pct: e.airdrop_pct,
      activity_mult: e.activity_mult,
      gross_reward_usd: gross,
      gas_cost_usd: e.gas_cost_usd,
      opp_cost_usd: opp,
      est_hours: e.est_hours,
      net_profit_usd: net,
      net_per_hour_usd: hr,
      break_even_fdv_usd: beFdv,
      verdict: verdict,
    };
  }

  function verdictBadge(v) {
    const cls = v === 'Strong Farm' ? 'v-strong' : v === 'Selective' ? 'v-sel' : v === 'Watch' ? 'v-watch' : 'v-skip';
    return '<span class="badge ' + cls + '">' + esc(v) + '</span>';
  }

  function renderHeader() {
    const a = D.audit, val = D.model.validation, odds = D.model.odds;
    document.getElementById('meta-line').textContent =
      'Snapshot ' + D.as_of + ' · Floor ' + fmtUsd(D.floor_usd, 0) + ' · ' + a.total_indexed + '/758 Protocols Accounted';
    document.getElementById('model-pill').innerHTML =
      '<span>E[V] = V|launch × P(token)</span> · <strong>MdAPE ' + val.final_cv.mdape.toFixed(1) + '%</strong> · <strong>AUC ' + odds.cv_roc_auc.toFixed(3) + '</strong>';
  }

  function renderAuditStrip() {
    const a = D.audit;
    const cards = [
      { id: 'ranked', label: 'Ranked Radar', val: a.ranked_count, sub: a.watchlist_count + ' WL + ' + a.early_pre_token_count + ' Early', cls: '' },
      { id: 'watchlist', label: 'Watchlist Floor', val: a.watchlist_count, sub: '40/40 covered (>=$50M)', cls: 'pos' },
      { id: 'early', label: 'Early Pre-Token', val: a.early_pre_token_count, sub: 'Below-floor & modules', cls: '' },
      { id: 'live', label: 'Live Peers', val: a.live_token_peers_count, sub: a.priced_peers_count + ' priced in CV fit', cls: '' },
      { id: 'excluded', label: 'Excluded', val: a.excluded_count, sub: 'Bridges, LSTs, CEX, V2+', cls: '' },
    ];
    const el = document.getElementById('audit-strip');
    el.innerHTML = cards.map((c) =>
      '<button type="button" class="audit-card ' + (state.view !== 'detail' && state.tab === c.id ? 'active' : '') + '" data-tab="' + c.id + '">' +
        '<div class="audit-label"><span>' + c.label + '</span><span>' + (c.id === 'ranked' ? a.total_indexed + ' total' : '') + '</span></div>' +
        '<div class="audit-val ' + c.cls + '">' + c.val + '</div>' +
        '<div class="audit-sub">' + c.sub + '</div>' +
      '</button>'
    ).join('');
    el.querySelectorAll('.audit-card').forEach((b) => {
      b.addEventListener('click', () => { state.view = 'board'; state.tab = b.getAttribute('data-tab'); state.page = 1; render(); });
    });
  }

  function renderEvidenceStrip() {
    const v = D.model.validation, o = D.model.odds;
    const strip = document.getElementById('evidence-strip');
    if (state.view === 'detail') { strip.classList.add('hidden'); return; }
    strip.classList.remove('hidden');
    strip.innerHTML =
      '<div class="ev-card"><div class="ev-k">V|launch 5-Fold CV (n=' + v.n_peers + ')</div><div class="ev-v">MdAPE ' + v.final_cv.mdape + '% (base ' + v.baseline.mdape + '%) · Ratio ' + v.final_cv.median_ratio.toFixed(2) + 'x</div></div>' +
      '<div class="ev-card"><div class="ev-k">Ablation Gate Verdict</div><div class="ev-v">Kept: Size + Cat · Dropped: Mom, Age, Chain</div></div>' +
      '<div class="ev-card"><div class="ev-k">P(token) 5-Fold CV (N=' + o.dataset_n + ')</div><div class="ev-v">AUC ' + o.cv_roc_auc.toFixed(3) + ' · Brier ' + o.cv_brier.toFixed(3) + ' · LogLoss ' + o.cv_log_loss.toFixed(3) + '</div></div>' +
      '<div class="ev-card"><div class="ev-k">Bootstrap &amp; Split Check</div><div class="ev-v">B=200 rank CI · Split (' + v.split_sample.train_n + '/' + v.split_sample.test_n + ') MdAPE ' + v.split_sample.mdape + '%</div></div>';
  }

  function populateSelects() {
    const cats = new Set(), chains = new Set();
    for (const r of D.rows) { cats.add(r.category); for (const c of r.chains) chains.add(c); }
    for (const p of D.live_peers) { cats.add(p.category); for (const c of p.chains) chains.add(c); }
    const catSel = document.getElementById('filter-cat');
    catSel.innerHTML = '<option value="ALL">All Categories</option>' + [...cats].sort().map((c) => '<option value="' + esc(c) + '">' + esc(c) + '</option>').join('');
    catSel.value = state.cat;
    const chSel = document.getElementById('filter-chain');
    chSel.innerHTML = '<option value="ALL">All Chains</option>' + [...chains].sort().map((c) => '<option value="' + esc(c) + '">' + esc(c) + '</option>').join('');
    chSel.value = state.chain;
    document.getElementById('filter-search').value = state.search;
    document.getElementById('filter-verdict').value = state.verdict;
  }

  function renderTabsAndSlice() {
    const highCount = D.rows.filter((r) => { const v = sliceEcon(r).verdict; return v === 'Strong Farm' || v === 'Selective'; }).length;
    const tabs = [
      { id: 'ranked', label: 'All Ranked (' + D.audit.ranked_count + ')' },
      { id: 'conviction', label: 'Strong / Selective (' + highCount + ')' },
      { id: 'watchlist', label: 'Watchlist (' + D.audit.watchlist_count + ')' },
      { id: 'early', label: 'Early Gems (' + D.audit.early_pre_token_count + ')' },
      { id: 'evidence', label: 'Evidence Court' },
      { id: 'live', label: 'Live Peers (' + D.audit.live_token_peers_count + ')' },
      { id: 'excluded', label: 'Excluded (' + D.audit.excluded_count + ')' },
    ];
    const el = document.getElementById('view-tabs');
    el.innerHTML = tabs.map((t) => '<button type="button" class="tab-btn ' + (state.tab === t.id ? 'active' : '') + '" data-tab="' + t.id + '">' + esc(t.label) + '</button>').join('');
    el.querySelectorAll('.tab-btn').forEach((b) => b.addEventListener('click', () => { state.tab = b.getAttribute('data-tab'); state.page = 1; render(); }));

    document.querySelectorAll('.slice-btn').forEach((b) => {
      b.classList.toggle('active', Number(b.getAttribute('data-slice')) === state.sliceUsd);
    });
  }

  function filterItems(list, checkVerdict) {
    const q = state.search.trim().toLowerCase();
    return list.filter((item) => {
      if (state.cat !== 'ALL' && item.category !== state.cat) return false;
      if (state.chain !== 'ALL' && !item.chains.includes(state.chain)) return false;
      if (checkVerdict && state.verdict !== 'ALL') {
        const v = sliceEcon(item).verdict;
        if (state.verdict === 'HIGH') { if (v !== 'Strong Farm' && v !== 'Selective') return false; }
        else if (v !== state.verdict) return false;
      }
      if (q) {
        const hay = (item.name + ' ' + item.slug + ' ' + item.category + ' ' + item.chains.join(' ')).toLowerCase();
        if (!hay.includes(q)) return false;
      }
      return true;
    });
  }

  function renderSliceBanner(filteredRows, isFilteredView) {
    if (!isFilteredView && state.tab !== 'conviction' && state.cat === 'ALL' && state.chain === 'ALL' && state.verdict === 'ALL' && !state.search) return '';
    const totTvl = filteredRows.reduce((s, r) => s + r.tvl_usd, 0);
    const totEv = filteredRows.reduce((s, r) => s + r.expected_value_usd, 0);
    const wlCount = filteredRows.filter((r) => r.bucket === 'watchlist').length;
    const strongCount = filteredRows.filter((r) => sliceEcon(r).verdict === 'Strong Farm').length;
    const selCount = filteredRows.filter((r) => sliceEcon(r).verdict === 'Selective').length;
    return '<div class="slice-banner">' +
      '<div class="slice-metric"><span>Active Slice ($' + (state.sliceUsd / 1000) + 'K Capital)</span><strong class="pos">' + filteredRows.length + ' Ranked (' + wlCount + ' WL · ' + strongCount + ' Strong · ' + selCount + ' Selective)</strong></div>' +
      '<div class="slice-metric"><span>Slice TVL</span><strong>' + fmtUsd(totTvl) + '</strong></div>' +
      '<div class="slice-metric"><span>Aggregate Expected Value</span><strong class="pos">' + fmtUsd(totEv) + '</strong></div>' +
      '<div class="slice-metric"><span>758 Audit Context</span><strong>' + filterItems(D.live_peers, false).length + ' live peers · ' + filterItems(D.excluded, false).length + ' excluded</strong></div>' +
    '</div>';
  }

  function renderRankedBoard(isFilteredView) {
    let base = D.rows;
    if (state.tab === 'watchlist') base = D.rows.filter((r) => r.bucket === 'watchlist');
    else if (state.tab === 'early') base = D.rows.filter((r) => r.bucket === 'early_pre_token');
    else if (state.tab === 'conviction') base = D.rows.filter((r) => { const v = sliceEcon(r).verdict; return v === 'Strong Farm' || v === 'Selective'; });

    const filtered = filterItems(base, true);
    const dir = state.sortDir === 'desc' ? -1 : 1;
    const sorted = [...filtered].sort((a, b) => {
      const k = state.sortKey;
      let va, vb;
      if (k === 'rank') { va = a.rank; vb = b.rank; }
      else if (k === 'name') return a.name.localeCompare(b.name) * dir;
      else if (k === 'tvl') { va = a.tvl_usd; vb = b.tvl_usd; }
      else if (k === 'vlaunch') { va = a.v_launch_usd; vb = b.v_launch_usd; }
      else if (k === 'ptok') { va = a.p_token; vb = b.p_token; }
      else if (k === 'net') { va = sliceEcon(a).net_per_hour_usd; vb = sliceEcon(b).net_per_hour_usd; }
      else { va = a.expected_value_usd; vb = b.expected_value_usd; }
      return (va - vb) * dir || a.rank - b.rank;
    });

    const pageSize = isFilteredView ? 6 : PAGE_SIZE;
    const totalPages = Math.max(1, Math.ceil(sorted.length / pageSize));
    if (state.page > totalPages) state.page = totalPages;
    const slice = sorted.slice((state.page - 1) * pageSize, state.page * pageSize);
    const arr = (k) => state.sortKey === k ? (state.sortDir === 'asc' ? ' ▲' : ' ▼') : '';
    const sliceK = '$' + (state.sliceUsd / 1000) + 'K';

    const tableHtml = renderSliceBanner(filtered, isFilteredView) +
      '<div class="table-card"><table><thead><tr>' +
        '<th class="sortable" data-sort="rank">Rank [P10–P90]' + arr('rank') + '</th>' +
        '<th class="sortable" data-sort="name">Protocol' + arr('name') + '</th>' +
        '<th class="sortable right" data-sort="tvl">TVL / 7d' + arr('tvl') + '</th>' +
        '<th class="sortable right" data-sort="vlaunch">V|launch' + arr('vlaunch') + '</th>' +
        '<th class="sortable right" data-sort="ptok">P(token)' + arr('ptok') + '</th>' +
        '<th class="sortable right" data-sort="ev">Expected Value' + arr('ev') + '</th>' +
        '<th class="sortable right" data-sort="net">' + sliceK + ' Net/Hr &amp; Verdict' + arr('net') + '</th>' +
      '</tr></thead><tbody>' +
      (slice.length === 0
        ? '<tr><td colspan="7" style="text-align:center;padding:24px;color:var(--muted)">No protocols match filters.</td></tr>'
        : slice.map((r) => {
            const econ = sliceEcon(r);
            const badge = r.bucket === 'watchlist' ? '<span class="badge badge-wl">WL</span>' : '<span class="badge badge-gem">Early</span>';
            const netCls = econ.net_profit_usd >= 0 ? 'pos' : 'neu';
            return '<tr class="data-row" data-slug="' + esc(r.slug) + '">' +
              '<td><div class="rank-main">#' + r.rank + '</div><div class="sub">[' + r.rank_p10 + '–' + r.rank_p90 + ']</div></td>' +
              '<td><div class="proto-name">' + esc(r.name) + ' ' + badge + '</div><div class="sub">' + esc(r.category) + ' · ' + esc(r.chains[0] || 'Multi') + (r.chains.length > 1 ? ' +' + (r.chains.length - 1) : '') + '</div></td>' +
              '<td class="right"><div class="mono">' + fmtUsd(r.tvl_usd) + '</div><div class="sub">' + fmtPct(r.change_7d) + '</div></td>' +
              '<td class="right"><div class="mono">' + fmtUsd(r.v_launch_usd) + '</div><div class="sub">' + r.implied_multiple.toFixed(2) + 'x TVL</div></td>' +
              '<td class="right"><div class="odds-wrap"><div class="odds-bar"><div class="odds-fill" style="width:' + Math.round(r.p_token * 100) + '%"></div></div><span class="mono">' + Math.round(r.p_token * 100) + '%</span></div><div class="sub">' + (r.age_days != null ? r.age_days + 'd age' : 'age n/a') + '</div></td>' +
              '<td class="right"><div class="ev-main">' + fmtUsd(r.expected_value_usd) + '</div><div class="sub">[' + fmtUsd(r.ev_p10) + '–' + fmtUsd(r.ev_p90) + ']</div></td>' +
              '<td class="right"><div style="display:flex;align-items:center;justify-content:flex-end;gap:6px"><span class="mono ' + netCls + '">' + fmtSignedUsd(econ.net_per_hour_usd) + '/hr</span>' + verdictBadge(econ.verdict) + '</div><div class="sub">' + fmtSignedUsd(econ.net_profit_usd) + ' net · BE ' + fmtUsd(econ.break_even_fdv_usd) + '</div></td>' +
            '</tr>';
          }).join('')) +
      '</tbody></table>' +
      '<div class="pager"><span>Showing ' + (sorted.length ? (state.page - 1) * pageSize + 1 : 0) + '–' + Math.min(state.page * pageSize, sorted.length) + ' of ' + sorted.length + ' protocols</span>' +
      '<div class="pager-btns"><button type="button" class="btn btn-ghost" id="pg-prev"' + (state.page <= 1 ? ' disabled' : '') + '>Prev</button><span class="mono">Page ' + state.page + ' / ' + totalPages + '</span><button type="button" class="btn btn-ghost" id="pg-next"' + (state.page >= totalPages ? ' disabled' : '') + '>Next</button></div></div></div>';

    const extra = isFilteredView ? renderFilteredAccounting() : '';
    const main = document.getElementById('main-content');
    main.innerHTML = tableHtml + extra;

    main.querySelectorAll('th.sortable').forEach((th) => th.addEventListener('click', () => {
      const k = th.getAttribute('data-sort');
      if (state.sortKey === k) state.sortDir = state.sortDir === 'asc' ? 'desc' : 'asc';
      else { state.sortKey = k; state.sortDir = k === 'rank' || k === 'name' ? 'asc' : 'desc'; }
      renderMain();
    }));
    main.querySelectorAll('tr.data-row').forEach((tr) => tr.addEventListener('click', () => {
      state.slug = tr.getAttribute('data-slug'); state.view = 'detail'; render();
    }));
    const p1 = document.getElementById('pg-prev'), p2 = document.getElementById('pg-next');
    if (p1) p1.addEventListener('click', () => { if (state.page > 1) { state.page--; renderMain(); } });
    if (p2) p2.addEventListener('click', () => { if (state.page < totalPages) { state.page++; renderMain(); } });
  }

  function renderFilteredAccounting() {
    const live = filterItems(D.live_peers, false).slice(0, 3);
    const excl = filterItems(D.excluded, false).slice(0, 3);
    return '<div class="acct-grid">' +
      '<div class="panel"><h2><span>Live Peer Calibration Comps</span><span class="badge badge-live">' + filterItems(D.live_peers, false).length + ' Live</span></h2>' +
        '<table><thead><tr><th>Protocol</th><th>Token</th><th class="right">TVL</th><th class="right">MCAP</th><th class="right">MCAP/TVL</th></tr></thead><tbody>' +
        live.map((p) => '<tr><td><strong>' + esc(p.name) + '</strong></td><td class="mono">' + esc(p.symbol || '—') + '</td><td class="right mono">' + fmtUsd(p.tvl_usd) + '</td><td class="right mono">' + fmtUsd(p.mcap_usd) + '</td><td class="right mono">' + (p.mcap_usd && p.tvl_usd ? (p.mcap_usd / p.tvl_usd).toFixed(2) + 'x' : '—') + '</td></tr>').join('') +
        '</tbody></table></div>' +
      '<div class="panel"><h2><span>Audited Wrapper / Bridge / V2+ Exclusions</span><span class="badge badge-excl">' + filterItems(D.excluded, false).length + ' Excluded</span></h2>' +
        '<table><thead><tr><th>Protocol</th><th>Category</th><th class="right">TVL</th><th>Exclusion Rule</th></tr></thead><tbody>' +
        excl.map((e) => '<tr><td><strong>' + esc(e.name) + '</strong></td><td>' + esc(e.category) + '</td><td class="right mono">' + fmtUsd(e.tvl_usd) + '</td><td class="neu" style="font-size:11px">' + esc(e.audit_reason) + '</td></tr>').join('') +
        '</tbody></table></div>' +
    '</div>';
  }

  function renderEvidenceCourt() {
    const v = D.model.validation, o = D.model.odds;
    document.getElementById('main-content').innerHTML =
      '<div class="detail-grid">' +
        '<div class="panel"><h2><span>Model 1: V|launch 5-Fold CV Ablation (n=' + v.n_peers + ')</span><span class="mono pos">Split (' + v.split_sample.train_n + '/' + v.split_sample.test_n + ') MdAPE ' + v.split_sample.mdape + '%</span></h2>' +
          '<table><thead><tr><th>Candidate Term</th><th class="right">MdAPE</th><th class="right">log-RMSE</th><th class="right">Ratio</th><th>Gate</th><th>Reasoning</th></tr></thead><tbody>' +
          '<tr><td><strong>Baseline Huber Size</strong></td><td class="right mono">' + v.baseline.mdape + '%</td><td class="right mono">' + v.baseline.log_rmse + '</td><td class="right mono">' + v.baseline.median_ratio + 'x</td><td><span class="badge badge-wl">BASE</span></td><td class="neu">log10(MCAP/TVL) = ' + D.model.intercept_a.toFixed(2) + ' ' + D.model.slope_b.toFixed(2) + '·log10(TVL)</td></tr>' +
          v.ablation.map((a) => '<tr><td><strong>' + esc(a.label) + '</strong></td><td class="right mono">' + a.cv_mdape_after + '%</td><td class="right mono">' + a.cv_log_rmse_after + '</td><td class="right mono">' + a.cv_median_ratio_after + 'x</td><td>' + (a.kept ? '<span class="badge badge-wl">KEPT</span>' : '<span class="badge badge-excl">DROPPED</span>') + '</td><td class="neu" style="font-size:11px">' + esc(a.reason) + '</td></tr>').join('') +
          '</tbody></table></div>' +
        '<div class="panel"><h2><span>Model 2: P(token) 5-Fold Calibration (N=' + o.dataset_n + ')</span><span class="mono" style="color:var(--cyan)">AUC ' + o.cv_roc_auc.toFixed(3) + ' · Brier ' + o.cv_brier.toFixed(3) + '</span></h2>' +
          '<table><thead><tr><th>Pred Bin</th><th class="right">Mean Pred</th><th class="right">Actual Live Rate</th><th class="right">Count</th></tr></thead><tbody>' +
          o.calibration_buckets.map((b) => '<tr><td class="mono">' + b.bin_label + '</td><td class="right mono">' + (b.mean_pred * 100).toFixed(1) + '%</td><td class="right mono pos">' + (b.actual_rate * 100).toFixed(1) + '%</td><td class="right mono">' + b.n + '</td></tr>').join('') +
          '</tbody></table></div>' +
      '</div>';
  }

  function renderAuditTable(kind) {
    const raw = kind === 'live' ? D.live_peers : D.excluded;
    const filtered = filterItems(raw, false);
    const totalPages = Math.max(1, Math.ceil(filtered.length / PAGE_SIZE));
    if (state.page > totalPages) state.page = totalPages;
    const slice = filtered.slice((state.page - 1) * PAGE_SIZE, state.page * PAGE_SIZE);
    document.getElementById('main-content').innerHTML =
      '<div class="table-card"><table><thead><tr><th>Protocol</th><th>Category</th><th>Chains</th><th class="right">TVL</th>' +
      (kind === 'live' ? '<th>Token</th><th class="right">Live MCAP</th><th class="right">MCAP/TVL</th>' : '<th>Audit Rule</th>') +
      '</tr></thead><tbody>' +
      slice.map((item) => '<tr><td><div class="proto-name">' + esc(item.name) + '</div><div class="sub">' + esc(item.slug) + '</div></td><td>' + esc(item.category) + '</td><td><span class="badge badge-chain">' + esc(item.chains[0] || 'Multi') + '</span></td><td class="right mono">' + fmtUsd(item.tvl_usd) + '</td>' +
        (kind === 'live' ? '<td class="mono">' + esc(item.symbol || '—') + '</td><td class="right mono">' + fmtUsd(item.mcap_usd) + '</td><td class="right mono">' + (item.mcap_usd && item.tvl_usd ? (item.mcap_usd / item.tvl_usd).toFixed(2) + 'x' : '—') + '</td>' : '<td class="neu">' + esc(item.audit_reason) + '</td>') + '</tr>'
      ).join('') + '</tbody></table>' +
      '<div class="pager"><span>Showing ' + slice.length + ' of ' + filtered.length + '</span><div class="pager-btns"><button type="button" class="btn btn-ghost" id="pg-prev"' + (state.page <= 1 ? ' disabled' : '') + '>Prev</button><span class="mono">Page ' + state.page + ' / ' + totalPages + '</span><button type="button" class="btn btn-ghost" id="pg-next"' + (state.page >= totalPages ? ' disabled' : '') + '>Next</button></div></div></div>';
    document.getElementById('pg-prev').addEventListener('click', () => { if (state.page > 1) { state.page--; renderMain(); } });
    document.getElementById('pg-next').addEventListener('click', () => { if (state.page < totalPages) { state.page++; renderMain(); } });
  }

  function buildScatterSvg(row) {
    const W = 640, H = 224, padL = 46, padR = 16, padT = 16, padB = 28;
    const peers = D.model.scatter_peers || [];
    const minX = 6.5, maxX = 10.6, minY = -2.2, maxY = 1.6;
    const sx = (lx) => padL + ((lx - minX) / (maxX - minX)) * (W - padL - padR);
    const sy = (ly) => padT + (1 - (ly - minY) / (maxY - minY)) * (H - padT - padB);
    const a = D.model.intercept_a, b = D.model.slope_b;
    const p10 = D.model.validation.p10_log_residual, p90 = D.model.validation.p90_log_residual;

    const x1 = minX, x2 = maxX;
    const y1 = a + b * x1, y2 = a + b * x2;
    const bandPts = [
      sx(x1).toFixed(1) + ',' + sy(y1 + p90).toFixed(1),
      sx(x2).toFixed(1) + ',' + sy(y2 + p90).toFixed(1),
      sx(x2).toFixed(1) + ',' + sy(y2 + p10).toFixed(1),
      sx(x1).toFixed(1) + ',' + sy(y1 + p10).toFixed(1),
    ].join(' ');

    const bgDots = peers.filter((p) => p.category !== row.category).map((p) => {
      const cx = sx(Math.log10(p.tvl_usd)), cy = sy(Math.max(minY, Math.min(maxY, Math.log10(p.ratio))));
      return '<circle cx="' + cx.toFixed(1) + '" cy="' + cy.toFixed(1) + '" r="2.7" fill="#475569" opacity="0.55"/>';
    }).join('');

    const placed = [];
    const catDots = peers.filter((p) => p.category === row.category).map((p) => {
      const cx = sx(Math.log10(p.tvl_usd)), cy = sy(Math.max(minY, Math.min(maxY, Math.log10(p.ratio))));
      let lbl = '';
      if (p.symbol && placed.length < 5 && !placed.some((q) => Math.abs(q.x - cx) < 42 && Math.abs(q.y - cy) < 13)) {
        placed.push({ x: cx, y: cy });
        lbl = '<text x="' + (cx + 6).toFixed(1) + '" y="' + (cy + 3).toFixed(1) + '" fill="#7dd3fc" font-size="9" font-family="monospace">' + esc(p.symbol) + '</text>';
      }
      return '<circle cx="' + cx.toFixed(1) + '" cy="' + cy.toFixed(1) + '" r="4.2" fill="#38bdf8" stroke="#0b0e14" stroke-width="1"/>' + lbl;
    }).join('');

    const rx = sx(Math.max(minX, Math.min(maxX, Math.log10(row.tvl_usd))));
    const ry = sy(Math.max(minY, Math.min(maxY, Math.log10(row.implied_multiple))));
    const xLbl = { 7: '$10M', 8: '$100M', 9: '$1B', 10: '$10B' };
    const xTicks = [7, 8, 9, 10].map((v) => '<text x="' + sx(v).toFixed(1) + '" y="' + (H - 8) + '" fill="#64748b" font-size="9.5" text-anchor="middle" font-family="monospace">' + xLbl[v] + '</text>').join('');
    const yTicks = [-2, -1, 0, 1].map((v) => '<line x1="' + padL + '" y1="' + sy(v).toFixed(1) + '" x2="' + (W - padR) + '" y2="' + sy(v).toFixed(1) + '" stroke="#1e2636" stroke-dasharray="3 3"/><text x="' + (padL - 6) + '" y="' + (sy(v) + 3).toFixed(1) + '" fill="#64748b" font-size="9.5" text-anchor="end" font-family="monospace">' + Math.pow(10, v) + 'x</text>').join('');

    return '<svg class="scatter-svg" viewBox="0 0 ' + W + ' ' + H + '" role="img" aria-label="Log-log peer scatter plot">' +
      yTicks + xTicks +
      '<polygon points="' + bandPts + '" fill="#38bdf8" opacity="0.09"/>' +
      '<line x1="' + sx(x1).toFixed(1) + '" y1="' + sy(y1).toFixed(1) + '" x2="' + sx(x2).toFixed(1) + '" y2="' + sy(y2).toFixed(1) + '" stroke="#38bdf8" stroke-width="1.8" stroke-dasharray="5 3"/>' +
      bgDots + catDots +
      '<circle cx="' + rx.toFixed(1) + '" cy="' + ry.toFixed(1) + '" r="7" fill="#34d399" opacity="0.25"/>' +
      '<circle cx="' + rx.toFixed(1) + '" cy="' + ry.toFixed(1) + '" r="4.5" fill="#34d399" stroke="#ffffff" stroke-width="1.4"/>' +
      '<text x="' + Math.min(W - 130, rx + 9).toFixed(1) + '" y="' + Math.max(18, ry - 7).toFixed(1) + '" fill="#34d399" font-size="10.5" font-weight="700" font-family="monospace">' + esc(row.name.slice(0, 16)) + ' (' + fmtUsd(row.v_launch_usd) + ')</text>' +
    '</svg>';
  }

  function renderDetail() {
    const row = D.rows.find((r) => r.slug === state.slug) || D.rows[0];
    const idx = D.rows.indexOf(row);
    const econ = sliceEcon(row), ob = row.odds_breakdown, vb = row.breakdown;
    const prevRow = idx > 0 ? D.rows[idx - 1] : null;
    const nextRow = idx < D.rows.length - 1 ? D.rows[idx + 1] : null;
    const badge = row.bucket === 'watchlist' ? '<span class="badge badge-wl">Watchlist</span>' : '<span class="badge badge-gem">Early Gem</span>';

    document.getElementById('main-content').innerHTML =
      '<div class="detail-head">' +
        '<div class="detail-top">' +
          '<div>' +
            '<div style="display:flex;align-items:center;gap:8px;margin-bottom:4px">' +
              '<button type="button" class="btn btn-ghost" id="back-board">← Back to Radar</button>' +
              '<span class="mono" style="color:var(--muted)">Rank #' + row.rank + ' / ' + D.rows.length + ' [P10–P90: ' + row.rank_p10 + '–' + row.rank_p90 + ']</span>' +
              badge + '<span class="badge badge-chain">' + esc(row.category) + '</span>' +
            '</div>' +
            '<h1 style="font-size:19px">' + esc(row.name) + ' <span class="sub">(' + esc(row.slug) + ') · Chains: ' + esc(row.chains.join(', ')) + '</span></h1>' +
          '</div>' +
          '<div style="display:flex;align-items:center;gap:6px">' +
            '<div class="slice-group" id="detail-slice">' +
              '<button type="button" class="slice-btn ' + (state.sliceUsd === 1000 ? 'active' : '') + '" data-slice="1000">$1K</button>' +
              '<button type="button" class="slice-btn ' + (state.sliceUsd === 5000 ? 'active' : '') + '" data-slice="5000">$5K</button>' +
              '<button type="button" class="slice-btn ' + (state.sliceUsd === 10000 ? 'active' : '') + '" data-slice="10000">$10K</button>' +
            '</div>' +
            (prevRow ? '<button type="button" class="btn btn-ghost" id="go-prev">← #' + prevRow.rank + '</button>' : '') +
            (nextRow ? '<button type="button" class="btn btn-ghost" id="go-next">#' + nextRow.rank + ' →</button>' : '') +
          '</div>' +
        '</div>' +
        '<div class="detail-kpis">' +
          '<div class="kpi-box"><span>Expected Value E[V]</span><strong class="pos">' + fmtUsd(row.expected_value_usd) + ' <span class="sub">[' + fmtUsd(row.ev_p10) + '–' + fmtUsd(row.ev_p90) + ']</span></strong></div>' +
          '<div class="kpi-box"><span>Conditional V|launch</span><strong>' + fmtUsd(row.v_launch_usd) + ' <span class="sub">(' + row.implied_multiple.toFixed(2) + 'x)</span></strong></div>' +
          '<div class="kpi-box"><span>Launch Prob P(token)</span><strong style="color:var(--cyan)">' + (row.p_token * 100).toFixed(1) + '%</strong></div>' +
          '<div class="kpi-box"><span>Snapshot TVL &amp; 7d Flow</span><strong>' + fmtUsd(row.tvl_usd) + ' · ' + fmtPct(row.change_7d) + '</strong></div>' +
          '<div class="kpi-box"><span>$' + (state.sliceUsd / 1000) + 'K Farm Net/Hr</span><strong>' + fmtSignedUsd(econ.net_per_hour_usd) + '/hr · ' + verdictBadge(econ.verdict) + '</strong></div>' +
        '</div>' +
      '</div>' +
      '<div class="detail-grid">' +
        '<div class="panel"><h2><span>Log-Log Peer Scatter (128 Priced Peers + P10–P90 Band)</span><span class="sub">Green: Target · Cyan: ' + esc(row.category) + '</span></h2>' + buildScatterSvg(row) + '</div>' +
        '<div class="detail-right">' +
          '<div class="panel"><h2><span>Gated Valuation &amp; Logistic P(token) Drivers</span><span class="sub">5-Fold CV Verified</span></h2>' +
            '<div class="wf-grid">' +
              '<div>' +
                '<div class="wf-row"><span>Huber Size (' + vb.base_multiple.toFixed(2) + 'x)</span><strong class="mono">' + fmtUsd(vb.base_value_usd) + '</strong></div>' +
                '<div class="wf-row"><span>Cat Residual (Kept)</span><strong class="mono">' + vb.category_factor.toFixed(2) + 'x</strong></div>' +
                '<div class="wf-row"><span>Mom / Age / Chain</span><strong class="sub">Dropped by CV</strong></div>' +
                '<div class="wf-row"><span>Conditional V|launch</span><strong class="mono pos">' + fmtUsd(row.v_launch_usd) + '</strong></div>' +
              '</div>' +
              '<div>' +
                '<div class="wf-row"><span>TVL Scale Logit</span><strong class="mono">' + (ob.tvl_contrib >= 0 ? '+' : '') + ob.tvl_contrib.toFixed(2) + '</strong></div>' +
                '<div class="wf-row"><span>Age / Chain Logit</span><strong class="mono">' + (ob.age_contrib + ob.chain_contrib >= 0 ? '+' : '') + (ob.age_contrib + ob.chain_contrib).toFixed(2) + '</strong></div>' +
                '<div class="wf-row"><span>7d Flow / Cat Rate</span><strong class="mono">' + (ob.flow_contrib + ob.category_contrib >= 0 ? '+' : '') + (ob.flow_contrib + ob.category_contrib).toFixed(2) + '</strong></div>' +
                '<div class="wf-row"><span>Logistic P(token)</span><strong class="mono" style="color:var(--cyan)">' + (row.p_token * 100).toFixed(1) + '%</strong></div>' +
              '</div>' +
            '</div>' +
          '</div>' +
          '<div class="panel"><h2><span>Nearest Live Peer Benchmarks</span><span class="sub">MCAP / TVL Comps</span></h2>' +
            '<table><thead><tr><th>Peer</th><th>Token</th><th class="right">TVL</th><th class="right">MCAP</th><th class="right">Mult</th></tr></thead><tbody>' +
            row.top_peers.map((p) => '<tr><td><strong>' + esc(p.name) + '</strong></td><td class="mono">' + esc(p.symbol || '—') + '</td><td class="right mono">' + fmtUsd(p.tvl_usd) + '</td><td class="right mono">' + fmtUsd(p.mcap_usd) + '</td><td class="right mono pos">' + p.mcap_tvl_ratio.toFixed(2) + 'x</td></tr>').join('') +
            '</tbody></table>' +
          '</div>' +
        '</div>' +
      '</div>' +
      '<div class="panel"><h2><span>Pro-Rata Farm Economics &amp; Playbook ($' + state.sliceUsd.toLocaleString('en-US') + ' Slice on ' + esc(econ.primary_chain) + ')</span>' + verdictBadge(econ.verdict) + '</h2>' +
        '<div class="econ-bar mono">' +
          '<span>Pool Share: <strong>' + econ.pool_share_pct.toFixed(4) + '%</strong></span>' +
          '<span>Gross EV: <strong>$' + econ.gross_reward_usd.toFixed(2) + '</strong></span>' +
          '<span>Gas: <strong>$' + econ.gas_cost_usd.toFixed(2) + '</strong></span>' +
          '<span>90d Opp (5%): <strong>$' + econ.opp_cost_usd.toFixed(2) + '</strong></span>' +
          '<span>Net Profit: <strong class="' + (econ.net_profit_usd >= 0 ? 'pos' : 'neg') + '">' + fmtSignedUsd(econ.net_profit_usd) + '</strong></span>' +
          '<span>Net/Hr (' + econ.est_hours + 'h): <strong>' + fmtSignedUsd(econ.net_per_hour_usd) + '/hr</strong></span>' +
          '<span>Break-Even FDV: <strong>' + fmtUsd(econ.break_even_fdv_usd) + '</strong></span>' +
        '</div>' +
        '<div class="playbook-list">' +
          row.farm_steps.map((s, i) => '<div class="step-card"><div class="step-meta"><span>STEP 0' + (i + 1) + '</span><span>' + esc(econ.primary_chain) + '</span></div><div class="step-text">' + esc(s) + '</div></div>').join('') +
        '</div>' +
      '</div>';

    document.getElementById('back-board').addEventListener('click', () => { state.view = 'board'; render(); });
    if (prevRow) document.getElementById('go-prev').addEventListener('click', () => { state.slug = prevRow.slug; renderDetail(); });
    if (nextRow) document.getElementById('go-next').addEventListener('click', () => { state.slug = nextRow.slug; renderDetail(); });
    document.querySelectorAll('#detail-slice .slice-btn').forEach((b) => b.addEventListener('click', () => {
      state.sliceUsd = Number(b.getAttribute('data-slice')); renderDetail();
    }));
  }

  function renderMain() {
    if (state.view === 'detail') { renderDetail(); return; }
    if (state.tab === 'evidence') { renderEvidenceCourt(); return; }
    if (state.tab === 'live' || state.tab === 'excluded') { renderAuditTable(state.tab); return; }
    const isFiltered = state.view === 'filtered' || state.cat !== 'ALL' || state.chain !== 'ALL' || state.verdict !== 'ALL' || state.search !== '';
    renderRankedBoard(isFiltered);
  }

  function render() {
    const controls = document.getElementById('controls-bar');
    controls.classList.toggle('hidden', state.view === 'detail');
    renderAuditStrip();
    renderEvidenceStrip();
    if (state.view !== 'detail') renderTabsAndSlice();
    renderMain();
    document.getElementById('footer-status').textContent =
      'Zero-dep deterministic offline build · ' + D.audit.ranked_count + ' ranked / ' + D.audit.total_indexed + ' audited';
  }

  document.getElementById('filter-search').addEventListener('input', (e) => { state.search = e.target.value; state.page = 1; renderMain(); });
  document.getElementById('filter-cat').addEventListener('change', (e) => { state.cat = e.target.value; state.page = 1; renderMain(); });
  document.getElementById('filter-chain').addEventListener('change', (e) => { state.chain = e.target.value; state.page = 1; renderMain(); });
  document.getElementById('filter-verdict').addEventListener('change', (e) => { state.verdict = e.target.value; state.page = 1; renderMain(); });
  document.querySelectorAll('#slice-group .slice-btn').forEach((b) => b.addEventListener('click', () => {
    state.sliceUsd = Number(b.getAttribute('data-slice')); renderTabsAndSlice(); renderMain();
  }));
  document.getElementById('reset-filters').addEventListener('click', () => {
    state.view = 'board'; state.tab = 'ranked'; state.search = ''; state.cat = 'ALL'; state.chain = 'ALL'; state.verdict = 'ALL'; state.sliceUsd = 1000; state.page = 1;
    populateSelects(); render();
  });

  renderHeader();
  populateSelects();
  render();
})();
