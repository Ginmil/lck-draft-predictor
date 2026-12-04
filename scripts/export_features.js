// Export per-turn candidate features for training a ranking model.
// Each LCK game is featurized with the model state from earlier games only.
// Output: data/feat.bin (float32 rows: [qid, label, year, ...features]) and data/feat.json (meta).
const M=require('../model.js');const D=require('../data/games.json');const fs=require('fs');
const TOPK=+(process.argv[2]||40), FROM=process.argv[3]||'2024-03-01';
const S=M.makeModel(D.champs.length,D.teams.length,undefined,D.players.length);
const nF=M.FEATURES.length, rows=[];let q=0,miss=0,tot=0;
D.games.forEach((g,idx)=>{
  if(!g.ext&&g.dt>=FROM){const locked=M.lockedFor(D.games,idx),prev=M.seriesPrev(D.games,idx),yr=+g.dt.slice(0,7).replace('-','');
    for(let i=0;i<20;i++){const c=g.a[i];if(c<0)continue;
      const pr=M.predict(S,{t:g.t,a:g.a.slice(0,i),locked,prev,patch:g.pt,pl:g.pl,blue:g.blue,feat:true});
      let cand=pr.slice(0,TOPK);tot++;if(!cand.some(o=>o.c===c)){miss++;const o=pr.find(o=>o.c===c);if(o)cand=cand.concat([o]);}
      for(const o of cand)rows.push([q,o.c===c?1:0,yr,...o.f]);q++;}}
  M.update(S,g);
});
const buf=new Float32Array(rows.length*(nF+3));rows.forEach((r,j)=>buf.set(r,j*(nF+3)));
fs.writeFileSync('data/feat.bin',Buffer.from(buf.buffer));
fs.writeFileSync('data/feat.json',JSON.stringify({cols:['qid','label','yyyymm',...M.FEATURES],rows:rows.length,queries:q,topk:TOPK,outsideTopk:miss/tot}));
console.log(rows.length,'rows',q,'turns','actual outside hand top',TOPK,':',(miss/tot*100).toFixed(1)+'%');
