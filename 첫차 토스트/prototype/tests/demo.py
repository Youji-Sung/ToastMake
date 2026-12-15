from playwright.sync_api import sync_playwright
from pathlib import Path
out=Path('review/sale-3days')
out.mkdir(parents=True,exist_ok=True)
url='http://127.0.0.1:8765/prototype/'
def shot(n):
 p.wait_for_timeout(240)
 p.screenshot(path=out/(n+'.jpg'),quality=85)
def click(s):
 l=p.locator(s).first
 if touch:l.tap()
 else:l.click()
def b(name):click('button:visible:has-text("'+name+'")')
def src(x):click('[data-src="'+x+'"]')
def dst(x):click('[data-drop="'+x+'"]')
def reload():
 before=p.evaluate("JSON.parse(localStorage['toast.v1.1'])")
 p.reload()
 p.wait_for_selector('article')
 print(before['scene'],p.locator('footer').inner_text(),flush=True)
 b('이어하기')
 after=p.evaluate("JSON.parse(localStorage['toast.v1.1'])")
 assert before['run']==after['run'] and before['session']['carryOut']==after['session']['carryOut']
 if p.get_by_text('계속',exact=True).is_visible():b('계속')
def begin():
 p.goto(url)
 p.wait_for_selector('article')
 if not touch:shot('title')
 for x in ['새 게임','빈 자리','오늘로','방송 듣기','준비','문 열기']:b(x)
 if not touch:shot('guest')
 b('수락하고')
def harry():
 for i in range(3):
  src('bin:'+('달걀' if i==2 else '식빵'))
  dst('griddle:'+str(i))
 shot('tablet' if touch else 'cook')
 p.wait_for_function("document.querySelectorAll('.slot .st-보통').length===2")
 src('grid:0')
 src('grid:1')
 p.wait_for_selector('.slot .st-알맞음')
 src('grid:2')
 p.wait_for_function("document.querySelectorAll('.slot .st-보통').length===4")
 for i in range(2):click('[data-btn="take:'+str(i)+'"]')
 for item in ['bread','pan','bread']:
  click('.tray .'+item)
  dst('asm:0')
 if not touch:shot('stack')
 src('prod:0')
 dst('bags')
 b('건네기')
 p.wait_for_selector('h2.ok')
with sync_playwright() as w:
 browser=w.chromium.launch()
 for touch in [False,True]:
  p=browser.new_page(has_touch=touch,viewport=dict(width=1024 if touch else 1280,height=768 if touch else 720))
  p.add_init_script('''let raf=requestAnimationFrame.bind(window),last=0,offset=0;
window.requestAnimationFrame=f=>raf(t=>{if(last&&t>last)offset+=(t-last)*((window.speed||1)-1);last=t;f(t+offset)})''')
  p.set_default_timeout(8000)
  p.on('pageerror',lambda e:print('ERR',e,e.stack))
  try:
   begin()
   if touch:
    for _ in range(2):
     b('일시정지')
     click('[data-pref="1"]')
     b('계속')
   harry()
   assert p.evaluate("window.__proto.S.state.result.insight") == (0 if touch else p.evaluate("window.__proto.R.B.insight"))
  except:
   print(p.locator('body').inner_text()[-500:])
   shot('error')
   raise
  if touch:continue
  p.set_viewport_size(dict(width=1920,height=1080))
  for day in range(1,4):
   p.evaluate("window.speed=3")
   logs=p.evaluate("async()=> (await import('./tests/ui-driver.js')).playDay()")
   print(logs,flush=True)
   assert len(logs)==4 and all('정답' in l for l in logs)
   shot('settle')
   reload()
   b('마감 이야기')
   click('footer button:first-child' if day==1 else 'footer button:nth-child(2)')
   reload()
   b('상점')
   if day==1:
    b('미리 보기')
    assert p.locator('#decor .preview').count()==1
    b('구매')
    reload()
   if day==3:
    for purchase in [False,True]:
     if purchase:b('구매')
     prior=p.evaluate("JSON.parse(localStorage['toast.v1.1']).session.carryOut.cash")
     b('시험')
     b('쌍집게 선택')
     click('#trial button')
     assert p.locator('#trial button[data-hot="1"]').count()==2
     b('상점으로')
     assert prior==p.evaluate("JSON.parse(localStorage['toast.v1.1']).session.carryOut.cash")
    reload()
   shot('shop')
   if day<3:
    b('다음 날')
    b('준비')
    b('문 열기')
  b('3일 결산')
  shot('end')
  p.reload()
  b('기록 다시 보기')
  assert '12 / 12' in p.locator('body').inner_text()
