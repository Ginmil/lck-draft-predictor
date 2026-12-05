// Draft model shared by the backtest (node) and the dashboard (browser).
// Score of a candidate = product of feature terms raised to tuned weights.
const ORDER=[[0,'B'],[1,'B'],[0,'B'],[1,'B'],[0,'B'],[1,'B'],[0,'P'],[1,'P'],[1,'P'],[0,'P'],[0,'P'],[1,'P'],[1,'B'],[0,'B'],[1,'B'],[0,'B'],[1,'P'],[0,'P'],[0,'P'],[1,'P']];
const PHASE=i=>i<6?0:i<12?1:i<16?2:3;
const PICKIDX=[[6,9,10,17,18],[7,8,11,16,19]];
// Tuned by random search on 2025 games (scripts/backtest.js), tested on 2026.
// wExt: LPL/LEC games count 0.2 of an LCK game in the meta counters (best on 2025 validation).
// wPatch (same-patch frequency) tested and left off: the 9-day half-life already tracks the patch.
// wSerT/wSerO: bonus for champions this team / the opponent banned earlier in the same series.
// wH2H: what this team banned and picked against this specific opponent before.
const DEF={half:9,wPh:1.53,wTeam:0.9,wOpp:0.52,wRole:1.29,wSyn:1.42,wCnt:2.08,a:1.16,wPatch:0,patchM:20,wPl:0.42,plHalf:53,plB:0.28,wExt:0.2,wSerT:1.06,wSerO:0.25,wH2H:0.17,h2hM:1.95,h2hHalf:137,wTgt:0,tgtM:4,wThr:0};

