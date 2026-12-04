// Precompute 2026 backtest accuracy per draft slot for the dashboard.
const M=require('../model.js');const D=require('../data/games.json');const fs=require('fs');
const from=process.argv[2]||'2026-01-01';
const S=M.makeModel(D.champs.length,D.teams.length,undefined,(D.players||[]).length);
// the dashboard's pick re-ranker, trained on games before 2026 only (data/gbm_test.json), for an honest 2026 score
try{S.gbm=require('../data/gbm_test.json')}catch(e){}
const slot=[...Array(20)].map(()=>({n:0,t1:0,t5:0,t10:0}));
const tot={B:{n:0,t1:0,t5:0,t10:0},P:{n:0,t1:0,t5:0,t10:0}};
let games=0;
D.games.forEach((g,idx)=>{
  if(g.dt>=from&&!g.ext){games++;const locked=M.lockedFor(D.games,idx),prev=M.seriesPrev(D.games,idx);
    for(let i=0;i<20;i++){const c=g.a[i];if(c<0)continue;
      const rk=M.predict(S,{t:g.t,a:g.a.slice(0,i),locked,prev,patch:g.pt,pl:g.pl}).findIndex(o=>o.c===c);
      for(const o of [slot[i],tot[M.ORDER[i][1]]]){o.n++;if(rk===0)o.t1++;if(rk>=0&&rk<5)o.t5++;if(rk>=0&&rk<10)o.t10++;}}}
  M.update(S,g);});
const r=o=>({n:o.n,t1:+(o.t1/o.n).toFixed(3),t5:+(o.t5/o.n).toFixed(3),t10:+(o.t10/o.n).toFixed(3)});
const out={from,games,slots:slot.map(r),B:r(tot.B),P:r(tot.P),last:D.games.filter(g=>!g.ext).pop().dt,built:new Date().toISOString().slice(0,10)};
fs.writeFileSync('data/stats.json',JSON.stringify(out));console.log(JSON.stringify(out));
