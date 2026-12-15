// 32 bars, 4/4. The rising sixth returns over a different bass each eight bars.
const motif=[[64,67,72,76],[74,71,67,62],[60,64,69,72],[71,67,64,62],
 [65,69,72,76],[74,72,69,65],[64,67,71,74],[69,67,62,59]]
const bass=[48,43,45,40,41,38,40,43]
const patterns={
 select:[560,0.07,1300],release:[320,.06,650],error:[139,.18,380],book:[0,.32,2700],
 bread:[110,.15,1100],egg:[0,.45,5200],flip:[740,.13,3500],take:[1040,.12,4300],
 딸기:[165,.26,740],버터:[0,.34,990],소금:[0,.22,9200],채:[0,.14,4800],치즈:[240,.12,1280],
 press:[85,.26,430],cut:[225,.28,6100],rack:[1560,.35,3200],bag:[0,.46,2100],
 hand:[392,.27,1200],cancel:[147,.42,550],late:[330,.48,980],wrong:[196,.5,600],
 win:[659,.65,4600],settle:[784,.38,3200],choice:[440,.42,1900],purchase:[1175,.35,6800],equip:[260,.19,1590],
 end:[523,.95,4100],door:[1318,.72,5400],radio:[0,.52,1800]
}
let ctx,bus,output,noise,air,oil,current='',prefs={},next=0,index=0,voices=[],pending=''
const hz=n=>440*2**((n-69)/12)
function gain(parent,value){
 const g=ctx.createGain();g.gain.value=value;g.connect(parent);return g
}
function play(parent,time,f,d,amp,kind='sine',pitch=1){
 const env=gain(parent,0),src=f?ctx.createOscillator():ctx.createBufferSource()
 if(f){src.type=kind;src.frequency.setValueAtTime(f,time);src.frequency.exponentialRampToValueAtTime(f*pitch,time+d);src.connect(env)}
 else{src.buffer=noise;src.loop=true;const filter=ctx.createBiquadFilter();filter.type='bandpass';filter.frequency.value=kind;src.connect(filter).connect(env)}
 env.gain.setValueAtTime(0,time);env.gain.linearRampToValueAtTime(amp,time+Math.min(.013,d/4));env.gain.exponentialRampToValueAtTime(.00001,time+d)
 src.start(time);src.stop(time+d+.005)
}
function loop(freq){
 const g=gain(bus.env,0),s=ctx.createBufferSource(),eq=ctx.createBiquadFilter()
 eq.type='bandpass';eq.frequency.value=freq;s.buffer=noise;s.loop=true;s.connect(eq).connect(g);s.start();return g
}
function schedule(){
 if(ctx.state!=='running')return
 next=Math.max(next,ctx.currentTime)
 while(next<ctx.currentTime+.16){
 const bar=Math.floor(index/8),pos=index%8,b=bar%8,part=Math.floor(bar/8),work=current==='work',night=current==='night'
 const beat=work?.3:night?.42:.375
 const note=motif[b][Math.floor(pos/2)]+(part===1&&pos>=4?12:0)
 const piano=(n,t,a,d)=>{play(bus.music,t,hz(n),d,a);play(bus.music,t,hz(n)*2.002,d*.48,a*.32);play(bus.music,t,hz(n)*3.01,d*.22,a*.12)}
 if(!pos){piano(bass[b],next,.19,beat*7);piano(bass[b]+7,next,.08,beat*6)}
 if(!(pos%2)&&(!night||pos!==2)&&!(part===3&&b===7&&pos>2))piano(note,next,.135,beat*4)
 if(work){
 if(pos===3||pos===7)piano(bass[b]+12,next,.065,.28)
 if(pos%2)play(bus.music,next,0,.085,.043,6700)
 if(pos%4===0)play(bus.music,next,112,.19,.105,'sine',.46)
 if(part===2&&pos===5)piano(note+7,next,.087,.54)
 }else if(!night&&b===0&&!pos){play(bus.env,next,72,5,.085,'triangle',.68);play(bus.env,next,0,6,.15,310)}
 index=(index+1)%256;next+=beat
 }
}
export function unlock(){
 if(!window.AudioContext)return
 if(!ctx){
 ctx=new AudioContext()
 const limiter=ctx.createDynamicsCompressor();limiter.threshold.value=-10;limiter.ratio.value=12;limiter.connect(ctx.destination)
 output=gain(limiter,0);bus={music:gain(output,0),env:gain(output,0),fx:gain(output,0)}
 noise=ctx.createBuffer(1,ctx.sampleRate*3,ctx.sampleRate)
 const a=noise.getChannelData(0);for(let i=0;i<a.length;i++)a[i]=Math.random()*2-1
 air=loop(260);oil=loop(5800)
 setInterval(schedule,60);volume(prefs)
 }
 if(!document.hidden)ctx.resume()
}
export function volume(p){
 prefs=p;if(!ctx)return
 output.gain.setTargetAtTime(p[3]?.82:0,ctx.currentTime,.018)
 for(const k in bus)bus[k].gain.setTargetAtTime((p[k]??(k==='music'?48:62))/100,ctx.currentTime,.06)
}
export function scene(name){
 if(name===current)return
 current=name;index=0
 if(ctx){const t=ctx.currentTime;bus.music.gain.cancelScheduledValues(t);bus.music.gain.setTargetAtTime(.001,t,.055);bus.music.gain.setTargetAtTime((prefs.music??48)/100,t+.24,.24)
 air.gain.setTargetAtTime(name==='work'?.045:.09,t,.15);heat([])}
}
export function heat(slots){
 if(ctx)oil.gain.setTargetAtTime(slots.reduce((a,g)=>a+(g?.kind==='pan'?.053:g?.kind==='bread'?.024:0)*(1+Math.min(1,(g?.heat||g?.faces?.[g.down]||0)/9000)),0),ctx.currentTime,.09)
}
export function pause(stop){if(ctx){if(stop)ctx.suspend();else ctx.resume()}}
export function fx(id){
 if(!ctx||!patterns[id])return
 const t=ctx.currentTime
 voices=voices.filter(x=>x>t);if(voices.length>=8)return
 const [f,d,band]=patterns[id];voices.push(t+d)
 const jitter=.965+Math.random()*.07
 if(f)play(bus.fx,t,f*jitter,d,.18,'sine',['press','wrong','cancel','bread'].includes(id)?.6:1)
 play(bus.fx,t,0,Math.min(.38,d),f?.138:.31,band*jitter)
 if(['소금','book','bag','cut','egg','flip','purchase','door'].includes(id))for(let i=1;i<5;i++)play(bus.fx,t+i*d/8,0,d/4,.15,band*(.65+Math.random()))
 if(['win','end','purchase','settle','door','late','choice'].includes(id))for(const [i,r] of (id==='end'?[1.25,1.5,2,2.5]:[1.5,2]).entries())play(bus.fx,t+.115*(i+1),f*r,d,.092)
}

