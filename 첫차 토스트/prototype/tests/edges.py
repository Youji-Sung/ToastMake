from playwright.sync_api import sync_playwright
url='http://127.0.0.1:8765/prototype/'
with sync_playwright() as w:
 p=w.chromium.launch().new_page()
 p.set_default_timeout(12000)
 errors=[]
 p.on('pageerror',lambda e:errors.append(e))
 def click(s):p.locator(s).first.click()
 def b(s):click('button:visible:has-text("'+s+'")')
 def state(s):return p.evaluate('window.__proto.S.'+s)
 def store():return p.evaluate("JSON.parse(localStorage['toast.v1.1'])")
 def bread(i):
  click('[data-src="bin:식빵"]')
  click(f'[data-drop="griddle:{i}"]')
 p.goto(url)
 p.wait_for_selector('article')
 for n in ['새 게임','빈 자리','오늘로','방송 듣기','준비','문 열기','되묻기','수락하고']:b(n)
 assert state('state.asked')
 bread(0)
 b('도감')
 t=state('gameMs')
 p.wait_for_timeout(320)
 assert t==state('gameMs')
 click('#overlay button')
 b('일시정지')
 for i in [0,1,2]:click(f'[data-pref="{i}"]')
 b('계속')
 p.wait_for_timeout(500)
 assert 200<state('gameMs')-t<450
 assert '즉석' in p.locator('#left').inner_text()
 b('일시정지')
 for i in [0,1,2]:click(f'[data-pref="{i}"]')
 b('계속')
 p.evaluate("""()=>{Object.defineProperty(document,'hidden',{value:true,configurable:true});document.dispatchEvent(new Event('visibilitychange'))}""")
 t=state('gameMs')
 p.wait_for_timeout(260)
 assert t==state('gameMs')
 elapsed=state('state.elapsed')
 p.reload()
 b('이어하기')
 assert state('gameMs')==t
 assert state('state.elapsed')==elapsed
 b('계속')
 p.wait_for_selector('.slot .st-탐',timeout=16000)
 click('[data-btn="take:0"]')
 click('.tray .item')
 click('.trash')
 assert state('state.kitchen.waste')==1
 bread(0)
 assert state('state.draws.length')==2
 b('건네기')
 b('그래도 건네기')
 assert state('state.result.kind')=='오답'
 b('다음 손님')
 b('수락하고')
 b('주문 취소')
 b('취소 확정')
 assert state('state.result.kind')=='취소'
 p.goto(url)
 p.wait_for_selector('article')
 p.evaluate("localStorage['toast.v1.1']='{'")
 p.reload()
 p.wait_for_selector('article')
 print(p.locator('footer').inner_text(),errors)
 b('정상본 복구')
 b('계속')
 assert store()['session']['day']==1
 if state('state.phase')=='done':
  b('다음 손님')
  b('수락하고')
 # Isolated fixture for an owned end-of-demo tool.
 p.goto(url)
 p.wait_for_selector('article')
 p.evaluate("""()=>{let x=JSON.parse(localStorage['toast.v1.1']);x.run.owned=['double'];localStorage['toast.v1.1']=JSON.stringify(x)}""")
 p.reload()
 b('이어하기')
 b('계속')
 for i in range(2):bread(i)
 b('쌍집게')
 for i in range(2):click(f'[data-src="grid:{i}"]')
 assert state('state.kitchen.griddle.slice(0,2).every(g=>g.down===1)')
 p.goto(url)
 p.wait_for_selector('article')
 p.evaluate("""()=>{let x=JSON.parse(localStorage['toast.v1.1']);x.session.carry.cash=0;localStorage['toast.v1.1']=JSON.stringify(x)}""")
 p.reload()
 b('이어하기')
 b('계속')
 remaining=state('jobs.length- window.__proto.S.idx')
 for i in range(remaining):
  if i:b('수락하고')
  b('주문 취소')
  b('취소 확정')
  b('다음 손님' if i<remaining-1 else '마감하고')
 assert state('summary.cash')==state('B.relief')
 b('마감 이야기')
 p.evaluate("()=>{let b=document.querySelector('footer button');b.click();b.click()}")
 assert len(store()['run']['paid'])==1
 b('상점')
 assert p.locator('.sale button:disabled').count()==3
 p.goto(url)
 p.wait_for_selector('article')
 before=store()
 for d in [13,37,60]:
  p.goto(url+'?lab=1')
  click(f'[data-day="{d}"]')
  click('#go')
  if d==13:
   click('#open')
   click('#bk-yes')
   assert state('bookingDecision')=='accepted'
  elif d==37:assert p.locator('#h-bread').count()
  else:
   p.select_option('#b-speed','0')
   click('#bot')
   assert state('phase')=='settled'
  assert store()==before
 assert not errors,errors
 print('PASS edges')
