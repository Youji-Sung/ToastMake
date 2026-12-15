# 《첫차 토스트》 조리 시제품

조작 시간·굽기 반응·지각 한도·예약 기한·하루 길이를 직접 플레이하며 재기 위한 시제품이다. 기획서 3.0과 `../data/`를 읽기만 한다.

## 실행
```
cd "첫차 토스트/prototype"
python serve.py            # 브라우저가 http://127.0.0.1:8765/prototype/ 를 연다
python serve.py --lan      # 같은 망의 태블릿에서 터치로 플레이할 때(표시되는 주소로 접속)
```
Python 3 표준 라이브러리만 쓴다. 파일을 직접 열면(file://) 자료를 읽지 못한다.

1. 날짜 칸을 눌러 고르고, 필요하면 '앞의 상태 가정'을 바꾼 뒤 시작.
2. 아침 화면: 방송·안내·예약·준비 재료(·37일부터 간판) → **문 열기**. 같은 화면의 **자동으로 하루 진행**은 같은 조작 경로를 기계가 누르는 것(손 시간·반응 지연 지정).
3. 정산 화면에서 **다음 날 계속**을 누르면 잔액·친분·별·교대 수가 이어진다.

### 조작
- 재료함 → 철판 칸으로 끌기(빵·판 속). 찬·잼은 조립 칸에 바로, 또는 트레이로.
- 철판의 빵: 탭 = 뒤집기, '건지기' 버튼 또는 트레이/조립 칸으로 끌기. 판 속: 탭 = 건지기.
- 조립 칸: 아랫빵 → 속(아래부터) → 같은 빵(덮기). 덮은 뒤 귀떼기·누르기·따로싸기 버튼, 칼은 오른쪽 사각형의 점에서 반대쪽 점까지 긋기(점 두 번 탭도 됨).
- '토스트 ✋'를 봉투 칸(즉석) 또는 식힘망(도시락)으로 끌기. 봉투 탭 = 라벨 순환(무표→시장○→병원□).
- 모든 끌기는 '탭으로 고르고 놓을 곳 탭'으로도 된다. 폐기는 🗑으로 끌기.
- 수첩·도감·일시정지·확인창이 열려 있는 동안 철판과 시계가 멈춘다. 탭을 떠나면 멈춘다.

## 플레이 기록 (CSV)
`prototype/logs/`에 표마다 한 파일로 덧붙인다(UTF-8 BOM, 여러 판이 `session` 열로 구분됨, 자동 입력은 `mode=bot`). 서버에 쓰지 못하면 정산 화면의 **CSV 내려받기**로 같은 내용을 받는다.

| 파일 | 한 행 | 주요 열 |
|---|---|---|
| actions.csv | 조작 한 번(실패한 조작 포함) | `gap_real_s` 직전 조작부터 실제 초, `gap_game_s` 게임 초, `drag_ms` 누름→놓기 시간, `input`(mouse/touch/…-tap), `ok`/`error` |
| cook.csv | 뒤집기·건지기 | `target`(보통/바삭/판), `target_s` 목표 눈금, `heat_s` 그 면이 실제 구워진 초, `delta_s`=heat−target(양수=늦음), `delta_normal_s`·`delta_crisp_s` 두 기준 모두 |
| orders.csv | 주문(홀·예약) | `elapsed_game_s`(수락~전달, 되묻기 포함), `cook_real_s`, `read_real_s` 수락 전 읽기, `wait_real_s` 예약 시작 전 대기, `quick_s`/`late_s`/`limit_s`, `timing`, `result`, `fault_field`/`fault_text`, `ask_used`, 돈 항목, 폐기·미사용 단위 |
| days.csv | 하루 | `day_real_s`(아침 화면~정산), `service_real_s`(문 열기~정산), `game_s`, `paused_real_s`, `booking_lock_real_s`(예약 차례 동안 홀이 잠긴 실제 초), 장부 전 항목 |

## 수치를 바꿀 때
`../data/balance.json`만 고치고 새로고침한다. 코드에는 주문·가격·시간 값이 없다. data에 없어서 기획서 본문에서 옮긴 값(대체 읽기 다섯 주문, 해물전부 등 표지 메뉴, 우리집·자유, 간판 초깃값)은 `content-extra.json`에 있다.

## 구조 (본 게임으로 옮겨 쓸 부분)
- `src/core/rules.js` 정규화·판정·가격·인출 비용·시간 기준·회신 합성 (DOM 없음)
- `src/core/kitchen.js` 한 주문의 작업대: 철판·트레이·조립·손질·망·봉투, 정수 ms 시계
- `src/core/session.js` 하루 상태 기계: 예약 결정, 순번, 되묻기, 수락·시작, 만료, 전달 판정, 정산, 이월
- `src/core/bot.js` 자동 입력(같은 조작 API 사용), `recorder.js` 기록, `format.js` 오류 문장
- `src/app.js`, `src/ui/pointer.js`, `style.css` 버려도 되는 화면

## 검사
```
node tests/run.mjs                     # 기획서 예시값, 60일×5구성 자동 영업, 판정 변형, CSV 내용
python -X utf8 -B tests/oracle.py      # 위 결과를 검수/proto.py로 독립 재계산해 대조
```
`tests/ui-driver.js`는 브라우저에서 실제 DOM에 포인터 이벤트를 넣어 하루를 진행하는 화면 경로 시험이다(사용법은 파일 머리말). `tests/out/ui-logs-sample/`은 그 시험으로 생긴 기록 표본이다.
