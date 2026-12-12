(function (root) {
 'use strict';

 const EXCL_CATS = new Set(['Bridge','Canonical Bridge','Cross Chain Bridge','Liquid Staking','Liquid Restaking','Restaked BTC','CEX','Stablecoin Wrapper']);
 const VER_RE = /\s(V\d+(\.\d+)?|v\d+(\.\d+)?|\d+\.\d+)$/, WORD_RE = /\b(wrapped|staked|staking)\b/i;
 const EXCH_RE = /^(Binance|Coinbase|Bybit|Kraken|Bitget|OKX|Bitfinex|Gemini)\b/i;
 const L2_SET = new Set(['Base','Arbitrum','Optimism','Linea','Scroll','Blast','Mantle','Mode','Polygon','Monad','Sonic','Hyperliquid L1','Unichain','Ink','Abstract','MegaETH','Plasma','Berachain','Katana']);
 const ALT_LOW = new Set(['Solana','Sui','Aptos','Sei','TON','Near','Avalanche','BNB','Binance']);
 const EX_B = 'excluded_wrappers_bridges_versioned', WL_B = 'watchlist', EP_B = 'early_pre_token', LT_B = 'live_token_peers';
 const ALL = ['tvl','age','chains','flow','cat','chRate','noDate'], NOAGE = ['tvl','chains','flow','cat','chRate'];

 const {log10:lg10,abs,round:rnd,max,min,floor:flr} = Math;
 const clamp = (v,lo,hi) => max(lo,min(hi,v)), sig = (z) => 1/(1+Math.exp(-clamp(z,-30,30)));
 const logit = (p) => { const c=clamp(p,1e-4,1-1e-4); return Math.log(c/(1-c)); };
 const sum = (a,fn) => a.reduce((s,v,i)=>s+(fn?fn(v,i):v),0);
 const zA = (n,fn) => (fn?Array.from({length:n},fn):new Array(n).fill(0)), rN = (x,k=4) => +x.toFixed(k);
 const catOf = (p) => p.category||'Uncategorized', cmpS = (u,v) => (u.slug<v.slug?-1:u.slug>v.slug?1:0);
 const predV = (tvl,a,b,cf=1) => tvl*10**(a+b*lg10(max(tvl,1)))*cf;

 const median = (a) => {
  if (!a.length) return 0;
  const s=[...a].sort((x,y)=>x-y), m=s.length>>1;
  return s.length&1?s[m]:(s[m-1]+s[m])/2;
 };
 const quantile = (a,q) => {
  if (!a.length) return 0;
  const s=[...a].sort((x,y)=>x-y), p=clamp(q,0,1)*(s.length-1), lo=flr(p), hi=Math.ceil(p);
  return lo===hi?s[lo]:s[lo]*(1-p+lo)+s[hi]*(p-lo);
 };
 const mulberry32 = (seed) => {
  let a=seed>>>0;
  return () => { a=(a+0x6d2b79f5)>>>0; let t=Math.imul(a^(a>>>15),1|a); t=(t+Math.imul(t^(t>>>7),61|t))^t; return ((t^(t>>>14))>>>0)/4294967296; };
 };
 const shuffleDet = (arr,seed) => {
  const out=[...arr], rng=mulberry32(seed);
  for (let i=out.length-1;i>0;i--) { const j=flr(rng()*(i+1)); [out[i],out[j]]=[out[j],out[i]]; }
  return out;
 };
 const ageDays = (asOf,listed) => {
  if (!listed) return null;
  const d=(Date.parse(asOf+'T00:00:00Z')-Date.parse(listed+'T00:00:00Z'))/864e5;
  return Number.isFinite(d)?max(0,rnd(d)):null;
 };

 // Audit all indexed protocols into 4 mutually exclusive buckets (100% coverage)
 function classifySnapshot(snap) {
  const wl=new Set(snap.watchlist), flM=rnd(snap.floor_usd/1e6);
  return snap.protocols.map((p) => {
   const ad=ageDays(snap.as_of,p.listed_at), tok=p.gecko_id!==null||p.symbol!==null||p.mcap_usd!==null;
   let bucket=EP_B, audit_reason='';
   const ex=(r)=>{ bucket=EX_B; audit_reason='Excluded '+r; };
   if (tok) { bucket=LT_B; audit_reason='Live token ('+(p.symbol||'gecko')+')'+(p.mcap_usd>0?' w/ MCAP':''); }
   else if (wl.has(p.slug)) { bucket=WL_B; audit_reason='Watchlist (>=$'+flM+'M TVL, records no token)'; }
   else if (p.category&&EXCL_CATS.has(p.category)) ex(p.category);
   else if (VER_RE.test(p.name)) ex('versioned V2+');
   else if (WORD_RE.test(p.name)) ex('wrapped/staked');
   else if (EXCH_RE.test(p.name)) ex('CEX product');
   else audit_reason=(p.tvl_usd>=snap.floor_usd?'Module >=$'+flM+'M':'Below-floor $'+(p.tvl_usd/1e6).toFixed(1)+'M')+' TVL, records no token';
   return {protocol:p,bucket,audit_reason,age_days:ad};
  });
 }

 function extractPricedPeers(cls) {
  return cls.filter((c)=>c.bucket===LT_B&&c.protocol.mcap_usd>0&&c.protocol.tvl_usd>0).map((c) => {
   const p=c.protocol;
   return {slug:p.slug,name:p.name,symbol:p.symbol,category:catOf(p),tvl_usd:p.tvl_usd,mcap_usd:p.mcap_usd,mcap_tvl_ratio:p.mcap_usd/p.tvl_usd,listed_at:p.listed_at,change_7d:p.change_7d,age_days:c.age_days,chain_count:max(1,p.chains.length)};
  }).sort(cmpS);
 }

 function fitHuber1D(xs,ys,kS=0.45) {
  const n=xs.length, mx=sum(xs)/n, my=sum(ys)/n;
  let num=0, den=0;
  for (let i=0;i<n;i++) { num+=(xs[i]-mx)*(ys[i]-my); den+=(xs[i]-mx)**2; }
  let b=den>0?num/den:-0.4, a=my-b*mx;
  for (let it=0;it<30;it++) {
   const res=xs.map((x,i)=>ys[i]-(a+b*x)), k=1.345*(median(res.map(abs))/0.6745||kS);
   const w=res.map((r)=>(abs(r)<=k?1:k/abs(r))), sw=sum(w), wx=sum(w,(wi,i)=>wi*xs[i])/sw, wy=sum(w,(wi,i)=>wi*ys[i])/sw;
   let wn=0, wd=0;
   for (let i=0;i<n;i++) { const dx=xs[i]-wx; wn+=w[i]*dx*(ys[i]-wy); wd+=w[i]*dx*dx; }
   if (wd>0) { b=wn/wd; a=wy-b*wx; }
  }
  return {a,b};
 }

 // Huber IRLS log-log size regression: log10(MCAP/TVL) = a + b * log10(TVL)
 const fitHuberSizeCurve = (rows) => fitHuber1D(rows.map((p)=>lg10(p.tvl_usd)),rows.map((p)=>lg10(p.mcap_usd/p.tvl_usd)),0.45);

 function fitCategoryFactors(train,a,b) {
  const map=new Map();
  for (const p of train) { const res=lg10(p.mcap_usd/p.tvl_usd)-(a+b*lg10(p.tvl_usd)), arr=map.get(p.category); if (arr) arr.push(res); else map.set(p.category,[res]); }
  const out=new Map();
  for (const [c,vals] of [...map.entries()].sort((u,v)=>(u[0]<v[0]?-1:1))) {
   const m=median(vals);
   out.set(c,{n:vals.length,medRes:m,factor:clamp(10**(m*(vals.length/(vals.length+8))),0.65,1.55)});
  }
  return out;
 }

 const scoreValuation = (preds,act) => {
  const apes=preds.map((p,i)=>abs(p-act[i])/act[i]), miss=preds.map((p,i)=>max(p/act[i],act[i]/p)), ratios=preds.map((p,i)=>p/act[i]);
  const lr=preds.map((p,i)=>lg10(act[i])-lg10(p)), ssr=sum(lr,(r)=>r*r), la=act.map(lg10), ma=sum(la)/la.length, sst=sum(la,(v)=>(v-ma)**2);
  return {median_ratio:rN(median(ratios)),median_miss:rN(median(miss),3),mdape:rN(median(apes)*100,2),log_rmse:rN(Math.sqrt(ssr/lr.length)),r2:rN(clamp(1-ssr/sst,0,1)),logResiduals:lr};
 };

 function evalVMode(tr,te,mode) {
  if (mode==='ratio') { const r=median(tr.map((p)=>p.mcap_usd/p.tvl_usd)); return te.map((p)=>p.tvl_usd*r); }
  if (mode==='const') { const m=median(tr.map((p)=>p.mcap_usd)); return te.map(()=>m); }
  const {a,b}=fitHuberSizeCurve(tr), base=(p)=>predV(p.tvl_usd,a,b,1);
  if (mode==='huber') return te.map(base);
  if (mode==='cat') { const cats=fitCategoryFactors(tr,a,b); return te.map((p)=>base(p)*(cats.get(p.category)?cats.get(p.category).factor:1)); }
  const xFn=mode==='chains'?(p)=>lg10(1+p.chain_count):(p)=>clamp(p.change_7d!==null?p.change_7d:0,-50,100);
  const f=fitHuber1D(tr.map(xFn),tr.map((p)=>lg10(p.mcap_usd)-lg10(base(p))),0.3);
  return te.map((p)=>base(p)*10**clamp(f.a+f.b*xFn(p),-0.35,0.35));
 }

 const evalValuationCV = (peers,mode='huber') => {
  const preds=[], act=[];
  for (let f=0;f<5;f++) { const tr=peers.filter((_,i)=>i%5!==f), te=peers.filter((_,i)=>i%5===f); preds.push(...evalVMode(tr,te,mode)); act.push(...te.map((p)=>p.mcap_usd)); }
  return scoreValuation(preds,act);
 };

 const solveLinear = (H,g) => {
  const m=g.length, A=H.map((r,i)=>[...r,g[i]]);
  for (let i=0;i<m;i++) {
   let piv=i; for (let r=i+1;r<m;r++) if (abs(A[r][i])>abs(A[piv][i])) piv=r;
   [A[i],A[piv]]=[A[piv],A[i]]; const d=A[i][i]||1e-9;
   for (let r=i+1;r<m;r++) { const f=A[r][i]/d; for (let c=i;c<=m;c++) A[r][c]-=f*A[i][c]; }
  }
  const x=zA(m); for (let i=m-1;i>=0;i--) { let s=A[i][m]; for (let c=i+1;c<m;c++) s-=A[i][c]*x[c]; x[i]=s/(A[i][i]||1e-9); }
  return x;
 };

 const toSamp = (c) => {
  const p=c.protocol;
  return {slug:p.slug,y:c.bucket===LT_B?1:0,tvl_usd:p.tvl_usd,age_days:c.age_days,listed_at:p.listed_at,chain_count:max(1,p.chains.length),chains:p.chains.length?p.chains.slice(0,5):['Other'],change_7d:p.change_7d,category:catOf(p)};
 };
 const buildLogSamples = (cls) => cls.filter((c)=>c.bucket!==EX_B).map(toSamp).sort(cmpS);

 // L2-regularized Newton-IRLS logistic fit over requested feature keys
 function fitLogisticCore(train,keys=ALL,lam=2.0,iters=25,initW=null) {
  const gR=sum(train,(r)=>r.y)/train.length, ages=train.map((r)=>r.age_days).filter((v)=>v!==null), mA=ages.length?median(ages):365;
  const cats=new Map(), chs=keys.includes('chRate')?new Map():null;
  for (const r of train) {
   const c=cats.get(r.category)||{p:0,t:0}; c.p+=r.y; c.t++; cats.set(r.category,c);
   if (chs) for (const ch of r.chains) { const x=chs.get(ch)||{p:0,t:0}; x.p+=r.y; x.t++; chs.set(ch,x); }
  }
  const sm=(mp,k,y,tr,kk)=>{ const s=mp.get(k)||{p:0,t:0}; return ((tr?s.p-y:s.p)+kk*gR)/((tr?s.t-1:s.t)+kk); };
  const feat=(r,tr)=>{
   const mp={
    tvl:lg10(1+r.tvl_usd),age:lg10(1+(r.age_days!==null?r.age_days:mA)),chains:lg10(1+r.chain_count),
    flow:clamp(r.change_7d!==null?r.change_7d:0,-50,100),cat:logit(sm(cats,r.category,r.y,tr,6)),
    chRate:chs?sum(r.chains,(ch)=>logit(sm(chs,ch,r.y,tr,8)))/r.chains.length:0,noDate:r.listed_at===null?1:0
   };
   return keys.map((k)=>mp[k]);
  };
  const rawX=train.map((r)=>feat(r,true)), d=rawX[0].length, mu=zA(d), sd=zA(d);
  for (let j=0;j<d;j++) { mu[j]=sum(rawX,(r)=>r[j])/rawX.length; sd[j]=Math.sqrt(sum(rawX,(r)=>(r[j]-mu[j])**2)/rawX.length)||1; }
  const X=rawX.map((r)=>[1,...r.map((v,j)=>(v-mu[j])/sd[j])]), w=initW?[...initW]:zA(d+1);
  if (!initW) w[0]=logit(gR);
  for (let it=0;it<iters;it++) {
   const g=zA(d+1), H=zA(d+1,()=>zA(d+1));
   for (let i=0;i<X.length;i++) {
    const xi=X[i]; let z=0; for (let j=0;j<=d;j++) z+=w[j]*xi[j];
    const p=sig(z), err=p-train[i].y, wt=p*(1-p)+1e-6;
    for (let j=0;j<=d;j++) { g[j]+=err*xi[j]; for (let k=0;k<=d;k++) H[j][k]+=wt*xi[j]*xi[k]; }
   }
   for (let j=1;j<=d;j++) { g[j]+=lam*w[j]; H[j][j]+=lam; }
   const step=solveLinear(H,g);
   for (let j=0;j<=d;j++) w[j]-=step[j];
  }
  return {w,predictRaw:(r)=>{ const f=feat(r,false), zp=f.map((v,j)=>w[j+1]*((v-mu[j])/sd[j])); return {prob:sig(w[0]+sum(zp)),zp}; }};
 }

 const rocAuc = (ps,ys) => {
  const pairs=ps.map((p,i)=>({p,y:ys[i]})).sort((a,b)=>b.p-a.p), tp=ys.filter((y)=>y===1).length, tn=ys.length-tp;
  if (!tp||!tn) return 0.5;
  let pos=0, acc=0; for (const x of pairs) { if (x.y===1) pos++; else acc+=pos; }
  return acc/(tp*tn);
 };
 const aucBr = (ps,ys) => ({auc:rocAuc(ps,ys),brier:sum(ps,(p,i)=>(p-ys[i])**2)/ps.length});

 const cvOddsPreds = (samples,iters=25,keys=ALL) => {
  const cvP=[], cvY=[];
  for (let f=0;f<5;f++) { const m=fitLogisticCore(samples.filter((_,i)=>i%5!==f),keys,2.0,iters); for (const r of samples.filter((_,i)=>i%5===f)) { cvP.push(m.predictRaw(r).prob); cvY.push(r.y); } }
  return {cvP,cvY,...aucBr(cvP,cvY)};
 };

 function evalOddsAblation(samples,wfTr,wfTe,bCv,bWf) {
  const wfS=(keys)=>{ const m=fitLogisticCore(wfTr,keys); return aucBr(wfTe.map((r)=>m.predictRaw(r).prob),wfTe.map((r)=>r.y)); };
  const sg=(v)=>(v>=0?'+':'')+v.toFixed(3);
  return [['tvl','log10(1+TVL)'],['age','log10(1+Age)'],['chains','log10(1+Chains)'],['flow','7d TVL Flow'],['cat','Category Live Rate'],['chRate','Chain Live Rate (<=5)'],['noDate','Missing Date Flag']].map(([k,term]) => {
   const cD=cvOddsPreds(samples,25,ALL.filter((x)=>x!==k)), dC=bCv.auc-cD.auc;
   if (k==='age'||k==='noDate') return {model:'P(token)',term,cv_metric:'dAUC '+sg(dC),wf_metric:k==='age'?wfS([...NOAGE,'age']).auc.toFixed(3)+' vs '+bWf.auc.toFixed(3):'n/a (dated WF)',status:'COHORT-GATED'};
   const wD=wfS(NOAGE.filter((x)=>x!==k)), dW=bWf.auc-wD.auc;
   return {model:'P(token)',term,cv_metric:'dAUC '+sg(dC),wf_metric:'dAUC '+sg(dW),status:dC>0?'KEPT':'DROPPED'};
  });
 }

 function fitOddsModel(cls) {
  const samples=buildLogSamples(cls), cvRes=cvOddsPreds(samples), {cvP,cvY,auc,brier}=cvRes;
  const logLoss=-sum(cvP,(p,i)=>cvY[i]*Math.log(clamp(p,1e-6,1))+(1-cvY[i])*Math.log(clamp(1-p,1e-6,1)))/cvP.length;
  const cals=[0,0.2,0.4,0.6,0.8].map((lo) => {
   const hi=lo+0.2+(lo>0.7?0.01:0), idx=[];
   for (let i=0;i<cvP.length;i++) if (cvP[i]>=lo&&cvP[i]<hi) idx.push(i);
   const n=idx.length;
   return {bin_label:rnd(lo*100)+'-'+rnd(min(1,hi)*100)+'%',mean_pred:rN(n?sum(idx,(k)=>cvP[k])/n:(lo+min(1,hi))/2,3),actual_rate:rN(n?sum(idx,(k)=>cvY[k])/n:0,3),n};
  });
  const chrono=samples.filter((s)=>s.listed_at!==null).sort((a,b)=>a.listed_at.localeCompare(b.listed_at)||cmpS(a,b));
  const cut=flr(chrono.length*0.65), wfTr=chrono.slice(0,cut), wfTe=chrono.slice(cut);
  const wfM=fitLogisticCore(wfTr,NOAGE), wfStat=aucBr(wfTe.map((r)=>wfM.predictRaw(r).prob),wfTe.map((r)=>r.y));
  const ablation=evalOddsAblation(samples,wfTr,wfTe,cvRes,wfStat), full=fitLogisticCore(samples), liveN=samples.filter((s)=>s.y===1).length, w=full.w;
  return {
   summary:{dataset_n:samples.length,live_count:liveN,pre_token_count:samples.length-liveN,lambda:2.0,weights:{bias:rN(w[0]),log_tvl:rN(w[1]),log_age:rN(w[2]),log_chains:rN(w[3]),change_7d:rN(w[4]),cat_live_logit:rN(w[5]),chain_live_logit:rN(w[6]),no_date:rN(w[7])},cv_roc_auc:rN(auc),wf_roc_auc:rN(wfStat.auc),cv_brier:rN(brier),wf_brier:rN(wfStat.brier),cv_log_loss:rN(logLoss),calibration_buckets:cals,ablation},
   core:full,
   predictWithContribs:(item)=>{
    const {prob,zp}=full.predictRaw(toSamp(item));
    return {p_token:rN(clamp(prob,0.01,0.99)),contribs:{tvl_contrib:rN(zp[0],3),age_contrib:rN(zp[1],3),chain_contrib:rN(zp[2],3),flow_contrib:rN(zp[3],3),category_contrib:rN(zp[4],3),chain_rate_contrib:rN(zp[5],3),no_date_contrib:rN(zp[6],3)}};
   },
  };
 }

 function runPlaceboTests(cls,peers,oddsSum,keepCat) {
  const samples=buildLogSamples(cls), shY=shuffleDet(samples.map((s)=>s.y),101), shC=shuffleDet(samples.map((s)=>s.change_7d),103);
  const {auc:p1Auc}=cvOddsPreds(samples.map((s,i)=>({...s,y:shY[i],change_7d:shC[i]})),12);
  const shM=shuffleDet(peers.map((p)=>p.mcap_usd),202), p2=peers.map((p,i)=>({...p,mcap_usd:shM[i],mcap_tvl_ratio:shM[i]/p.tvl_usd}));
  const mode=keepCat?'cat':'huber', realV=evalValuationCV(peers,mode), placV=evalValuationCV(p2,mode);
  return [
   {name:'Shuffled Labels + 7d Flow',target:'P(token) ROC AUC',real_metric:rN(oddsSum.cv_roc_auc,3),placebo_metric:rN(p1Auc,3),rejected:p1Auc<0.58&&oddsSum.cv_roc_auc-p1Auc>0.2},
   {name:'Shuffled Peer Market Caps',target:'V|launch log-RMSE',real_metric:realV.log_rmse,placebo_metric:placV.log_rmse,rejected:placV.log_rmse>realV.log_rmse+0.05&&placV.r2<=0.05},
  ];
 }

 // Dual-Holdout Gate: keep candidate V|launch term ONLY if it improves BOTH 5-fold CV and dated 65/35 WF
 function runVLaunchTermGate(peers) {
  const dated=peers.filter((p)=>p.listed_at!==null).sort((a,b)=>a.listed_at.localeCompare(b.listed_at)||cmpS(a,b));
  const cut=flr(dated.length*0.65), wfTr=dated.slice(0,cut), wfTe=dated.slice(cut), wfAct=wfTe.map((p)=>p.mcap_usd);
  const res=Object.fromEntries(['ratio','const','huber','cat','chains','flow7d'].map((m)=>[m,{cv:evalValuationCV(peers,m),wf:scoreValuation(evalVMode(wfTr,wfTe,m),wfAct)}]));
  const hub=res.huber, xm=(r)=>r.median_miss+'x ('+r.log_rmse+')';
  const rows=[['ratio','Base: Ratio-Median','BASELINE'],['const','Base: Const-Median','BASELINE'],['huber','Huber log(TVL)','KEPT'],['cat','+ Category (m=8)','GATE'],['chains','+ Chain Count','GATE'],['flow7d','+ 7d TVL Flow','GATE']].map(([m,term,kind]) => {
   const r=res[m], kp=kind==='GATE'&&r.cv.median_miss<hub.cv.median_miss&&r.wf.median_miss<hub.wf.median_miss&&r.cv.log_rmse<=hub.cv.log_rmse&&r.wf.log_rmse<=hub.wf.log_rmse;
   return {model:'V|launch',term,cv_metric:xm(r.cv),wf_metric:xm(r.wf),status:kind==='GATE'?(kp?'KEPT':'DROPPED'):kind};
  });
  const keepCat=rows[3].status==='KEPT';
  return {rBas:res.ratio,cBas:res.const,fin:keepCat?res.cat:hub,keepCat,wfTr,wfTe,rows};
 }

 function runDualValidation(cls,oddsSum) {
  const peers=extractPricedPeers(cls), g=runVLaunchTermGate(peers), placebos=runPlaceboTests(cls,peers,oddsSum,g.keepCat);
  const finCv=g.fin.cv, finWf=g.fin.wf, rCv=g.rBas.cv, rWf=g.rBas.wf;
  return {
   cv_folds:5,n_peers:peers.length,keep_category:g.keepCat,
   baseline:{median_ratio:rCv.median_ratio,median_miss:rCv.median_miss,mdape:rCv.mdape,log_rmse:rCv.log_rmse,r2:rCv.r2},
   final_cv:{median_ratio:finCv.median_ratio,median_miss:finCv.median_miss,mdape:finCv.mdape,log_rmse:finCv.log_rmse,r2:finCv.r2},
   walk_forward:{train_n:g.wfTr.length,test_n:g.wfTe.length,cutoff_date:g.wfTr[g.wfTr.length-1].listed_at||'2024-02-29',model_miss:finWf.median_miss,naive_miss:rWf.median_miss,const_miss:g.cBas.wf.median_miss,model_log_rmse:finWf.log_rmse,naive_log_rmse:rWf.log_rmse,mdape:finWf.mdape},
   p10_log_residual:rN(quantile(finCv.logResiduals,0.1)),p90_log_residual:rN(quantile(finCv.logResiduals,0.9)),
   placebos,placebos_rejected:placebos.filter((x)=>x.rejected).length,v_launch_gate_rows:g.rows,
  };
 }

 function fitValuationModel(cls,oddsSum) {
  const peers=extractPricedPeers(cls), validation=runDualValidation(cls,oddsSum), {a,b}=fitHuberSizeCurve(peers), catMap=fitCategoryFactors(peers,a,b);
  const xs=peers.map((p)=>lg10(p.tvl_usd)), ys=peers.map((p)=>lg10(p.mcap_usd/p.tvl_usd)), my=sum(ys)/ys.length;
  const ssr=sum(xs,(x,i)=>(ys[i]-(a+b*x))**2), sst=sum(ys,(y)=>(y-my)**2);
  const catStats={}; for (const [c,st] of catMap.entries()) catStats[c]={n:st.n,median_log_residual:rN(st.medRes),factor:validation.keep_category?rN(st.factor):1.0};
  return {intercept_a:rN(a,6),slope_b:rN(b,6),r_squared:rN(clamp(1-ssr/sst,0,1)),peer_count:peers.length,keep_category:validation.keep_category,category_stats:catStats,all_priced_peers:[...peers].sort((u,v)=>v.mcap_usd-u.mcap_usd),validation};
 }

 // Conditional launch valuation strictly following Dual-Holdout Term Gate (dropped terms zeroed)
 function predictVLaunch(item,model) {
  const p=item.protocol, tvl=max(p.tvl_usd,1), bV=predV(tvl,model.intercept_a,model.slope_b,1), bM=bV/tvl;
  const cf=model.keep_category&&p.category&&model.category_stats[p.category]?model.category_stats[p.category].factor:1.0, vL=max(1e5,rnd(bV*cf));
  const same=model.all_priced_peers.filter((x)=>x.category===p.category), defi=model.all_priced_peers.filter((x)=>!EXCL_CATS.has(x.category));
  const pool=same.length>=2?same:defi.length>=3?defi:model.all_priced_peers, tLog=lg10(tvl);
  return {v_launch_usd:vL,implied_multiple:rN(vL/tvl),breakdown:{base_multiple:rN(bM),base_value_usd:rnd(bV),category_factor:rN(cf)},top_peers:[...pool].sort((a,b)=>abs(lg10(a.tvl_usd)-tLog)-abs(lg10(b.tvl_usd)-tLog)||cmpS(a,b)).slice(0,3)};
 }

 function runBootstrapRanks(cands,peers,cls,oddsM,ptR,ptE,reps,keepCat) {
  const B=reps||200, rng=mulberry32(20261114), allS=buildLogSamples(cls), cS=cands.map(toSamp);
  const sampA=(arr)=>zA(arr.length,()=>arr[flr(rng()*arr.length)]), rA=cands.map(()=>[]), eA=cands.map(()=>[]);
  for (let b=0;b<B;b++) {
   const bp=sampA(peers), cv=fitHuberSizeCurve(bp), cm=keepCat?fitCategoryFactors(bp,cv.a,cv.b):null, ob=fitLogisticCore(sampA(allS),ALL,2.0,8,oddsM.core.w);
   const sc=cands.map((c,idx)=>{
    const p=c.protocol, tvl=max(p.tvl_usd,1), co=cm?cm.get(catOf(p)):null;
    return {idx,slug:p.slug,ev:rnd(max(1e5,predV(tvl,cv.a,cv.b,co?co.factor:1))*clamp(ob.predictRaw(cS[idx]).prob,0.01,0.99)),tvl};
   }).sort((u,v)=>v.ev-u.ev||v.tvl-u.tvl||cmpS(u,v));
   sc.forEach((x,rnk)=>{ rA[x.idx].push(rnk+1); eA[x.idx].push(x.ev); });
  }
  const out=new Map();
  cands.forEach((c,idx)=>{
   const s=c.protocol.slug, pr=ptR.get(s), pe=ptE.get(s);
   out.set(s,{rank_p10:min(pr,rnd(quantile(rA[idx],0.1))),rank_p90:max(pr,rnd(quantile(rA[idx],0.9))),ev_p10:min(pe,rnd(quantile(eA[idx],0.1))),ev_p90:max(pe,rnd(quantile(eA[idx],0.9)))});
  });
  return out;
 }

 const gasProfile = (chains,S) => {
  const l2=chains.find((c)=>L2_SET.has(c)), alt=chains.find((c)=>ALT_LOW.has(c)), pri=l2||alt||chains[0]||'Ethereum', tk='$'+S.toLocaleString('en-US');
  if (pri==='Ethereum') return {pri,tier:'l1_high',gas:24,cost:'$18-$28 L1 gas',tk,hint:'batch <12 gwei UTC (~$24 L1 gas)'};
  if (l2) return {pri:l2,tier:'l2_low',gas:1.2,cost:'$0.30-$1.20 L2 gas',tk,hint:'native '+l2+' (~$1.20 90d gas)'};
  return {pri,tier:'alt_low',gas:0.45,cost:'$0.10-$0.45 fees',tk,hint:'native '+pri+' (~$0.45 fees)'};
 };

 // Pro-rata pool share and 1.5% annualized net residual carry (native DeFi APY offsets 3.5% of 5% base)
 function computeFarmEconomics(item,evUsd,pTok,sliceUsd) {
  const p=item.protocol, S=sliceUsd||1000, gp=gasProfile(p.chains,S), cat=(p.category||'').toLowerCase();
  let ad=0.05, mult=1.7, hrs=2.0;
  if (/perp|derivatives|options|prediction/.test(cat)) { ad=0.065; mult=2.8; hrs=3.5; }
  else if (cat.includes('dex')) { ad=0.055; mult=2.6; hrs=3.2; }
  else if (/lending|cdp/.test(cat)) { ad=0.055; mult=2.0; hrs=2.5; }
  else if (/rwa|basis|risk|allocator|yield/.test(cat)) { ad=0.045; mult=1.3; hrs=1.5; }
  const share=S/(max(p.tvl_usd,1)+S), gross=evUsd*ad*share*mult, opp=S*0.015*(90/365), net=gross-gp.gas-opp, hr=net/hrs;
  const beFdv=rnd((gp.gas+opp)/(ad*share*mult*max(pTok,0.01)));
  const verdict=net>=20&&hr>=6?'Strong Farm':net>0&&hr>=1.0?'Selective':net>-4?'Watch':'Skip';
  return {slice_usd:S,primary_chain:gp.pri,gas_tier:gp.tier,pool_share_pct:rN(share*100,6),airdrop_pct:rN(ad*100,2),activity_mult:rN(mult,2),gross_reward_usd:rN(gross,2),gas_cost_usd:rN(gp.gas,2),opp_cost_usd:rN(opp,2),est_hours:hrs,net_profit_usd:rN(net,2),net_per_hour_usd:rN(hr,2),break_even_fdv_usd:beFdv,verdict};
 }

 const PLAN_RULES = [
  [/dex/,(n,c,g)=>['Seed '+g.tk+' LP on '+n+' ('+c+'); '+g.cost+', hold 30-60d (45m).','Run 6-10 swaps ($75-$200) over 4w ('+g.hint+'; ~$4-$14, 2.5h).']],
  [/perp|derivatives|options/,(n,c,g)=>['Deposit '+g.tk+' USDC on '+n+' ('+c+'); $5K-$15K hedged vol 30d (~$8-$20 + '+g.cost+', 2.5h).','Hold LP or limits across 4 epochs ('+g.hint+', 1h).']],
  [/lending|cdp/,(n,c,g)=>['Supply '+g.tk+' on '+n+' ('+c+'), borrow 35% LTV stables 45-90d ('+g.cost+', 45m).','Re-size 10% every 14d over 3 checks ('+g.hint+', 1.7h).']],
  [/prediction/,(n,c,g)=>['Fund '+g.tk+' on '+n+' ('+c+'), place 8-12 limits across expiries (~$4-$12 + gas, 2.5h).','Hold to settlement and claim weekly ('+g.cost+', 1h).']],
 ];

 function buildFarmPlan(item,evUsd,pTok,econ) {
  const p=item.protocol, gp=gasProfile(p.chains,econ.slice_usd), cat=(p.category||'').toLowerCase(), fmtM=(v)=>(v>=1e9?'$'+(v/1e9).toFixed(2)+'B':'$'+(v/1e6).toFixed(1)+'M');
  const rule=PLAN_RULES.find(([re])=>re.test(cat));
  const [s1,s2]=rule?rule[1](p.name,gp.pri,gp):['Allocate '+gp.tk+' into '+p.name+' vault on '+gp.pri+' for 45-90d ('+gp.cost+', 30m).','Roll receipts every 14-21d across 2+ snapshots ('+gp.hint+', 1h).'];
  const sg=econ.net_profit_usd>=0?'+':'-';
  const s3='At $'+econ.slice_usd.toLocaleString('en-US')+' ('+econ.pool_share_pct.toFixed(4)+'% share), 90d costs $'+econ.gas_cost_usd.toFixed(2)+' gas + $'+econ.opp_cost_usd.toFixed(2)+' carry -> '+sg+'$'+abs(econ.net_profit_usd).toFixed(2)+' net ('+sg+'$'+abs(econ.net_per_hour_usd).toFixed(2)+'/hr, BE FDV '+fmtM(econ.break_even_fdv_usd)+'): '+econ.verdict+'.';
  const s4=p.change_7d!==null&&p.change_7d<-5
   ?'7d TVL '+p.change_7d.toFixed(1)+'%: stagger '+gp.tk+' in 2 tranches 7d apart ($0.50-$2 gas, 20m).'
   :'E[V] '+fmtM(evUsd)+' ('+rnd(pTok*100)+'% P(token)): audit dilution bi-weekly (15m, <$'+max(1,rnd(econ.gas_cost_usd))+' gas).';
  return [s1,s2,s3,s4].map((s)=>(s.length>590?s.slice(0,587)+'...':s));
 }

 function runRadarPipeline(snapshot,opts) {
  const sliceUsd=(opts&&opts.sliceUsd)||1000, reps=opts&&opts.replicates!==undefined?opts.replicates:200;
  const cls=classifySnapshot(snapshot), oddsM=fitOddsModel(cls), valM=fitValuationModel(cls,oddsM.summary);
  const cands=cls.filter((c)=>c.bucket===WL_B||c.bucket===EP_B), live=cls.filter((c)=>c.bucket===LT_B), excl=cls.filter((c)=>c.bucket===EX_B);
  const prelim=cands.map((item)=>{
   const val=predictVLaunch(item,valM), odds=oddsM.predictWithContribs(item), ev=max(1e4,rnd(val.v_launch_usd*odds.p_token)), econ=computeFarmEconomics(item,ev,odds.p_token,sliceUsd);
   return {item,val,odds,ev,econ,farmSteps:buildFarmPlan(item,ev,odds.p_token,econ),tvl:item.protocol.tvl_usd,slug:item.protocol.slug};
  }).sort((a,b)=>b.ev-a.ev||b.tvl-a.tvl||cmpS(a,b));
  const ptR=new Map(), ptE=new Map(); prelim.forEach((e,i)=>{ ptR.set(e.slug,i+1); ptE.set(e.slug,e.ev); });
  const bootMap=runBootstrapRanks(cands,extractPricedPeers(cls),cls,oddsM,ptR,ptE,reps,valM.keep_category);
  const mM=(c)=>{ const p=c.protocol; return {slug:p.slug,name:p.name,category:catOf(p),chains:p.chains,tvl_usd:p.tvl_usd,change_7d:p.change_7d,listed_at:p.listed_at,audit_reason:c.audit_reason}; };
  const rows=prelim.map((e,i)=>{
   const p=e.item.protocol, bt=bootMap.get(p.slug);
   return {...mM(e.item),rank:i+1,rank_p10:bt.rank_p10,rank_p90:bt.rank_p90,implied_value_usd:e.ev,v_launch_usd:e.val.v_launch_usd,p_token:e.odds.p_token,expected_value_usd:e.ev,ev_p10:bt.ev_p10,ev_p90:bt.ev_p90,farm_steps:e.farmSteps,bucket:e.item.bucket===WL_B?WL_B:EP_B,age_days:e.item.age_days,implied_multiple:e.val.implied_multiple,breakdown:e.val.breakdown,odds_breakdown:e.odds.contribs,farm_economics:e.econ,top_peers:e.val.top_peers};
  });
  const wlN=cands.filter((c)=>c.bucket===WL_B).length;
  return {
   as_of:snapshot.as_of,source:snapshot.source,floor_usd:snapshot.floor_usd,
   audit:{total_indexed:snapshot.protocols.length,watchlist_count:wlN,early_pre_token_count:cands.length-wlN,ranked_count:rows.length,live_token_peers_count:live.length,priced_peers_count:valM.peer_count,excluded_count:excl.length},
   model:{intercept_a:valM.intercept_a,slope_b:valM.slope_b,r_squared:valM.r_squared,peer_count:valM.peer_count,keep_category:valM.keep_category,validation:valM.validation,odds:oddsM.summary,termCourt:{v_launch:valM.validation.v_launch_gate_rows,p_token:oddsM.summary.ablation},scatter_peers:valM.all_priced_peers.map((p)=>({slug:p.slug,name:p.name,symbol:p.symbol,category:p.category,tvl_usd:p.tvl_usd,mcap_usd:p.mcap_usd,ratio:rN(p.mcap_tvl_ratio)}))},
   rows,
   live_peers:live.map((c)=>({...mM(c),symbol:c.protocol.symbol,mcap_usd:c.protocol.mcap_usd,age_days:c.age_days})).sort((a,b)=>(b.mcap_usd||0)-(a.mcap_usd||0)||b.tvl_usd-a.tvl_usd||cmpS(a,b)),
   excluded:excl.map(mM).sort((a,b)=>b.tvl_usd-a.tvl_usd||cmpS(a,b)),
  };
 }

 const api={classifySnapshot,extractPricedPeers,fitHuberSizeCurve,fitCategoryFactors,fitValuationModel,predictVLaunch,valueProtocol:predictVLaunch,fitOddsModel,runDualValidation,runPlaceboTests,runBootstrapRanks,computeFarmEconomics,buildFarmPlan,runRadarPipeline};
 if (typeof module!=='undefined'&&module.exports) module.exports=api;
 if (root) root.SakuraRadarModel=api;
})(typeof globalThis!=='undefined'?globalThis:this);
