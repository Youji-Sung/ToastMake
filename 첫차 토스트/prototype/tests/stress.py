from playwright.sync_api import sync_playwright
from pathlib import Path
import time,json,tempfile
out=Path('review/sale-3days')
url='http://127.0.0.1:8765/prototype/'
with sync_playwright() as w:
 browser=w.chromium.launch()
 p=browser.new_context().new_page()
 p.set_default_timeout(6500)
 errors=[]
 p.on('pageerror',lambda e:errors.append(str(e)))
 def click(s):p.locator(s).first.click()
 def b(n):click('button:visible:has-text("'+n+'")')
 def store():return p.evaluate("JSON.parse(localStorage['toast.v1.1'])")
 def home():
  p.goto(url);p.wait_for_selector('article')
 home()
 p.evaluate("""()=>{document.body.innerHTML='<div id="sheet"></div>';document.body.style.background='#fff0d6';let s=document.querySelector('#sheet');s.style='display:grid;grid-template-columns:repeat(9,1fr);gap:3px';for(let i=0;i<12;i++)for(let n of ['ask','guest','miss'])s.innerHTML+='<img style="width:100%;height:auto" src="assets/'+n+i+'.webp">'}""")
 p.wait_for_timeout(800)
 p.screenshot(path=out/'expressions.jpg',full_page=True,quality=90)
 home()
 for n in ['새 게임','빈 자리','오늘로','방송 듣기','준비','문 열기','수락하고']:b(n)
 p.wait_for_selector('.slot')
 info=dict(browser=browser.version,load=p.evaluate("performance.getEntriesByType('paint').at(-1).startTime"))
 p.evaluate("""()=>{window.framesMs=[];let last=performance.now();function f(t){framesMs.push(t-last);last=t;requestAnimationFrame(f)}requestAnimationFrame(f);
 window.responses=[];document.addEventListener('pointerup',()=>{let a=performance.now();requestAnimationFrame(()=>requestAnimationFrame(()=>responses.push(performance.now()-a)))})}""")
 for i in range(4):
  click('[data-src="bin:식빵"]');click(f'[data-drop="griddle:{i}"]')
 p.wait_for_timeout(260)
 info['heapStart']=p.evaluate("performance.memory.usedJSHeapSize")
 t=time.monotonic()
 while time.monotonic()-t<31:
  p.mouse.move(100,60);p.mouse.down();p.mouse.move(500,420,steps=14);p.mouse.move(10,10);p.mouse.up()
  p.wait_for_timeout(380)
 info['timing']=p.evaluate("""()=>{let metric=a=>{a.sort((a,b)=>a-b);return [a.length,a[Math.floor(.5*a.length)],a[Math.floor(.95*a.length)],a.at(-1)]};return [metric(framesMs),metric(responses)]}""")
 for i in range(10):b('일시정지');b('계속')
 info['heapAfter']=p.evaluate('performance.memory.usedJSHeapSize')
 p.set_viewport_size(dict(width=720,height=1280))
 p.wait_for_timeout(200)
 p.set_viewport_size(dict(width=1280,height=720))
 b('계속')
 assert len(store()['session']['state']['draws'])==4
 other=p.context.new_page()
 other.goto(url);other.locator('footer button').nth(1).click()
 other.get_by_text('계속',exact=True).click()
 other.locator('[data-btn="take:0"]').click()
 current=store()
 click('[data-btn="take:1"]')
 assert current==store()
 assert p.locator('strong').last.is_visible()
 other.close()
 p.context.set_offline(True)
 b('주문 취소');b('취소 확정');b('다음 손님')
 p.wait_for_selector('#ov-ask')
 p.context.set_offline(False)
 home()
 p.evaluate("void (Storage.prototype.setItem=()=>{throw new DOMException('full','QuotaExceededError')})")
 b('이어하기')
 b('계속')
 click('[data-btn="take:1"]')
 assert p.locator('strong').last.is_visible()
 sample=Path(tempfile.gettempdir())/'toast-before/sample.json'
 if sample.exists():
  old=browser.new_context(storage_state=sample).new_page()
  old.goto(url);old.locator('footer button').nth(1).click()
  assert old.get_by_text('오늘의 장부').is_visible()
  assert old.evaluate('window.__proto.S.results.length')==4
  info['legacy']=True
 info['errors']=errors
 print(info)
 (out/'performance.json').write_text(json.dumps(info,indent=2))
 assert not errors
