"""Fetch who played which champion in each LCK game (Leaguepedia ScoreboardPlayers) into data/lck_players.csv."""
import csv, json, sys, time, urllib.parse, urllib.request
API = "https://lol.fandom.com/api.php"
YEARS = sys.argv[1:] or ["2024", "2025", "2026"]
F = ["SP.GameId", "SP.Link", "SP.Team", "SP.Champion", "SP.IngameRole", "SP.Role"]

def query(where, offset):
    params = {"action": "cargoquery", "format": "json", "limit": "500", "offset": str(offset),
              "tables": "ScoreboardPlayers=SP", "fields": ",".join(f"{x}={x.replace('.', '_')}" for x in F),
              "where": where, "order_by": "SP.GameId,SP.Team,SP.Role"}
    url = API + "?" + urllib.parse.urlencode(params)
    for attempt in range(8):
        req = urllib.request.Request(url, headers={"User-Agent": "lck-draft-predictor/1.0 (research script)"})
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
        part = query(f'SP.OverviewPage LIKE "LCK/{y} Season/%"', off)
        rows += part
        print(y, off, len(part), file=sys.stderr)
        if len(part) < 500: break
        off += 500
        time.sleep(4)
    time.sleep(4)
with open("data/lck_players.csv", "w", newline="", encoding="utf-8") as f:
    w = csv.writer(f); w.writerow(["game_id", "player", "team", "champion", "role"])
    for r in rows:
        w.writerow([r["SP_GameId"], r["SP_Link"], r["SP_Team"], r["SP_Champion"], r.get("SP_IngameRole") or r.get("SP_Role") or ""])
print("rows:", len(rows), file=sys.stderr)
