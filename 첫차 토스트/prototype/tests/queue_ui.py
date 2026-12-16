"""검토안 비교판과 세 버전 안내 화면의 경로 시험. 실제 포인터 입력으로 조건 C의 한 판을 끝까지 간다.

    python serve.py --no-browser          # 다른 터미널
    python -X utf8 tests/queue_ui.py [포트] [그림 폴더]

logs/ 에 mode=test 행과 '자동시험' 평가 한 행을 남긴다.
"""
import sys
from pathlib import Path
from playwright.sync_api import sync_playwright

PORT = sys.argv[1] if len(sys.argv) > 1 else '8765'
SHOTS = Path(sys.argv[2]) if len(sys.argv) > 2 else None
ROOT = f'http://127.0.0.1:{PORT}/prototype/'
fails = []

with sync_playwright() as pw:
    browser = pw.chromium.launch()
    page = browser.new_page(viewport={'width': 1366, 'height': 768})
    errors = []
    page.on('console', lambda m: errors.append(m.text) if m.type == 'error' and 'eval.csv' not in m.text and '404' not in m.text else None)
    page.on('pageerror', lambda e: errors.append(str(e)))

    def check(cond, msg):
        print(('  통과: ' if cond else '  실패: ') + msg)
        if not cond:
            fails.append(msg)
            print('    최근 동작:', page.evaluate('window.__queue?.rec?.rows.actions.slice(-6).map((a) => a.slice(7, 11).join(" ")).join(" / ")'))

    def shot(name):
        if SHOTS:
            SHOTS.mkdir(parents=True, exist_ok=True)
            page.screenshot(path=str(SHOTS / f'{name}.png'))

    def center(sel):
        page.evaluate('new Promise((r) => requestAnimationFrame(() => requestAnimationFrame(r)))')
        b = page.locator(sel).first.bounding_box()
        assert b, f'없는 요소 {sel}'
        return b['x'] + b['width'] / 2, b['y'] + b['height'] / 2

    def drag(src, dst):
        (x1, y1), (x2, y2) = center(src), center(dst)
        page.mouse.move(x1, y1)
        page.mouse.down()
        page.mouse.move((x1 + x2) / 2, (y1 + y2) / 2, steps=3)
        page.mouse.move(x2, y2, steps=3)
        page.mouse.up()

    def tap(sel):
        x, y = center(sel)
        page.mouse.move(x, y)
        page.mouse.down()
        page.mouse.up()

    def S(expr):
        return page.evaluate(f'(() => {{ const S = window.__queue.S, k = S.state?.kitchen; return {expr}; }})()')

    def wait(expr, timeout=30000):
        page.wait_for_function(f'(() => {{ const S = window.__queue.S, k = S.state?.kitchen; return {expr}; }})()', timeout=timeout)

    BIN = lambda ing: f'[data-src="bin:{ing}"]'
    GRID = lambda i: f'[data-drop="griddle:{i}"]'
    TRAY = lambda kind: f'.tray .item.{kind}'
    ASM = '[data-drop="asm:0"]'
    overlay = lambda text: page.click(f'#overlay button:has-text("{text}")')

    def bake(slots):
        for i in slots:
            wait(f'k.griddle[{i}].faces[k.griddle[{i}].down] >= 4000')
            tap(f'[data-tap="flip:{i}"]')
        for i in slots:
            wait(f'k.griddle[{i}].faces[k.griddle[{i}].down] >= 4000')
            tap(f'[data-btn="take:{i}"]')

    def pans(*slots):
        for i in slots:
            wait(f'k.griddle[{i}].heat >= 6000')
            tap(f'[data-tap="take:{i}"]')

    print('조건 A·B의 줄 표시')
    page.goto(ROOT + 'queue.html?mode=test&c=A')
    page.wait_for_selector('#go')
    shot('q1-intro')
    page.click('#go')
    overlay('수락하고 조리 시작')
    page.evaluate('window.__queue.S.advance(13000)')
    page.wait_for_timeout(200)
    check(S('S.waiting().length') == 1 and page.locator('#topbar .line').count() == 0, 'A: 손님이 도착해도 줄이 보이지 않음')
    tap('[data-btn="pause"]')
    overlay('그만두고 처음으로')
    page.click('[data-cond="B"]')
    page.click('#go')
    overlay('수락하고 조리 시작')
    check(page.locator('#topbar .line').count() == 1 and '줄 0명' in page.inner_text('#topbar .line'), 'B: 줄 표시가 있고 처음에는 0명')
    page.evaluate('window.__queue.S.advance(25000)')
    page.wait_for_selector('#topbar .line.has')
    check('줄 2명' in page.inner_text('#topbar .line') and page.locator('#topbar .line img').count() == 2, 'B: 도착한 두 손님의 초상과 인원')
    check(page.locator('.nextbin').count() == 0, 'B: 선조리 재료함이 없음')
    shot('q2-line')
    tap('[data-btn="pause"]')
    overlay('그만두고 처음으로')

    print('조건 C 한 판')
    page.click('[data-cond="C"]')
    page.click('#go')
    check('나비' in page.inner_text('#overlay'), '첫 손님 나비의 주문을 읽는 화면')
    overlay('수락하고 조리 시작')
    page.wait_for_selector('.nextbin', timeout=2000)
    check(page.locator('.nextbin.shut').count() == 1, 'C: 선조리 재료함이 닫힌 채 보임')
    spot = lambda: [page.locator(s).first.bounding_box() for s in ('[data-btn="take:1"]', GRID(3), '[data-drop="bags"]', BIN('치즈'))]
    drag(BIN('식빵'), GRID(0))
    drag(BIN('식빵'), GRID(1))
    raw = spot()
    wait('k.griddle[0].faces[0] >= 4000')
    check(spot() == raw, '굽는 동안 버튼·칸 자리가 그대로')
    bake([0, 1])
    drag(TRAY('bread'), ASM)
    drag(BIN('딸기'), ASM)
    drag(TRAY('bread'), ASM)
    drag('[data-cut="0:T"]', '[data-cut="0:B"]')
    drag('[data-src="prod:0"]', '[data-drop="bags"]')
    tap('[data-btn="deliver"]')
    page.wait_for_selector('#overlay h2', timeout=5000)
    check(S('S.results[0].res.kind') == '정답', '나비: 빨강 세로 정답')
    overlay('다음 손님')
    overlay('수락하고 조리 시작')
    for ing, slot in (('식빵', 0), ('식빵', 1), ('달걀', 2), ('햄', 3)):
        drag(BIN(ing), GRID(slot))
    bake([0, 1])
    pans(2, 3)
    for kind in ('bread', 'pan', 'pan', 'bread'):
        drag(TRAY(kind), ASM)
    check(S('k.asm[0].covered') and not S('S.preOpen()'), '해원: 출근을 덮음, 아직 선조리는 닫힘')
    wait('S.q.clock >= 23000')
    drag('[data-src="prod:0"]', '[data-drop="rack"]')
    wait('S.preOpen()')
    page.wait_for_selector('.nextbin.open')
    shot('q3-precook-open')
    drag('.nextbin.open', GRID(0))
    drag('.nextbin.open', GRID(1))
    check(S('k.preCount()') == 2 and S('k.griddle[0].pre') == 'next', '식힘망이 도는 동안 다음 손님 식빵 두 장을 올림')
    drag('[data-src="grid:0"]', ASM)
    page.wait_for_selector('.toast-msg')
    check(S('k.asm[0]') is None, '다음 몫 빵은 지금 주문에 쌓이지 않음')
    shot('q4-precook')
    wait('!k.rack[0]')
    tap('[data-btn="deliver"]')
    page.wait_for_selector('#overlay h2.ok')
    check('선지출' in page.inner_text('#overlay') and S('S.state.preKept') == 2, '해원 결과에 선지출과 남긴 빵 두 장')
    kept = S('S.q.carry.griddle.map((x) => x.part.faces[0])')
    page.wait_for_timeout(600)
    overlay('다음 손님')
    check('미리 구운 식빵 2장' in page.inner_text('#overlay'), '윤달을 읽는 화면에 미리 구운 빵 안내')
    check(S('S.q.carry.griddle.map((x) => x.part.faces[0])') == kept, '결과와 읽기 중에는 넘긴 빵이 더 익지 않음')
    overlay('수락하고 조리 시작')
    check(S('k.griddle[0].pre') == 'mine' and S('k.griddle[1].pre') == 'mine' and S('S.state.drawCost') == 320, '윤달: 같은 칸에서 이어 굽고 원가가 이 주문에 붙음')
    drag(BIN('달걀'), GRID(2))
    drag(BIN('햄'), GRID(3))
    bake([0, 1])
    pans(2, 3)
    for kind in ('bread', 'pan', 'pan', 'bread'):
        drag(TRAY(kind), ASM)
    drag('[data-cut="0:T"]', '[data-cut="0:B"]')
    drag('[data-src="prod:0"]', '[data-drop="rack"]')
    check(not S('S.preOpen()') and page.locator('.nextbin.open').count() == 0, '지정한 장면 밖에서는 선조리가 열리지 않음')
    wait('!k.rack[0]')
    tap('[data-btn="deliver"]')
    page.wait_for_selector('#overlay h2')
    check(S('S.results[2].res.kind') == '정답', '윤달: 출근 세로 도시락 정답')
    check(page.evaluate('document.documentElement.scrollHeight <= innerHeight && document.documentElement.scrollWidth <= innerWidth'), '1366×768에서 화면이 넘치지 않음')
    overlay('다음 손님')
    overlay('수락하고 조리 시작')
    tap('[data-btn="cancel"]')
    overlay('취소 확정')
    overlay('마감')
    page.wait_for_selector('#save')
    shot('q5-end')
    st = S('S.queueStats()')
    check(st['opportunity'] and st['placed'] == 2 and st['used'] == 2 and st['wasted'] == 0, '기회 있음, 두 장 올려 두 장 씀')
    page.fill('#q-busiest', '자동 시험')
    page.click('[data-scale="presence"] [data-v="4"]')
    page.click('[data-scale="burden"] [data-v="2"]')
    page.click('#save')
    page.wait_for_function("document.getElementById('logst').textContent.includes('queue_')", timeout=5000)
    run = page.evaluate('window.__queue.runs')
    check(len(run) == 1 and run[0][1] == 'test' and run[0][2] == 'C' and run[0][20:22] == [4, 2], '답과 함께 요약 한 행(mode=test, 조건 C)')
    check(not errors, '검토안 화면 콘솔 오류 없음' + (': ' + ' | '.join(errors) if errors else ''))

    print('세 버전 안내 화면')
    page.goto(ROOT + 'play.html')
    page.wait_for_selector('#e-save')
    shot('q6-hub')
    check(page.locator('.cards .panel').count() == 3 and page.locator('#e-version option').count() == 6, '세 버전 카드와 여섯 가지 평가 대상')
    for href in ('./', 'queue.html?c=A', 'queue.html?c=B', 'queue.html?c=C', 'rush.html'):
        check(page.locator(f'.cards a[href="{href}"]').count() == 1, f'{href} 로 가는 버튼')
    page.click('#e-save')
    check('모두 골라' in page.inner_text('#e-state'), '점수를 다 고르지 않으면 저장하지 않음')
    page.select_option('#e-version', 'queue-C')
    page.fill('#e-who', '자동시험')
    for scale in ('presence', 'burden', 'flow', 'again'):
        page.click(f'[data-scale="{scale}"] [data-v="3"]')
    page.fill('#e-best', '쉼표, "따옴표" 포함')
    page.click('#e-save')
    page.wait_for_selector('table.res')
    check('자동시험' in page.inner_text('#results') and '"따옴표"' in page.inner_text('#results'), '남긴 평가가 집계와 글에 보임')
    shot('q7-hub-results')
    for href, mark in (('./', '첫차 토스트'), ('rush.html', '러시 실험'), ('queue.html', '검토안 비교판')):
        page.goto(ROOT + href)
        page.wait_for_selector('h1')
        check(mark in page.inner_text('h1'), f'{href} 가 열림')
    browser.close()

print('실패 %d건' % len(fails) if fails else '모두 통과')
sys.exit(1 if fails else 0)
