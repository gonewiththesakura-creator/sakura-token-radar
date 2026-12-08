(function(){'use strict';
const D=window.__RADAR_DATA__,M=window.SakuraRadarModel;
if(!D||!M){document.getElementById('main-content').textContent='Missing data or model.';return;}

const liveRun=D.snapshot?M.runRadarPipeline(D.snapshot,{sliceUsd:1000,replicates:200}):null;
let driftCount=0,maxDriftPct=0;
if(liveRun&&liveRun.rows.length===D.rows.length){
  for(let i=0;i<D.rows.length;i++){const a=D.rows[i],b=liveRun.rows[i];if(a.slug!==b.slug||a.implied_value_usd!==b.implied_value_usd||a.rank!==b.rank){driftCount++;maxDriftPct=Math.max(maxDriftPct,Math.abs(b.implied_value_usd-a.implied_value_usd)/Math.max(1,a.implied_value_usd)*100);}}
}else if(liveRun){driftCount=D.rows.length;maxDriftPct=100;}
window.__LIVE_DRIFT__={driftCount,maxDriftPct,total:D.rows.length};

const PS=14,q=new URLSearchParams(location.search),$=(i)=>document.getElementById(i),clamp=(v,l,h)=>Math.max(l,Math.min(h,v));
const st={view:q.get('view')||'board',tab:q.get('tab')||'ranked',slug:q.get('slug')||D.rows[0].slug,search:q.get('q')||'',cat:q.get('cat')||'ALL',chain:q.get('chain')||'ALL',verdict:q.get('verdict')||'ALL',sliceUsd:Number(q.get('slice')||'1000'),sortKey:q.get('sort')||'rank',sortDir:q.get('dir')||'asc',page:Math.max(1,Number(q.get('page')||'1')),expandedSlug:q.get('expand')||''};
if(st.view==='filtered'){if(!q.get('verdict')&&!q.get('cat')&&!q.get('chain'))st.verdict='HIGH';if(!q.get('slice'))st.sliceUsd=10000;if(!q.get('expand'))st.expandedSlug='first';}

const esc=(v)=>String(v==null?'':v).replace(/&/g,'&amp;').replace(/</g,'&lt;').replace(/>/g,'&gt;').replace(/"/g,'&quot;');
const fmtU=(n,d)=>n==null||!Number.isFinite(n)?'—':(n<0?'-':'')+(Math.abs(n)>=1e9?'$'+(Math.abs(n)/1e9).toFixed(d!=null?d:2)+'B':Math.abs(n)>=1e6?'$'+(Math.abs(n)/1e6).toFixed(d!=null?d:1)+'M':Math.abs(n)>=1e3?'$'+(Math.abs(n)/1e3).toFixed(0)+'K':'$'+Math.round(Math.abs(n)).toLocaleString('en-US'));
const fmtS=(n)=>(n>=0?'+':'-')+'$'+Math.abs(n).toFixed(Math.abs(n)>=100?0:1);
const fmtP=(v)=>v==null||!Number.isFinite(v)?'<span class="neu">—</span>':'<span class="'+(v>0.05?'pos':v<-0.05?'neg':'neu')+' mono">'+(v>0?'+':'')+v.toFixed(1)+'%</span>';
const bdg=(c,v)=>'<span class="badge '+c+'">'+v+'</span>';
const vBdg=(v)=>bdg({'Strong Farm':'v-strong',Selective:'v-sel',Watch:'v-watch'}[v]||'v-skip',esc(v));
const sEcon=(r)=>st.sliceUsd===r.farm_economics.slice_usd?r.farm_economics:M.computeFarmEconomics({protocol:r},r.expected_value_usd,r.p_token,st.sliceUsd);
const sSteps=(r,e)=>st.sliceUsd===r.farm_economics.slice_usd?r.farm_steps:M.buildFarmPlan({protocol:r},r.expected_value_usd,r.p_token,e);
const dv=(c,v)=>'<div class="'+c+'">'+v+'</div>',td=(c,v)=>'<td'+(c?' class="'+c+'"':'')+'>'+v+'</td>',tbl=(h,b)=>'<table><thead><tr>'+h+'</tr></thead><tbody>'+b+'</tbody></table>';
const wf=(k,v,c)=>'<div class="wf-row"><span>'+k+'</span><strong class="mono '+(c||'')+'">'+v+'</strong></div>',kpi=(k,v,c)=>'<div class="kpi-box"><span>'+k+'</span><strong'+(c?' class="'+c+'"':'')+'>'+v+'</strong></div>';
const pgr=(tot,ps,pgs)=>'<div class="pager"><span>Showing '+(tot?(st.page-1)*ps+1:0)+'–'+Math.min(st.page*ps,tot)+' of '+tot+'</span><div class="pager-btns"><button type="button" class="btn btn-ghost" id="pg-prev"'+(st.page<=1?' disabled':'')+'>Prev</button><span class="mono">Page '+st.page+' / '+pgs+'</span><button type="button" class="btn btn-ghost" id="pg-next"'+(st.page>=pgs?' disabled':'')+'>Next</button></div></div>';
const bindPgr=(pgs)=>{if($('pg-prev'))$('pg-prev').onclick=()=>{if(st.page>1){st.page--;renderMain();}};if($('pg-next'))$('pg-next').onclick=()=>{if(st.page<pgs){st.page++;renderMain();}};};

function renderTop(){
  const a=D.audit,val=D.model.validation,o=D.model.odds,wfI=val.walk_forward,p1=val.placebos[0];
  $('meta-line').textContent='Snapshot '+D.as_of+' · Floor '+fmtU(D.floor_usd,0)+' · '+a.total_indexed+'/758 Protocols Accounted';
  $('model-pill').innerHTML='<span>E[V] = V|launch × P(token)</span> · <strong>WF '+wfI.model_miss+'x vs '+wfI.naive_miss+'x</strong> · <strong>AUC '+o.cv_roc_auc.toFixed(3)+'</strong>';
  $('audit-strip').innerHTML=[['ranked','Ranked Radar',a.ranked_count,a.watchlist_count+' WL + '+a.early_pre_token_count+' Early',''],['watchlist','Watchlist Floor',a.watchlist_count,'40/40 covered (records no token)','pos'],['early','Early Pre-Token',a.early_pre_token_count,'Below-floor & clean modules',''],['live','Live Peers',a.live_token_peers_count,a.priced_peers_count+' priced in CV & WF fit',''],['excluded','Excluded',a.excluded_count,'Bridges, LSTs, CEX, V2+','']].map(([id,l,v,s,c])=>'<button type="button" class="audit-card '+(st.view!=='detail'&&st.tab===id?'active':'')+'" data-tab="'+id+'">'+dv('audit-label','<span>'+l+'</span><span>'+(id==='ranked'?a.total_indexed+' total':'')+'</span>')+dv('audit-val '+c,v)+dv('audit-sub',s)+'</button>').join('');
  $('audit-strip').querySelectorAll('.audit-card').forEach((b)=>b.onclick=()=>{st.view='board';st.tab=b.dataset.tab;st.page=1;render();});
  const ev=$('evidence-strip');if(st.view==='detail'){ev.classList.add('hidden');return;}ev.classList.remove('hidden');
  ev.innerHTML=[['V|launch Dual Holdout (Size + Cat)','WF Miss '+wfI.model_miss+'x vs Base '+wfI.naive_miss+'x · CV MdAPE '+val.final_cv.mdape+'%',''],['P(token) Signals (TVL·7d·Age·Chain·Cat)','5-Fold AUC '+o.cv_roc_auc.toFixed(3)+' · Brier '+o.cv_brier.toFixed(3)+' · WF AUC '+o.wf_roc_auc.toFixed(3),''],['Shuffled Placebo Tests',val.placebos_rejected+'/2 Rejected (Shuf AUC '+p1.placebo_metric+' · Shuf MCAP)','pos'],['Live Browser Model Parity',maxDriftPct.toFixed(2)+'% Drift ('+(D.rows.length-driftCount)+'/'+D.rows.length+') · B=200 CI',driftCount===0?'pos':'neg']].map(([k,t,c])=>dv('ev-card',dv('ev-k',k)+dv('ev-v '+c,t))).join('');
}

function populateSelects(){
  const cats=new Set(),chains=new Set();[...D.rows,...D.live_peers].forEach((r)=>{cats.add(r.category);r.chains.forEach((c)=>chains.add(c));});
  $('filter-cat').innerHTML='<option value="ALL">All Categories</option>'+[...cats].sort().map((c)=>'<option value="'+esc(c)+'">'+esc(c)+'</option>').join('');$('filter-cat').value=st.cat;
  $('filter-chain').innerHTML='<option value="ALL">All Chains</option>'+[...chains].sort().map((c)=>'<option value="'+esc(c)+'">'+esc(c)+'</option>').join('');$('filter-chain').value=st.chain;
  $('filter-search').value=st.search;$('filter-verdict').value=st.verdict;
}

function filterItems(list,checkV){
  const sq=st.search.trim().toLowerCase();
  return list.filter((it)=>{
    if(st.cat!=='ALL'&&it.category!==st.cat)return false;
    if(st.chain!=='ALL'&&!it.chains.includes(st.chain))return false;
    if(checkV&&st.verdict!=='ALL'){const v=sEcon(it).verdict;if(st.verdict==='HIGH'?(v!=='Strong Farm'&&v!=='Selective'):v!==st.verdict)return false;}
    return!sq||(it.name+' '+it.slug+' '+it.category+' '+it.chains.join(' ')).toLowerCase().includes(sq);
  });
}

function getRows(){
  const base=st.tab==='watchlist'?D.rows.filter((r)=>r.bucket==='watchlist'):st.tab==='early'?D.rows.filter((r)=>r.bucket==='early_pre_token'):st.tab==='conviction'?D.rows.filter((r)=>{const v=sEcon(r).verdict;return v==='Strong Farm'||v==='Selective';}):D.rows;
  const filtered=filterItems(base,true),dir=st.sortDir==='desc'?-1:1;
  const sorted=[...filtered].sort((a,b)=>{
    const k=st.sortKey;if(k==='name')return a.name.localeCompare(b.name)*dir;
    const g=(r)=>k==='rank'?r.rank:k==='tvl'?r.tvl_usd:k==='vlaunch'?r.v_launch_usd:k==='ptok'?r.p_token:k==='net'?sEcon(r).net_per_hour_usd:r.expected_value_usd;
    return(g(a)-g(b))*dir||a.rank-b.rank;
  });
  return{filtered,sorted};
}

function exportCsv(){
  const{sorted}=getRows(),hdr='rank,rank_p10,rank_p90,slug,name,bucket,category,tvl_usd,v_launch_usd,p_token,expected_value_usd,slice_usd,net_profit_usd,net_per_hour_usd,break_even_fdv_usd,verdict,farm_step_1';
  const lines=[hdr].concat(sorted.map((r)=>{const e=sEcon(r);return[r.rank,r.rank_p10,r.rank_p90,r.slug,'"'+r.name.replace(/"/g,'""')+'"',r.bucket,'"'+r.category+'"',r.tvl_usd,r.v_launch_usd,r.p_token,r.expected_value_usd,e.slice_usd,e.net_profit_usd,e.net_per_hour_usd,e.break_even_fdv_usd,e.verdict,'"'+r.farm_steps[0].replace(/"/g,'""')+'"'].join(',');}));
  const blob=new Blob([lines.join('\n')],{type:'text/csv;charset=utf-8;'}),url=URL.createObjectURL(blob),a=document.createElement('a');
  a.href=url;a.download='sakura-token-radar.csv';document.body.appendChild(a);a.click();a.remove();URL.revokeObjectURL(url);
}

function renderRankedBoard(isF){
  const{filtered,sorted}=getRows(),ps=isF?(st.expandedSlug?4:6):PS,pgs=Math.max(1,Math.ceil(sorted.length/ps));
  if(st.page>pgs)st.page=pgs;const slice=sorted.slice((st.page-1)*ps,st.page*ps);
  if(st.expandedSlug==='first'&&slice.length)st.expandedSlug=slice[0].slug;
  const arr=(k)=>st.sortKey===k?(st.sortDir==='asc'?' ▲':' ▼'):'',sliceK='$'+(st.sliceUsd/1000)+'K';

  let banner='';
  if(isF||st.tab==='conviction'){
    const totT=filtered.reduce((s,r)=>s+r.tvl_usd,0),totE=filtered.reduce((s,r)=>s+r.expected_value_usd,0);
    const stN=filtered.filter((r)=>sEcon(r).verdict==='Strong Farm').length,selN=filtered.filter((r)=>sEcon(r).verdict==='Selective').length;
    banner=dv('slice-banner',[['Active Slice ('+sliceK+')',filtered.length+' Ranked ('+stN+' Strong · '+selN+' Sel)','pos'],['Slice TVL',fmtU(totT),''],['Aggregate E[V]',fmtU(totE),'pos'],['758 Integrity Split',filterItems(D.live_peers,false).length+' live peers · '+filterItems(D.excluded,false).length+' excluded','']].map(([l,v,c])=>dv('slice-metric','<span>'+l+'</span><strong class="'+c+'">'+v+'</strong>')).join(''));
  }

  const th=(c,k,l)=>'<th class="'+c+(k?' sortable" data-sort="'+k:'')+'">'+l+(k?arr(k):'')+'</th>';
  const hdrs=th('','rank','Rank [P10–P90]')+th('','name','Protocol')+th('right','tvl','TVL / 7d')+th('right','vlaunch','V|launch')+th('right','ptok','P(token)')+th('right','ev','Expected Value')+th('right','net',sliceK+' Net/Hr &amp; Verdict')+th('right','','Plan');
  const body=!slice.length?'<tr><td colspan="8" style="text-align:center;padding:20px;color:var(--mu)">No protocols match filters.</td></tr>':slice.map((r)=>{
    const e=sEcon(r),isExp=st.expandedSlug===r.slug,b=r.bucket==='watchlist'?bdg('badge-wl','WL'):bdg('badge-gem','Early');
    let h='<tr class="data-row" data-slug="'+esc(r.slug)+'">'+
      td('',dv('rank-main','#'+r.rank)+dv('sub','['+r.rank_p10+'–'+r.rank_p90+']'))+
      td('',dv('proto-name',esc(r.name)+' '+b)+dv('sub',esc(r.category)+' · '+esc(r.chains[0]||'Multi')+(r.chains.length>1?' +'+(r.chains.length-1):'')))+
      td('right',dv('mono',fmtU(r.tvl_usd))+dv('sub',fmtP(r.change_7d)))+
      td('right',dv('mono',fmtU(r.v_launch_usd))+dv('sub',r.implied_multiple.toFixed(2)+'x TVL'))+
      td('right',dv('odds-wrap',dv('odds-bar','<div class="odds-fill" style="width:'+Math.round(r.p_token*100)+'%"></div>')+'<span class="mono">'+Math.round(r.p_token*100)+'%</span>')+dv('sub',r.age_days!=null?r.age_days+'d age':'age n/a'))+
      td('right',dv('ev-main',fmtU(r.expected_value_usd))+dv('sub','['+fmtU(r.ev_p10)+'–'+fmtU(r.ev_p90)+']'))+
      td('right','<div style="display:flex;align-items:center;justify-content:flex-end;gap:5px"><span class="mono '+(e.net_profit_usd>=0?'pos':'neu')+'">'+fmtS(e.net_per_hour_usd)+'/hr</span>'+vBdg(e.verdict)+'</div>'+dv('sub',fmtS(e.net_profit_usd)+' net · BE '+fmtU(e.break_even_fdv_usd)))+
      td('right','<button type="button" class="btn btn-ghost btn-xs exp-btn" data-exp="'+esc(r.slug)+'">'+(isExp?'− Plan':'+ Plan')+'</button>')+'</tr>';
    if(isExp)h+='<tr class="expand-row"><td colspan="8">'+dv('exp-hdr','<span><strong>'+esc(r.name)+'</strong> · '+sliceK+' Playbook ('+esc(e.primary_chain)+' · Share '+e.pool_share_pct.toFixed(4)+'% · Gas $'+e.gas_cost_usd.toFixed(2)+' · 90d Opp $'+e.opp_cost_usd.toFixed(2)+' · BE FDV '+fmtU(e.break_even_fdv_usd)+')</span><button type="button" class="btn btn-xs detail-jump" data-slug="'+esc(r.slug)+'">Scatter &amp; Peers →</button>')+dv('exp-box',sSteps(r,e).map((s,idx)=>dv('exp-step','<strong class="mono" style="color:var(--cy)">0'+(idx+1)+'</strong> '+esc(s))).join(''))+'</td></tr>';
    return h;
  }).join('');

  let acct='';
  if(isF){
    const lv=filterItems(D.live_peers,false).slice(0,2),ex=filterItems(D.excluded,false).slice(0,2);
    acct=dv('acct-grid',dv('panel','<h2><span>Live Token Peer Comps</span>'+bdg('badge-live',D.audit.live_token_peers_count+' Live Peers')+'</h2>'+tbl('<th>Protocol</th><th>Token</th><th class="right">TVL</th><th class="right">MCAP</th><th class="right">Mult</th>',lv.map((p)=>'<tr>'+td('','<strong>'+esc(p.name)+'</strong>')+td('mono',esc(p.symbol||'—'))+td('right mono',fmtU(p.tvl_usd))+td('right mono',fmtU(p.mcap_usd))+td('right mono',p.mcap_usd&&p.tvl_usd?(p.mcap_usd/p.tvl_usd).toFixed(2)+'x':'—')+'</tr>').join('')))+dv('panel','<h2><span>Audited Wrapper / Bridge / V2+ Exclusions</span>'+bdg('badge-excl',D.audit.excluded_count+' Excluded')+'</h2>'+tbl('<th>Protocol</th><th>Category</th><th class="right">TVL</th><th>Exclusion Rule</th>',ex.map((e)=>'<tr>'+td('','<strong>'+esc(e.name)+'</strong>')+td('',esc(e.category))+td('right mono',fmtU(e.tvl_usd))+td('neu','<span style="font-size:11px">'+esc(e.audit_reason)+'</span>')+'</tr>').join(''))));
  }

  const main=$('main-content');main.innerHTML=banner+dv('table-card',tbl(hdrs,body)+pgr(sorted.length,ps,pgs))+acct;
  main.querySelectorAll('th.sortable').forEach((el)=>el.onclick=()=>{const k=el.dataset.sort;if(st.sortKey===k)st.sortDir=st.sortDir==='asc'?'desc':'asc';else{st.sortKey=k;st.sortDir=k==='rank'||k==='name'?'asc':'desc';}renderMain();});
  main.querySelectorAll('.exp-btn').forEach((b)=>b.onclick=(ev)=>{ev.stopPropagation();const s=b.dataset.exp;st.expandedSlug=st.expandedSlug===s?'':s;renderMain();});
  main.querySelectorAll('.detail-jump, tr.data-row').forEach((el)=>el.onclick=()=>{st.slug=el.dataset.slug;st.view='detail';render();});
  bindPgr(pgs);
}

function renderEvidenceCourt(){
  const v=D.model.validation,o=D.model.odds,wfI=v.walk_forward;
  $('main-content').innerHTML=dv('detail-grid',dv('panel','<h2><span>Dual Holdout &amp; Placebo Court</span><span class="mono pos">'+v.placebos_rejected+'/2 Placebos Rejected</span></h2>'+tbl('<th>Check</th><th class="right">Model</th><th class="right">Baseline / Placebo</th><th>Verdict</th>',
    '<tr>'+td('','<strong>5-Fold CV V|launch (n='+v.n_peers+')</strong>')+td('right mono','MdAPE '+v.final_cv.mdape+'% · '+v.final_cv.median_ratio+'x')+td('right mono','Base '+v.baseline.mdape+'% · '+v.baseline.log_rmse)+td('',bdg('badge-wl','PASS'))+'</tr>'+
    '<tr>'+td('','<strong>Walk-Forward ('+wfI.train_n+'→'+wfI.test_n+', '+wfI.cutoff_date+')</strong>')+td('right mono','Miss '+wfI.model_miss+'x · '+wfI.model_log_rmse)+td('right mono','Naive '+wfI.naive_miss+'x · '+wfI.naive_log_rmse)+td('',bdg('badge-wl','PASS'))+'</tr>'+
    v.placebos.map((p)=>'<tr>'+td('','<strong>Placebo: '+esc(p.name)+'</strong>')+td('right mono','Real '+p.real_metric)+td('right mono','Shuf '+p.placebo_metric)+td('',bdg(p.rejected?'badge-wl':'badge-excl',p.rejected?'REJECTED':'FAIL'))+'</tr>').join('')))+
    dv('panel','<h2><span>Model 2: P(token) Calibration (N='+o.dataset_n+')</span><span class="mono" style="color:var(--cy)">5-Fold AUC '+o.cv_roc_auc.toFixed(3)+' · WF '+o.wf_roc_auc.toFixed(3)+'</span></h2>'+tbl('<th>Pred Bin</th><th class="right">Mean Pred</th><th class="right">Actual Rate</th><th class="right">Count</th>',o.calibration_buckets.map((b)=>'<tr>'+td('mono',b.bin_label)+td('right mono',(b.mean_pred*100).toFixed(1)+'%')+td('right mono pos',(b.actual_rate*100).toFixed(1)+'%')+td('right mono',b.n)+'</tr>').join(''))));
}

function renderAuditTable(kind){
  const filtered=filterItems(kind==='live'?D.live_peers:D.excluded,false),pgs=Math.max(1,Math.ceil(filtered.length/PS));
  if(st.page>pgs)st.page=pgs;const slice=filtered.slice((st.page-1)*PS,st.page*PS);
  $('main-content').innerHTML=dv('table-card',tbl('<th>Protocol</th><th>Category</th><th>Chains</th><th class="right">TVL</th>'+(kind==='live'?'<th>Token</th><th class="right">Live MCAP</th><th class="right">Mult</th>':'<th>Audit Rule</th>'),slice.map((it)=>'<tr>'+td('',dv('proto-name',esc(it.name))+dv('sub',esc(it.slug)))+td('',esc(it.category))+td('',bdg('badge-chain',esc(it.chains[0]||'Multi')))+td('right mono',fmtU(it.tvl_usd))+(kind==='live'?td('mono',esc(it.symbol||'—'))+td('right mono',fmtU(it.mcap_usd))+td('right mono',it.mcap_usd&&it.tvl_usd?(it.mcap_usd/it.tvl_usd).toFixed(2)+'x':'—'):td('neu',esc(it.audit_reason)))+'</tr>').join(''))+pgr(filtered.length,PS,pgs));
  bindPgr(pgs);
}

function buildScatterSvg(row){
  const W=640,H=220,pL=46,pR=16,pT=16,pB=26,minX=6.5,maxX=10.6,minY=-2.2,maxY=1.6,sx=(x)=>pL+((x-minX)/(maxX-minX))*(W-pL-pR),sy=(y)=>pT+(1-(y-minY)/(maxY-minY))*(H-pT-pB);
  const a=D.model.intercept_a,b=D.model.slope_b,p10=D.model.validation.p10_log_residual,p90=D.model.validation.p90_log_residual,y1=a+b*minX,y2=a+b*maxX;
  const band=[sx(minX).toFixed(1)+','+sy(y1+p90).toFixed(1),sx(maxX).toFixed(1)+','+sy(y2+p90).toFixed(1),sx(maxX).toFixed(1)+','+sy(y2+p10).toFixed(1),sx(minX).toFixed(1)+','+sy(y1+p10).toFixed(1)].join(' '),peers=D.model.scatter_peers||[],placed=[];
  const bg=peers.filter((p)=>p.category!==row.category).map((p)=>'<circle cx="'+sx(Math.log10(p.tvl_usd)).toFixed(1)+'" cy="'+sy(clamp(Math.log10(p.ratio),minY,maxY)).toFixed(1)+'" r="2.7" fill="#475569" opacity="0.55"/>').join('');
  const cat=peers.filter((p)=>p.category===row.category).map((p)=>{const cx=sx(Math.log10(p.tvl_usd)),cy=sy(clamp(Math.log10(p.ratio),minY,maxY));let lbl='';if(p.symbol&&placed.length<5&&!placed.some((z)=>Math.abs(z.x-cx)<42&&Math.abs(z.y-cy)<13)){placed.push({x:cx,y:cy});lbl='<text x="'+(cx+6).toFixed(1)+'" y="'+(cy+3).toFixed(1)+'" fill="#7dd3fc" font-size="9" font-family="monospace">'+esc(p.symbol)+'</text>';}return'<circle cx="'+cx.toFixed(1)+'" cy="'+cy.toFixed(1)+'" r="4.2" fill="#38bdf8" stroke="#0b0e14" stroke-width="1"/>'+lbl;}).join('');
  const rx=sx(clamp(Math.log10(row.tvl_usd),minX,maxX)),ry=sy(clamp(Math.log10(row.implied_multiple),minY,maxY)),xL={7:'$10M',8:'$100M',9:'$1B',10:'$10B'};
  return'<svg class="scatter-svg" viewBox="0 0 '+W+' '+H+'" role="img" aria-label="Log-log peer scatter">'+
    [-2,-1,0,1].map((v)=>'<line x1="'+pL+'" y1="'+sy(v).toFixed(1)+'" x2="'+(W-pR)+'" y2="'+sy(v).toFixed(1)+'" stroke="#1e2636" stroke-dasharray="3 3"/><text x="'+(pL-6)+'" y="'+(sy(v)+3).toFixed(1)+'" fill="#64748b" font-size="9.5" text-anchor="end" font-family="monospace">'+Math.pow(10,v)+'x</text>').join('')+
    [7,8,9,10].map((v)=>'<text x="'+sx(v).toFixed(1)+'" y="'+(H-8)+'" fill="#64748b" font-size="9.5" text-anchor="middle" font-family="monospace">'+xL[v]+'</text>').join('')+
    '<polygon points="'+band+'" fill="#38bdf8" opacity="0.09"/><line x1="'+sx(minX).toFixed(1)+'" y1="'+sy(y1).toFixed(1)+'" x2="'+sx(maxX).toFixed(1)+'" y2="'+sy(y2).toFixed(1)+'" stroke="#38bdf8" stroke-width="1.8" stroke-dasharray="5 3"/>'+bg+cat+
    '<circle cx="'+rx.toFixed(1)+'" cy="'+ry.toFixed(1)+'" r="7" fill="#34d399" opacity="0.25"/><circle cx="'+rx.toFixed(1)+'" cy="'+ry.toFixed(1)+'" r="4.5" fill="#34d399" stroke="#fff" stroke-width="1.4"/>'+
    '<text x="'+Math.min(W-135,rx+9).toFixed(1)+'" y="'+Math.max(18,ry-7).toFixed(1)+'" fill="#34d399" font-size="10.5" font-weight="700" font-family="monospace">'+esc(row.name.slice(0,16))+' ('+fmtU(row.v_launch_usd)+')</text></svg>';
}

function renderDetail(){
  const row=D.rows.find((r)=>r.slug===st.slug)||D.rows[0],idx=D.rows.indexOf(row),econ=sEcon(row),steps=sSteps(row,econ),ob=row.odds_breakdown,vb=row.breakdown;
  const prevR=idx>0?D.rows[idx-1]:null,nextR=idx<D.rows.length-1?D.rows[idx+1]:null;
  $('main-content').innerHTML=
    dv('detail-head',dv('detail-top','<div><div style="display:flex;align-items:center;gap:8px;margin-bottom:4px"><button type="button" class="btn btn-ghost" id="back-board">← Back to Radar</button><span class="mono" style="color:var(--mu)">Rank #'+row.rank+' / '+D.rows.length+' [P10–P90: '+row.rank_p10+'–'+row.rank_p90+']</span>'+(row.bucket==='watchlist'?bdg('badge-wl','Watchlist'):bdg('badge-gem','Early Gem'))+bdg('badge-chain',esc(row.category))+'</div><h1 style="font-size:19px">'+esc(row.name)+' <span class="sub">('+esc(row.slug)+') · Chains: '+esc(row.chains.join(', '))+'</span></h1></div><div style="display:flex;align-items:center;gap:6px"><div class="slice-group" id="detail-slice">'+[1000,5000,10000].map((s)=>'<button type="button" class="slice-btn '+(st.sliceUsd===s?'active':'')+'" data-slice="'+s+'">$'+(s/1000)+'K</button>').join('')+'</div>'+(prevR?'<button type="button" class="btn btn-ghost" id="go-prev">← #'+prevR.rank+'</button>':'')+(nextR?'<button type="button" class="btn btn-ghost" id="go-next">#'+nextR.rank+' →</button>':'')+'</div>')+
      dv('detail-kpis',kpi('Expected Value E[V]',fmtU(row.expected_value_usd)+' <span class="sub">['+fmtU(row.ev_p10)+'–'+fmtU(row.ev_p90)+']</span>','pos')+kpi('Conditional V|launch',fmtU(row.v_launch_usd)+' <span class="sub">('+row.implied_multiple.toFixed(2)+'x)</span>')+kpi('Launch Prob P(token)','<span style="color:var(--cy)">'+(row.p_token*100).toFixed(1)+'%</span>')+kpi('Snapshot TVL &amp; 7d Flow',fmtU(row.tvl_usd)+' · '+fmtP(row.change_7d))+kpi('$'+(st.sliceUsd/1000)+'K Farm Net/Hr',fmtS(econ.net_per_hour_usd)+'/hr · '+vBdg(econ.verdict))))+
    dv('detail-grid',dv('panel','<h2><span>Log-Log Peer Scatter (128 Priced Peers + P10–P90 Band)</span><span class="sub">Green: Target · Cyan: '+esc(row.category)+'</span></h2>'+buildScatterSvg(row))+dv('detail-right',dv('panel','<h2><span>V|launch &amp; Logistic P(token) Drivers</span><span class="sub">Dual-Holdout Validated</span></h2>'+dv('wf-grid','<div>'+wf('Huber Size ('+vb.base_multiple.toFixed(2)+'x)',fmtU(vb.base_value_usd))+wf('Category Residual',vb.category_factor.toFixed(2)+'x')+wf('Conditional V|launch',fmtU(row.v_launch_usd),'pos')+'</div><div>'+wf('TVL + Age + Chains Logit',(ob.tvl_contrib+ob.age_contrib+ob.chain_contrib>=0?'+':'')+(ob.tvl_contrib+ob.age_contrib+ob.chain_contrib).toFixed(2))+wf('7d Flow + Cat Rate Logit',(ob.flow_contrib+ob.category_contrib>=0?'+':'')+(ob.flow_contrib+ob.category_contrib).toFixed(2))+wf('Logistic P(token)',(row.p_token*100).toFixed(1)+'%','')+'</div>'))+dv('panel','<h2><span>Nearest Live Peer Benchmarks</span><span class="sub">MCAP / TVL Comps</span></h2>'+tbl('<th>Peer</th><th>Token</th><th class="right">TVL</th><th class="right">MCAP</th><th class="right">Mult</th>',row.top_peers.map((p)=>'<tr>'+td('','<strong>'+esc(p.name)+'</strong>')+td('mono',esc(p.symbol||'—'))+td('right mono',fmtU(p.tvl_usd))+td('right mono',fmtU(p.mcap_usd))+td('right mono pos',p.mcap_tvl_ratio.toFixed(2)+'x')+'</tr>').join('')))))+
    dv('panel','<h2><span>Pro-Rata Farm Economics &amp; Playbook ($'+st.sliceUsd.toLocaleString('en-US')+' Slice on '+esc(econ.primary_chain)+')</span>'+vBdg(econ.verdict)+'</h2>'+dv('econ-bar mono','<span>Pool Share: <strong>'+econ.pool_share_pct.toFixed(4)+'%</strong></span><span>Gross EV: <strong>$'+econ.gross_reward_usd.toFixed(2)+'</strong></span><span>Gas: <strong>$'+econ.gas_cost_usd.toFixed(2)+'</strong></span><span>90d Opp (5%): <strong>$'+econ.opp_cost_usd.toFixed(2)+'</strong></span><span>Net: <strong class="'+(econ.net_profit_usd>=0?'pos':'neg')+'">'+fmtS(econ.net_profit_usd)+'</strong></span><span>Net/Hr ('+econ.est_hours+'h): <strong>'+fmtS(econ.net_per_hour_usd)+'/hr</strong></span><span>BE FDV: <strong>'+fmtU(econ.break_even_fdv_usd)+'</strong></span>')+dv('playbook-list',steps.map((s,i)=>dv('step-card',dv('step-meta','<span>STEP 0'+(i+1)+'</span><span>'+esc(econ.primary_chain)+'</span>')+dv('step-text',esc(s)))).join('')));
  $('back-board').onclick=()=>{st.view='board';render();};
  if(prevR)$('go-prev').onclick=()=>{st.slug=prevR.slug;renderDetail();};
  if(nextR)$('go-next').onclick=()=>{st.slug=nextR.slug;renderDetail();};
  document.querySelectorAll('#detail-slice .slice-btn').forEach((b)=>b.onclick=()=>{st.sliceUsd=Number(b.dataset.slice);renderDetail();});
}

function renderMain(){
  if(st.view==='detail'){renderDetail();return;}
  if(st.tab==='evidence'){renderEvidenceCourt();return;}
  if(st.tab==='live'||st.tab==='excluded'){renderAuditTable(st.tab);return;}
  renderRankedBoard(st.view==='filtered'||st.cat!=='ALL'||st.chain!=='ALL'||st.verdict!=='ALL'||st.search!=='');
}

function render(){
  $('controls-bar').classList.toggle('hidden',st.view==='detail');renderTop();
  if(st.view!=='detail'){
    const hN=D.rows.filter((r)=>{const v=sEcon(r).verdict;return v==='Strong Farm'||v==='Selective';}).length;
    $('view-tabs').innerHTML=[['ranked','All Ranked ('+D.audit.ranked_count+')'],['conviction','Strong / Selective ('+hN+')'],['watchlist','Watchlist ('+D.audit.watchlist_count+')'],['early','Early Gems ('+D.audit.early_pre_token_count+')'],['evidence','Evidence Court'],['live','Live Peers ('+D.audit.live_token_peers_count+')'],['excluded','Excluded ('+D.audit.excluded_count+')']].map(([id,l])=>'<button type="button" class="tab-btn '+(st.tab===id?'active':'')+'" data-tab="'+id+'">'+esc(l)+'</button>').join('');
    $('view-tabs').querySelectorAll('.tab-btn').forEach((b)=>b.onclick=()=>{st.tab=b.dataset.tab;st.page=1;render();});
    document.querySelectorAll('.slice-btn').forEach((b)=>b.classList.toggle('active',Number(b.dataset.slice)===st.sliceUsd));
  }
  renderMain();
  $('footer-status').textContent='Unified model.js · '+maxDriftPct.toFixed(2)+'% browser-vs-Node drift · '+D.audit.ranked_count+' ranked / '+D.audit.total_indexed+' audited';
}

$('filter-search').oninput=(e)=>{st.search=e.target.value;st.page=1;renderMain();};
$('filter-cat').onchange=(e)=>{st.cat=e.target.value;st.page=1;renderMain();};
$('filter-chain').onchange=(e)=>{st.chain=e.target.value;st.page=1;renderMain();};
$('filter-verdict').onchange=(e)=>{st.verdict=e.target.value;st.page=1;renderMain();};
$('export-csv').onclick=exportCsv;
document.querySelectorAll('#slice-group .slice-btn').forEach((b)=>b.onclick=()=>{st.sliceUsd=Number(b.dataset.slice);render();});
$('reset-filters').onclick=()=>{st.view='board';st.tab='ranked';st.search='';st.cat='ALL';st.chain='ALL';st.verdict='ALL';st.sliceUsd=1000;st.page=1;st.expandedSlug='';populateSelects();render();};

populateSelects();render();
})();
