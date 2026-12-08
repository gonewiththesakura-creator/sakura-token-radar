(function(root){'use strict';
const EXCL=new Set(['Bridge','Canonical Bridge','Cross Chain Bridge','Liquid Staking','Liquid Restaking','Restaked BTC','CEX','Stablecoin Wrapper']);
const VER=/\s(V\d+(\.\d+)?|v\d+(\.\d+)?|\d+\.\d+)$/,WORD=/\b(wrapped|staked|staking)\b/i,EXCH=/^(Binance|Coinbase|Bybit|Kraken|Bitget|OKX|Bitfinex|Gemini)\b/i;
const L2=new Set(['Base','Arbitrum','Optimism','Linea','Scroll','Blast','Mantle','Mode','Polygon','Monad','Sonic','Hyperliquid L1','Unichain','Ink','Abstract','MegaETH','Plasma','Berachain','Katana']);
const ALT=new Set(['Solana','Sui','Aptos','Sei','TON','Near','Avalanche','BNB','Binance']);
const clamp=(v,lo,hi)=>Math.max(lo,Math.min(hi,v)),sig=(z)=>1/(1+Math.exp(-clamp(z,-30,30))),logit=(p)=>{const c=clamp(p,1e-4,1-1e-4);return Math.log(c/(1-c));};
const med=(a)=>{if(!a.length)return 0;const s=[...a].sort((x,y)=>x-y),m=s.length>>1;return s.length&1?s[m]:(s[m-1]+s[m])/2;};
const quant=(a,q)=>{if(!a.length)return 0;const s=[...a].sort((x,y)=>x-y),p=clamp(q,0,1)*(s.length-1),l=Math.floor(p),h=Math.ceil(p);return l===h?s[l]:s[l]*(1-p+l)+s[h]*(p-l);};
const rng32=(sd)=>{let a=sd>>>0;return()=>{a=(a+0x6d2b79f5)>>>0;let t=Math.imul(a^(a>>>15),1|a);t=(t+Math.imul(t^(t>>>7),61|t))^t;return((t^(t>>>14))>>>0)/4294967296;};};
const shuf=(arr,sd)=>{const o=[...arr],r=rng32(sd);for(let i=o.length-1;i>0;i--){const j=Math.floor(r()*(i+1));[o[i],o[j]]=[o[j],o[i]];}return o;};
const ageDays=(asOf,d)=>{if(!d)return null;const x=(Date.parse(asOf+'T00:00:00Z')-Date.parse(d+'T00:00:00Z'))/864e5;return Number.isFinite(x)?Math.max(0,Math.round(x)):null;};

function classifySnapshot(snap){
  const wl=new Set(snap.watchlist),flM=Math.round(snap.floor_usd/1e6);
  return snap.protocols.map((p)=>{
    const ad=ageDays(snap.as_of,p.listed_at),tok=p.gecko_id!==null||p.symbol!==null||p.mcap_usd!==null;
    let bucket='early_pre_token',audit_reason='';
    if(tok){bucket='live_token_peers';audit_reason='Live token ('+(p.symbol||'gecko/mcap')+')'+(p.mcap_usd>0?' with MCAP':'');}
    else if(wl.has(p.slug)){bucket='watchlist';audit_reason='Watchlist (>=$'+flM+'M TVL, records no token)';}
    else if(p.category&&EXCL.has(p.category)){bucket='excluded_wrappers_bridges_versioned';audit_reason='Excluded category: '+p.category;}
    else if(VER.test(p.name)){bucket='excluded_wrappers_bridges_versioned';audit_reason='Excluded versioned deployment';}
    else if(WORD.test(p.name)){bucket='excluded_wrappers_bridges_versioned';audit_reason='Excluded wrapped/staked product';}
    else if(EXCH.test(p.name)){bucket='excluded_wrappers_bridges_versioned';audit_reason='Excluded exchange custody product';}
    else audit_reason=(p.tvl_usd>=snap.floor_usd?'Module >=$'+flM+'M':'Below-floor $'+(p.tvl_usd/1e6).toFixed(1)+'M')+' TVL, records no token';
    return{protocol:p,bucket,audit_reason,age_days:ad};
  });
}

function extractPricedPeers(cls){
  return cls.filter((c)=>c.bucket==='live_token_peers'&&c.protocol.mcap_usd>0&&c.protocol.tvl_usd>0).map((c)=>{
    const p=c.protocol;
    return{slug:p.slug,name:p.name,symbol:p.symbol,category:p.category||'Uncategorized',tvl_usd:p.tvl_usd,mcap_usd:p.mcap_usd,mcap_tvl_ratio:p.mcap_usd/p.tvl_usd,listed_at:p.listed_at,change_7d:p.change_7d,age_days:c.age_days,chain_count:Math.max(1,p.chains.length)};
  }).sort((u,v)=>(u.slug<v.slug?-1:u.slug>v.slug?1:0));
}

function fitHuberSizeCurve(rows){
  const xs=rows.map((p)=>Math.log10(p.tvl_usd)),ys=rows.map((p)=>Math.log10(p.mcap_usd/p.tvl_usd)),n=xs.length;
  const mx=xs.reduce((a,v)=>a+v,0)/n,my=ys.reduce((a,v)=>a+v,0)/n;
  let num=0,den=0;for(let i=0;i<n;i++){num+=(xs[i]-mx)*(ys[i]-my);den+=(xs[i]-mx)**2;}
  let b=den>0?num/den:-0.4,a=my-b*mx;
  for(let it=0;it<30;it++){
    const res=xs.map((x,i)=>ys[i]-(a+b*x)),k=1.345*(med(res.map(Math.abs))/0.6745||0.45);
    const w=res.map((r)=>(Math.abs(r)<=k?1:k/Math.abs(r))),sw=w.reduce((s,v)=>s+v,0);
    const wx=w.reduce((s,wi,i)=>s+wi*xs[i],0)/sw,wy=w.reduce((s,wi,i)=>s+wi*ys[i],0)/sw;
    let wn=0,wd=0;for(let i=0;i<n;i++){const dx=xs[i]-wx;wn+=w[i]*dx*(ys[i]-wy);wd+=w[i]*dx*dx;}
    if(wd>0){b=wn/wd;a=wy-b*wx;}
  }
  return{a,b};
}

function fitCategoryFactors(tr,a,b){
  const map=new Map();
  for(const p of tr){const r=Math.log10(p.mcap_usd/p.tvl_usd)-(a+b*Math.log10(p.tvl_usd)),arr=map.get(p.category);if(arr)arr.push(r);else map.set(p.category,[r]);}
  const out=new Map();
  for(const[c,vals]of[...map.entries()].sort((u,v)=>(u[0]<v[0]?-1:1))){const m=med(vals);out.set(c,{n:vals.length,medRes:m,factor:clamp(Math.pow(10,m*(vals.length/(vals.length+8))),0.65,1.55)});}
  return out;
}

function scoreVal(preds,act){
  const apes=preds.map((p,i)=>Math.abs(p-act[i])/act[i]),miss=preds.map((p,i)=>Math.max(p/act[i],act[i]/p)),ratios=preds.map((p,i)=>p/act[i]);
  const lr=preds.map((p,i)=>Math.log10(act[i])-Math.log10(p)),mse=lr.reduce((s,r)=>s+r*r,0)/lr.length;
  const la=act.map((v)=>Math.log10(v)),ma=la.reduce((s,v)=>s+v,0)/la.length,sst=la.reduce((s,v)=>s+(v-ma)**2,0),ssr=lr.reduce((s,r)=>s+r*r,0);
  return{median_ratio:+med(ratios).toFixed(4),median_miss:+med(miss).toFixed(3),mdape:+(med(apes)*100).toFixed(2),log_rmse:+Math.sqrt(mse).toFixed(4),r2:+clamp(1-ssr/sst,0,1).toFixed(4),logResiduals:lr};
}

function evalValCV(peers,useCat){
  const preds=[],act=[];
  for(let f=0;f<5;f++){
    const tr=peers.filter((_,i)=>i%5!==f),te=peers.filter((_,i)=>i%5===f),{a,b}=fitHuberSizeCurve(tr),cats=fitCategoryFactors(tr,a,b);
    for(const p of te){preds.push(p.tvl_usd*Math.pow(10,a+b*Math.log10(p.tvl_usd))*(useCat&&cats.get(p.category)?cats.get(p.category).factor:1));act.push(p.mcap_usd);}
  }
  return scoreVal(preds,act);
}

function solveLin(H,g){
  const m=g.length,A=H.map((r,i)=>[...r,g[i]]);
  for(let i=0;i<m;i++){
    let piv=i;for(let r=i+1;r<m;r++)if(Math.abs(A[r][i])>Math.abs(A[piv][i]))piv=r;
    [A[i],A[piv]]=[A[piv],A[i]];const d=A[i][i]||1e-9;
    for(let r=i+1;r<m;r++){const f=A[r][i]/d;for(let c=i;c<=m;c++)A[r][c]-=f*A[i][c];}
  }
  const x=new Array(m).fill(0);for(let i=m-1;i>=0;i--){let s=A[i][m];for(let c=i+1;c<m;c++)s-=A[i][c]*x[c];x[i]=s/(A[i][i]||1e-9);}
  return x;
}

const buildLogSamples=(cls)=>cls.filter((c)=>c.bucket!=='excluded_wrappers_bridges_versioned').map((c)=>{
  const p=c.protocol;return{slug:p.slug,y:c.bucket==='live_token_peers'?1:0,tvl_usd:p.tvl_usd,age_days:c.age_days,listed_at:p.listed_at,chain_count:Math.max(1,p.chains.length),change_7d:p.change_7d,category:p.category||'Uncategorized'};
}).sort((u,v)=>(u.slug<v.slug?-1:u.slug>v.slug?1:0));

function fitLogisticCore(train,lam,iters,initW){
  const gR=train.reduce((a,r)=>a+r.y,0)/train.length,ages=train.map((r)=>r.age_days).filter((v)=>v!==null),mA=ages.length?med(ages):365;
  const cats=new Map();for(const r of train){const c=cats.get(r.category)||{p:0,t:0};c.p+=r.y;c.t++;cats.set(r.category,c);}
  const feat=(r,tr)=>{const st=cats.get(r.category)||{p:0,t:0},rt=((tr?st.p-r.y:st.p)+8*gR)/((tr?st.t-1:st.t)+8);return[Math.log10(1+r.tvl_usd),Math.log10(1+(r.age_days!==null?r.age_days:mA)),Math.log10(1+r.chain_count),clamp(r.change_7d!==null?r.change_7d:0,-50,100),logit(rt)];};
  const rawX=train.map((r)=>feat(r,true)),d=rawX[0].length,mu=new Array(d).fill(0),sd=new Array(d).fill(0);
  for(const r of rawX)for(let j=0;j<d;j++)mu[j]+=r[j]/rawX.length;
  for(const r of rawX)for(let j=0;j<d;j++)sd[j]+=(r[j]-mu[j])**2/rawX.length;
  for(let j=0;j<d;j++)sd[j]=Math.sqrt(sd[j])||1;
  const X=rawX.map((r)=>[1,...r.map((v,j)=>(v-mu[j])/sd[j])]),w=initW?[...initW]:new Array(d+1).fill(0);
  if(!initW)w[0]=logit(gR);
  for(let it=0;it<(iters||25);it++){
    const g=new Array(d+1).fill(0),H=Array.from({length:d+1},()=>new Array(d+1).fill(0));
    for(let i=0;i<X.length;i++){const xi=X[i];let z=0;for(let j=0;j<=d;j++)z+=w[j]*xi[j];const p=sig(z),er=p-train[i].y,wt=p*(1-p)+1e-6;for(let j=0;j<=d;j++){g[j]+=er*xi[j];for(let k=0;k<=d;k++)H[j][k]+=wt*xi[j]*xi[k];}}
    for(let j=1;j<=d;j++){g[j]+=lam*w[j];H[j][j]+=lam;}
    const stp=solveLin(H,g);for(let j=0;j<=d;j++)w[j]-=stp[j];
  }
  return{w,predictRaw:(r)=>{const f=feat(r,false),zp=f.map((v,j)=>w[j+1]*((v-mu[j])/sd[j]));return{prob:sig(w[0]+zp.reduce((a,b)=>a+b,0)),zp};}};
}

function rocAuc(probs,ys){
  const pairs=probs.map((p,i)=>({p,y:ys[i]})).sort((a,b)=>b.p-a.p),tp=ys.filter((y)=>y===1).length,tn=ys.length-tp;
  if(!tp||!tn)return 0.5;let pos=0,sum=0;for(const x of pairs){if(x.y===1)pos++;else sum+=pos;}return sum/(tp*tn);
}

function fitOddsModel(cls){
  const samples=buildLogSamples(cls),lam=4.0,cvP=[],cvY=[];
  for(let f=0;f<5;f++){const m=fitLogisticCore(samples.filter((_,i)=>i%5!==f),lam,25);for(const r of samples.filter((_,i)=>i%5===f)){cvP.push(m.predictRaw(r).prob);cvY.push(r.y);}}
  const auc=rocAuc(cvP,cvY),brier=cvP.reduce((s,p,i)=>s+(p-cvY[i])**2,0)/cvP.length;
  const logLoss=-cvP.reduce((s,p,i)=>s+(cvY[i]*Math.log(clamp(p,1e-6,1))+(1-cvY[i])*Math.log(clamp(1-p,1e-6,1))),0)/cvP.length;
  const edges=[0,0.2,0.4,0.6,0.8,1.01],cals=[];
  for(let b=0;b<5;b++){
    const lo=edges[b],hi=edges[b+1],idx=[];for(let i=0;i<cvP.length;i++)if(cvP[i]>=lo&&cvP[i]<hi)idx.push(i);const n=idx.length;
    cals.push({bin_label:Math.round(lo*100)+'-'+Math.round(Math.min(1,hi)*100)+'%',mean_pred:+(n?idx.reduce((s,k)=>s+cvP[k],0)/n:(lo+Math.min(1,hi))/2).toFixed(3),actual_rate:+(n?idx.reduce((s,k)=>s+cvY[k],0)/n:0).toFixed(3),n});
  }
  const chrono=[...samples].sort((a,b)=>(a.listed_at||'0000-00-00').localeCompare(b.listed_at||'0000-00-00')||(a.slug<b.slug?-1:1));
  const cut=Math.floor(chrono.length*0.65),wfM=fitLogisticCore(chrono.slice(0,cut),lam,25),wfT=chrono.slice(cut);
  const wfAuc=rocAuc(wfT.map((r)=>wfM.predictRaw(r).prob),wfT.map((r)=>r.y)),full=fitLogisticCore(samples,lam,25),liveN=samples.filter((s)=>s.y===1).length;
  return{
    summary:{dataset_n:samples.length,live_count:liveN,pre_token_count:samples.length-liveN,lambda:lam,weights:{bias:+full.w[0].toFixed(4),log_tvl:+full.w[1].toFixed(4),log_age:+full.w[2].toFixed(4),log_chains:+full.w[3].toFixed(4),change_7d:+full.w[4].toFixed(4),cat_live_logit:+full.w[5].toFixed(4)},cv_roc_auc:+auc.toFixed(4),wf_roc_auc:+wfAuc.toFixed(4),cv_brier:+brier.toFixed(4),cv_log_loss:+logLoss.toFixed(4),calibration_buckets:cals},
    core:full,
    predictWithContribs:(item)=>{const p=item.protocol,{prob,zp}=full.predictRaw({slug:p.slug,y:item.bucket==='live_token_peers'?1:0,tvl_usd:p.tvl_usd,age_days:item.age_days,listed_at:p.listed_at,chain_count:Math.max(1,p.chains.length),change_7d:p.change_7d,category:p.category||'Uncategorized'});return{p_token:+clamp(prob,0.01,0.99).toFixed(4),contribs:{tvl_contrib:+zp[0].toFixed(3),age_contrib:+zp[1].toFixed(3),chain_contrib:+zp[2].toFixed(3),flow_contrib:+zp[3].toFixed(3),category_contrib:+zp[4].toFixed(3)}};}
  };
}

function runPlaceboTests(cls,peers,oddsSum){
  const samples=buildLogSamples(cls),shY=shuf(samples.map((s)=>s.y),101),shC=shuf(samples.map((s)=>s.change_7d),103);
  const p1=samples.map((s,i)=>({...s,y:shY[i],change_7d:shC[i]})),pr1=[],y1=[];
  for(let f=0;f<5;f++){const m=fitLogisticCore(p1.filter((_,i)=>i%5!==f),4.0,12);for(const r of p1.filter((_,i)=>i%5===f)){pr1.push(m.predictRaw(r).prob);y1.push(r.y);}}
  const p1Auc=rocAuc(pr1,y1),shM=shuf(peers.map((p)=>p.mcap_usd),202),p2=peers.map((p,i)=>({...p,mcap_usd:shM[i],mcap_tvl_ratio:shM[i]/p.tvl_usd}));
  const realV=evalValCV(peers,true),placV=evalValCV(p2,true);
  return[
    {name:'Shuffled Labels + 7d Flow',target:'P(token) ROC AUC',real_metric:+oddsSum.cv_roc_auc.toFixed(3),placebo_metric:+p1Auc.toFixed(3),rejected:p1Auc<0.58&&oddsSum.cv_roc_auc-p1Auc>0.2},
    {name:'Shuffled Peer Market Caps',target:'V|launch log-RMSE',real_metric:realV.log_rmse,placebo_metric:placV.log_rmse,rejected:placV.log_rmse>realV.log_rmse+0.05&&placV.r2<=0.05},
  ];
}

function runDualValidation(cls,oddsSum){
  const peers=extractPricedPeers(cls),base=evalValCV(peers,false),fin=evalValCV(peers,true);
  const chrono=[...peers].sort((a,b)=>(a.listed_at||'0000-00-00').localeCompare(b.listed_at||'0000-00-00')||(a.slug<b.slug?-1:1));
  const cut=Math.floor(chrono.length*0.65),wfTr=chrono.slice(0,cut),wfTe=chrono.slice(cut);
  const wfC=fitHuberSizeCurve(wfTr),wfCat=fitCategoryFactors(wfTr,wfC.a,wfC.b),navM=med(wfTr.map((p)=>p.mcap_usd/p.tvl_usd));
  const wfMod=scoreVal(wfTe.map((p)=>p.tvl_usd*Math.pow(10,wfC.a+wfC.b*Math.log10(p.tvl_usd))*(wfCat.get(p.category)?wfCat.get(p.category).factor:1)),wfTe.map((p)=>p.mcap_usd));
  const wfNav=scoreVal(wfTe.map((p)=>p.tvl_usd*navM),wfTe.map((p)=>p.mcap_usd)),placebos=runPlaceboTests(cls,peers,oddsSum);
  return{
    cv_folds:5,n_peers:peers.length,
    baseline:{median_ratio:base.median_ratio,mdape:base.mdape,log_rmse:base.log_rmse,r2:base.r2},
    final_cv:{median_ratio:fin.median_ratio,mdape:fin.mdape,log_rmse:fin.log_rmse,r2:fin.r2},
    walk_forward:{train_n:wfTr.length,test_n:wfTe.length,cutoff_date:wfTr[wfTr.length-1].listed_at||'2024-02-29',model_miss:wfMod.median_miss,naive_miss:wfNav.median_miss,model_log_rmse:wfMod.log_rmse,naive_log_rmse:wfNav.log_rmse,mdape:wfMod.mdape},
    p10_log_residual:+quant(fin.logResiduals,0.1).toFixed(4),p90_log_residual:+quant(fin.logResiduals,0.9).toFixed(4),
    placebos,placebos_rejected:placebos.filter((x)=>x.rejected).length,
  };
}

function fitValuationModel(cls,oddsSum){
  const peers=extractPricedPeers(cls),validation=runDualValidation(cls,oddsSum),{a,b}=fitHuberSizeCurve(peers),catMap=fitCategoryFactors(peers,a,b);
  const xs=peers.map((p)=>Math.log10(p.tvl_usd)),ys=peers.map((p)=>Math.log10(p.mcap_usd/p.tvl_usd)),my=ys.reduce((s,v)=>s+v,0)/ys.length;
  let ssr=0,sst=0;for(let i=0;i<xs.length;i++){ssr+=(ys[i]-(a+b*xs[i]))**2;sst+=(ys[i]-my)**2;}
  const catStats={};for(const[c,st]of catMap.entries())catStats[c]={n:st.n,median_log_residual:+st.medRes.toFixed(4),factor:+st.factor.toFixed(4)};
  return{intercept_a:+a.toFixed(6),slope_b:+b.toFixed(6),r_squared:+clamp(1-ssr/sst,0,1).toFixed(4),peer_count:peers.length,category_stats:catStats,all_priced_peers:[...peers].sort((u,v)=>v.mcap_usd-u.mcap_usd),validation};
}

function valueProtocol(item,model){
  const p=item.protocol,tvl=Math.max(p.tvl_usd,1),bM=Math.pow(10,model.intercept_a+model.slope_b*Math.log10(tvl)),bV=tvl*bM;
  const cf=p.category&&model.category_stats[p.category]?model.category_stats[p.category].factor:1.0,vL=Math.max(100000,Math.round(bV*cf));
  const same=model.all_priced_peers.filter((x)=>x.category===p.category),defi=model.all_priced_peers.filter((x)=>x.category!=='CEX'&&x.category!=='Canonical Bridge'&&x.category!=='Bridge');
  const pool=same.length>=2?same:defi.length>=3?defi:model.all_priced_peers,tLog=Math.log10(tvl);
  return{v_launch_usd:vL,implied_multiple:+(vL/tvl).toFixed(4),breakdown:{base_multiple:+bM.toFixed(4),base_value_usd:Math.round(bV),category_factor:+cf.toFixed(4)},top_peers:[...pool].sort((a,b)=>Math.abs(Math.log10(a.tvl_usd)-tLog)-Math.abs(Math.log10(b.tvl_usd)-tLog)||(a.slug<b.slug?-1:1)).slice(0,3)};
}

function runBootstrapRanks(cands,peers,cls,oddsM,ptR,ptE,reps){
  const B=reps||200,r=rng32(20261114),allS=buildLogSamples(cls),nP=peers.length,nS=allS.length;
  const cS=cands.map((c)=>({slug:c.protocol.slug,y:0,tvl_usd:c.protocol.tvl_usd,age_days:c.age_days,listed_at:c.protocol.listed_at,chain_count:Math.max(1,c.protocol.chains.length),change_7d:c.protocol.change_7d,category:c.protocol.category||'Uncategorized'}));
  const rArr=new Map(),eArr=new Map();for(const c of cands){rArr.set(c.protocol.slug,[]);eArr.set(c.protocol.slug,[]);}
  for(let b=0;b<B;b++){
    const bp=new Array(nP);for(let i=0;i<nP;i++)bp[i]=peers[Math.floor(r()*nP)];
    const cv=fitHuberSizeCurve(bp),cm=fitCategoryFactors(bp,cv.a,cv.b),bl=new Array(nS);for(let i=0;i<nS;i++)bl[i]=allS[Math.floor(r()*nS)];
    const ob=fitLogisticCore(bl,4.0,8,oddsM.core.w);
    const sc=cands.map((c,i)=>{const p=c.protocol,tvl=Math.max(p.tvl_usd,1),co=cm.get(p.category||'Uncategorized');return{slug:p.slug,ev:Math.round(Math.max(100000,tvl*Math.pow(10,cv.a+cv.b*Math.log10(tvl))*(co?co.factor:1))*clamp(ob.predictRaw(cS[i]).prob,0.01,0.99)),tvl};});
    sc.sort((u,v)=>v.ev-u.ev||v.tvl-u.tvl||(u.slug<v.slug?-1:1));
    for(let i=0;i<sc.length;i++){rArr.get(sc[i].slug).push(i+1);eArr.get(sc[i].slug).push(sc[i].ev);}
  }
  const out=new Map();
  for(const c of cands){const s=c.protocol.slug,pr=ptR.get(s),pe=ptE.get(s);out.set(s,{rank_p10:Math.min(pr,Math.round(quant(rArr.get(s),0.1))),rank_p90:Math.max(pr,Math.round(quant(rArr.get(s),0.9))),ev_p10:Math.min(pe,Math.round(quant(eArr.get(s),0.1))),ev_p90:Math.max(pe,Math.round(quant(eArr.get(s),0.9)))});}
  return out;
}

function gasProf(chains,S){
  const l2=chains.find((c)=>L2.has(c)),alt=chains.find((c)=>ALT.has(c)),pri=l2||alt||chains[0]||'Ethereum',tk='$'+S.toLocaleString('en-US');
  if(pri==='Ethereum')return{pri,tier:'l1_high',gas:24,cost:'$18-$28 L1 gas',tk,hint:'batch <12 gwei UTC (~$24 L1 gas)'};
  if(l2)return{pri:l2,tier:'l2_low',gas:1.2,cost:'$0.30-$1.20 L2 gas',tk,hint:'native '+l2+' (~$1.20 90d gas)'};
  return{pri,tier:'alt_low',gas:0.45,cost:'$0.10-$0.45 fees',tk,hint:'native '+pri+' (~$0.45 fees)'};
}

function computeFarmEconomics(item,evUsd,pTok,sliceUsd){
  const p=item.protocol,S=sliceUsd||1000,gp=gasProf(p.chains,S),cat=(p.category||'').toLowerCase();
  let ad=0.05,mult=1.7,hrs=2.0;
  if(/perp|derivatives|options|prediction/.test(cat)){ad=0.065;mult=2.8;hrs=3.5;}
  else if(cat.includes('dex')){ad=0.055;mult=2.6;hrs=3.2;}
  else if(/lending|cdp/.test(cat)){ad=0.055;mult=2.0;hrs=2.5;}
  else if(/rwa|basis|risk|allocator|yield/.test(cat)){ad=0.045;mult=1.3;hrs=1.5;}
  const share=S/(Math.max(p.tvl_usd,1)+S),gross=evUsd*ad*share*mult,opp=S*0.05*(90/365),net=gross-gp.gas-opp,hr=net/hrs;
  const beFdv=Math.round((gp.gas+opp)/(ad*share*mult*Math.max(pTok,0.01))),verdict=net>=25&&hr>=8?'Strong Farm':net>0&&hr>=2?'Selective':net>-8?'Watch':'Skip';
  return{slice_usd:S,primary_chain:gp.pri,gas_tier:gp.tier,pool_share_pct:+(share*100).toFixed(6),airdrop_pct:+(ad*100).toFixed(2),activity_mult:mult,gross_reward_usd:+gross.toFixed(2),gas_cost_usd:+gp.gas.toFixed(2),opp_cost_usd:+opp.toFixed(2),est_hours:hrs,net_profit_usd:+net.toFixed(2),net_per_hour_usd:+hr.toFixed(2),break_even_fdv_usd:beFdv,verdict};
}

const PLAN_RULES=[
  [/dex/,(n,c,g)=>['Seed '+g.tk+' LP on '+n+' ('+c+'); '+g.cost+', hold 30-60d (45 min).','Run 6-10 swaps ($75-$200) over 4 weeks ('+g.hint+'; ~$4-$14 total, 2.5 hrs).']],
  [/perp|derivatives|options/,(n,c,g)=>['Deposit '+g.tk+' USDC on '+n+' ('+c+'); clear $5K-$15K hedged volume in 30d (~$8-$20 + '+g.cost+', 2.5 hrs).','Hold LP or limit orders across 4 weekly epochs (72h dwell; '+g.hint+', 1 hr).']],
  [/lending|cdp/,(n,c,g)=>['Supply '+g.tk+' collateral on '+n+' ('+c+'), borrow 35% LTV stables for 45-90d ('+g.cost+', 45 min).','Re-size 10% every 14d over 3 checkpoints ('+g.hint+', 1.7 hrs).']],
  [/prediction/,(n,c,g)=>['Fund '+g.tk+' on '+n+' ('+c+'), place 8-12 limit orders across expiries in 30-60d (~$4-$12 + gas, 2.5 hrs).','Hold to settlement and claim weekly ('+g.cost+', 1 hr).']],
];

function buildFarmPlan(item,evUsd,pTok,econ){
  const p=item.protocol,gp=gasProf(p.chains,econ.slice_usd),cat=(p.category||'').toLowerCase(),fmtM=(v)=>(v>=1e9?'$'+(v/1e9).toFixed(2)+'B':'$'+(v/1e6).toFixed(1)+'M');
  const rule=PLAN_RULES.find(([re])=>re.test(cat));
  const[s1,s2]=rule?rule[1](p.name,gp.pri,gp):['Allocate '+gp.tk+' into '+p.name+' vault on '+gp.pri+' for 45-90d ('+gp.cost+', 30 min).','Roll or claim receipts every 14-21d across 2+ monthly snapshots ('+gp.hint+', 1 hr).'];
  const sg=econ.net_profit_usd>=0?'+':'-';
  const s3='At $'+econ.slice_usd.toLocaleString('en-US')+' ('+econ.pool_share_pct.toFixed(4)+'% share), 90d costs are $'+econ.gas_cost_usd.toFixed(2)+' gas + $'+econ.opp_cost_usd.toFixed(2)+' opp for '+sg+'$'+Math.abs(econ.net_profit_usd).toFixed(2)+' net ('+sg+'$'+Math.abs(econ.net_per_hour_usd).toFixed(2)+'/hr, BE FDV '+fmtM(econ.break_even_fdv_usd)+'): '+econ.verdict+'.';
  const s4=p.change_7d!==null&&p.change_7d<-5?'7d TVL '+p.change_7d.toFixed(1)+'%: stagger '+gp.tk+' in 2 tranches 7d apart ($0.50-$2 gas, 20 min) after pool check.':'E[V] '+fmtM(evUsd)+' ('+Math.round(pTok*100)+'% P(token)): audit dilution bi-weekly over 30-90d (15 min/check, <$'+econ.gas_cost_usd.toFixed(0)+' gas).';
  return[s1,s2,s3,s4].map((s)=>(s.length>590?s.slice(0,587)+'...':s));
}

function runRadarPipeline(snapshot,opts){
  const sliceUsd=(opts&&opts.sliceUsd)||1000,reps=opts&&opts.replicates!==undefined?opts.replicates:200;
  const cls=classifySnapshot(snapshot),oddsM=fitOddsModel(cls),valM=fitValuationModel(cls,oddsM.summary);
  const cands=cls.filter((c)=>c.bucket==='watchlist'||c.bucket==='early_pre_token'),live=cls.filter((c)=>c.bucket==='live_token_peers'),excl=cls.filter((c)=>c.bucket==='excluded_wrappers_bridges_versioned');
  const prelim=cands.map((item)=>{const val=valueProtocol(item,valM),odds=oddsM.predictWithContribs(item),ev=Math.max(10000,Math.round(val.v_launch_usd*odds.p_token)),econ=computeFarmEconomics(item,ev,odds.p_token,sliceUsd);return{item,val,odds,ev,econ,farmSteps:buildFarmPlan(item,ev,odds.p_token,econ),tvl:item.protocol.tvl_usd,slug:item.protocol.slug};}).sort((a,b)=>b.ev-a.ev||b.tvl-a.tvl||(a.slug<b.slug?-1:a.slug>b.slug?1:0));
  const ptR=new Map(),ptE=new Map();prelim.forEach((e,i)=>{ptR.set(e.slug,i+1);ptE.set(e.slug,e.ev);});
  const bootMap=runBootstrapRanks(cands,extractPricedPeers(cls),cls,oddsM,ptR,ptE,reps);
  const rows=prelim.map((e,i)=>{const p=e.item.protocol,bt=bootMap.get(p.slug);return{slug:p.slug,name:p.name,rank:i+1,rank_p10:bt.rank_p10,rank_p90:bt.rank_p90,implied_value_usd:e.ev,v_launch_usd:e.val.v_launch_usd,p_token:e.odds.p_token,expected_value_usd:e.ev,ev_p10:bt.ev_p10,ev_p90:bt.ev_p90,farm_steps:e.farmSteps,bucket:e.item.bucket==='watchlist'?'watchlist':'early_pre_token',category:p.category||'Uncategorized',chains:p.chains,tvl_usd:p.tvl_usd,change_7d:p.change_7d,listed_at:p.listed_at,age_days:e.item.age_days,implied_multiple:e.val.implied_multiple,audit_reason:e.item.audit_reason,breakdown:e.val.breakdown,odds_breakdown:e.odds.contribs,farm_economics:e.econ,top_peers:e.val.top_peers};});
  const wlN=cands.filter((c)=>c.bucket==='watchlist').length;
  return{as_of:snapshot.as_of,source:snapshot.source,floor_usd:snapshot.floor_usd,audit:{total_indexed:snapshot.protocols.length,watchlist_count:wlN,early_pre_token_count:cands.length-wlN,ranked_count:rows.length,live_token_peers_count:live.length,priced_peers_count:valM.peer_count,excluded_count:excl.length},model:{intercept_a:valM.intercept_a,slope_b:valM.slope_b,r_squared:valM.r_squared,peer_count:valM.peer_count,category_stats:valM.category_stats,validation:valM.validation,odds:oddsM.summary,scatter_peers:valM.all_priced_peers.map((p)=>({slug:p.slug,name:p.name,symbol:p.symbol,category:p.category,tvl_usd:p.tvl_usd,mcap_usd:p.mcap_usd,ratio:+p.mcap_tvl_ratio.toFixed(4)}))},rows,live_peers:live.map((c)=>({slug:c.protocol.slug,name:c.protocol.name,symbol:c.protocol.symbol,category:c.protocol.category||'Uncategorized',chains:c.protocol.chains,tvl_usd:c.protocol.tvl_usd,mcap_usd:c.protocol.mcap_usd,change_7d:c.protocol.change_7d,listed_at:c.protocol.listed_at,age_days:c.age_days,audit_reason:c.audit_reason})).sort((a,b)=>(b.mcap_usd||0)-(a.mcap_usd||0)||b.tvl_usd-a.tvl_usd||(a.slug<b.slug?-1:1)),excluded:excl.map((c)=>({slug:c.protocol.slug,name:c.protocol.name,category:c.protocol.category||'Uncategorized',chains:c.protocol.chains,tvl_usd:c.protocol.tvl_usd,change_7d:c.protocol.change_7d,listed_at:c.protocol.listed_at,audit_reason:c.audit_reason})).sort((a,b)=>b.tvl_usd-a.tvl_usd||(a.slug<b.slug?-1:1))};
}

const api={classifySnapshot,extractPricedPeers,fitHuberSizeCurve,fitCategoryFactors,fitValuationModel,fitOddsModel,runDualValidation,runPlaceboTests,runBootstrapRanks,computeFarmEconomics,buildFarmPlan,runRadarPipeline};
if(typeof module!=='undefined'&&module.exports)module.exports=api;if(root)root.SakuraRadarModel=api;
})(typeof globalThis!=='undefined'?globalThis:this);
