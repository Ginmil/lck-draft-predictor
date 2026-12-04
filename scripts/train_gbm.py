"""Train a LightGBM LambdaRank re-ranker on data/feat.bin; report LCK 2026 accuracy; dump compact trees.

usage: train_gbm.py [--final]   (--final also trains on 2026 for the dashboard)
"""
import json, sys
import numpy as np, lightgbm as lgb
meta = json.load(open("data/feat.json")); cols = meta["cols"]; nc = len(cols)
X = np.fromfile("data/feat.bin", dtype=np.float32).reshape(-1, nc)
qid, y, yr, F = X[:, 0].astype(int), X[:, 1], X[:, 2].astype(int), X[:, 3:]
feat = cols[3:]

def groups(mask):
    q = qid[mask]; _, cnt = np.unique(q, return_counts=True); return cnt  # rows are contiguous per query

def evaluate(model, mask, T=1.0):
    s = model.predict(F[mask]); q = qid[mask]; lab = y[mask]; isb = F[mask][:, feat.index("isBan")]
    res = {"B": [0, 0, 0, 0, 0.0], "P": [0, 0, 0, 0, 0.0]}  # n, top1, top5, top10, logloss
    starts = np.flatnonzero(np.r_[True, q[1:] != q[:-1]]); ends = np.r_[starts[1:], len(q)]
    for a, b in zip(starts, ends):
        k = "B" if isb[a] else "P"; r = res[k]; r[0] += 1
        if lab[a:b].max() == 0: continue  # actual not among candidates
        order = np.argsort(-s[a:b]); rank = int(np.flatnonzero(lab[a:b][order] == 1)[0])
        r[1] += rank < 1; r[2] += rank < 5; r[3] += rank < 10
        z = s[a:b] / T; z = z - z.max(); p = np.exp(z) / np.exp(z).sum(); r[4] -= np.log(p[lab[a:b] == 1][0] + 1e-12)
    return {k: {"n": int(v[0]), "top1": round(float(v[1]) / v[0], 4), "top5": round(float(v[2]) / v[0], 4), "top10": round(float(v[3]) / v[0], 4), "nll": round(float(v[4]) / v[0], 4)} for k, v in res.items() if v[0]}

# settings fixed before looking at 2026; one model for bans, one for picks
params = dict(objective="lambdarank", metric="ndcg", eval_at=[5], learning_rate=0.05, num_leaves=31,
              min_data_in_leaf=200, feature_fraction=0.8, bagging_fraction=0.8, bagging_freq=1, lambdarank_truncation_level=20,
              seed=7, deterministic=True, verbose=-1)
isb = F[:, feat.index("isBan")] == 1

class Hand:
    def predict(self, Z): return Z[:, feat.index("hand")]

def dump(model, T):
    out = []
    for t in model.dump_model()["tree_info"]:
        sf, th, L, R, lv, dl = [], [], [], [], [], []
        def walk(n):
            if "leaf_value" in n:
                lv.append(n["leaf_value"]); return ~(len(lv) - 1)
            i = len(sf); sf.append(n["split_feature"]); th.append(n["threshold"]); L.append(0); R.append(0); dl.append(1 if n.get("default_left") else 0)
            L[i] = walk(n["left_child"]); R[i] = walk(n["right_child"]); return i
        root = walk(t["tree_structure"])
        if root < 0:
            sf, th, L, R, dl = [0], [float("inf")], [root], [root], [1]
        out.append([sf, [round(float(x), 6) for x in th], L, R, [round(float(x), 6) for x in lv], dl])
    return {"T": T, "topk": meta["topk"], "trees": out}

result, models = {}, {}
for k, sel in (("B", isb), ("P", ~isb)):
    # train to mid-2025, stop on late 2025 (fearless era, like the test), test on 2026
    tr, va, te = (yr <= 202506) & sel, (yr > 202506) & (yr < 202601) & sel, (yr >= 202601) & sel
    m1 = lgb.train(params, lgb.Dataset(F[tr], y[tr], group=groups(tr)), 3000,
                   valid_sets=[lgb.Dataset(F[va], y[va], group=groups(va))], callbacks=[lgb.early_stopping(200, first_metric_only=True, verbose=False)])
    rounds = m1.best_iteration
    Ts = [0.3, 0.5, 0.7, 1.0, 1.5, 2.0]
    T = Ts[int(np.argmin([evaluate(m1, va, t)[k]["nll"] for t in Ts]))]
    trv = (yr < 202601) & sel
    m2 = lgb.train(params, lgb.Dataset(F[trv], y[trv], group=groups(trv)), int(rounds * 1.15))
    # use the re-ranker for this kind of turn only if it beats the hand model on the validation months
    vg, vh = evaluate(m1, va, T)[k], evaluate(Hand(), va)[k]
    use = vg["top5"] + vg["top10"] > vh["top5"] + vh["top10"]
    result[k] = {"use": bool(use), "val": {"gbm": vg, "hand": vh}, "rounds": rounds, "T": T, "gbm": evaluate(m2, te, T)[k], "hand": evaluate(Hand(), te)[k],
                 "top_features": [f for f, g in sorted(zip(feat, m2.feature_importance("gain")), key=lambda x: -x[1])[:8]]}
    final = m2
    if "--final" in sys.argv:
        final = lgb.train(params, lgb.Dataset(F[sel], y[sel], group=groups(sel)), int(rounds * 1.3))
    if use: models[k] = dump(final, T)
print(json.dumps(result, indent=1))
json.dump(models, open("data/gbm.json", "w"), separators=(",", ":"))
json.dump(result, open("data/gbm_eval.json", "w"), indent=1)
