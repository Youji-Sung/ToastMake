"""Run with port 8765 free, after build.cmd. Exercises only extracted runtime files."""
import subprocess,sys,zipfile,tempfile,time
from pathlib import Path
from playwright.sync_api import sync_playwright
root=Path(tempfile.mkdtemp(prefix='ToastQA-'))
with zipfile.ZipFile(Path(tempfile.gettempdir())/'ToastMake-review.zip') as z:z.extractall(root)
assert len(list(root.rglob('*.webp')))==50
def boot():
 proc=subprocess.Popen([root/'Toast.exe','--headless'],stdin=subprocess.PIPE,creationflags=subprocess.CREATE_NO_WINDOW,cwd=root)
 time.sleep(.6)
 assert proc.poll() is None
 return proc
def stop(proc):
 proc.communicate(b'\r\n',timeout=6)
url='http://127.0.0.1:8765/prototype/'
with sync_playwright() as w:
 browser=w.chromium.launch()
 p=browser.new_page()
 p.set_default_timeout(5000)
 p.route('**/*',lambda r:r.continue_() if r.request.url.startswith('http://127.0.0.1:8765/') else r.abort())
 errors=[]
 p.on('requestfailed',lambda r:errors.append((r.url,r.failure)))
 proc=boot()
 try:
  p.goto(url)
  for label in ['새 게임','빈 자리','오늘로','방송 듣기','준비','문 열기','수락하고']:p.get_by_role('button',name=label).first.click()
  for i in range(3):
   p.locator('[data-src="bin:'+('달걀' if i==2 else '식빵')+'"]').click()
   p.locator('[data-drop="griddle:'+str(i)+'"]').click()
  p.wait_for_function("document.querySelectorAll('.slot .st-보통').length==2")
  for i in range(2):p.locator(f'[data-tap="flip:{i}"]').click()
  p.wait_for_selector('.st-알맞음')
  p.locator('[data-tap="take:2"]').click()
  p.wait_for_function("document.querySelectorAll('.slot .st-보통').length==4")
  for i in range(2):p.locator(f'[data-btn="take:{i}"]').click()
  for kind in ['bread','pan','bread']:
   p.locator('.tray .'+kind).first.click()
   p.locator('.asm').click()
  p.locator('.prodhandle').click();p.locator('.bags').click()
  p.locator('[data-btn=deliver]').click()
  p.wait_for_selector('h2.ok')
  p.wait_for_load_state('networkidle')
  assert p.evaluate('Array.from(document.images).every(i=>i.complete&&i.naturalWidth>0)')
  p.goto('about:blank')
 finally:stop(proc)
 proc=boot()
 try:
  p.goto(url)
  p.locator('footer button').nth(1).click()
  p.get_by_text('계속',exact=True).click()
  assert p.evaluate('window.__proto.S.results.length')==1
  p.wait_for_selector('h2.ok')
  p.wait_for_load_state('networkidle')
  assert p.evaluate('Array.from(document.images).every(i=>i.complete&&i.naturalWidth>0)')
  assert not errors,errors
  print('Offline package PASS')
 finally:stop(proc)
