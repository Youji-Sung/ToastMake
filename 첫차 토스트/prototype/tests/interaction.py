from playwright.sync_api import sync_playwright
from pathlib import Path
import json,time
with sync_playwright() as w:
 browser=w.chromium.launch()
 p=browser.new_page(viewport={'width':1024,'height':768})
 p.set_default_timeout(8000)
 p.goto('http://127.0.0.1:8765/prototype/')
 def click(q):p.locator(q).first.click()
 def b(x):click(f'button:visible:has-text("{x}")')
 def src(x):click('[data-src="'+x+'"]')
 def dst(x):click('[data-drop="'+x+'"]')
 def state():return p.evaluate("JSON.parse(localStorage['toast.v1.1'])")
 b('설정');click('[data-pref="2"]');click('[data-pref="4"]');b('돌아가기')
 for n in ['새 게임','빈 자리','오늘로','방송 듣기','준비','문 열기','수락하고']:b(n)
 p.wait_for_selector('.slot')
 p.evaluate("""()=>{const bin=document.querySelector('.bin');const send=(type,pointerId,x)=>bin.dispatchEvent(new PointerEvent(type,{pointerId,clientX:x,clientY:50,bubbles:true}));send('pointerdown',5,30);send('pointerdown',6,30);send('pointermove',5,150);send('pointercancel',5,150);send('pointerup',6,200)}""")
 assert not p.locator('.ghost').count()
 for i in range(3):
  src('bin:'+('식빵' if i<2 else '달걀'));dst('griddle:'+str(i))
 assert len(state()['session']['state']['draws'])==3
 assert p.evaluate("document.body.scrollHeight<=innerHeight && document.body.scrollWidth<=innerWidth")
 p.screenshot(path='review/sale-3days/large.jpg')
 p.wait_for_function("document.querySelectorAll('.slot .st-보통').length==2")
 src('grid:0');src('grid:1')
 p.wait_for_selector('.st-알맞음')
 src('grid:2')
 p.wait_for_function("document.querySelectorAll('.slot .st-보통').length==4")
 for i in range(2):click(f'[data-btn="take:{i}"]')
 for kind in ['bread','pan','bread']:
  click('.tray .'+kind);dst('asm:0')
 click('[data-cut="0:T"]')
 assert state()['cutStart']=='0:T'
 p.reload();b('이어하기');b('계속')
 click('[data-cut="0:B"]')
 assert state()['session']['state']['kitchen']['asm'][0]['cut']=='세로'
 assert not p.locator('.toast-msg').count()
 src('prod:0');dst('bags');b('건네기')
 p.wait_for_selector('h2.ng')
 for i in range(3):
  b('다음 손님');b('수락하고');b('주문 취소');b('취소 확정')
 b('마감하고')
 assert not p.locator('.toast-msg').count()
 print('PASS pointer cancel, large, cut resume and settlement')
