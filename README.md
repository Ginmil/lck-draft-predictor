# LCK 밴픽 예측기

LCK 경기의 밴픽 순서를 바탕으로 다음 밴/픽을 예측합니다.

- `scripts/fetch_leaguepedia.py`: Leaguepedia Cargo API에서 LCK 밴픽 순서를 받아 `data/lck_draft.csv`로 저장
- `.github/workflows/fetch-data.yml`: 매일 06:00(KST) 자동 갱신, Actions 탭에서 수동 실행 가능

데이터 출처: [Leaguepedia](https://lol.fandom.com) (CC BY-SA 3.0)

## 모델

`model.js`: 각 차례마다 남은 챔피언의 점수를 매깁니다. 반영하는 요소는 단계별 메타 빈도(최근 경기 가중), 해당 팀의 픽/밴 성향, 상대 팀이 자주 쓰는 챔피언(밴 대상), 남은 포지션, 같은 팀 조합 궁합, 상대 라이너 카운터, 출전 선수의 포지션별 챔피언 기록(`scripts/fetch_players.py`), 피어리스로 잠긴 챔피언입니다.

- `scripts/build_data.py`: CSV → `data/games.json` (팀 이름 변경 통합)
- `scripts/backtest.js`: 시간순 백테스트 (각 경기는 그 이전 경기만으로 예측)
- `scripts/stats.js`: 대시보드용 슬롯별 정확도 → `data/stats.json`

2026 시즌(503게임) 검증: 다음 밴 Top-5 적중 63%, 다음 픽 Top-5 적중 52% (선수 챔피언 폭 반영 전 61%, 49%). 같은 시리즈 앞 세트 밴과 두 팀 맞대결 기록도 반영합니다. LPL·LEC 경기는 0.2배 무게로 메타 빈도와 조합 정보에만 더합니다. 같은 패치 가중치는 시험했지만 효과가 없어 껐습니다.

## 대시보드

`site/`는 Claude 아티팩트로 게시한 대시보드 원본입니다. 게시할 때 `model.js`와 `data/games.json`, `data/stats.json`을 같은 폴더에 함께 올립니다.
