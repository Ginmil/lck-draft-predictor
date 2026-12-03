# LCK 밴픽 예측기

LCK 경기의 밴픽 순서를 바탕으로 다음 밴/픽을 예측합니다.

- `scripts/fetch_leaguepedia.py`: Leaguepedia Cargo API에서 LCK 밴픽 순서를 받아 `data/lck_draft.csv`로 저장
- `.github/workflows/fetch-data.yml`: 매일 06:00(KST) 자동 갱신, Actions 탭에서 수동 실행 가능

데이터 출처: [Leaguepedia](https://lol.fandom.com) (CC BY-SA 3.0)
