import json, numpy as np, lightgbm as lgb, sys
sys.argv=['x']; src=open('scripts/train_gbm.py').read(); exec(src.split('result, models = {}, {}')[0])
def score(e): return e["top1"]+e["top5"]+e["top10"]
def trial(drop, k, sel):
    keep=[i for i,f in enumerate(feat) if f not in drop]; Fk=F[:,keep]
    tr, va, te = (yr <= 202506) & sel, (yr > 202506) & (yr < 202601) & sel, (yr >= 202601) & sel
    m1 = lgb.train(params, lgb.Dataset(Fk[tr], y[tr], group=groups(tr)), 3000, valid_sets=[lgb.Dataset(Fk[va], y[va], group=groups(va))], callbacks=[lgb.early_stopping(200, first_metric_only=True, verbose=False)])
    trv=(yr < 202601) & sel; m2 = lgb.train(params, lgb.Dataset(Fk[trv], y[trv], group=groups(trv)), int(m1.best_iteration*1.15))
    class W:
        def __init__(s,m): s.m=m
        def predict(s,Z): return s.m.predict(Z[:,keep])
    return evaluate(W(m1), va)[k], evaluate(W(m2), te)[k]
G={"none":[], "patch":["patchWR","patchDelta"], "series":["lostPrev","gameNo"], "form":["form"], "roster":["newT","newO"], "allnew":["patchWR","patchDelta","lostPrev","gameNo","form","newT","newO"], "side":["blue"]}
for k, sel in (("B", isb), ("P", ~isb)):
    for name, drop in G.items():
        v,t = trial(drop,k,sel)
        print(k, "drop", name.ljust(7), "val", [round(v[m]*100,1) for m in ("top1","top5","top10")], round(score(v)*100,1), "| test", [round(t[m]*100,1) for m in ("top1","top5","top10")], flush=True)
