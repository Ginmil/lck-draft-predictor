// Draft model shared by the backtest (node) and the dashboard (browser).
// Score of a candidate = product of feature terms raised to tuned weights.
const ORDER=[[0,'B'],[1,'B'],[0,'B'],[1,'B'],[0,'B'],[1,'B'],[0,'P'],[1,'P'],[1,'P'],[0,'P'],[0,'P'],[1,'P'],[1,'B'],[0,'B'],[1,'B'],[0,'B'],[1,'P'],[0,'P'],[0,'P'],[1,'P']];
const PHASE=i=>i<6?0:i<12?1:i<16?2:3;
const PICKIDX=[[6,9,10,17,18],[7,8,11,16,19]];
// Tuned by random search on 2025 games (scripts/backtest.js), tested on 2026.
// wExt: LPL/LEC games count 0.2 of an LCK game in the meta counters (best on 2025 validation).
// wPatch (same-patch frequency) tested and left off: the 9-day half-life already tracks the patch.
const DEF={half:9,wPh:1.53,wTeam:0.73,wOpp:0.52,wRole:1.47,wSyn:1.6,wCnt:1.66,a:1.16,wPatch:0,patchM:20,wPl:0.43,plHalf:53,plB:0.28,wExt:0.2};

function makeModel(nC,nT,P,nP){
  P=Object.assign({},DEF,P||{});
  const z=n=>new Float64Array(n);
  const S={P,nC,nT,day:null,ph:[0,1,2,3].map(()=>z(nC)),phN:z(4),
    tp:[...Array(nT)].map(()=>z(nC)),tb:[...Array(nT)].map(()=>z(nC)),tg:z(nT),
    vs:[...Array(nT)].map(()=>z(nC)), // picks made against team t (what opponents play into them)
    role:[...Array(nC)].map(()=>z(5)),pk:z(nC),pair:z(nC*nC),cnt:z(nC*nC),games:0,
    pp:new Map(),plDay:null,pl:[...Array(nP||0)].map(()=>z(nC)),plg:z(nP||0)};
  return S;
}
function decayTo(S,day){
  if(S.day!==null&&day>S.day){
    const f=Math.pow(0.5,(day-S.day)/S.P.half);
    const m=a=>{for(let i=0;i<a.length;i++)a[i]*=f};
    S.ph.forEach(m);m(S.phN);S.tp.forEach(m);S.tb.forEach(m);S.vs.forEach(m);m(S.tg);m(S.pk);m(S.pair);m(S.cnt);
  }
  if(S.day===null||day>S.day)S.day=day;
  if(S.plDay!==null&&day>S.plDay){const f=Math.pow(0.5,(day-S.plDay)/S.P.plHalf);S.pl.forEach(a=>{for(let i=0;i<a.length;i++)a[i]*=f});for(let i=0;i<S.plg.length;i++)S.plg[i]*=f}
  if(S.plDay===null||day>S.plDay)S.plDay=day;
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
  if(!g.ext)g.t.forEach(t=>S.tg[t]+=1);
  if(g.pt){if(!S.pp.has(g.pt))S.pp.set(g.pt,{ph:[0,1,2,3].map(()=>new Float64Array(nC)),n:new Float64Array(4)});const q=S.pp.get(g.pt);
    g.a.forEach((c,i)=>{if(c>=0)q.ph[PHASE(i)][c]+=ew});for(let p=0;p<4;p++)q.n[p]+=ew*(p===2?4:6);}
  if(g.pl)g.pl.forEach((ps,s)=>ps.forEach((p,r)=>{const c=g.roles[s][r];if(p>=0&&c>=0&&S.pl[p]){S.pl[p][c]+=1;S.plg[p]+=1}}));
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
  const poolOf=st.pl?((c,s,openR)=>{const r=rp(c);let v=0,w=0;for(let x=0;x<5;x++){const p=st.pl[s][x];const wt=r[x]*(openR[x]+0.05);w+=wt;
      v+=wt*(p>=0&&S.pl[p]?(S.pl[p][c]+P.plB)/(S.plg[p]+P.plB*20):1/20)}return v/w*20}):null;
  const out=[];let tot=0;
  for(let c=0;c<nC;c++){
    if(used.has(c)||(st.locked&&st.locked.has(c)))continue;
    const gsh=(S.ph[ph][c]+P.a)/(S.phN[ph]+P.a*nC);
    let ls=P.wPh*Math.log(gsh);
    if(P.wPatch&&q)ls+=P.wPatch*Math.log((q.ph[ph][c]+P.patchM*gsh)/(q.n[ph]+P.patchM));
    if(P.wPl&&poolOf){ls+=P.wPl*Math.log(poolOf(c,k==='P'?side:1-side,k==='P'?oMine:oOpp))}
    if(k==='P'){
      ls+=P.wTeam*Math.log((S.tp[T][c]+P.a)/(tg+P.a*5));
      ls+=P.wOpp*Math.log((S.vs[O][c]+P.a)/(og+P.a*5)); // what works into this opponent
      const r=rp(c);let fit=0;for(let x=0;x<5;x++)fit+=r[x]*oMine[x];ls+=P.wRole*Math.log(fit+0.02);
      let syn=0;for(const m of mine)syn+=Math.log((S.pair[c*nC+m]+P.a)/((S.pk[c]+1)*(S.pk[m]+1)/(S.games+1)*0.8+P.a));
      ls+=P.wSyn*(mine.length?syn/mine.length:0);
      let cn=0;for(const m of opp)cn+=Math.log((S.cnt[c*nC+m]+P.a)/((S.pk[c]+1)*(S.pk[m]+1)/(S.games+1)*0.2+P.a));
      ls+=P.wCnt*(opp.length?cn/opp.length:0);
    }else{
      ls+=P.wTeam*Math.log((S.tb[T][c]+P.a)/(tg+P.a*5));
      ls+=P.wOpp*Math.log((S.tp[O][c]+P.a)/(og+P.a*5)); // ban the opponent's comfort picks
      if(ph===2){const r=rp(c);let fit=0;for(let x=0;x<5;x++)fit+=r[x]*oOpp[x];ls+=P.wRole*Math.log(fit+0.02);}
    }
    out.push({c,s:ls});
  }
  const mx=Math.max(...out.map(o=>o.s));
  out.forEach(o=>{o.p=Math.exp(o.s-mx);tot+=o.p});
  out.forEach(o=>o.p/=tot);
  return out.sort((x,y)=>y.p-x.p);
}
// Fearless: champions picked in earlier games of the same series
function lockedFor(games,idx){
  const g=games[idx],L=new Set();if(!g.fearless)return L;
  for(let j=idx-1;j>=0&&j>=idx-6;j--){const h=games[j];if(h.m!==g.m)continue;
    h.a.forEach((c,i)=>{if(c>=0&&ORDER[i][1]==='P')L.add(c)})}
  return L;
}
if(typeof module!=='undefined')module.exports={ORDER,PHASE,PICKIDX,DEF,makeModel,update,predict,lockedFor};
