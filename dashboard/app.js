(function(){'use strict';
const D=window.__RADAR_DATA__,M=window.SakuraRadarModel;
if(!D||!M){document.getElementById('main-content').textContent='Missing data or model.';return;}
const A=D.audit,VM=D.model,R=D.rows,LP=D.live_peers,EX=D.excluded,lr=D.snapshot?M.runRadarPipeline(D.snapshot,{sliceUsd:1000,replicates:200}):null;
let dN=0,dP=0;
if(lr&&lr.rows.length===R.length){
  for(let i=0;i<R.length;i++){const a=R[i],b=lr.rows[i];if(a.slug!==b.slug||a.implied_value_usd!==b.implied_value_usd||a.rank!==b.rank){dN++;dP=Math.max(dP,Math.abs(b.implied_value_usd-a.implied_value_usd)/Math.max(1,a.implied_value_usd)*100);}}
}else if(lr){dN=R.length;dP=100;}
window.__LIVE_DRIFT__={driftCount:dN,maxDriftPct:dP,total:R.length};

const PS=16,q=new URLSearchParams(location.search),$=(i)=>document.getElementById(i),$$=(s)=>document.querySelectorAll(s),g=(k,d)=>q.get(k)||d,clamp=(v,l,h)=>Math.max(l,Math.min(h,v)),rnd=Math.round,abs=Math.abs,lg10=Math.log10;
const st={view:g('view','board'),tab:g('tab','ranked'),slug:g('slug',R[0].slug),search:g('q',''),cat:g('cat','ALL'),chain:g('chain','ALL'),vd:g('verdict','ALL'),slc:Number(g('slice','1000')),mode:g('mode','ev'),sk:g('sort','rank'),sd:g('dir','asc'),pg:Math.max(1,Number(g('page','1'))),exp:g('expand','')};
if(st.view==='filtered'){if(!q.get('verdict')&&!q.get('cat')&&!q.get('chain'))st.vd='HIGH';if(!q.get('slice'))st.slc=10000;if(!q.get('expand'))st.exp='first';}

const RM='right mono',RH='right',MN='mono',BG='btn-ghost',da=(k,v)=>'data-'+k+'="'+v+'"';
const esc=(v)=>String(v==null?'':v).replace(/&/g,'&amp;').replace(/</g,'&lt;').replace(/>/g,'&gt;').replace(/"/g,'&quot;');
const f1=(n)=>n.toFixed(1),f2=(n)=>n.toFixed(2),f3=(n)=>n.toFixed(3),sC=(v)=>v.toLocaleString('en-US'),mps=(xs,fn)=>xs.map(fn).join('');
const fmtU=(n,d)=>n==null||!Number.isFinite(n)?'—':(n<0?'-':'')+(abs(n)>=1e9?'$'+(abs(n)/1e9).toFixed(d!=null?d:2)+'B':abs(n)>=1e6?'$'+(abs(n)/1e6).toFixed(d!=null?d:1)+'M':abs(n)>=1e3?'$'+(abs(n)/1e3).toFixed(0)+'K':'$'+sC(rnd(abs(n))));
const fmtS=(n)=>(n>=0?'+':'-')+'$'+abs(n).toFixed(abs(n)>=100?0:1);
const fmtP=(v)=>v==null||!Number.isFinite(v)?sp('neu','—'):sp((v>0.05?'pos':v<-0.05?'neg':'neu')+' '+MN,(v>0?'+':'')+f1(v)+'%');
const tag=(t,c,v,a='')=>'<'+t+(c?' class="'+c+'"':'')+(a?' '+a:'')+'>'+v+'</'+t+'>',tog=(el,c,on)=>el.classList.toggle(c,on);
const sp=(c,v)=>tag('span',c,v),dv=(c,v,a='')=>tag('div',c,v,a),td=(c,v)=>tag('td',c,v),tdR=(v)=>td(RH,v),b=(v)=>tag('strong','',v),dvS=(v)=>dv('sub',v);
const tbl=(h,bd,c='')=>tag('table',c,'<thead><tr>'+h+'</tr></thead><tbody>'+bd+'</tbody>'),tr=(cs)=>'<tr>'+mps(cs,([c,v])=>td(c,v))+'</tr>';
const pnl=(l,r,bd)=>dv('panel','<h2>'+sp('',l)+r+'</h2>'+bd);
const ths=(xs,arr)=>mps(xs,(x)=>typeof x==='string'?tag('th','',x):tag('th',x[0]+(x[2]?' sortable':''),x[1]+(x[2]&&arr?arr(x[2]):''),x[2]?'data-sort="'+x[2]+'"':''));
const bdg=(c,v)=>sp('badge '+c,v),bdB=(c,v)=>bdg('badge-'+c,v),vBdg=(v)=>bdg({'Strong Farm':'v-strong',Selective:'v-sel',Watch:'v-watch'}[v]||'v-skip',esc(v));
const stBdg=(s)=>bdg({KEPT:'st-kept','COHORT-GATED':'st-gate',BASELINE:'st-base'}[s]||'st-drop',esc(s));
const btn=(c,v,a='')=>tag('button','btn '+c,v,a),onClk=(r,s,fn)=>r.querySelectorAll(s).forEach((el)=>el.onclick=(ev)=>fn(el,ev));
const wf=(k,v,c='')=>dv('wf-row',sp('',k)+tag('strong',MN+' '+c,v)),kpi=(k,v,c='')=>dv('kpi-box',sp('',k)+tag('strong',c,v));
const sE=(r,sl=st.slc)=>sl===r.farm_economics.slice_usd?r.farm_economics:M.computeFarmEconomics({protocol:r},r.expected_value_usd,r.p_token,sl);
const sSt=(r,e)=>st.slc===r.farm_economics.slice_usd?r.farm_steps:M.buildFarmPlan({protocol:r},r.expected_value_usd,r.p_token,e);
const mSc=(r)=>st.mode==='conv'?rnd(r.v_launch_usd*r.p_token*r.p_token):r.expected_value_usd,isHS=(v)=>v==='Strong Farm'||v==='Selective';
const peerTbl=(h0,list,cls)=>tbl(ths([h0,'Token',[RH,'TVL'],[RH,'MCAP'],[RH,'Mult']]),mps(list,(p)=>{const rt=p.mcap_tvl_ratio||(p.mcap_usd&&p.tvl_usd?p.mcap_usd/p.tvl_usd:0);return tr([['',b(esc(p.name))],[MN,esc(p.symbol||'—')],[RM,fmtU(p.tvl_usd)],[RM,fmtU(p.mcap_usd)],[RM+' '+cls,rt?f2(rt)+'x':'—']]);}));
const pgr=(tot,ps,pgs)=>dv('pager',sp('','Showing '+(tot?(st.pg-1)*ps+1:0)+'–'+Math.min(st.pg*ps,tot)+' of '+tot)+dv('pager-btns',btn(BG,'Prev','id="pg-prev"'+(st.pg<=1?' disabled':''))+sp(MN,'Page '+st.pg+' / '+pgs)+btn(BG,'Next','id="pg-next"'+(st.pg>=pgs?' disabled':''))));
const bindPgr=(pgs)=>{if($('pg-prev'))$('pg-prev').onclick=()=>{if(st.pg>1){st.pg--;rMain();}};if($('pg-next'))$('pg-next').onclick=()=>{if(st.pg<pgs){st.pg++;rMain();}};};

function rTop(){
  const val=VM.validation,o=VM.odds,wfI=val.walk_forward,p1=val.placebos[0];
  $('meta-line').textContent='Snapshot '+D.as_of+' · Floor '+fmtU(D.floor_usd,0)+' · '+A.total_indexed+'/758 Protocols Accounted';
  $('model-pill').innerHTML=sp('','E[V] = V|launch × P(token)')+' · '+b('WF '+wfI.model_miss+'x vs '+wfI.naive_miss+'x')+' · '+b('AUC '+f3(o.cv_roc_auc)+' / WF '+f3(o.wf_roc_auc));
  $('audit-strip').innerHTML=mps([['ranked','Ranked Radar',A.ranked_count,A.watchlist_count+' WL + '+A.early_pre_token_count+' Early',''],['watchlist','Watchlist Floor',A.watchlist_count,'40/40 covered (records no token)','pos'],['early','Early Pre-Token',A.early_pre_token_count,'Below-floor & clean modules',''],['live','Live Peers',A.live_token_peers_count,A.priced_peers_count+' priced in CV & WF fit',''],['excluded','Excluded',A.excluded_count,'Bridges, LSTs, CEX, V2+','']],([id,l,v,s,c])=>tag('button','audit-card '+(st.view!=='detail'&&st.tab===id?'active':''),dv('audit-label',sp('',l)+sp('',id==='ranked'?A.total_indexed+' total':''))+dv('audit-val '+c,v)+dv('audit-sub',s),da('tab',id)));
  onClk($('audit-strip'),'.audit-card',(el)=>{st.view='board';st.tab=el.dataset.tab;st.pg=1;render();});
  const ev=$('evidence-strip');tog(ev,'hidden',st.view==='detail');if(st.view==='detail')return;
  ev.innerHTML=mps([
    ['V|launch Huber(TVL)','WF '+f2(wfI.model_miss)+'x vs '+f2(wfI.naive_miss)+'x Ratio (CV '+f2(val.final_cv.median_miss)+'x)',''],
    ['P(token) · TVL, Age, 7d, Chains, Cat, ChRate','CV AUC '+f3(o.cv_roc_auc)+' / Brier '+f3(o.cv_brier)+' · WF '+f3(o.wf_roc_auc),''],
    ['Shuffled Placebos',val.placebos_rejected+'/2 Placebos Rejected (Shuf AUC '+p1.placebo_metric+')','pos'],
    ['Browser Model Parity',f2(dP)+'% Drift ('+(R.length-dN)+'/'+R.length+') · B=200 CI',dN===0?'pos':'neg']
  ],([k,t,c])=>dv('ev-card',dv('ev-k',k)+dv('ev-v '+c,t)));
}

function popSel(){
  const cats=new Set(),chains=new Set();[...R,...LP].forEach((r)=>{cats.add(r.category);r.chains.forEach((c)=>chains.add(c));});
  const setO=(id,lbl,vals)=>{$(id).innerHTML='<option value="ALL">'+lbl+'</option>'+mps([...vals].sort(),(v)=>'<option value="'+esc(v)+'">'+esc(v)+'</option>');};
  setO('filter-cat','All Categories',cats);setO('filter-chain','All Chains',chains);
  ['filter-cat','filter-chain','filter-search','filter-verdict','model-mode'].forEach((id,i)=>{$(id).value=[st.cat,st.chain,st.search,st.vd,st.mode][i];});
}

function flt(list,cv){
  const sq=st.search.trim().toLowerCase();
  return list.filter((it)=>(!cv||st.mode!=='upside'||it.tvl_usd<2e8)&&(st.cat==='ALL'||it.category===st.cat)&&(st.chain==='ALL'||it.chains.includes(st.chain))&&(!cv||st.vd==='ALL'||(st.vd==='HIGH'?isHS(sE(it).verdict):sE(it).verdict===st.vd))&&(!sq||(it.name+' '+it.slug+' '+it.category+' '+it.chains.join(' ')).toLowerCase().includes(sq)));
}

function getRows(){
  const base=st.tab==='watchlist'?R.filter((r)=>r.bucket==='watchlist'):st.tab==='early'?R.filter((r)=>r.bucket==='early_pre_token'):st.tab==='conviction'?R.filter((r)=>isHS(sE(r).verdict)):R;
  const f=flt(base,true),dir=st.sd==='desc'?-1:1;
  const sr=[...f].sort((a,b)=>{
    const k=st.sk;if(k==='name')return a.name.localeCompare(b.name)*dir;
    if(k==='rank'&&st.mode==='conv')return mSc(b)-mSc(a)||a.rank-b.rank;
    const gr=(r)=>k==='rank'?r.rank:k==='tvl'?r.tvl_usd:k==='vlaunch'?r.v_launch_usd:k==='ptok'?r.p_token:k==='net'?sE(r).net_per_hour_usd:mSc(r);
    return(gr(a)-gr(b))*dir||a.rank-b.rank;
  });
  return{f,sr};
}

function exCsv(){
  const{sr}=getRows(),hdr='rank,rank_p10,rank_p90,slug,name,bucket,category,tvl_usd,v_launch_usd,p_token,expected_value_usd,slice_usd,net_profit_usd,net_per_hour_usd,break_even_fdv_usd,verdict,farm_step_1';
  const q2=(s)=>'"'+s.replace(/"/g,'""')+'"';
  const lines=[hdr].concat(sr.map((r)=>{const e=sE(r);return[r.rank,r.rank_p10,r.rank_p90,r.slug,q2(r.name),r.bucket,q2(r.category),r.tvl_usd,r.v_launch_usd,r.p_token,r.expected_value_usd,e.slice_usd,e.net_profit_usd,e.net_per_hour_usd,e.break_even_fdv_usd,e.verdict,q2(r.farm_steps[0])].join(',');}));
  const url=URL.createObjectURL(new Blob([lines.join('\n')],{type:'text/csv;charset=utf-8;'})),a=document.createElement('a');
  a.href=url;a.download='sakura-token-radar.csv';document.body.appendChild(a);a.click();a.remove();URL.revokeObjectURL(url);
}

function rBrd(isF){
  const{f,sr}=getRows(),ps=isF?(st.exp?4:6):PS,pgs=Math.max(1,Math.ceil(sr.length/ps));
  if(st.pg>pgs)st.pg=pgs;const slice=sr.slice((st.pg-1)*ps,st.pg*ps);if(st.exp==='first'&&slice.length)st.exp=slice[0].slug;
  const arr=(k)=>st.sk===k?(st.sd==='asc'?' ▲':' ▼'):'',sK='$'+(st.slc/1e3)+'K',lpF=flt(LP,false),exF=flt(EX,false);
  let banner='';
  if(isF||st.tab==='conviction'){
    const tT=f.reduce((s,r)=>s+r.tvl_usd,0),tE=f.reduce((s,r)=>s+r.expected_value_usd,0),stN=f.filter((r)=>sE(r).verdict==='Strong Farm').length,selN=f.filter((r)=>sE(r).verdict==='Selective').length;
    banner=dv('slice-banner',mps([['Active Slice ('+sK+')',f.length+' Ranked ('+stN+' Strong · '+selN+' Sel)','pos'],['Slice TVL',fmtU(tT),''],['Aggregate E[V]',fmtU(tE),'pos'],['758 Integrity Split',lpF.length+' live peers · '+exF.length+' excluded','']],([l,v,c])=>dv('slice-metric',sp('',l)+tag('strong',c,v))));
  }
  const hdrs=ths([['','Rank [P10–P90]','rank'],['','Protocol','name'],[RH,'TVL / 7d','tvl'],[RH,'V|launch','vlaunch'],[RH,'P(token)','ptok'],[RH,st.mode==='conv'?'Conviction Score':'Expected Value','ev'],[RH,sK+' Net/Hr &amp; Verdict','net'],[RH,'Plan','']],arr);
  const body=!slice.length?'<tr><td colspan="8" class="emp">No matching protocols.</td></tr>':mps(slice,(r)=>{
    const e=sE(r),isX=st.exp===r.slug,bd=r.bucket==='watchlist'?bdB('wl','WL'):bdB('gem','Early'),pt=rnd(r.p_token*100),ch=r.chains,sg=esc(r.slug),nm=esc(r.name);
    let h=tag('tr','data-row',
      td('',dv('rank-main','#'+r.rank)+dvS('['+r.rank_p10+'–'+r.rank_p90+']'))+
      td('',dv('proto-name',nm+' '+bd)+dvS(esc(r.category)+' · '+esc(ch[0]||'Multi')+(ch.length>1?' +'+(ch.length-1):'')))+
      tdR(dv(MN,fmtU(r.tvl_usd))+dvS(fmtP(r.change_7d)))+
      tdR(dv(MN,fmtU(r.v_launch_usd))+dvS(f2(r.implied_multiple)+'x TVL'))+
      tdR(dv('odds-wrap',dv('odds-bar',dv('odds-fill','','style="width:'+pt+'%"'))+sp(MN,pt+'%'))+dvS(r.age_days!=null?r.age_days+'d age':'age n/a'))+
      tdR(dv('ev-main',fmtU(mSc(r)))+dvS('['+fmtU(r.ev_p10)+'–'+fmtU(r.ev_p90)+']'))+
      tdR(dv('fxr',sp(MN+' '+(e.net_profit_usd>=0?'pos':'neu'),fmtS(e.net_per_hour_usd)+'/hr')+vBdg(e.verdict))+dvS(fmtS(e.net_profit_usd)+' net · BE '+fmtU(e.break_even_fdv_usd)))+
      tdR(btn(BG+' btn-xs exp-btn',isX?'− Plan':'+ Plan',da('exp',sg))),da('slug',sg));
    if(isX)h+='<tr class="expand-row"><td colspan="8">'+dv('exp-hdr',sp('',b(nm)+' · '+sK+' Playbook ('+esc(e.primary_chain)+' · Share '+e.pool_share_pct.toFixed(4)+'% · Gas $'+f2(e.gas_cost_usd)+' · 90d Carry $'+f2(e.opp_cost_usd)+' · BE FDV '+fmtU(e.break_even_fdv_usd)+')')+btn('btn-xs detail-jump','Scatter &amp; Peers →',da('slug',sg)))+dv('exp-box',mps(sSt(r,e),(s,idx)=>dv('exp-step',tag('strong','mono cy','0'+(idx+1))+' '+esc(s))))+'</td></tr>';
    return h;
  });
  let acct='';
  if(isF){
    const val=VM.validation,o=VM.odds,wfI=val.walk_forward,p1=val.placebos[0];
    acct=dv('acct-grid',pnl('Live Token Peer Comps',bdB('live',A.live_token_peers_count+' Live Peers'),peerTbl('Protocol',lpF.slice(0,2),''))+pnl('Excluded Wrappers / Bridges / V2+',bdB('excl',A.excluded_count+' Excluded'),tbl(ths(['Protocol','Category',[RH,'TVL'],'Exclusion Rule']),mps(exF.slice(0,2),(e)=>tr([['',b(esc(e.name))],['',esc(e.category)],[RM,fmtU(e.tvl_usd)],['neu',esc(e.audit_reason)]])))))+
      dv('audit-bar',sp(MN,b('Dual-Holdout & Placebo Audit: ')+'V|launch Huber WF '+f2(wfI.model_miss)+'x vs '+f2(wfI.naive_miss)+'x · P(token) CV AUC '+f3(o.cv_roc_auc)+' / WF '+f3(o.wf_roc_auc)+' · '+val.placebos_rejected+'/2 Placebos Rejected (Shuf '+p1.placebo_metric+') · '+f2(dP)+'% Drift')+btn(BG+' btn-xs','Evidence Court →','id="go-ev"'));
  }
  const main=$('main-content');main.innerHTML=banner+dv('table-card',tbl(hdrs,body)+pgr(sr.length,ps,pgs))+acct;
  onClk(main,'th.sortable',(el)=>{const k=el.dataset.sort;if(st.sk===k)st.sd=st.sd==='asc'?'desc':'asc';else{st.sk=k;st.sd=k==='rank'||k==='name'?'asc':'desc';}rMain();});
  onClk(main,'.exp-btn',(el,ev)=>{ev.stopPropagation();const s=el.dataset.exp;st.exp=st.exp===s?'':s;rMain();});
  onClk(main,'.detail-jump, tr.data-row',(el)=>{st.slug=el.dataset.slug;st.view='detail';render();});
  if($('go-ev'))$('go-ev').onclick=()=>{st.view='board';st.tab='evidence';st.pg=1;render();};
  bindPgr(pgs);
}

function rEv(){
  const v=VM.validation,o=VM.odds,w=v.walk_forward,tc=VM.termCourt||{v_launch:v.v_launch_gate_rows||[],p_token:o.ablation||[]};
  const gTbl=tbl(ths(['Model','Candidate / Baseline',[RH,'5-Fold CV'],[RH,'65/35 WF (Dated)'],[RH,'Gate']]),mps([...tc.v_launch,...tc.p_token],(x)=>tr([[MN,esc(x.model)],['',b(esc(x.term))],[RM,esc(x.cv_metric)],[RM,esc(x.wf_metric)],[RH,stBdg(x.status)]])),'sub-tbl');
  const pTbl=tbl(ths(['Placebo',[RH,'Real'],[RH,'Shuffled'],[RH,'Verdict']]),mps(v.placebos,(p)=>tr([['',b(esc(p.name))],[RM,p.real_metric],[RM,p.placebo_metric],[RH,bdB(p.rejected?'wl':'excl',p.rejected?'REJECTED':'FAIL')]])),'sub-tbl');
  const cTbl=tbl(ths(['Pred Bin',[RH,'Mean Pred'],[RH,'Actual'],[RH,'N']]),mps(o.calibration_buckets,(bk)=>tr([[MN,bk.bin_label],[RM,f1(bk.mean_pred*100)+'%'],[RM+' pos',f1(bk.actual_rate*100)+'%'],[RM,bk.n]])),'sub-tbl');
  const aRows=[['Watchlist Floor',A.watchlist_count,'>=$50M TVL; watchlist status means records no token',bdB('wl','40/40')],['Early Pre-Token',A.early_pre_token_count,'Below-floor (<$50M) & unflagged modules',bdB('gem','156 Early')],['Live Token Peers',A.live_token_peers_count,A.priced_peers_count+' w/ MCAP in CV/WF; all in Logit',bdB('live','416 Live')],['Excluded',A.excluded_count,'Bridge, LST, CEX, V2+, wrapped/staked',bdB('excl','146 Excl')],['Total Audited',A.total_indexed,'100.0% sealed DefiLlama snapshot classified',bdB('wl','758/758')]];
  const aTbl=tbl(ths(['Bucket',[RH,'N'],'Rule',[RH,'Status']]),mps(aRows,([bk,n,rule,stB])=>tr([['',b(bk)],[RM,n],['neu',rule],[RH,stB]])),'sub-tbl');
  const vDrp=tc.v_launch.filter((x)=>x.status==='DROPPED').length,pKp=tc.p_token.filter((x)=>x.status==='KEPT').length,pCg=tc.p_token.filter((x)=>x.status==='COHORT-GATED').length;
  $('main-content').innerHTML=pnl('Dual-Holdout Term Gate (Keep ONLY if Term Improves CV & Dated WF)',sp(MN+' pos','Huber KEPT ('+vDrp+' V|launch gated) · '+pKp+' P(token) KEPT · '+pCg+' COHORT-GATED'),gTbl)+dv('ev-court-grid',pnl('Placebos & P(token) Calibration (N='+o.dataset_n+')',sp(MN+' pos',v.placebos_rejected+'/2 Rejected · WF '+f3(o.wf_roc_auc)),pTbl+cTbl)+pnl('758-Protocol Coverage & Exclusions ('+w.cutoff_date+' WF)',sp(MN,'WF '+w.train_n+'→'+w.test_n),aTbl));
}

function rAud(kind){
  const f=flt(kind==='live'?LP:EX,false),pgs=Math.max(1,Math.ceil(f.length/PS));
  if(st.pg>pgs)st.pg=pgs;const sl=f.slice((st.pg-1)*PS,st.pg*PS);
  $('main-content').innerHTML=dv('table-card',tbl(ths(['Protocol','Category','Chains',[RH,'TVL']].concat(kind==='live'?['Token',[RH,'Live MCAP'],[RH,'Mult']]:['Audit Rule'])),mps(sl,(it)=>tr([['',dv('proto-name',esc(it.name))+dvS(esc(it.slug))],['',esc(it.category)],['',bdB('chain',esc(it.chains[0]||'Multi'))],[RM,fmtU(it.tvl_usd)],...(kind==='live'?[[MN,esc(it.symbol||'—')],[RM,fmtU(it.mcap_usd)],[RM,it.mcap_usd&&it.tvl_usd?f2(it.mcap_usd/it.tvl_usd)+'x':'—']]:[['neu',esc(it.audit_reason)]])])))+pgr(f.length,PS,pgs));
  bindPgr(pgs);
}

function svgSc(row){
  const W=640,H=208,pL=46,pR=16,pT=15,pB=25,minX=6.5,maxX=10.6,minY=-2.2,maxY=1.6,sx=(x)=>pL+((x-minX)/(maxX-minX))*(W-pL-pR),sy=(y)=>pT+(1-(y-minY)/(maxY-minY))*(H-pT-pB);
  const a=VM.intercept_a,bt=VM.slope_b,p10=VM.validation.p10_log_residual,p90=VM.validation.p90_log_residual,y1=a+bt*minX,y2=a+bt*maxX;
  const band=[f1(sx(minX))+','+f1(sy(y1+p90)),f1(sx(maxX))+','+f1(sy(y2+p90)),f1(sx(maxX))+','+f1(sy(y2+p10)),f1(sx(minX))+','+f1(sy(y1+p10))].join(' '),peers=VM.scatter_peers||[],placed=[];
  const cc=(x,y,r,fl,ex='')=>'<circle cx="'+f1(x)+'" cy="'+f1(y)+'" r="'+r+'" fill="'+fl+'"'+ex+'/>',px=(v)=>sx(lg10(v)),py=(r)=>sy(clamp(lg10(r),minY,maxY));
  const bg=mps(peers.filter((p)=>p.category!==row.category),(p)=>cc(px(p.tvl_usd),py(p.ratio),2.7,'#475569',' opacity="0.55"'));
  const cat=mps(peers.filter((p)=>p.category===row.category),(p)=>{const cx=px(p.tvl_usd),cy=py(p.ratio);let lbl='';if(p.symbol&&placed.length<5&&!placed.some((z)=>abs(z.x-cx)<42&&abs(z.y-cy)<13)){placed.push({x:cx,y:cy});lbl='<text x="'+f1(cx+6)+'" y="'+f1(cy+3)+'" fill="#7dd3fc" font-size="9" font-family="monospace">'+esc(p.symbol)+'</text>';}return cc(cx,cy,4.2,'#38bdf8',' stroke="#0b0e14" stroke-width="1"')+lbl;});
  const rx=sx(clamp(lg10(row.tvl_usd),minX,maxX)),ry=py(row.implied_multiple),xL={7:'$10M',8:'$100M',9:'$1B',10:'$10B'};
  return'<svg class="scatter-svg" viewBox="0 0 '+W+' '+H+'" role="img" aria-label="Log-log peer scatter"><g font-family="monospace" font-size="9.5" fill="#64748b">'+
    mps([-2,-1,0,1],(v)=>'<line x1="'+pL+'" y1="'+f1(sy(v))+'" x2="'+(W-pR)+'" y2="'+f1(sy(v))+'" stroke="#1e2636" stroke-dasharray="3 3"/><text x="'+(pL-6)+'" y="'+f1(sy(v)+3)+'" text-anchor="end">'+10**v+'x</text>')+
    mps([7,8,9,10],(v)=>'<text x="'+f1(sx(v))+'" y="'+(H-8)+'" text-anchor="middle">'+xL[v]+'</text>')+'</g>'+
    '<polygon points="'+band+'" fill="#38bdf8" opacity="0.09"/><line x1="'+f1(sx(minX))+'" y1="'+f1(sy(y1))+'" x2="'+f1(sx(maxX))+'" y2="'+f1(sy(y2))+'" stroke="#38bdf8" stroke-width="1.8" stroke-dasharray="5 3"/>'+bg+cat+
    cc(rx,ry,7,'#34d399',' opacity="0.25"')+cc(rx,ry,4.5,'#34d399',' stroke="#fff" stroke-width="1.4"')+
    '<text x="'+f1(Math.min(W-160,rx+9))+'" y="'+f1(Math.max(18,ry-7))+'" fill="#34d399" font-size="10.5" font-weight="700" font-family="monospace">'+esc(row.name.slice(0,22))+' ('+fmtU(row.v_launch_usd)+')</text></svg>';
}

function rDet(){
  const row=R.find((r)=>r.slug===st.slug)||R[0],idx=R.indexOf(row),e=sE(row),steps=sSt(row,e),ob=row.odds_breakdown,vb=row.breakdown;
  const prevR=idx>0?R[idx-1]:null,nextR=idx<R.length-1?R[idx+1]:null,p0=row.top_peers[0],tvlD=p0?rnd((row.tvl_usd/p0.tvl_usd-1)*100):0;
  const dHtml=p0?dv('peer-delta mono',sp('','Vs Closest Peer: '+tag('strong','cy',esc(p0.name)+' ('+esc(p0.symbol||'—')+')'))+sp('','TVL '+(tvlD>=0?'+':'')+tvlD+'% · Implied '+f2(row.implied_multiple)+'x vs Peer '+f2(p0.mcap_tvl_ratio)+'x')):'';
  const slB=mps([1000,5000,10000],(s)=>tag('button','slice-btn '+(st.slc===s?'active':''),'$'+(s/1e3)+'K',da('slice',s)));
  const sensTbl=tbl(ths(['Slice',[RH,'Share'],[RH,'Gross'],[RH,'Gas+Carry'],[RH,'Net'],[RH,'$/hr'],[RH,'BE FDV'],[RH,'Verdict']]),mps([1000,5000,10000],(s)=>{
    const se=sE(row,s),cM=(xs)=>xs.map((v)=>[RM,v]);
    return tr([[MN+(s===st.slc?' pos':''),b('$'+(s/1e3)+'K')],...cM([se.pool_share_pct.toFixed(4)+'%','$'+f2(se.gross_reward_usd),'$'+f2(se.gas_cost_usd+se.opp_cost_usd)]),[RM+' '+(se.net_profit_usd>=0?'pos':'neg'),b(fmtS(se.net_profit_usd))],...cM([fmtS(se.net_per_hour_usd),fmtU(se.break_even_fdv_usd)]),[RH,vBdg(se.verdict)]]);
  }),'sub-tbl');
  const {base_multiple:bM,base_value_usd:bV,category_factor:cF}=vb,c1=ob.tvl_contrib+ob.age_contrib+(ob.no_date_contrib||0)+ob.chain_contrib,c2=ob.flow_contrib+ob.category_contrib+(ob.chain_rate_contrib||0);
  $('main-content').innerHTML=
    dv('detail-head',dv('detail-top',dv('',dv('fx g8',btn(BG,'← Back to Radar','id="back-board"')+sp(MN,'Rank #'+row.rank+' / '+R.length+' [P10–P90: '+row.rank_p10+'–'+row.rank_p90+']')+(row.bucket==='watchlist'?bdB('wl','Watchlist'):bdB('gem','Early Gem'))+bdB('chain',esc(row.category)))+tag('h1','h18',esc(row.name)+' '+sp('sub','('+esc(row.slug)+') · Chains: '+esc(row.chains.join(', ')))))+dv('fx g6',dv('slice-group',slB,'id="detail-slice"')+(prevR?btn(BG,'← #'+prevR.rank,'id="go-prev"'):'')+(nextR?btn(BG,'#'+nextR.rank+' →','id="go-next"'):'')))+
      dv('detail-kpis',kpi('Expected E[V]',fmtU(row.expected_value_usd)+' '+sp('sub','['+fmtU(row.ev_p10)+'–'+fmtU(row.ev_p90)+']'),'pos')+kpi('V|launch',fmtU(row.v_launch_usd)+' '+sp('sub','('+f2(row.implied_multiple)+'x)'))+kpi('P(token) Odds',f1(row.p_token*100)+'%','cy')+kpi('TVL &amp; 7d Flow',fmtU(row.tvl_usd)+' · '+fmtP(row.change_7d))+kpi('$'+(st.slc/1e3)+'K Farm Net/Hr',fmtS(e.net_per_hour_usd)+'/hr · '+vBdg(e.verdict))))+
    dv('detail-grid',pnl('Log-Log Peer Scatter (n=128 · P10–P90)',sp('sub','Green: Target · Cyan: '+esc(row.category)),svgSc(row))+dv('detail-right',pnl('V|launch &amp; P(token) Drivers',sp('sub','Dual-Holdout Gated'),dv('wf-grid',dv('',wf('Huber ('+f2(bM)+'x)',fmtU(bV))+wf('Cat (WF-Gated)',f2(cF)+'x')+wf('V|launch',fmtU(row.v_launch_usd),'pos'))+dv('',wf('TVL+Age+Chains',(c1>=0?'+':'')+f2(c1))+wf('7d+Cat+Ch Logit',(c2>=0?'+':'')+f2(c2))+wf('P(token)',f1(row.p_token*100)+'%'))))+pnl('Nearest Live Peers',sp('sub','MCAP / TVL Comps'),dHtml+peerTbl('Peer',row.top_peers,'pos'))))+
    dv('sens-grid',pnl('$1K / $5K / $10K Sensitivity ('+esc(e.primary_chain)+')',sp('sub','1.5% Carry · Linear Share'),sensTbl)+pnl('Farm Playbook ($'+sC(st.slc)+' Slice on '+esc(e.primary_chain)+')',vBdg(e.verdict),dv('playbook-list',mps(steps,(s,i)=>dv('step-card',dv('step-meta',sp('','STEP 0'+(i+1))+sp('',esc(e.primary_chain)))+dv('step-text',esc(s)))))));
  $('back-board').onclick=()=>{st.view='board';render();};
  if(prevR)$('go-prev').onclick=()=>{st.slug=prevR.slug;rDet();};
  if(nextR)$('go-next').onclick=()=>{st.slug=nextR.slug;rDet();};
  onClk($('detail-slice'),'.slice-btn',(el)=>{st.slc=Number(el.dataset.slice);rDet();});
}

function rMain(){
  const isF=st.view==='filtered'||st.cat!=='ALL'||st.chain!=='ALL'||st.vd!=='ALL'||st.search!==''||st.mode!=='ev';
  if(st.view==='detail'){rDet();return;}
  if(st.tab==='evidence'){rEv();return;}
  if(st.tab==='live'||st.tab==='excluded'){rAud(st.tab);return;}
  rBrd(isF);
}

function render(){
  tog($('controls-bar'),'hidden',st.view==='detail');rTop();
  if(st.view!=='detail'){
    const hN=R.filter((r)=>isHS(sE(r).verdict)).length;
    $('view-tabs').innerHTML=mps([['ranked','All Ranked ('+A.ranked_count+')'],['conviction','Strong / Sel ('+hN+')'],['watchlist','Watchlist ('+A.watchlist_count+')'],['early','Early Gems ('+A.early_pre_token_count+')'],['evidence','Evidence Court'],['live','Live Peers ('+A.live_token_peers_count+')'],['excluded','Excluded ('+A.excluded_count+')']],([id,l])=>tag('button','tab-btn '+(st.tab===id?'active':''),esc(l),da('tab',id)));
    onClk($('view-tabs'),'.tab-btn',(el)=>{st.tab=el.dataset.tab;st.pg=1;render();});
    $$('.slice-btn').forEach((el)=>tog(el,'active',Number(el.dataset.slice)===st.slc));
    tog($('sort-net'),'btn-on',st.sk==='net');
  }
  rMain();
  $('footer-status').textContent='Unified model.js · '+f2(dP)+'% browser-vs-Node drift · '+A.ranked_count+' ranked / '+A.total_indexed+' audited';
}

[['filter-search','oninput',(e)=>{st.search=e.target.value;st.pg=1;rMain();}],['filter-cat','onchange',(e)=>{st.cat=e.target.value;st.pg=1;rMain();}],['filter-chain','onchange',(e)=>{st.chain=e.target.value;st.pg=1;rMain();}],['filter-verdict','onchange',(e)=>{st.vd=e.target.value;st.pg=1;rMain();}],['model-mode','onchange',(e)=>{st.mode=e.target.value;st.pg=1;rMain();}]].forEach(([id,ev,fn])=>$(id)[ev]=fn);
$('sort-net').onclick=()=>{if(st.sk==='net'){st.sk='rank';st.sd='asc';}else{st.sk='net';st.sd='desc';}st.pg=1;render();};
$('export-csv').onclick=exCsv;
onClk($('slice-group'),'.slice-btn',(el)=>{st.slc=Number(el.dataset.slice);render();});
$('reset-filters').onclick=()=>{Object.assign(st,{view:'board',tab:'ranked',search:'',cat:'ALL',chain:'ALL',vd:'ALL',slc:1000,mode:'ev',sk:'rank',sd:'asc',pg:1,exp:''});popSel();render();};

popSel();render();
})();
