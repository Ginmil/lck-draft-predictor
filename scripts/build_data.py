"""data/lck_draft.csv -> data/games.json (compact, for the model and dashboard)."""
import csv, json, datetime, re
TEAM = {"BRION":"HANJIN BRION","OKSavingsBank BRION":"HANJIN BRION","HANJIN BRION":"HANJIN BRION",
        "DN Freecs":"DN SOOPers","Kwangdong Freecs":"DN SOOPers","DN SOOPers":"DN SOOPers",
        "DRX":"Kiwoom DRX","Kiwoom DRX":"Kiwoom DRX","Dplus Kia":"Dplus KIA","Dplus KIA":"Dplus KIA",
        "FearX":"BNK FEARX","BNK FEARX":"BNK FEARX"}
rows = list(csv.DictReader(open("data/lck_draft.csv", encoding="utf-8")))
for lg in ("lpl", "lec"):  # other leagues: used only as extra meta signal
    try:
        for r in csv.DictReader(open(f"data/{lg}_draft.csv", encoding="utf-8")):
            r["ext"] = lg.upper(); rows.append(r)
    except FileNotFoundError:
        pass
# who played each role, per game and team (optional file)
ROLES = {"Top": 0, "Jungle": 1, "Mid": 2, "Bot": 3, "Support": 4}
lineup, players = {}, {}
try:
    for p in csv.DictReader(open("data/lck_players.csv", encoding="utf-8")):
        r = ROLES.get(p["role"])
        if r is None or not p["player"]: continue
        lineup.setdefault((p["game_id"], p["team"]), [-1] * 5)[r] = players.setdefault(p["player"], len(players))
except FileNotFoundError:
    pass
# fill missing dates from the same match, else from the stage's neighbouring games
bymatch = {}
for r in rows:
    if r["date"]: bymatch.setdefault(r["match"], r["date"])
for r in rows:
    if not r["date"]: r["date"] = bymatch.get(r["match"], "")
def gnum(r):
    m = re.search(r"_(\d+)$", r["match"]); return int(r["game"] or 0)
rows = [r for r in rows if r["date"]]
rows.sort(key=lambda r: (r["date"], r["match"], int(r["game"] or 0)))
champs, teams = {}, {}
cid = lambda c: -1 if not c else champs.setdefault(c, len(champs))
tid = lambda t: teams.setdefault(TEAM.get(t, t), len(teams))
d0 = datetime.date(2024, 1, 1)
games = []
for r in rows:
    a = [cid(r[f"a{i}"]) for i in range(1, 21)]
    roles = []
    for k in ("roles1", "roles2"):
        rs = [cid(x.strip()) for x in r[k].split(",")] if r[k] else []
        roles.append((rs + [-1] * 5)[:5])
    day = (datetime.date.fromisoformat(r["date"][:10]) - d0).days
    stage = r["stage"].split("/", 1)[1] if not r.get("ext") else r["stage"]
    games.append({"m": r["match"] if r.get("ext") else r["match"].split("/", 1)[1], "g": int(r["game"] or 0), "st": stage, "day": day,
                  "dt": r["date"][:10], "pt": r["patch"], "t": [tid(r["team1"]), tid(r["team2"])],
                  "w": int(r["winner"] or 0), "blue": int(r["blue"]), "a": a, "roles": roles,
                  "pl": [lineup.get((r.get("game_id", ""), r[k]), [-1] * 5) for k in ("team1", "team2")],
                  **({"ext": r["ext"]} if r.get("ext") else {}),
                  "fearless": 1 if day >= (datetime.date(2025, 1, 1) - d0).days else 0})
json.dump({"champs": list(champs), "teams": list(teams), "players": list(players), "games": games},
          open("data/games.json", "w", encoding="utf-8"), ensure_ascii=False, separators=(",", ":"))
print(sum(1 for g in games if not g.get("ext")), "LCK games,", sum(1 for g in games if g.get("ext")), "other,", len(champs), "champs,", len(players), "players,", sum(1 for g in games if -1 not in g["pl"][0] + g["pl"][1]), "games with full lineups")
