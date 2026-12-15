"""Measure the live post-limiter bus, including two complete work loops."""
from playwright.sync_api import sync_playwright
from pathlib import Path
import json
with sync_playwright() as w:
 p=w.chromium.launch().new_page()
 p.add_init_script("""const orig=AudioNode.prototype.connect;window.meters=[];
 AudioNode.prototype.connect=function(out,...args){
 if(out===this.context.destination){let a=this.context.createAnalyser();a.fftSize=2048;orig.call(this,a);meters.push(a)}
 return orig.call(this,out,...args)}
 window.probe=()=>{const a=meters[0],buf=new Float32Array(a.fftSize);a.getFloatTimeDomainData(buf);return Math.max(...buf.map(Math.abs))}""")
 p.goto('http://127.0.0.1:8765/prototype/')
 def b(x):p.locator('button:visible:has-text("'+x+'")').first.click()
 for x in ['새 게임','빈 자리','오늘로','방송 듣기','준비','문 열기','수락하고']:b(x)
 for i in range(4):
  p.locator('[data-src="bin:달걀"]').click()
  p.locator(f'[data-drop="griddle:{i}"]').click()
 p.wait_for_timeout(800)
 initial=p.evaluate('probe()')
 for i in range(10):b('일시정지');b('계속')
 b('일시정지')
 p.locator('[data-pref="3"]').click()
 b('계속')
 p.wait_for_timeout(700)
 mute=p.evaluate('probe()')
 b('일시정지');p.locator('[data-pref="3"]').click();b('계속')
 p.wait_for_timeout(500)
 print(initial,mute,flush=True)
 assert initial>.001 and mute<.0001
 samples=p.evaluate("""()=>new Promise(resolve=>{const t=meters[0].context.currentTime;
 const samples=[];const loop=setInterval(()=>{let dt=meters[0].context.currentTime-t;
 samples.push(probe());if(dt>=156){clearInterval(loop);resolve(samples)}},45)})""")
 record=dict(peak=max(samples),minimum=min(samples),streams=p.evaluate('meters.length'),muted=mute,seconds=156)
 assert record['peak']<1 and record['streams']==1 and record['minimum']>.0001
 print(record)
 Path('review/sale-3days/audio.json').write_text(json.dumps(record,indent=2))
