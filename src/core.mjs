export function clamp(x,a,b){return Math.max(a,Math.min(b,x))}

export function validLoop(loop,d){return loop===null||Number.isFinite(loop.startSec)&&Number.isFinite(loop.endSec)&&loop.startSec>=0&&loop.endSec<=d&&loop.endSec>loop.startSec&&typeof loop.on==="boolean"}

export function envelope(loop,d,pre,grace){return loop?.on?{start:Math.max(0,loop.startSec-pre),end:Math.min(d,loop.endSec+grace)}:null}

export function laneAt(t,d,end=false){if(!(d>0))return {lane:0,f:0};const q=clamp(t/d*10,0,10);const n=Math.round(q);const exact=Math.abs(q-n)<1e-10;const lane=clamp(end&&exact&&n>0?n-1:Math.floor(exact?n:q),0,9);return {lane,f:clamp(q-lane,0,1)}}

export function laneTime(i,f,d){return (clamp(i,0,9)+clamp(f,0,1))*d/10}

export function clockPosition(base,elapsed,rate,d,range){let t=base+Math.max(0,elapsed)*rate;if(range&&t>=range.end)return range.start+(t-range.end)%(range.end-range.start);return clamp(t,0,d)}

export function createTransport(context){
 let buffer=null,title="",rate=1,pre=3,grace=0,loop=null,cues=[],source=null,playing=false,position=0,at=0,epoch=0;const listeners=new Set();
 const duration=()=>buffer?.duration??0;
 const range=()=>envelope(loop,duration(),pre,grace);
 const now=(when=context.currentTime)=>playing?clockPosition(position,when-at,rate,duration(),range()):position;
 const snapshot=()=>({buffer,title,duration:duration(),position:now(),playing,rate,pre,grace,loop:loop?{...loop}:null,cues:[...cues]});
 const notify=()=>{for(const fn of listeners)fn(snapshot())};
 function hold(when=context.currentTime){position=now(when);at=when}
 function stopSource(){epoch++;if(source){source.onended=null;try{source.stop()}catch{}source.disconnect();source=null}}
 function setNativeLoop(){if(!source)return;const r=range();if(r){source.loopStart=r.start;source.loopEnd=r.end;source.loop=true}else source.loop=false}
 function startAt(t){stopSource();position=clamp(t,0,duration());at=context.currentTime;if(!buffer||position>=duration()){playing=false;notify();return}const s=context.createBufferSource();source=s;s.buffer=buffer;s.playbackRate.value=rate;s.connect(context.destination);setNativeLoop();playing=true;const token=epoch;s.onended=()=>{if(token!==epoch||source!==s)return;playing=false;position=duration();source=null;s.disconnect();notify()};s.start(at,position);notify()}
 function seekTo(t){if(!buffer)return;let target=clamp(t,0,duration());if(playing){const r=range();if(r&&target===r.end)target=Math.max(loop.startSec,target-1/(buffer.sampleRate||48000));startAt(target)}else{position=target;notify()}}
 function replaceLoop(next){if(!validLoop(next,duration()))return false;hold();loop=next?{...next}:null;const r=range();if(playing&&r&&position>=r.end)startAt(r.start);else{setNativeLoop();notify()}return true}
 let intent=0;
 return {
  snapshot,subscribe(fn){listeners.add(fn);return()=>listeners.delete(fn)},
  load(next,name){if(!next||!(next.duration>0))throw Error("Empty audio");intent++;stopSource();buffer=next;title=name;playing=false;position=0;at=context.currentTime;loop=null;cues=[];notify()},
  async play(restart=false){if(!buffer||playing&&!restart)return;const token=++intent;await context.resume();if(token!==intent)return;const r=range();startAt(r?r.start:restart||position>=duration()?0:position)},
  pause(){intent++;if(playing){hold();playing=false;stopSource();notify()}},
  async restart(){return this.play(true)},
  seek(t){if(!buffer||!Number.isFinite(t))return;intent++;const target=clamp(t,0,duration());if(loop?.on&&(target<loop.startSec||target>loop.endSec)){hold();loop={...loop,on:false};setNativeLoop()}seekTo(target)},
  step(delta){if(!buffer)return;intent++;const p=now()+delta;seekTo(loop?.on?clamp(p,loop.startSec,loop.endSec):clamp(p,0,duration()))},
  setLoop(next){return replaceLoop(next)},
  async toggleLoop(){if(!loop)return;if(loop.on){replaceLoop({...loop,on:false});return}const was=playing;hold();loop={...loop,on:true};if(was){startAt(range().start)}else await this.play(true)},
  setRate(next){if(!Number.isFinite(next)||next<.5||next>1.25)return false;const when=context.currentTime;hold(when);rate=next;if(source)source.playbackRate.setValueAtTime(rate,when);notify();return true},
  setEnvelope(p,g){if(!Number.isFinite(p)||!Number.isFinite(g)||p<0||g<0)return false;hold();pre=p;grace=g;const r=range();if(playing&&r&&position>=r.end)startAt(r.start);else{setNativeLoop();notify()}return true},
  moveCue(index,t){if(!buffer||!Number.isInteger(index)||index<0||index>=cues.length||!Number.isFinite(t))return false;cues[index]=clamp(t,0,duration());notify();return true},
  addCue(t){if(buffer&&Number.isFinite(t)){cues=[...cues,clamp(t,0,duration())];notify()}},
 };
}

export function peakBins(buffer,count,normalize=true){const n=buffer.length;const arrays=Array.from({length:buffer.numberOfChannels},(_,c)=>buffer.getChannelData(c));const out=[];let max=0;for(let j=0;j<count;j++){let a=Math.floor(j*n/count),b=Math.min(n,Math.max(a+1,Math.floor((j+1)*n/count)));let peak=0,sum=0,k=0;for(let i=a;i<b;i++)for(const channel of arrays){const x=channel[i];peak=Math.max(peak,Math.abs(x));sum+=x*x;k++}const rms=Math.sqrt(sum/Math.max(1,k));max=Math.max(max,peak);out.push({peak,rms})}return normalize?out.map(x=>({peak:x.peak/(max||1),rms:x.rms/(max||1)})):out}
