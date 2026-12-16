"""러시 실험 화면 경로 시험. 실제 포인터 입력으로 깔기·뒤집기·올리기·덮기·포장·건네기·거절·쓸기·정지를 거친다.

    python serve.py --no-browser          # 다른 터미널
    python -X utf8 tests/rush_ui.py [포트] [그림 폴더]

뒷부분은 시간을 건너뛰어 버스 출발과 결과 화면을 확인한다.
"""
import sys
from pathlib import Path
from playwright.sync_api import sync_playwright

PORT = sys.argv[1] if len(sys.argv) > 1 else '8765'
SHOTS = Path(sys.argv[2]) if len(sys.argv) > 2 else None
URL = f'http://127.0.0.1:{PORT}/prototype/rush.html?mode=test'
fails = []

with sync_playwright() as pw:
    browser = pw.chromium.launch()
    page = browser.new_page(viewport={'width': 1366, 'height': 768})
    errors = []
    page.on('console', lambda m: errors.append(m.text) if m.type == 'error' else None)
    page.on('pageerror', lambda e: errors.append(str(e)))

    def check(cond, msg):
        print(('  통과: ' if cond else '  실패: ') + msg)
        if not cond:
            fails.append(msg)
            print('    최근 동작:', page.evaluate('window.__rush.rec?.rows.rush_actions.slice(-6).map((a) => a.slice(5, 9).join(" ")).join(" / ")'))

    def shot(name):
        if SHOTS:
            SHOTS.mkdir(parents=True, exist_ok=True)
            page.screenshot(path=str(SHOTS / f'{name}.png'))

    def center(sel):
        # 직전 조작이 그려진 뒤의 자리를 읽는다.
        page.evaluate('new Promise((r) => requestAnimationFrame(() => requestAnimationFrame(r)))')
        b = page.locator(sel).first.bounding_box()
        assert b, f'없는 요소 {sel}'
        return b['x'] + b['width'] / 2, b['y'] + b['height'] / 2

    def drag(src, *stops):
        """src를 잡고 stops를 차례로 지나 마지막에서 놓는다."""
        pts = [center(src)] + [center(s) for s in stops]
        page.mouse.move(*pts[0])
        page.mouse.down()
        for (x1, y1), (x2, y2) in zip(pts, pts[1:]):
            page.mouse.move((x1 + x2) / 2, (y1 + y2) / 2, steps=3)
            page.mouse.move(x2, y2, steps=3)
        page.mouse.up()

    def stroke(src, *cells):
        """src를 눌러 든 다음 첫 칸을 누른 채 나머지 칸을 지나 뗀다."""
        tap(src)
        drag(*cells) if len(cells) > 1 else tap(cells[0])

    def tap(sel):
        x, y = center(sel)
        page.mouse.move(x, y)
        page.mouse.down()
        page.mouse.up()

    def S(expr):
        return page.evaluate(f'(() => {{ const S = window.__rush.S, k = S.kitchen; return {expr}; }})()')

    def wait(expr, timeout=20000):
        page.wait_for_function(f'(() => {{ const S = window.__rush.S, k = S.kitchen; return {expr}; }})()', timeout=timeout)

    BIN = lambda ing: f'[data-src="bin:{ing}"]'
    CELL = lambda i: f'[data-drop="cell:{i}"]'
    PIECE = lambda i: f'[data-src="cell:{i}"]'
    SEAT = lambda i: f'[data-drop="cust:{i}"]'
    down_ready = lambda *cells: ' && '.join(f'k.cells[{i}].faces[k.cells[{i}].down] >= 4000' for i in cells)

    page.goto(URL)
    page.wait_for_selector('#go')
    shot('1-intro')
    page.click('#go')
    page.wait_for_selector('#rush .cell')
    check(S('S.phase') == 'rush' and S('S.sweep') is False and page.locator('#rush .cell').count() == 12, '문 열기로 러시 시작, 철판 12칸, 쓸기 끔')
    check(page.locator('[data-src="tool:flip"]').count() == 0, '쓸기를 끄면 뒤집개가 없음')

    print('노을: 끌어서 만들기')
    spot = lambda: [page.locator(s).first.bounding_box() for s in (CELL(1), CELL(6), '[data-drop="bags"]', BIN('치즈'))]
    raw = spot()
    drag(BIN('식빵'), CELL(0))
    drag(BIN('식빵'), CELL(1))
    drag(BIN('달걀'), CELL(2))
    check(S('k.cells.filter(Boolean).length') == 3, '빵 두 장과 달걀이 철판에')
    drag(BIN('치즈'), CELL(0))
    page.wait_for_selector('.toast-msg', timeout=1000)
    check(S('S.failed') == 1 and S('k.cells[0].tops.length') == 0, '뒤집기 전에 올리면 이유를 알려 주고 놓이지 않음')
    wait('S.counter[0]')
    check(S('S.counter[0].person') == 'g01', '첫 손님이 창구에서 주문')
    wait(down_ready(0, 1))
    tap(PIECE(0))
    tap(PIECE(1))
    check(S('k.cells[0].down') == 1 and S('k.cells[1].down') == 1, '빵을 눌러 뒤집음')
    wait('k.cells[2].heat >= 6000')
    drag(PIECE(2), CELL(0))
    check(S('k.cells[0].tops.join()') == '달걀' and S('k.cells[2]') is None, '익은 달걀을 빵 위로')
    wait(down_ready(0, 1))
    check(spot() == raw, '굽고 올리는 동안 칸·봉투·재료함 자리가 그대로')
    shot('2-topped')
    drag(PIECE(1), CELL(0))
    check(S('k.cells[0].kind') == 'toast' and S('k.cells[1]') is None, '빵을 끌어 덮으면 토스트')
    drag(PIECE(0), '[data-drop="bags"]')
    check(S('!!k.bags[0] && k.cells[0] === null'), '봉투에 담김')
    drag('[data-src="bag:0"]', SEAT(0))
    check(S('S.guests[0].result') in ('빠름', '받음') and S('k.bags[0]') is None, '첫 손님이 받아 감')
    shot('3-served')

    print('짝꿍: 눌러 고르고 놓기, 다른 손님에게 잘못 건네기')
    for ing, slot in (('식빵', 4), ('식빵', 5), ('햄', 6)):
        tap(BIN(ing))
        tap(CELL(slot))
    check(S('k.cells.filter(Boolean).length') == 3 and S('S.failed') == 1, '눌러 고르고 놓기로 철판에 올림')
    wait(down_ready(4, 5))
    tap(PIECE(4))
    tap(PIECE(5))
    tap(BIN('치즈'))
    tap(CELL(4))
    wait('k.cells[6].heat >= 6000')
    tap(PIECE(6))
    tap(CELL(4))
    check(S('k.cells[4].tops.join()') == '치즈,햄', '고른 재료와 익은 햄을 눌러서 빵 위로')
    wait(down_ready(4, 5))
    drag(PIECE(5), CELL(4))
    tap(PIECE(4))
    tap('[data-drop="bags"]')
    check(S('k.bags.filter(Boolean).length') == 1 and S('S.describe(k.bags.find(Boolean)).title') == '짝꿍', '토스트를 고르고 봉투 칸을 눌러 포장')
    wait('S.counter.filter((g) => g && g.state === "counter").length >= 2', 30000)
    other = S('S.counter.findIndex((g) => g && g.state === "counter" && g.person !== "g02")')
    mine = S('S.counter.findIndex((g) => g && g.person === "g02")')
    bag = S('k.bags.findIndex(Boolean)')
    drag(f'[data-src="bag:{bag}"]', SEAT(other))
    check(S('S.rejects') == 1 and S(f'!!k.bags[{bag}]'), '다른 손님은 받지 않고 봉투가 남음')
    page.wait_for_selector('.seat.miss', timeout=1000)
    shot('4-reject')
    tap(f'[data-src="bag:{bag}"]')
    tap(SEAT(mine))
    check(S('S.guests[1].servedAt !== null'), '봉투를 고르고 손님을 눌러 건넴')

    print('정지')
    tap('[data-btn="pause"]')
    page.wait_for_selector('#p-go')
    t0 = S('S.t')
    page.wait_for_timeout(700)
    check(S('S.t') == t0 and S('S.paused.size') == 1, '일시정지 중 시간이 멈춤')
    page.click('#p-go')
    page.wait_for_timeout(300)
    check(S('S.t') > t0 and S('S.paused.size') == 0, '계속하면 다시 흐름')
    fits = 'document.documentElement.scrollHeight <= innerHeight && document.documentElement.scrollWidth <= innerWidth'
    check(page.evaluate(fits), '1366×768에서 화면이 넘치지 않음')
    tap('[data-btn="pause"]')
    page.click('#p-quit')
    page.wait_for_selector('#go')

    print('쓸기 켬')
    page.click('[data-sweep="1"]')
    page.click('#go')
    page.wait_for_selector('[data-src="tool:flip"]')
    check(S('S.sweep') is True, '쓸기를 켜면 뒤집개가 나옴')
    stroke(BIN('식빵'), CELL(0), CELL(1), CELL(2), CELL(3), CELL(7), CELL(6), CELL(5), CELL(4))
    check(S('k.cells.slice(0, 8).every((p) => p && p.kind === "bread")') and S('S.failed') == 0, '빵을 들고 한 번 그어 두 줄에 여덟 장')
    page.wait_for_function('!document.querySelector(".sel")', timeout=1000)
    check(S('k.cells.slice(8).every((p) => p === null)'), '긋지 않은 줄은 비어 있고, 그은 뒤에는 손이 빔')
    stroke(BIN('달걀'), CELL(8), CELL(9))
    check(S('k.cells[8].kind') == 'pan' and S('k.cells[9].kind') == 'pan', '달걀도 그은 칸마다')
    shot('5-sweep-laid')
    wait(down_ready(*range(8)))
    stroke('[data-src="tool:flip"]', CELL(0), CELL(1), CELL(2), CELL(3), CELL(7), CELL(6), CELL(5), CELL(4))
    check(S('k.cells.slice(0, 8).every((p) => p.down === 1)') and S('k.cells[8].kind') == 'pan', '뒤집개를 들고 그어 여덟 장을 한 번에 뒤집음')
    stroke(BIN('치즈'), CELL(0), CELL(1), CELL(2), CELL(3))
    check(S('k.cells.slice(0, 4).every((p) => p.tops.join() === "치즈")') and S('k.cells.slice(4, 8).every((p) => p.tops.length === 0)'), '치즈를 들고 그은 윗줄에만 한 장씩')
    check(S('S.sweepHits') == 22 and S('S.failed') == 0, '쓸기 22회, 안 된 동작 없음')
    drag(BIN('식빵'), CELL(10), CELL(11))
    check(S('k.cells[10]') is None and S('k.cells[11].kind') == 'bread' and S('S.sweepHits') == 22, '끌어다 놓기는 지나간 칸과 무관하게 한 칸')
    stroke('[data-src="tool:flip"]', CELL(11))
    check(S('k.cells[11].down') == 1, '뒤집개를 들고 한 칸만 눌러도 뒤집힘')
    stroke(BIN('치즈'), CELL(10))
    page.wait_for_selector('.toast-msg', timeout=1000)
    check(S('S.failed') == 1 and S('k.cells[10]') is None, '놓을 수 없는 칸을 누르면 이유를 알려 줌')
    drag(PIECE(11), '[data-drop="trash"]')
    wait(down_ready(*range(8)))
    shot('6-sweep-topped')
    for i in range(4):
        drag(PIECE(4 + i), CELL(i))
    check(S('k.cells.slice(0, 4).every((p) => p.kind === "toast")'), '아랫줄 빵으로 윗줄을 덮어 토스트 넷')
    page.set_viewport_size({'width': 1280, 'height': 720})
    page.wait_for_timeout(300)
    check(page.evaluate(fits), '1280×720에서 화면이 넘치지 않음')
    shot('7-1280')

    print('버스')
    page.evaluate('window.__rush.S.advance(240000)')
    page.wait_for_selector('#again', timeout=5000)
    shot('8-summary')
    check(S('S.summary.end') == '버스' and S('S.summary.sweep') is True, '버스가 떠나고 결과 화면')
    page.click('[data-felt="4"]')
    page.wait_for_function("document.getElementById('logst').textContent.includes('rush_')", timeout=5000)
    run = page.evaluate('window.__rush.rec.rows.rush_runs')
    check(len(run) == 1 and run[0][-1] == 4 and run[0][1] == 'test' and run[0][3] == 1, '체감 점수·쓸기 여부와 함께 요약 한 행(mode=test)')
    page.click('#again')
    page.wait_for_selector('#go')
    check(not errors, '콘솔 오류 없음' + (': ' + ' | '.join(errors) if errors else ''))
    browser.close()

print('실패 %d건' % len(fails) if fails else '모두 통과')
sys.exit(1 if fails else 0)
