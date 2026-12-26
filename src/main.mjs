import {createTransport} from './core.mjs';
import {createSimple} from './simple.mjs';
const app=document.querySelector('#app'),input=document.querySelector('#song'),toast=document.querySelector('#toast');
const context=new (window.AudioContext||window.webkitAudioContext)(), transport=createTransport(context);
let active=null,view='empty',loadToken=0,viewToken=0,timer;
function message(text){toast.textContent=text;toast.hidden=false;clearTimeout(timer);timer=setTimeout(()=>toast.hidden=true,3000)}
const choose=()=>input.click();
const services={transport,choose,message,showSimple:()=>switchView('simple'),showMap:()=>switchView('map')};
async function switchView(next){const token=++viewToken;if(next==='map'){try{const m=await import('./map.mjs');if(token!==viewToken)return;active?.dispose();active=null;active=m.createMap(app,services);view='map'}catch(e){if(token!==viewToken)return;message('Map unavailable; Practice remains available');if(!active||view!=='simple'){active?.dispose();app.replaceChildren();active=createSimple(app,services);view='simple'}}}else{active?.dispose();active=createSimple(app,services);view='simple'}}
async function load(file){if(!file)return;const token=++loadToken;try{const b=await context.decodeAudioData(await file.arrayBuffer());if(token!==loadToken)return;if(!(b?.duration>0))throw Error('Empty audio');active?.dispose();active=null;transport.load(b,file.name);switchView('simple')}catch(e){if(token===loadToken)message('Could not decode this audio file')}}
function demo(){++loadToken;const sr=22050,d=30,b=context.createBuffer(1,sr*d,sr),a=b.getChannelData(0);for(let i=0;i<a.length;i++){const t=i/sr,p=t%.5;a[i]=.32*Math.sin(2*Math.PI*80*p)*Math.exp(-p*30)+.08*Math.sin(2*Math.PI*440*t)*Math.exp(-p*12)}transport.load(b,'Demo');switchView('simple')}
input.onchange=()=>{const f=input.files[0];input.value='';load(f)};
document.addEventListener('dragover',e=>e.preventDefault());document.addEventListener('drop',e=>{e.preventDefault();load(e.dataTransfer.files[0])});
document.addEventListener('keydown',e=>{if(view==='empty'||e.target.closest('input,textarea,select,button')||e.altKey||e.ctrlKey||e.metaKey)return;if(e.code==='Space'){e.preventDefault();transport.snapshot().playing?transport.pause():transport.play().catch(()=>message('Playback unavailable'))}else if(e.key==='ArrowLeft'||e.key==='ArrowRight'){e.preventDefault();transport.step((e.key==='ArrowLeft'?-1:1)*(e.shiftKey?1:5))}});
function frame(){active?.frame(transport.snapshot());requestAnimationFrame(frame)}requestAnimationFrame(frame);
toast.hidden=true;app.innerHTML='<section class="empty"><h1>DanceLoop</h1><button class="choose">Choose a song</button><button class="demo">Try demo</button><p>Audio stays in this browser.</p></section>';app.querySelector('.choose').onclick=choose;app.querySelector('.demo').onclick=demo;
