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

대시보드는 레포 맨 위의 `index.html`(와 `ko.js`, `model.js`, `data/`)입니다. 레포 자체가 그대로 사이트라서 GitHub Pages를 브랜치 방식이나 Actions 방식 어느 쪽으로 켜도 동작합니다.

## 학습형 픽 모델

- `scripts/export_features.js`: 차례마다 손으로 만든 모델의 상위 40개 후보와 특징값을 `data/feat.bin`으로 내보냄 (각 경기는 이전 경기 정보만 사용)
- `scripts/train_gbm.py`: LightGBM LambdaRank 재정렬 모델. 2025년 6월까지로 학습, 2025년 하반기로 조기 종료, 2026으로 평가. `--final`은 2026까지 포함해 다시 학습
- `data/gbm.json`(대시보드 시뮬레이션용, 2026 포함 학습), `data/gbm_test.json`(평가·다시보기용, 2026 미포함)
- 밴용·픽용 모델을 따로 학습합니다. 특징값에는 팀을 상대로 한 리그 전체의 타깃 밴(`tgt`)과 선수 위협도(`threat`, 선수의 챔피언 숙련×승률)가 포함됩니다.
- 2026 시즌: 다음 밴 Top-5 63% → 65%, Top-10 81% → 83% / 다음 픽 Top-5 52% → 56%, Top-10 73% → 76%
- 자동 수집(GitHub Actions)은 데이터만 갱신하고, 재학습은 `pip install lightgbm numpy` 후 위 두 스크립트를 실행합니다.

## 웹에서 보기 (GitHub Pages)

`.github/workflows/pages.yml`이 대시보드와 데이터를 묶어 GitHub Pages로 배포합니다(Pages Source가 GitHub Actions일 때). Source가 브랜치(main, 루트)여도 같은 화면이 나옵니다. 매일 데이터 수집이 끝나면 다시 배포돼요.
주소: https://ginmil.github.io/lck-draft-predictor/
