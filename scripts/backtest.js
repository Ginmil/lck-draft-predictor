// Chronological backtest: each game is predicted using only earlier games.
const M=require('../model.js');const D=require('../data/games.json');
function run(P,from,to){
  const S=M.makeModel(D.champs.length,D.teams.length,P,(D.players||[]).length);
  const acc={B:[0,0,0,0,0],P:[0,0,0,0,0]};// n, top1, top3, top5, top10
  D.games.forEach((g,idx)=>{
    if(g.dt>=from&&g.dt<to&&!g.ext){
      const locked=M.lockedFor(D.games,idx),prev=M.seriesPrev(D.games,idx);
      for(let i=0;i<20;i++){const c=g.a[i];if(c<0)continue;
        const pr=M.predict(S,{t:g.t,a:g.a.slice(0,i),locked,prev,patch:g.pt,pl:g.pl});const rk=pr.findIndex(o=>o.c===c);
        const k=M.ORDER[i][1];const A=acc[k];A[0]++;if(rk===0)A[1]++;if(rk>=0&&rk<3)A[2]++;if(rk>=0&&rk<5)A[3]++;if(rk>=0&&rk<10)A[4]++;}
    }
    if(g.dt<to)M.update(S,g);
  });
  const f=A=>({n:A[0],top1:A[1]/A[0],top3:A[2]/A[0],top5:A[3]/A[0],top10:A[4]/A[0]});
  return {B:f(acc.B),P:f(acc.P)};
}
module.exports={run};
if(require.main===module){
  const [from,to]=[process.argv[2]||'2026-01-01',process.argv[3]||'2027-01-01'];
  const base=run({wTeam:0,wOpp:0,wRole:0,wSyn:0,wCnt:0},from,to);
  const full=run(JSON.parse(process.argv[4]||'{}'),from,to);
  console.log(JSON.stringify({base,full},null,1));
}
