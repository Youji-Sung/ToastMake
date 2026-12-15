"""1x browser run. Inputs are scripted from the requests, never from a session or solver."""
from pathlib import Path
import sys,time,tempfile,base64,json
from playwright.sync_api import sync_playwright
out=Path('review/sale-3days')
out.mkdir(exist_ok=True,parents=True)
tmp=Path(tempfile.gettempdir())/'toast-live'
tmp.mkdir(exist_ok=True)
bad='miss' in sys.argv
url='http://127.0.0.1:8765/prototype/'
orders=['g01_1','s01','g02_1','g03_1','g04_1','s02','g05_1','g06_1','g07_1','s03','g08_1','g09_1']
recipe=['E','EH','HC','','J','EH','EH','HC','EV','CEC','BS','JC']
wrong=['H','E','H','J','','EH','EH','HC','E','CCE','B','JC']
names=dict(E='달걀',H='햄',V='채',J='딸기',B='버터',S='소금',C='치즈',T='식빵')
def click(q):
 l=p.locator(q).first
 if keyboard:
  l.wait_for(state='visible');l.press('Enter');p.wait_for_timeout(110)
 else:l.click()
def b(x):click(f'button:visible:has-text("{x}")')
def src(x):click(f'[data-src="{x}"]')
def dst(x):click(f'[data-drop="{x}"]')
def draw(x,i):
 src('bin:'+names[x]);dst('griddle:'+str(i))
def snap(n):
 p.wait_for_timeout(320)
 p.screenshot(path=out/(n+'.jpg'),quality=86)
def cook(i):
 layers=(wrong if bad else recipe)[i]
 if bad and i==0:
  draw('T',0)
  p.wait_for_selector('.slot .st-탐',timeout=17000)
  click('[data-btn="take:0"]');click('.tray .item');click('.trash')
 for j,x in enumerate('TT'+''.join(c for c in layers if c in 'EH')):draw(x,j)
 if i==1 and not bad:snap('four')
 p.wait_for_function("document.querySelectorAll('.slot .st-보통').length===2")
 src('grid:0');src('grid:1')
 for j in range(2,2+sum(c in 'EH' for c in layers)):
  p.wait_for_selector(f'[data-src="grid:{j}"] .st-알맞음')
  src('grid:'+str(j))
 p.wait_for_function("document.querySelectorAll('.slot .st-보통').length===4")
 for j in range(2):click(f'[data-btn="take:{j}"]')
 for x in 'T'+layers+'T':
  if x=='T':click('.tray .bread')
  elif x in 'EH':click('.tray .pan')
  else:src('bin:'+names[x])
  dst('asm:0')
 if i==7 and not bad:b('누르기')
 if i==4 or i==6 and not bad or i==11:
  if i==4:
   click('[data-cut="0:TL"]');click('[data-cut="0:T"]')
  for t in (['TR','BL'] if i==11 and not bad else ['T','B']):click('[data-cut="0:'+t+'"]')
  if not bad:snap('diagonal' if i==11 else 'section')
 if i==9 and not bad:snap('double')
 src('prod:0')
 if i==6 or i==5 and not bad:
  dst('rack')
  if not bad:snap('rack')
  p.wait_for_selector('.bags .bag')
 else:dst('bags')
 p.wait_for_timeout(400)
 b('건네기')
 p.wait_for_selector('h2.ng' if bad else 'h2.ok')
 if bad and i==1:snap('failure')
 if not bad and i==0 and not single:
  p.wait_for_timeout(680);snap('receive')
def mark():
 return round(time.monotonic()-start,2)
keyboard='key' in sys.argv
single=keyboard or 'single' in sys.argv
with sync_playwright() as w:
 browser=w.chromium.launch()
 opt={} if bad or single else dict(record_video_dir=tmp,record_video_size=dict(width=1280,height=720))
 ctx=browser.new_context(viewport=dict(width=1280,height=720),**opt)
 start=time.monotonic()
 p=ctx.new_page()
 errors=[]
 p.on('pageerror',lambda e:errors.append(str(e)))
 p.on('console',lambda m: errors.append(m.text) if m.type=='error' else None)
 p.set_default_timeout(9500)
 if opt:
  p.add_init_script("""const orig=AudioNode.prototype.connect;AudioNode.prototype.connect=function(dest,...args){
   if(dest===this.context.destination&&!window.rec){
    const tee=this.context.createMediaStreamDestination();orig.call(this,tee);
    window.rec=new MediaRecorder(tee.stream);window.chunks=[];rec.ondataavailable=e=>chunks.push(e.data);rec.start(1000)
   }return orig.call(this,dest,...args)}""")
 p.goto(url);p.wait_for_selector('article')
 load=mark()
 p.wait_for_timeout(780)
 offset=mark()
 for n in ['새 게임','빈 자리','오늘로','방송 듣기','준비','문 열기']:b(n)
 cdp=ctx.new_cdp_session(p)
 def memory():
  cdp.send('HeapProfiler.collectGarbage')
  return dict(cdp.send('Memory.getDOMCounters'),heap=cdp.send('Runtime.getHeapUsage')['usedSize'])
 counters=[memory()]
 rows=[]
 for i,n in enumerate(orders):
  begin=mark()
  p.wait_for_timeout(1250)
  b('수락하고')
  accepted=mark()
  cook(i)
  done=mark()
  text=p.locator('#overlay .card').inner_text()
  print(n,text[:95],flush=True)
  rows.append(dict(order=n,read=round(accepted-begin,2),cook=round(done-accepted,2),result=text.split('내 단면')[0],at=begin,end=done))
  if single:break
  p.wait_for_timeout(1200)
  if i%4!=3:b('다음 손님')
  else:
   b('마감하고')
   counters.append(memory())
   assert not p.locator('.toast-msg').count()
   p.wait_for_timeout(900)
   b('마감 이야기')
   click('footer button:nth-child(2)')
   b('상점')
   if i<11:
    b('다음 날');b('준비');b('문 열기')
   else:b('3일 결산')
 if opt:
  p.wait_for_timeout(1300)
  raw=p.evaluate("""()=>new Promise(resolve=>{rec.onstop=()=>{let r=new FileReader();r.onload=()=>resolve(r.result.split(',')[1]);r.readAsDataURL(new Blob(chunks))};rec.stop()})""")
  (tmp/'mix.webm').write_bytes(base64.b64decode(raw))
  video=p.video.path()
 ctx.close()
 if opt:
  (tmp/'capture.json').write_text(json.dumps([str(video),offset,mark()]))
 if not single:(out/('miss.json' if bad else 'live.json')).write_text(json.dumps(dict(load=load,elapsed=mark(),orders=rows,errors=errors,counters=counters),ensure_ascii=False,indent=2),encoding='utf8')
 print('errors',errors)
 assert not errors