function makeModel(nC,nT,P,nP){
  P=Object.assign({},DEF,P||{});
  const z=n=>new Float64Array(n);
  const S={P,nC,nT,day:null,ph:[0,1,2,3].map(()=>z(nC)),phN:z(4),
    tp:[...Array(nT)].map(()=>z(nC)),tb:[...Array(nT)].map(()=>z(nC)),tg:z(nT),
    vs:[...Array(nT)].map(()=>z(nC)), // picks made against team t (what opponents play into them)
    role:[...Array(nC)].map(()=>z(5)),pk:z(nC),pair:z(nC*nC),cnt:z(nC*nC),games:0,
    hb:new Float64Array(nT*nT*nC),hp:new Float64Array(nT*nT*nC),hg:new Float64Array(nT*nT),hDay:null,
    pp:new Map(),plDay:null,pl:[...Array(nP||0)].map(()=>z(nC)),plg:z(nP||0),
    plw:[...Array(nP||0)].map(()=>z(nC)),plr:[...Array(nP||0)].map(()=>z(nC)),plrg:z(nP||0),rDay:null,ptm:[...Array(nP||0)].map(()=>new Map()),patchOrder:[],ba:[...Array(nT)].map(()=>z(nC)),lb:z(nC),lg:0};
  return S;
}
function decayTo(S,day){
  if(S.day!==null&&day>S.day){
    const f=Math.pow(0.5,(day-S.day)/S.P.half);
    const m=a=>{for(let i=0;i<a.length;i++)a[i]*=f};
    S.ph.forEach(m);m(S.phN);S.tp.forEach(m);S.tb.forEach(m);S.vs.forEach(m);m(S.tg);m(S.pk);m(S.pair);m(S.cnt);
  }
  if(S.day===null||day>S.day)S.day=day;
  if(S.plDay!==null&&day>S.plDay){const f=Math.pow(0.5,(day-S.plDay)/S.P.plHalf);S.pl.forEach(a=>{for(let i=0;i<a.length;i++)a[i]*=f});for(let i=0;i<S.plg.length;i++)S.plg[i]*=f;
    S.plw.forEach(a=>{for(let i=0;i<a.length;i++)a[i]*=f});S.ba.forEach(a=>{for(let i=0;i<a.length;i++)a[i]*=f});for(let i=0;i<S.lb.length;i++)S.lb[i]*=f;S.lg*=f}
  if(S.plDay===null||day>S.plDay)S.plDay=day;
  if(S.P.wH2H&&S.hDay!==null&&day>S.hDay){const f=Math.pow(0.5,(day-S.hDay)/S.P.h2hHalf);for(const a of [S.hb,S.hp,S.hg])for(let i=0;i<a.length;i++)if(a[i])a[i]*=f}
  if(S.hDay===null||day>S.hDay)S.hDay=day;
  if(S.rDay!==null&&day>S.rDay){const f=Math.pow(0.5,(day-S.rDay)/14);S.plr.forEach(a=>{for(let i=0;i<a.length;i++)a[i]*=f});for(let i=0;i<S.plrg.length;i++)S.plrg[i]*=f}
  if(S.rDay===null||day>S.rDay)S.rDay=day;
}
// game: {t:[a,b], a:[20 ids|-1], roles:[[5 champ ids by role],[..]], day}
function update(S,g){
  decayTo(S,g.day);
  const nC=S.nC;
  // games from other leagues (g.ext) only feed the meta counters, scaled by wExt
  const ew=g.ext?S.P.wExt:1;if(!ew)return;
  g.a.forEach((c,i)=>{if(c<0)return;const ph=PHASE(i);S.ph[ph][c]+=ew;
    const [side,k]=ORDER[i];const t=g.t[side],o=g.t[1-side];
    if(g.ext){if(k==='P')S.pk[c]+=ew;return}
    if(k==='B')S.tb[t][c]+=1;else{S.tp[t][c]+=1;S.vs[o][c]+=1;S.pk[c]+=1}});
  for(let p=0;p<4;p++)S.phN[p]+=ew*(p===2?4:6);
  if(!g.ext){g.t.forEach(t=>S.tg[t]+=1);
    const nT=S.nT;for(let s=0;s<2;s++){const T=g.t[s],O=g.t[1-s],b=(T*nT+O)*nC;S.hg[T*nT+O]+=1;
      g.a.forEach((c,i)=>{if(c<0||ORDER[i][0]!==s)return;if(ORDER[i][1]==='B')S.hb[b+c]+=1;else S.hp[b+c]+=1})}}
  if(g.pt){if(!S.pp.has(g.pt)){S.pp.set(g.pt,{ph:[0,1,2,3].map(()=>new Float64Array(nC)),n:new Float64Array(4),pk:new Float64Array(nC),wn:new Float64Array(nC),pres:new Float64Array(nC),g:0});S.patchOrder.push(g.pt)}const q=S.pp.get(g.pt);
    q.g+=1;g.a.forEach((c,i)=>{if(c<0)return;q.pres[c]+=1;if(ORDER[i][1]==='P'){q.pk[c]+=1;if(g.w===ORDER[i][0]+1)q.wn[c]+=1}});
    g.a.forEach((c,i)=>{if(c>=0)q.ph[PHASE(i)][c]+=ew});for(let p=0;p<4;p++)q.n[p]+=ew*(p===2?4:6);}
  if(g.pl&&!g.ext)g.pl.forEach((ps,s)=>ps.forEach((p,r)=>{const c=g.roles[s][r];if(p>=0&&c>=0&&S.pl[p]){S.pl[p][c]+=1;S.plg[p]+=1;if(g.w===s+1)S.plw[p][c]+=1;S.plr[p][c]+=1;S.plrg[p]+=1;const t=g.t[s];S.ptm[p].set(t,(S.ptm[p].get(t)||0)+1)}}));
  // bans aimed at each team (target bans), against the league's per-game ban rate
  if(!g.ext){const seen=new Set();g.a.forEach((c,i)=>{if(c<0||ORDER[i][1]!=='B')return;S.ba[g.t[1-ORDER[i][0]]][c]+=1;seen.add(c)});seen.forEach(c=>S.lb[c]+=1);S.lg+=1;}
  g.roles.forEach(rs=>rs.forEach((c,r)=>{if(c>=0)S.role[c][r]+=ew}));
  for(let s=0;s<2;s++){const mine=g.roles[s],opp=g.roles[1-s];
    for(const a of mine)for(const b of mine)if(a>=0&&b>=0&&a!==b)S.pair[a*nC+b]+=ew;
    mine.forEach((a,r)=>{const b=opp[r];if(a>=0&&b>=0)S.cnt[a*nC+b]+=ew});}
  S.games+=ew;
}
// state: {t:[a,b], a:[ids so far], locked:Set of fearless-locked ids}
// returns [{c,p}] sorted, over every legal champion
function predict(S,st){
  const P=S.P,nC=S.nC,i=st.a.length;if(i>=20)return[];
  const [side,k]=ORDER[i],ph=PHASE(i),T=st.t[side],O=st.t[1-side];
  const used=new Set(st.a.filter(c=>c>=0));
  const mine=[],opp=[];
  st.a.forEach((c,j)=>{if(c<0||ORDER[j][1]!=='P')return;(ORDER[j][0]===side?mine:opp).push(c)});
  const rp=c=>{const r=S.role[c];const s=r[0]+r[1]+r[2]+r[3]+r[4]+P.a*5;return [0,1,2,3,4].map(x=>(r[x]+P.a)/s)};
  // roles still open for a team: subtract soft role mass of its picks
  const open=list=>{const o=[1,1,1,1,1];list.forEach(c=>{const p=rp(c);const best=p.indexOf(Math.max(...p));o[best]=Math.max(0,o[best]-1)});return o};
  const oMine=open(mine),oOpp=open(opp);
  const tg=Math.max(S.tg[T],1e-9),og=Math.max(S.tg[O],1e-9);
  const q=st.patch?S.pp.get(st.patch):null;
  // earlier games of the same series: which champions each of these two teams banned there
  const serT=new Set(),serO=new Set();
  if(st.prev)for(const h of st.prev){h.a.forEach((c,j)=>{if(c<0||ORDER[j][1]!=='B')return;const who=h.t[ORDER[j][0]];if(who===T)serT.add(c);else if(who===O)serO.add(c)})}
  const hgo=S.hg[T*S.nT+O],hbase=(T*S.nT+O)*nC;
  const poolOf=st.pl?((c,s,openR)=>{const r=rp(c);let v=0,w=0;for(let x=0;x<5;x++){const p=st.pl[s][x];const wt=r[x]*(openR[x]+0.05);w+=wt;
      v+=wt*(p>=0&&S.pl[p]?(S.pl[p][c]+P.plB)/(S.plg[p]+P.plB*20):1/20)}return v/w*20}):null;
  const out=[];let tot=0;
  const nLocked=st.locked?st.locked.size:0;
  // threat: a player's comfort on a champion times their (smoothed) win rate with it
  const threat=(c,s,openR)=>{if(!st.pl)return 0;const r=rp(c);let v=0,w=0;for(let x=0;x<5;x++){const p=st.pl[s][x];const wt=r[x]*(openR[x]+0.05);w+=wt;
      if(p>=0&&S.pl[p]){const n=S.pl[p][c];v+=wt*(n/(S.plg[p]+1))*((S.plw[p][c]+1)/(n+2))}}return Math.log(v/w+0.002)};
  // series state and roster changes
  const lastG=st.prev&&st.prev.length?st.prev[0]:null;const lostPrev=lastG?(lastG.t[lastG.w-1]===T?0:1):-1;const gameNo=st.prev?st.prev.length+1:1;
  const newcount=(s2,tm)=>{if(!st.pl)return -1;let n=0;for(const p of st.pl[s2])if(p<0||!S.ptm[p]||(S.ptm[p].get(tm)||0)<8)n++;return n};const newT=newcount(side,T),newO=newcount(1-side,O);
  for(let c=0;c<nC;c++){
    if(used.has(c)||(st.locked&&st.locked.has(c)))continue;
    // feature terms (logs); the hand-tuned score is their weighted sum
    const gsh=(S.ph[ph][c]+P.a)/(S.phN[ph]+P.a*nC);
    const fPh=Math.log(gsh);
    const fPatch=q?Math.log((q.ph[ph][c]+P.patchM*gsh)/(q.n[ph]+P.patchM)):0;
    const fPl=poolOf?Math.log(poolOf(c,k==='P'?side:1-side,k==='P'?oMine:oOpp)):0;
    const r=rp(c);let fTeam,fOpp,fH2H=0,fRole=0,fSyn=0,fCnt=0,fSerT=0,fSerO=0;
    if(k==='P'){
      fTeam=Math.log((S.tp[T][c]+P.a)/(tg+P.a*5));
      fOpp=Math.log((S.vs[O][c]+P.a)/(og+P.a*5)); // what works into this opponent
      {const tr=(S.tp[T][c]+P.a)/(tg+P.a*5);fH2H=Math.log((S.hp[hbase+c]+P.h2hM*tr)/(hgo+P.h2hM)/tr)}
      let fit=0;for(let x=0;x<5;x++)fit+=r[x]*oMine[x];fRole=Math.log(fit+0.02);
      let syn=0;for(const m of mine)syn+=Math.log((S.pair[c*nC+m]+P.a)/((S.pk[c]+1)*(S.pk[m]+1)/(S.games+1)*0.8+P.a));
      fSyn=mine.length?syn/mine.length:0;
      let cn=0;for(const m of opp)cn+=Math.log((S.cnt[c*nC+m]+P.a)/((S.pk[c]+1)*(S.pk[m]+1)/(S.games+1)*0.2+P.a));
      fCnt=opp.length?cn/opp.length:0;
    }else{
      fTeam=Math.log((S.tb[T][c]+P.a)/(tg+P.a*5));
      fOpp=Math.log((S.tp[O][c]+P.a)/(og+P.a*5)); // ban the opponent's comfort picks
      fSerT=serT.has(c)?1:0;fSerO=serO.has(c)?1:0;
      {const tr=(S.tb[T][c]+P.a)/(tg+P.a*5);fH2H=Math.log((S.hb[hbase+c]+P.h2hM*tr)/(hgo+P.h2hM)/tr)}
      if(ph===2){let fit=0;for(let x=0;x<5;x++)fit+=r[x]*oOpp[x];fRole=Math.log(fit+0.02);}
    }
    // patch strength: smoothed win rate on this patch (all leagues) and presence change vs the previous patch
    let fPWR=0,fPDelta=0;if(q){fPWR=(q.wn[c]+5)/(q.pk[c]+10)-0.5;const pi=S.patchOrder.indexOf(st.patch),qp=pi>0?S.pp.get(S.patchOrder[pi-1]):null;
      fPDelta=(q.pres[c]+1)/(q.g+5)-(qp?(qp.pres[c]+1)/(qp.g+5):(S.ph[0][c]+S.ph[1][c]+S.ph[2][c]+S.ph[3][c]+1)/(S.phN[0]/6+5))}
    // recent form: share of the relevant player's last few weeks on this champion
    let fForm=0;if(st.pl){const sd=k==='P'?side:1-side,openR=k==='P'?oMine:oOpp;let v=0,w=0;for(let x=0;x<5;x++){const p=st.pl[sd][x];const wt=r[x]*(openR[x]+0.05);w+=wt;if(p>=0&&S.plr[p])v+=wt*(S.plr[p][c]+0.1)/(S.plrg[p]+1)}fForm=Math.log(v/w+0.002)}
    let fTgt=0,fThr=0;
    if(k==='B'){const lr=(S.lb[c]+0.5)/(S.lg+1);const og2=S.tg[O]>0?S.tg[O]:0;fTgt=Math.log((S.ba[O][c]+P.tgtM*lr)/(og2+P.tgtM)/lr);fThr=threat(c,1-side,ph===2?oOpp:[1,1,1,1,1])}
    else fThr=threat(c,side,oMine);
    const ls=P.wTgt*fTgt+P.wThr*fThr+P.wPh*fPh+P.wPatch*fPatch+P.wPl*fPl+P.wTeam*fTeam+P.wOpp*fOpp+P.wH2H*fH2H+P.wRole*fRole+P.wSyn*fSyn+P.wCnt*fCnt+P.wSerT*fSerT+P.wSerO*fSerO;
    const o={c,s:ls};
    if(st.feat||S.gbm)o.f=[ls,fPh,fPatch,fPl,fTeam,fOpp,fH2H,fRole,fSyn,fCnt,fSerT,fSerO,i,k==='B'?1:0,ph,mine.length,opp.length,nLocked,
      Math.log((S.pk[c]+1)/(S.games+1)),...r,...oMine,...oOpp,st.blue==null?-1:(st.blue===side+1?1:0),fTgt,fThr,fPWR,fPDelta,fForm,lostPrev,gameNo,newT,newO];
    out.push(o);
  }
  const mx=Math.max(...out.map(o=>o.s));
  out.forEach(o=>{o.p=Math.exp(o.s-mx);tot+=o.p});
  out.forEach(o=>o.p/=tot);
  out.sort((x,y)=>y.p-x.p);
  // learned re-ranker: re-score the hand model's top candidates, keep their total probability
  const G=S.gbm&&S.gbm[k];
  if(G){const top=out.slice(0,G.topk),mass=top.reduce((a,o)=>a+o.p,0);
    top.forEach(o=>o.g=gbmScore(G,o.f)/G.T);const gm=Math.max(...top.map(o=>o.g));let gt=0;
    top.forEach(o=>{o.p=Math.exp(o.g-gm);gt+=o.p});top.forEach(o=>o.p=o.p/gt*mass);
    return top.sort((x,y)=>y.p-x.p).concat(out.slice(G.topk));}
  return out;
}
// Fearless: champions picked in earlier games of the same series
function seriesPrev(games,idx){const g=games[idx],out=[];for(let j=idx-1;j>=0&&j>=idx-12;j--){const h=games[j];if(h.m===g.m&&!h.ext)out.push(h)}return out}
function lockedFor(games,idx){
  const g=games[idx],L=new Set();if(!g.fearless)return L;
  for(let j=idx-1;j>=0&&j>=idx-6;j--){const h=games[j];if(h.m!==g.m)continue;
    h.a.forEach((c,i)=>{if(c>=0&&ORDER[i][1]==='P')L.add(c)})}
  return L;
}
const FEATURES=['hand','phase','patch','pool','team','opp','h2h','role','syn','cnt','serT','serO','turn','isBan','phaseNo','nMine','nOpp','nLocked','pickRate','r0','r1','r2','r3','r4','oM0','oM1','oM2','oM3','oM4','oO0','oO1','oO2','oO3','oO4','blue','tgt','threat','patchWR','patchDelta','form','lostPrev','gameNo','newT','newO'];
// LightGBM model dumped as compact arrays: each tree [split_feature[], threshold[], left[], right[], leaf_value[]]; child<0 means leaf ~child
function gbmScore(m,f){let s=0;for(const t of m.trees){let n=0;while(n>=0){const v=f[t[0][n]];n=(v<=t[1][n]||(v!==v&&t[5]&&t[5][n]))?t[2][n]:t[3][n]}s+=t[4][~n]}return s}
if(typeof module!=='undefined')module.exports={FEATURES,gbmScore,ORDER,PHASE,PICKIDX,DEF,makeModel,update,predict,lockedFor,seriesPrev};
