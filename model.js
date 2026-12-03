// Draft model shared by the backtest (node) and the dashboard (browser).
// Score of a candidate = product of feature terms raised to tuned weights.
const ORDER=[[0,'B'],[1,'B'],[0,'B'],[1,'B'],[0,'B'],[1,'B'],[0,'P'],[1,'P'],[1,'P'],[0,'P'],[0,'P'],[1,'P'],[1,'B'],[0,'B'],[1,'B'],[0,'B'],[1,'P'],[0,'P'],[0,'P'],[1,'P']];
const PHASE=i=>i<6?0:i<12?1:i<16?2:3;
const PICKIDX=[[6,9,10,17,18],[7,8,11,16,19]];
// Tuned by random search on 2025 games (scripts/backtest.js), tested on 2026.
const DEF={half:11,wPh:1.7,wTeam:0.84,wOpp:0.82,wRole:2.1,wSyn:0.5,wCnt:1.23,a:0.7};

function makeModel(nC,nT,P){
  P=Object.assign({},DEF,P||{});
  const z=n=>new Float64Array(n);
  const S={P,nC,nT,day:null,ph:[0,1,2,3].map(()=>z(nC)),phN:z(4),
    tp:[...Array(nT)].map(()=>z(nC)),tb:[...Array(nT)].map(()=>z(nC)),tg:z(nT),
    vs:[...Array(nT)].map(()=>z(nC)), // picks made against team t (what opponents play into them)
    role:[...Array(nC)].map(()=>z(5)),pk:z(nC),pair:z(nC*nC),cnt:z(nC*nC),games:0};
  return S;
}
function decayTo(S,day){
  if(S.day!==null&&day>S.day){
    const f=Math.pow(0.5,(day-S.day)/S.P.half);
    const m=a=>{for(let i=0;i<a.length;i++)a[i]*=f};
    S.ph.forEach(m);m(S.phN);S.tp.forEach(m);S.tb.forEach(m);S.vs.forEach(m);m(S.tg);m(S.pk);m(S.pair);m(S.cnt);
  }
  if(S.day===null||day>S.day)S.day=day;
}
// game: {t:[a,b], a:[20 ids|-1], roles:[[5 champ ids by role],[..]], day}
function update(S,g){
  decayTo(S,g.day);
  const nC=S.nC;
  g.a.forEach((c,i)=>{if(c<0)return;const ph=PHASE(i);S.ph[ph][c]+=1;
    const [side,k]=ORDER[i];const t=g.t[side],o=g.t[1-side];
    if(k==='B')S.tb[t][c]+=1;else{S.tp[t][c]+=1;S.vs[o][c]+=1;S.pk[c]+=1}});
  for(let p=0;p<4;p++)S.phN[p]+=p%2?6:(p===0?6:4);
  g.t.forEach(t=>S.tg[t]+=1);
  g.roles.forEach(rs=>rs.forEach((c,r)=>{if(c>=0)S.role[c][r]+=1}));
  for(let s=0;s<2;s++){const mine=g.roles[s],opp=g.roles[1-s];
    for(const a of mine)for(const b of mine)if(a>=0&&b>=0&&a!==b)S.pair[a*nC+b]+=1;
    mine.forEach((a,r)=>{const b=opp[r];if(a>=0&&b>=0)S.cnt[a*nC+b]+=1});}
  S.games++;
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
  const out=[];let tot=0;
  for(let c=0;c<nC;c++){
    if(used.has(c)||(st.locked&&st.locked.has(c)))continue;
    let ls=P.wPh*Math.log((S.ph[ph][c]+P.a)/(S.phN[ph]+P.a*nC));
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
