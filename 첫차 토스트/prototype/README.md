# 첫차 토스트 · 첫 3일 검토판

## Windows에서 바로 실행

Windows x64에서 이 폴더의 `build.cmd`를 더블클릭한다. Windows 기본 .NET Framework 4.x 컴파일러와 PowerShell로 `%TEMP%\ToastMake-review.zip`을 만든다. 압축을 모두 풀고 `Toast.exe`를 실행하면 기본 브라우저가 열린다. 게임 탭을 닫고 콘솔에서 Enter로 종료한다. 8765에 같은 게임이 있으면 재사용한다. 다른 서비스가 사용 중이면 주소를 바꾸지 않고 충돌을 알린다.

같은 컴퓨터의 같은 브라우저 프로필과 주소에서 이어진다. 저장소는 toast.v1. 3슬롯과 슬롯별 직전 백업이다. 기존 무음 기록은 유지한다. 첫 동작으로 소리를 켜며 설정에서 소리 켜기, 세 채널 음량과 동작 줄이기를 고를 수 있다. 저장 충돌 경고가 나오면 최신 기록이 있는 다른 탭을 사용한다. 그 탭을 닫은 뒤 새로고침하면 최신 진행을 읽는다.

마우스, 터치, Tab과 방향키로 조리한다. Enter 또는 Space로 재료와 목적지를 누른다. 칼 그림의 두 점을 차례로 선택하면 자른다. Esc로 선택이나 확인창을 닫는다. 세로 화면은 가로로 돌려 계속한다.

[검토 자료와 영상](review/sale-3days/README.md) · [제작 및 저장 정보](CREDITS.md) · [그림 목록](assets/README.md)

