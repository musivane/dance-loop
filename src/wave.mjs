import {peakBins,clamp} from './core.mjs';
const cache=new WeakMap();
function profile(buffer){
 if(!cache.has(buffer)){
   const raw=peakBins(buffer,7200,false),scale=raw.reduce((m,b)=>Math.max(m,b.peak),0)||1;
   cache.set(buffer,{scale,data:raw.map(b=>({peak:b.peak/scale,rms:b.rms/scale}))});
 }
 return cache.get(buffer);
}
export function bins(buffer){return profile(buffer).data}
export function drawWave(canvas,buffer,start=0,end=buffer?.duration??0,detail=false){
 if(!buffer)return;
 const rect=canvas.getBoundingClientRect();if(!rect.width||!rect.height)return;
 const dpr=Math.min(2,window.devicePixelRatio||1),w=Math.max(1,Math.round(rect.width*dpr)),h=Math.max(1,Math.round(rect.height*dpr));
 canvas.width=w;canvas.height=h;
 const ctx=canvas.getContext('2d'),{data,scale}=profile(buffer),D=buffer.duration,half=h*.46;
 const channels=detail?Array.from({length:buffer.numberOfChannels},(_,i)=>buffer.getChannelData(i)):null;
 ctx.clearRect(0,0,w,h);ctx.fillStyle='#7c9aaf';
 for(let x=0;x<w;x++){
   const from=start+(end-start)*x/w,to=start+(end-start)*(x+1)/w;
   if(to<=0||from>=D)continue;
   let peak=0,sum=0,n=0;
   if(detail){
     const a=clamp(Math.floor(from*buffer.sampleRate),0,buffer.length-1),b=clamp(Math.max(a+1,Math.ceil(to*buffer.sampleRate)),0,buffer.length);
     for(let i=a;i<b;i++)for(const channel of channels){const v=channel[i]/scale;peak=Math.max(peak,Math.abs(v));sum+=v*v;n++}
   }else{
     const a=clamp(Math.floor(from/D*data.length),0,data.length-1),b=clamp(Math.max(a+1,Math.ceil(to/D*data.length)),0,data.length);
     for(let i=a;i<b;i++){const v=data[i];peak=Math.max(peak,v.peak);sum+=v.rms*v.rms;n++}
   }
   const p=Math.max(.5,peak*half),r=Math.max(.5,Math.sqrt(sum/Math.max(1,n))*half);
   ctx.globalAlpha=.38;ctx.fillRect(x,h/2-p,1,2*p);ctx.globalAlpha=.95;ctx.fillRect(x,h/2-r,1,2*r);
 }
 ctx.globalAlpha=1;
}
export function fmt(t){const s=Math.floor(Math.max(0,t));return Math.floor(s/60)+':'+String(s%60).padStart(2,'0')}
export function precise(t){return t.toFixed(3)+' s'}
export function fraction(e,el){const r=el.getBoundingClientRect();return clamp((e.clientX-r.left)/r.width,0,1)}
export function segment(el,a,b){el.style.left=(a*100)+'%';el.style.width=Math.max(0,(b-a)*100)+'%';el.hidden=b<=a}

export function headX(f,width,lineWidth){return clamp(f*width-lineWidth/2,0,Math.max(0,width-lineWidth))}
