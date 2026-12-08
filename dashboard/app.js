(function () {
  'use strict';

  const D = window.__RADAR_DATA__;
  if (!D) {
    document.getElementById('main-content').textContent = 'Missing ../data.js payload.';
    return;
  }

  const PAGE_SIZE = 10;
  const params = new URLSearchParams(window.location.search);

  const state = {
    view: params.get('view') || 'board',
    tab: params.get('tab') || 'ranked',
    slug: params.get('slug') || D.rows[0].slug,
    search: params.get('q') || '',
    cat: params.get('cat') || 'ALL',
    chain: params.get('chain') || 'ALL',
    minTvl: Number(params.get('minTvl') || '0'),
    sortKey: params.get('sort') || 'rank',
    sortDir: params.get('dir') || 'asc',
    page: Math.max(1, Number(params.get('page') || '1')),
    sandboxOpen: params.get('sandbox') === '1',
    weights: { cat: 1, mom: 1, age: 1, chain: 1 },
  };

  if (state.view === 'filtered') {
    state.tab = params.get('tab') || 'ranked';
    if (!params.get('cat') && !params.get('chain') && !params.get('minTvl')) {
      state.cat = 'Dexs';
    }
  }

  function esc(v) {
    return String(v == null ? '' : v)
      .replace(/&/g, '&amp;')
      .replace(/</g, '&lt;')
      .replace(/>/g, '&gt;')
      .replace(/"/g, '&quot;');
  }

  function fmtUsd(n) {
    if (n == null || !Number.isFinite(n)) return '—';
    if (n >= 1e9) return '$' + (n / 1e9).toFixed(2) + 'B';
    if (n >= 1e6) return '$' + (n / 1e6).toFixed(2) + 'M';
    if (n >= 1e3) return '$' + (n / 1e3).toFixed(0) + 'K';
    return '$' + Math.round(n).toLocaleString('en-US');
  }

  function fmtPct(v) {
    if (v == null || !Number.isFinite(v)) return '<span class="neu">—</span>';
    const cls = v > 0.05 ? 'pos' : v < -0.05 ? 'neg' : 'neu';
    const sign = v > 0 ? '+' : '';
    return '<span class="' + cls + ' mono">' + sign + v.toFixed(1) + '%</span>';
  }

  function fmtAge(days) {
    if (days == null) return '—';
    if (days >= 365) return (days / 365).toFixed(1) + 'y';
    return days + 'd';
  }

  function sandboxValue(row) {
    const b = row.breakdown;
    const w = state.weights;
    if (w.cat === 1 && w.mom === 1 && w.age === 1 && w.chain === 1) {
      return row.implied_value_usd;
    }
    const cf = Math.pow(b.category_factor, w.cat);
    const mf = Math.pow(b.momentum_factor, w.mom);
    const af = Math.pow(b.age_factor, w.age);
    const chf = Math.pow(b.chain_factor, w.chain);
    return Math.max(100000, Math.round(b.base_value_usd * cf * mf * af * chf));
  }

  function getSandboxMap() {
    const scored = D.rows.map((r) => ({ slug: r.slug, val: sandboxValue(r), tvl: r.tvl_usd }));
    scored.sort((a, b) => b.val - a.val || b.tvl - a.tvl || (a.slug < b.slug ? -1 : 1));
    const map = new Map();
    scored.forEach((s, i) => map.set(s.slug, { rank: i + 1, val: s.val }));
    return map;
  }

  function renderTopMeta() {
    const a = D.audit;
    document.getElementById('meta-line').textContent =
      'Snapshot ' + D.as_of + ' · Floor ' + fmtUsd(D.floor_usd) + ' · ' + a.total_indexed + ' Indexed Protocols (100% Accounted)';
    document.getElementById('model-pill').innerHTML =
      '<span>Huber IRLS Curve:</span> <strong>log10(MCAP/TVL) = ' +
      D.model.intercept_a.toFixed(2) + ' ' + D.model.slope_b.toFixed(2) + '·log10(TVL)</strong>' +
      '<span>(' + D.model.peer_count + ' live peers · R² ' + D.model.r_squared.toFixed(2) + ')</span>';
  }

  function renderAuditStrip() {
    const a = D.audit;
    const cards = [
      { id: 'ranked', label: 'Total Ranked Radar', val: a.ranked_count, sub: a.watchlist_count + ' Watchlist + ' + a.early_pre_token_count + ' Early', cls: '' },
      { id: 'watchlist', label: 'Watchlist Floor', val: a.watchlist_count, sub: '100% covered (>= $50M TVL)', cls: 'pos' },
      { id: 'early', label: 'Early Pre-Token', val: a.early_pre_token_count, sub: 'Below-floor & clean modules', cls: '' },
      { id: 'live', label: 'Live Token Peers', val: a.live_token_peers_count, sub: a.priced_peers_count + ' priced used for curve', cls: '' },
      { id: 'excluded', label: 'Audited Exclusions', val: a.excluded_count, sub: 'Bridges, LSTs, CEX, V2+', cls: '' },
    ];
    const el = document.getElementById('audit-strip');
    el.innerHTML = cards.map((c) =>
      '<button type="button" class="audit-card ' + (state.view !== 'detail' && state.tab === c.id ? 'active' : '') + '" data-tab="' + c.id + '">' +
        '<div class="audit-label"><span>' + esc(c.label) + '</span><span>' + (c.id === 'ranked' ? a.total_indexed + ' total' : '') + '</span></div>' +
        '<div class="audit-val ' + c.cls + '">' + c.val + '</div>' +
        '<div class="audit-sub">' + esc(c.sub) + '</div>' +
      '</button>'
    ).join('');
    el.querySelectorAll('.audit-card').forEach((btn) => {
      btn.addEventListener('click', () => {
        state.view = 'board';
        state.tab = btn.getAttribute('data-tab');
        state.page = 1;
        render();
      });
    });
  }

  function populateSelects() {
    const cats = new Set();
    const chains = new Set();
    for (const r of D.rows) {
      cats.add(r.category);
      for (const ch of r.chains) chains.add(ch);
    }
    for (const p of D.live_peers) {
      cats.add(p.category);
      for (const ch of p.chains) chains.add(ch);
    }
    const catSel = document.getElementById('filter-cat');
    catSel.innerHTML = '<option value="ALL">All Categories</option>' +
      [...cats].sort().map((c) => '<option value="' + esc(c) + '">' + esc(c) + '</option>').join('');
    catSel.value = state.cat;

    const chSel = document.getElementById('filter-chain');
    chSel.innerHTML = '<option value="ALL">All Chains</option>' +
      [...chains].sort().map((c) => '<option value="' + esc(c) + '">' + esc(c) + '</option>').join('');
    chSel.value = state.chain;

    document.getElementById('filter-search').value = state.search;
    document.getElementById('filter-tvl').value = String(state.minTvl);
  }

  function renderTabs() {
    const tabs = [
      { id: 'ranked', label: 'All Ranked (' + D.audit.ranked_count + ')' },
      { id: 'watchlist', label: 'Watchlist Floor (' + D.audit.watchlist_count + ')' },
      { id: 'early', label: 'Early Gems (' + D.audit.early_pre_token_count + ')' },
      { id: 'live', label: 'Live Peer Comps (' + D.audit.live_token_peers_count + ')' },
      { id: 'excluded', label: 'Audited Exclusions (' + D.audit.excluded_count + ')' },
    ];
    const el = document.getElementById('view-tabs');
    el.innerHTML = tabs.map((t) =>
      '<button type="button" class="tab-btn ' + (state.tab === t.id ? 'active' : '') + '" data-tab="' + t.id + '">' + esc(t.label) + '</button>'
    ).join('');
    el.querySelectorAll('.tab-btn').forEach((b) => {
      b.addEventListener('click', () => {
        state.tab = b.getAttribute('data-tab');
        state.page = 1;
        render();
      });
    });
  }

  function renderSandbox() {
    const panel = document.getElementById('sandbox-panel');
    const toggleBtn = document.getElementById('toggle-sandbox');
    toggleBtn.classList.toggle('btn-active', state.sandboxOpen);
    panel.classList.toggle('hidden', !state.sandboxOpen);
    if (!state.sandboxOpen) return;

    const defs = [
      { key: 'cat', label: 'Category Residual' },
      { key: 'mom', label: '7d TVL Momentum' },
      { key: 'age', label: 'Age Without Token' },
      { key: 'chain', label: 'Multi-Chain Footprint' },
    ];
    panel.innerHTML = defs.map((d) =>
      '<div class="slider-box">' +
        '<label><span>' + d.label + '</span><strong class="mono">' + state.weights[d.key].toFixed(2) + 'x</strong></label>' +
        '<input type="range" min="0" max="2" step="0.25" value="' + state.weights[d.key] + '" data-w="' + d.key + '">' +
      '</div>'
    ).join('') + '<button type="button" class="btn btn-ghost" id="reset-sandbox">Reset Weights</button>';

    panel.querySelectorAll('input[type="range"]').forEach((inp) => {
      inp.addEventListener('input', () => {
        state.weights[inp.getAttribute('data-w')] = Number(inp.value);
        renderMain();
        renderSandbox();
      });
    });
    document.getElementById('reset-sandbox').addEventListener('click', () => {
      state.weights = { cat: 1, mom: 1, age: 1, chain: 1 };
      renderMain();
      renderSandbox();
    });
  }

  function filterItems(list) {
    const q = state.search.trim().toLowerCase();
    return list.filter((item) => {
      if (state.cat !== 'ALL' && item.category !== state.cat) return false;
      if (state.chain !== 'ALL' && !item.chains.includes(state.chain)) return false;
      if (item.tvl_usd < state.minTvl) return false;
      if (q) {
        const hay = (item.name + ' ' + item.slug + ' ' + item.category + ' ' + item.chains.join(' ')).toLowerCase();
        if (!hay.includes(q)) return false;
      }
      return true;
    });
  }

  function renderSliceBanner(filteredRows, isFilteredView) {
    if (!isFilteredView && state.cat === 'ALL' && state.chain === 'ALL' && state.minTvl === 0 && !state.search) {
      return '';
    }
    const totTvl = filteredRows.reduce((s, r) => s + r.tvl_usd, 0);
    const totImp = filteredRows.reduce((s, r) => s + r.implied_value_usd, 0);
    const wlCount = filteredRows.filter((r) => r.bucket === 'watchlist').length;
    const earlyCount = filteredRows.length - wlCount;
    const matchingLive = filterItems(D.live_peers).length;
    const matchingExcl = filterItems(D.excluded).length;
    const catStat = state.cat !== 'ALL' ? D.model.category_stats[state.cat] : null;

    return '<div class="slice-banner">' +
      '<div class="slice-metrics">' +
        '<div class="slice-metric"><span>Active Slice</span><strong>' +
          (state.cat !== 'ALL' ? esc(state.cat) : 'All Categories') + ' · ' +
          (state.chain !== 'ALL' ? esc(state.chain) : 'All Chains') + '</strong></div>' +
        '<div class="slice-metric"><span>Ranked Matches</span><strong class="pos">' + filteredRows.length + ' (' + wlCount + ' WL / ' + earlyCount + ' Early)</strong></div>' +
        '<div class="slice-metric"><span>Slice TVL</span><strong>' + fmtUsd(totTvl) + '</strong></div>' +
        '<div class="slice-metric"><span>Aggregate Implied MCAP</span><strong class="pos">' + fmtUsd(totImp) + '</strong></div>' +
        '<div class="slice-metric"><span>Slice Live Peers / Excluded</span><strong>' + matchingLive + ' live · ' + matchingExcl + ' excl.</strong></div>' +
        (catStat ? '<div class="slice-metric"><span>Empirical Cat Factor</span><strong class="mono">' + catStat.factor.toFixed(2) + 'x (n=' + catStat.n + ')</strong></div>' : '') +
      '</div>' +
    '</div>';
  }

  function renderRankedBoard(isFilteredView) {
    const sbMap = getSandboxMap();
    const baseList =
      state.tab === 'watchlist' ? D.rows.filter((r) => r.bucket === 'watchlist') :
      state.tab === 'early' ? D.rows.filter((r) => r.bucket === 'early_pre_token') :
      D.rows;
    const filtered = filterItems(baseList);

    const dir = state.sortDir === 'desc' ? -1 : 1;
    const sorted = [...filtered].sort((a, b) => {
      const k = state.sortKey;
      let va, vb;
      if (k === 'rank') { va = sbMap.get(a.slug).rank; vb = sbMap.get(b.slug).rank; }
      else if (k === 'name') { return a.name.localeCompare(b.name) * dir; }
      else if (k === 'tvl') { va = a.tvl_usd; vb = b.tvl_usd; }
      else if (k === 'flow') { va = a.change_7d ?? -9999; vb = b.change_7d ?? -9999; }
      else if (k === 'age') { va = a.age_days ?? -1; vb = b.age_days ?? -1; }
      else if (k === 'odds') { va = a.launch_odds_score; vb = b.launch_odds_score; }
      else { va = sbMap.get(a.slug).val; vb = sbMap.get(b.slug).val; }
      return (va - vb) * dir || a.rank - b.rank;
    });

    const pageSize = isFilteredView ? 5 : PAGE_SIZE;
    const totalPages = Math.max(1, Math.ceil(sorted.length / pageSize));
    if (state.page > totalPages) state.page = totalPages;
    const slice = sorted.slice((state.page - 1) * pageSize, state.page * pageSize);

    const arrow = (k) => state.sortKey === k ? (state.sortDir === 'asc' ? ' ▲' : ' ▼') : '';
    const html = renderSliceBanner(filtered, isFilteredView) +
      '<div class="table-card"><table><thead><tr>' +
        '<th class="sortable" data-sort="rank">Rank' + arrow('rank') + '</th>' +
        '<th class="sortable" data-sort="name">Protocol' + arrow('name') + '</th>' +
        '<th>Category</th>' +
        '<th>Chains</th>' +
        '<th class="sortable right" data-sort="tvl">TVL' + arrow('tvl') + '</th>' +
        '<th class="sortable right" data-sort="flow">7d Flow' + arrow('flow') + '</th>' +
        '<th class="sortable right" data-sort="age">No-Token Age' + arrow('age') + '</th>' +
        '<th class="sortable right" data-sort="implied">Implied Launch Value' + arrow('implied') + '</th>' +
        '<th class="sortable right" data-sort="odds">Readiness' + arrow('odds') + '</th>' +
        '<th>Primary Farm Action</th>' +
      '</tr></thead><tbody>' +
      (slice.length === 0
        ? '<tr><td colspan="10" style="text-align:center;padding:28px;color:var(--muted)">No protocols match the active filters.</td></tr>'
        : slice.map((r) => {
            const sb = sbMap.get(r.slug);
            const mult = sb.val / Math.max(r.tvl_usd, 1);
            const badge = r.bucket === 'watchlist'
              ? '<span class="badge badge-wl">Watchlist</span>'
              : '<span class="badge badge-gem">Early Gem</span>';
            const chainsHtml = '<span class="badge badge-chain">' + esc(r.chains[0] || 'Multi') + '</span>' +
              (r.chains.length > 1 ? ' <span class="proto-sub">+' + (r.chains.length - 1) + '</span>' : '');
            const rankSub = sb.rank !== r.rank ? '<div class="proto-sub">frozen #' + r.rank + '</div>' : '';
            return '<tr class="data-row" data-slug="' + esc(r.slug) + '">' +
              '<td class="rank-cell">#' + sb.rank + rankSub + '</td>' +
              '<td><div class="proto-name">' + esc(r.name) + ' ' + badge + '</div><div class="proto-sub">' + esc(r.slug) + '</div></td>' +
              '<td>' + esc(r.category) + '</td>' +
              '<td class="chains-cell">' + chainsHtml + '</td>' +
              '<td class="right mono">' + fmtUsd(r.tvl_usd) + '</td>' +
              '<td class="right">' + fmtPct(r.change_7d) + '</td>' +
              '<td class="right mono">' + fmtAge(r.age_days) + '</td>' +
              '<td class="right"><div class="implied-main">' + fmtUsd(sb.val) + '</div><div class="implied-sub">' + mult.toFixed(2) + 'x TVL</div></td>' +
              '<td class="right"><div class="odds-wrap"><div class="odds-bar"><div class="odds-fill" style="width:' + r.launch_odds_score + '%"></div></div><span class="mono">' + r.launch_odds_score + '</span></div></td>' +
              '<td><div class="step-preview">' + esc(r.farm_steps[0]) + '</div></td>' +
            '</tr>';
          }).join('')) +
      '</tbody></table>' +
      '<div class="pager">' +
        '<span>Showing ' + (sorted.length ? (state.page - 1) * pageSize + 1 : 0) + '–' + Math.min(state.page * pageSize, sorted.length) + ' of ' + sorted.length + ' ranked protocols</span>' +
        '<div class="pager-btns">' +
          '<button type="button" class="btn btn-ghost" id="pg-prev"' + (state.page <= 1 ? ' disabled' : '') + '>Prev</button>' +
          '<span class="mono">Page ' + state.page + ' / ' + totalPages + '</span>' +
          '<button type="button" class="btn btn-ghost" id="pg-next"' + (state.page >= totalPages ? ' disabled' : '') + '>Next</button>' +
        '</div>' +
      '</div></div>';

    const accountingFooter = isFilteredView ? renderFilteredAccountingPanels() : '';
    const main = document.getElementById('main-content');
    main.innerHTML = html + accountingFooter;

    main.querySelectorAll('th.sortable').forEach((th) => {
      th.addEventListener('click', () => {
        const k = th.getAttribute('data-sort');
        if (state.sortKey === k) state.sortDir = state.sortDir === 'asc' ? 'desc' : 'asc';
        else { state.sortKey = k; state.sortDir = k === 'rank' || k === 'name' ? 'asc' : 'desc'; }
        renderMain();
      });
    });
    main.querySelectorAll('tr.data-row').forEach((tr) => {
      tr.addEventListener('click', () => {
        state.slug = tr.getAttribute('data-slug');
        state.view = 'detail';
        render();
      });
    });
    const prev = document.getElementById('pg-prev');
    const next = document.getElementById('pg-next');
    if (prev) prev.addEventListener('click', () => { if (state.page > 1) { state.page--; renderMain(); } });
    if (next) next.addEventListener('click', () => { if (state.page < totalPages) { state.page++; renderMain(); } });
  }

  function renderFilteredAccountingPanels() {
    const live = filterItems(D.live_peers).slice(0, 4);
    const excl = filterItems(D.excluded).slice(0, 4);
    return '<div class="acct-grid">' +
      '<div class="panel"><h2><span>Live Token Peer Benchmarks in Slice</span><span class="badge badge-live">' + filterItems(D.live_peers).length + ' Live Peers</span></h2>' +
        '<table><thead><tr><th>Protocol</th><th>Token</th><th class="right">TVL</th><th class="right">Market Cap</th><th class="right">MCAP/TVL</th></tr></thead><tbody>' +
        (live.length ? live.map((p) => {
          const mult = p.mcap_usd && p.tvl_usd ? (p.mcap_usd / p.tvl_usd).toFixed(2) + 'x' : '—';
          return '<tr><td><strong>' + esc(p.name) + '</strong></td><td class="mono">' + esc(p.symbol || '—') + '</td><td class="right mono">' + fmtUsd(p.tvl_usd) + '</td><td class="right mono">' + fmtUsd(p.mcap_usd) + '</td><td class="right mono">' + mult + '</td></tr>';
        }).join('') : '<tr><td colspan="5" class="neu">No live peers in current filter slice.</td></tr>') +
        '</tbody></table></div>' +
      '<div class="panel"><h2><span>Audited Excluded Wrappers / Bridges / V2+</span><span class="badge badge-excl">' + filterItems(D.excluded).length + ' Excluded</span></h2>' +
        '<table><thead><tr><th>Protocol</th><th>Category</th><th class="right">TVL</th><th>Audit Exclusion Reason</th></tr></thead><tbody>' +
        (excl.length ? excl.map((e) =>
          '<tr><td><strong>' + esc(e.name) + '</strong></td><td>' + esc(e.category) + '</td><td class="right mono">' + fmtUsd(e.tvl_usd) + '</td><td class="neu" style="font-size:11.5px">' + esc(e.audit_reason) + '</td></tr>'
        ).join('') : '<tr><td colspan="4" class="neu">No excluded wrappers or bridges in current filter slice.</td></tr>') +
        '</tbody></table></div>' +
    '</div>';
  }

  function renderAuditTable(kind) {
    const raw = kind === 'live' ? D.live_peers : D.excluded;
    const filtered = filterItems(raw);
    const totalPages = Math.max(1, Math.ceil(filtered.length / PAGE_SIZE));
    if (state.page > totalPages) state.page = totalPages;
    const slice = filtered.slice((state.page - 1) * PAGE_SIZE, state.page * PAGE_SIZE);

    const main = document.getElementById('main-content');
    main.innerHTML = '<div class="table-card"><table><thead><tr>' +
      '<th>Protocol</th><th>Category</th><th>Chains</th><th class="right">TVL</th>' +
      (kind === 'live' ? '<th>Symbol</th><th class="right">Live Market Cap</th><th class="right">MCAP/TVL</th>' : '<th>Audit Rule</th>') +
      '</tr></thead><tbody>' +
      slice.map((item) => {
        const mult = kind === 'live' && item.mcap_usd && item.tvl_usd ? (item.mcap_usd / item.tvl_usd).toFixed(2) + 'x' : '—';
        return '<tr>' +
          '<td><div class="proto-name">' + esc(item.name) + '</div><div class="proto-sub">' + esc(item.slug) + '</div></td>' +
          '<td>' + esc(item.category) + '</td>' +
          '<td><span class="badge badge-chain">' + esc(item.chains[0] || 'Multi') + '</span></td>' +
          '<td class="right mono">' + fmtUsd(item.tvl_usd) + '</td>' +
          (kind === 'live'
            ? '<td class="mono">' + esc(item.symbol || '—') + '</td><td class="right mono">' + fmtUsd(item.mcap_usd) + '</td><td class="right mono">' + mult + '</td>'
            : '<td class="neu">' + esc(item.audit_reason) + '</td>') +
        '</tr>';
      }).join('') +
      '</tbody></table>' +
      '<div class="pager"><span>Showing ' + slice.length + ' of ' + filtered.length + ' protocols</span>' +
      '<div class="pager-btns">' +
        '<button type="button" class="btn btn-ghost" id="pg-prev"' + (state.page <= 1 ? ' disabled' : '') + '>Prev</button>' +
        '<span class="mono">Page ' + state.page + ' / ' + totalPages + '</span>' +
        '<button type="button" class="btn btn-ghost" id="pg-next"' + (state.page >= totalPages ? ' disabled' : '') + '>Next</button>' +
      '</div></div></div>';

    document.getElementById('pg-prev').addEventListener('click', () => { if (state.page > 1) { state.page--; renderMain(); } });
    document.getElementById('pg-next').addEventListener('click', () => { if (state.page < totalPages) { state.page++; renderMain(); } });
  }

  function renderDetail() {
    const row = D.rows.find((r) => r.slug === state.slug) || D.rows[0];
    const idx = D.rows.indexOf(row);
    const b = row.breakdown;
    const prevRow = idx > 0 ? D.rows[idx - 1] : null;
    const nextRow = idx < D.rows.length - 1 ? D.rows[idx + 1] : null;

    const wfSteps = [
      { label: 'Base Size Curve (' + b.base_multiple.toFixed(2) + 'x)', factor: 1, val: b.base_value_usd, pct: Math.min(100, (b.base_value_usd / Math.max(row.implied_value_usd, b.base_value_usd)) * 100), cls: '' },
      { label: 'Category Residual', factor: b.category_factor, val: Math.round(b.base_value_usd * b.category_factor), pct: Math.min(100, b.category_factor * 52), cls: '' },
      { label: '7d TVL Momentum', factor: b.momentum_factor, val: Math.round(b.base_value_usd * b.category_factor * b.momentum_factor), pct: Math.min(100, b.momentum_factor * 52), cls: '' },
      { label: 'No-Token Maturity', factor: b.age_factor, val: Math.round(b.base_value_usd * b.category_factor * b.momentum_factor * b.age_factor), pct: Math.min(100, b.age_factor * 52), cls: '' },
      { label: 'Multi-Chain Footprint', factor: b.chain_factor, val: row.implied_value_usd, pct: 100, cls: 'final' },
    ];

    const badge = row.bucket === 'watchlist'
      ? '<span class="badge badge-wl">Watchlist Floor</span>'
      : '<span class="badge badge-gem">Early Pre-Token</span>';

    const main = document.getElementById('main-content');
    main.innerHTML =
      '<div class="detail-head">' +
        '<div class="detail-top">' +
          '<div>' +
            '<div style="display:flex;align-items:center;gap:10px;margin-bottom:6px">' +
              '<button type="button" class="btn btn-ghost" id="back-board">← Back to Radar</button>' +
              '<span class="mono" style="color:var(--muted)">Rank #' + row.rank + ' / ' + D.rows.length + '</span>' +
              badge +
              '<span class="badge badge-chain">' + esc(row.category) + '</span>' +
            '</div>' +
            '<h1 style="font-size:22px">' + esc(row.name) + ' <span class="proto-sub" style="font-size:13px">(' + esc(row.slug) + ')</span></h1>' +
            '<p class="subtitle">' + esc(row.audit_reason) + ' · Chains: ' + esc(row.chains.join(', ')) + '</p>' +
          '</div>' +
          '<div style="display:flex;gap:8px">' +
            (prevRow ? '<button type="button" class="btn btn-ghost" id="go-prev">← #' + prevRow.rank + ' ' + esc(prevRow.name) + '</button>' : '') +
            (nextRow ? '<button type="button" class="btn btn-ghost" id="go-next">#' + nextRow.rank + ' ' + esc(nextRow.name) + ' →</button>' : '') +
          '</div>' +
        '</div>' +
        '<div class="detail-kpis">' +
          '<div class="kpi-box"><span>Implied Launch Value</span><strong class="pos">' + fmtUsd(row.implied_value_usd) + '</strong></div>' +
          '<div class="kpi-box"><span>Implied MCAP / TVL</span><strong>' + row.implied_multiple.toFixed(2) + 'x</strong></div>' +
          '<div class="kpi-box"><span>Snapshot TVL</span><strong>' + fmtUsd(row.tvl_usd) + '</strong></div>' +
          '<div class="kpi-box"><span>7d TVL Flow</span><strong>' + fmtPct(row.change_7d) + '</strong></div>' +
          '<div class="kpi-box"><span>TGE Readiness / Age</span><strong>' + row.launch_odds_score + '/100 · ' + fmtAge(row.age_days) + '</strong></div>' +
        '</div>' +
      '</div>' +
      '<div class="detail-grid">' +
        '<div class="panel"><h2><span>Valuation Waterfall</span><span class="mono" style="font-size:11.5px;color:var(--muted)">TVL → Implied MCAP</span></h2>' +
          wfSteps.map((s) =>
            '<div class="wf-row">' +
              '<div><div>' + esc(s.label) + '</div><div class="proto-sub">' + (s.factor === 1 && s.cls === '' ? 'Size Curve' : s.factor.toFixed(2) + 'x mult') + '</div></div>' +
              '<div class="wf-track"><div class="wf-fill ' + s.cls + '" style="width:' + s.pct.toFixed(1) + '%"></div></div>' +
              '<div class="right mono"><strong>' + fmtUsd(s.val) + '</strong></div>' +
            '</div>'
          ).join('') +
        '</div>' +
        '<div class="panel"><h2><span>Live Token Peer Benchmarks</span><span class="mono" style="font-size:11.5px;color:var(--muted)">Nearest in TVL / Category</span></h2>' +
          '<table><thead><tr><th>Peer</th><th>Token</th><th class="right">TVL</th><th class="right">MCAP</th><th class="right">MCAP/TVL</th></tr></thead><tbody>' +
          row.top_peers.map((p) =>
            '<tr><td><strong>' + esc(p.name) + '</strong><div class="proto-sub">' + esc(p.category) + '</div></td>' +
            '<td class="mono">' + esc(p.symbol || '—') + '</td>' +
            '<td class="right mono">' + fmtUsd(p.tvl_usd) + '</td>' +
            '<td class="right mono">' + fmtUsd(p.mcap_usd) + '</td>' +
            '<td class="right mono pos">' + p.mcap_tvl_ratio.toFixed(2) + 'x</td></tr>'
          ).join('') +
          '</tbody></table>' +
        '</div>' +
      '</div>' +
      '<div class="panel"><h2><span>Step-by-Step Farming Playbook</span><span class="mono" style="font-size:11.5px;color:var(--emerald)">' + row.farm_steps.length + ' Concrete Actions · Cost &amp; Cadence Included</span></h2>' +
        '<div class="playbook-list">' +
          row.farm_steps.map((step, i) => {
            const costMatch = step.match(/\$[0-9,.]+(?:\s*[–-]\s*\$?[0-9,.]+)?/);
            const timeMatch = step.match(/\b\d+(?:–|-)?\d*\s*(?:days?|weeks?|hours?|h|epochs?|checkpoints?|snapshots?)\b/i);
            return '<div class="step-card">' +
              '<div class="step-meta"><span>STEP 0' + (i + 1) + '</span><span>' +
                esc(costMatch ? costMatch[0] : 'Low fee') + ' · ' + esc(timeMatch ? timeMatch[0] : 'Ongoing') +
              '</span></div>' +
              '<div class="step-text">' + esc(step) + '</div>' +
            '</div>';
          }).join('') +
        '</div>' +
      '</div>';

    document.getElementById('back-board').addEventListener('click', () => { state.view = 'board'; render(); });
    if (prevRow) document.getElementById('go-prev').addEventListener('click', () => { state.slug = prevRow.slug; renderDetail(); });
    if (nextRow) document.getElementById('go-next').addEventListener('click', () => { state.slug = nextRow.slug; renderDetail(); });
  }

  function renderMain() {
    if (state.view === 'detail') {
      renderDetail();
      return;
    }
    const isFiltered = state.view === 'filtered' || state.cat !== 'ALL' || state.chain !== 'ALL' || state.minTvl > 0 || state.search !== '';
    if (state.tab === 'live' || state.tab === 'excluded') {
      renderAuditTable(state.tab);
    } else {
      renderRankedBoard(isFiltered);
    }
  }

  function render() {
    const controls = document.getElementById('controls-bar');
    controls.classList.toggle('hidden', state.view === 'detail');
    renderAuditStrip();
    if (state.view !== 'detail') {
      renderTabs();
      renderSandbox();
    }
    renderMain();
    document.getElementById('footer-status').textContent = 'Build: deterministic offline bundle · ' + D.audit.ranked_count + ' ranked / ' + D.audit.total_indexed + ' audited';
  }

  document.getElementById('filter-search').addEventListener('input', (e) => { state.search = e.target.value; state.page = 1; renderMain(); });
  document.getElementById('filter-cat').addEventListener('change', (e) => { state.cat = e.target.value; state.page = 1; renderMain(); });
  document.getElementById('filter-chain').addEventListener('change', (e) => { state.chain = e.target.value; state.page = 1; renderMain(); });
  document.getElementById('filter-tvl').addEventListener('change', (e) => { state.minTvl = Number(e.target.value); state.page = 1; renderMain(); });
  document.getElementById('toggle-sandbox').addEventListener('click', () => { state.sandboxOpen = !state.sandboxOpen; renderSandbox(); });
  document.getElementById('reset-filters').addEventListener('click', () => {
    state.view = 'board';
    state.tab = 'ranked';
    state.search = '';
    state.cat = 'ALL';
    state.chain = 'ALL';
    state.minTvl = 0;
    state.page = 1;
    populateSelects();
    render();
  });

  renderTopMeta();
  populateSelects();
  render();
})();