## 소스에서 실행
```
cd "첫차 토스트/prototype"
python serve.py            # 브라우저가 http://127.0.0.1:8765/prototype/ 를 연다
python serve.py --lan      # 같은 망의 태블릿에서 터치로 플레이할 때(표시되는 주소로 접속)
```
Python 3 표준 라이브러리만 쓴다. 파일을 직접 열면(file://) 자료를 읽지 못한다.

## 첫 3일 데모

기본 주소에서 새 게임과 빈 자리를 선택한다. 같은 브라우저와 주소에서 세 회차를 따로 저장한다. 새 게임으로 사용 중인 자리를 고르면 교체 전에 확인한다. 새로고침 후 이어하기를 선택하면 조리 중에는 정지 상태로 열린다. 저장 형식을 읽지 못하면 타이틀에서 이전 정상본을 선택할 수 있다. 사이트 데이터를 지우면 기록도 사라진다.

해리의 주문은 식빵 두 장과 달걀 하나다. 재료를 끌거나 재료와 목적지를 차례로 누른다. 빵은 보통에서 한 번 뒤집고 반대쪽도 보통이면 건진다. 달걀은 알맞음에서 누른다. 트레이에서 빵, 달걀, 빵 순으로 조립 칸에 놓고 완성품을 봉투로 옮겨 건넨다. 손님이 도시락을 원하면 식힘망으로 보낸다. 수첩과 도감은 시간을 멈춘다. 타이틀 설정 또는 일시정지에서 속도, 정답, 글씨, 소리를 바꾼다.

서버를 띄운 뒤 별도 터미널에서 이 폴더를 기준으로 아래 검사를 실행한다. 브라우저 검사는 독립 프로필을 쓰며 demo.py는 review/sale-3days 그림을 갱신한다.

```sh
python -m pip install playwright
python -m playwright install chromium
python -X utf8 tests/demo.py
python -X utf8 tests/edges.py
python -X utf8 tests/interaction.py
python -X utf8 tests/tray.py
python -X utf8 tests/stress.py
python -X utf8 tests/audio.py
python -X utf8 tests/live.py key
python -X utf8 tests/live.py miss
python -X utf8 tests/live.py
python -m pip install imageio-ffmpeg
python -X utf8 tests/movie.py
```

실제 속도 화면 검사는 live.py가 담당한다. 별도 새 프로필에서 일반 12건, miss 오답 12건, key 키보드 첫 주문으로 구분한다. 녹화 직후 movie.py를 실행하면 임시 폴더의 해당 화면과 실제 믹스를 결합한다. demo.py는 빠른 반복 회귀 검사다. stress.py의 과거 버전 저장 이관 대조는 임시 폴더 toast-before/sample.json이 있을 때만 동작한다.

패키지 검사는 서버들을 먼저 종료한 뒤 `.\build.cmd`와 `python -X utf8 tests/package.py` 순으로 실행한다. 자동 검사용 Python과 Playwright는 패키지 사용자에게 필요하지 않다.

## 60일 실험 화면

http://127.0.0.1:8765/prototype/?lab=1 에서 아래 기능을 사용한다.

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

## 러시 실험 화면

http://127.0.0.1:8765/prototype/rush.html 에서 연다. 본편의 저장·기록·코드와 따로 돌며 `src/core/rules.js`의 자료와 `src/ui/`의 입력·소리만 같이 쓴다. 작업대는 실험 전용(`src/rush/griddle.js`)이다.

- 첫차가 떠나기 전까지 손님이 시각표대로 몰려온다. 주문 읽기 화면과 결과 창이 없고, 창구의 말풍선과 표정으로만 주고받는다.
- 큰 철판 한 판을 모든 주문이 같이 쓴다. 트레이와 조립 칸이 없고 철판 위에서 조립한다: 빵 깔기 → 뒤집기 → 속 올리기 → 다른 빵으로 덮기 → 봉투 → 손님.
- 뒤집은 빵에만 속을 올린다. 속을 올린 빵은 뒤집지 못한다. 양면이 익은 빵끼리만 덮는다. 덮은 토스트는 철판에서 더 타지 않는다.
- 주문은 빵(그냥/달걀 입힌 빵)과 속 구성만 본다. 속의 순서, 누르기, 자르기, 도시락은 뺐다.
- 주문과 다른 봉투는 손님이 받지 않고 봉투가 남는다. 첫차가 떠나면 못 받은 손님은 간다.
- 손기술 '쓸기'를 켜면 재료나 뒤집개를 눌러서 든 다음 철판을 누른 채 그어, 지나간 칸마다 놓거나 뒤집는다. 끄면 한 번에 한 칸이다. 두 판을 비교하려는 선택지다.
- 결과 화면에서 손님별 기다림, 동작 간격, 체감 점수(1~5)를 남긴다.
- 키보드 조작과 세로 화면은 지원하지 않는다.

편성과 수치는 `rush.json`만 고치고 새로고침한다.

| 값 | 뜻 |
|---|---|
| `guests` | 손님별 도착 초(`at`), 대사, 주문. 주문은 본편 menus의 이름(`menu`)과 달걀 입힌 빵 여부(`coat`) |
| `busAt` | 첫차 출발(초). 이때 끝난다 |
| `counter` | 창구에 동시에 서는 손님 수. 나머지는 줄에서 기다린다 |
| `quick`, `perExtra` | 주문 뒤 이 초 안에 받으면 빠름. 제품이 하나 늘 때마다 `perExtra` 추가 |
| `kitchen` | 철판의 가로·세로 칸 수와 봉투 칸 수 |
| `breads`, `coatBread`, `bins` | 빵 종류(입힌 빵은 바탕 빵과 입히는 재료), 재료함에 놓는 순서 |
| `pace` | '몰리는 정도' 선택지별 도착 간격 배수 |
| `stallS` | 손님이 기다리는데 이 초를 넘겨 다음 동작이 나오면 '손이 멈춤'으로 센다 |

굽는 시간은 본편 balance의 face·burn·pan·char를 그대로 쓴다.

기록은 `logs/rush_actions.csv`(조작 한 번), `rush_guests.csv`(손님 한 명), `rush_runs.csv`(한 판)에 덧붙인다. 쓸기 여부는 `sweep` 열, 자동 시험은 `mode=test`로 남는다.

```
node tests/rush.mjs                    # 순서대로 한 개씩 만드는 자동 입력으로 편성 확인, 철판 규칙·건네기·쓸기·버스·정지
python -X utf8 tests/rush_ui.py        # 서버를 띄운 뒤 실제 포인터 입력으로 화면 경로 확인
```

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
