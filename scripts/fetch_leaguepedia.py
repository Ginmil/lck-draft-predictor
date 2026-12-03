"""Fetch LCK pick/ban order from Leaguepedia (Cargo API) into data/lck_draft.csv.

Data: Leaguepedia (lol.fandom.com), CC BY-SA 3.0.
Columns: one row per game, a1..a20 = the 20 draft actions in standard tournament order
(Team1 = first-picking team). blue = 1 if Team1 played blue side.
"""
import csv, json, sys, time, urllib.parse, urllib.request

API = "https://lol.fandom.com/api.php"
# usage: fetch_leaguepedia.py [--league LPL] [--out data/x.csv] YEAR...
args = sys.argv[1:]
LEAGUE, OUT = "LCK", None
while args and args[0].startswith("--"):
    flag, val, args = args[0], args[1], args[2:]
    if flag == "--league": LEAGUE = val
    elif flag == "--out": OUT = val
OUT = OUT or ("data/lck_draft.csv" if LEAGUE == "LCK" else f"data/{LEAGUE.lower()}_draft.csv")
YEARS = args or ["2024", "2025", "2026"]
ORD = [("Team1","Ban",1),("Team2","Ban",1),("Team1","Ban",2),("Team2","Ban",2),("Team1","Ban",3),("Team2","Ban",3),
       ("Team1","Pick",1),("Team2","Pick",1),("Team2","Pick",2),("Team1","Pick",2),("Team1","Pick",3),("Team2","Pick",3),
       ("Team2","Ban",4),("Team1","Ban",4),("Team2","Ban",5),("Team1","Ban",5),
       ("Team2","Pick",4),("Team1","Pick",4),("Team1","Pick",5),("Team2","Pick",5)]
F = ["PB.Team1","PB.Team2","PB.Winner","PB.MatchId","PB.GameId","PB.OverviewPage",
     "PB.Team1PicksByRoleOrder","PB.Team2PicksByRoleOrder",
     "SG.Patch","SG.DateTime_UTC","SG.Team1","SG.N_GameInMatch"]
F += [f"PB.{t}{k}{i}" for t in ("Team1","Team2") for k in ("Ban","Pick") for i in range(1,6)]

def query(where, offset):
    params = {"action":"cargoquery","format":"json","limit":"500","offset":str(offset),
              "tables":"PicksAndBansS7=PB,ScoreboardGames=SG","join_on":"PB.GameId=SG.GameId",
              "fields":",".join(f"{x}={x.replace('.','_')}" for x in F),
              "where":where,"order_by":"SG.DateTime_UTC"}
    url = API + "?" + urllib.parse.urlencode(params)
    for attempt in range(8):
        req = urllib.request.Request(url, headers={"User-Agent":"lck-draft-predictor/1.0 (research script)"})
        with urllib.request.urlopen(req, timeout=60) as r:
            j = json.load(r)
        if "error" not in j:
            return [x["title"] for x in j["cargoquery"]]
        print("retry:", j["error"].get("code"), file=sys.stderr)
        time.sleep(15 * (attempt + 1))
    raise SystemExit("Leaguepedia kept refusing: " + json.dumps(j["error"]))

rows = []
for y in YEARS:
    off = 0
    while True:
        part = query(f'PB.OverviewPage LIKE "{LEAGUE}/{y} Season/%"', off)
        rows += part
        print(y, off, len(part), file=sys.stderr)
        if len(part) < 500: break
        off += 500
        time.sleep(5)
    time.sleep(5)

clean = lambda s: "" if (s or "").strip() in ("", "None", "Loss of Ban") else s.strip()
out = []
for r in rows:
    picks = {t:[clean(r.get(f"PB_{t}Pick{i}")) for i in range(1,6)] for t in ("Team1","Team2")}
    out.append({
        "game_id": r["PB_GameId"], "match": r["PB_MatchId"], "game": r.get("SG_N_GameInMatch") or "", "stage": r["PB_OverviewPage"],
        "date": (r.get("SG_DateTime_UTC") or "")[:16], "patch": r.get("SG_Patch") or "",
        "team1": r["PB_Team1"], "team2": r["PB_Team2"], "winner": r.get("PB_Winner") or "",
        "blue": 1 if r.get("SG_Team1") == r["PB_Team1"] else 2,
        **{f"a{i+1}": clean(r.get(f"PB_{t}{k}{n}")) for i,(t,k,n) in enumerate(ORD)},
        "roles1": r.get("PB_Team1PicksByRoleOrder") or "", "roles2": r.get("PB_Team2PicksByRoleOrder") or "",
    })
out.sort(key=lambda o: (o["date"], o["match"], o["game"]))
with open(OUT, "w", newline="", encoding="utf-8") as f:
    w = csv.DictWriter(f, fieldnames=list(out[0].keys())); w.writeheader(); w.writerows(out)
print("games:", len(out), file=sys.stderr)
