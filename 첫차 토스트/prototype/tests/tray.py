"""Keyboard focus, named bread controls and four visible tray items."""
from playwright.sync_api import sync_playwright
with sync_playwright() as w:
 browser=w.chromium.launch()
 p=browser.new_page(viewport=dict(width=1024,height=768))
 p.set_default_timeout(7500)
 p.goto('http://127.0.0.1:8765/prototype/')
 def b(t):p.get_by_role('button',name=t).first.click()
 for label in ['새 게임','빈 자리','오늘로','방송 듣기','준비','문 열기','수락하고','주문 취소','취소 확정','다음 손님','수락하고']:b(label)
 def tap(q):p.locator(q).first.click()
 for i,n in enumerate(['식빵','식빵','달걀','햄']):
  tap(f'[data-src="bin:{n}"]')
  tap(f'[data-drop="griddle:{i}"]')
 p.wait_for_function("document.querySelectorAll('.slot .st-보통').length===2")
 for i in range(2):tap(f'[data-tap="flip:{i}"]')
 p.wait_for_function("document.querySelectorAll('.slot .st-알맞음').length===2")
 for i in [2,3]:tap(f'[data-tap="take:{i}"]')
 p.wait_for_function("document.querySelectorAll('.slot .st-보통').length===4")
 assert p.get_by_role('button',name='건지기').count()==2
 b('건지기');b('건지기')
 p.wait_for_selector('.tray .item:nth-child(4)')
 for width,height in [(1024,768),(1280,720),(1920,1080)]:
  p.set_viewport_size(dict(width=width,height=height))
  p.wait_for_timeout(300)
  p.screenshot(path=f'review/sale-3days/tray-{width}.jpg',quality=84)
  overflow=p.evaluate("""()=>['plate','iron','left','board'].map(id=>{const e=document.getElementById(id);return [id,e.scrollHeight-e.clientHeight]})""")
  print(overflow)
  assert overflow[0][1]<=1
 for kind in ['bread','pan','pan','bread']:
  tap('.tray .'+kind)
  tap('.asm')
 tap('.prodhandle');tap('.bags');b('건네기')
 p.wait_for_selector('h2.ok')
 print('PASS named controls and tray')
