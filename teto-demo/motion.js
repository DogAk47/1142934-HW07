import {canvasStage,gpuStage} from './renderer.js';
import {assemble} from './rig.js';

const $=id=>document.getElementById(id);
const buttons=key=>[...document.querySelectorAll('[data-'+key+']')];
const stage=$('stage'), surface=$('surface'), selector=$('renderer');
const reduce=matchMedia('(prefers-reduced-motion: reduce)').matches;
const clamp=(x,lo,hi)=>Math.max(lo,Math.min(x,hi));
const TAU=Math.PI*2;
const motionNames={idle:'待機中',beat:'律動中',sing:'口型示範'};
const stageViews=buttons('view'), modes=buttons('mode');
const smooth=(v,target,k,dt)=>target+(v-target)*Math.exp(-k*dt);

async function start() {
  const images={};
  const files=__LAYERS__;
  const order=['body','headBase','bangL','bangC','bangR','ribbon','browL','browR',
    'eyeL','eyeR','irisL','irisR','smile','open','ah','oh','curlL0','curlL1','curlL2','curlR0','curlR1','curlR2'];
  await Promise.all(Object.entries(files).map(async ([name,{src}])=>{
    const img=new Image();img.src=src;await img.decode();
    images[name]=img;
  }));
  const rig=assemble(images), parts=rig.parts;
  for(const name of order){
    const detail=rig.previews[name];
    const label=detail?.label??files[name].label;
    const frame=document.createElement('figure'),caption=document.createElement('figcaption');
    const el=new Image();
    el.alt=label;el.src=detail?detail.image.toDataURL():files[name].src;
    caption.textContent=label;
    frame.append(el,caption);$('parts').append(frame);
  }
  const manual={};
  const channels=['eyeL','eyeR','mouth','fringe','left','right'];
  const controls=['amount','bounce',...channels];
  let device, width, height, dirty=true, zoom=0;
  let view='full',mode='idle',paused=reduce, t=0, last=0;
  let actionBlink=-1,nod=-2,shake=-2, nextBlink=2.1;
  let gx=0,gy=0,targetX=0,targetY=0,beat=0,sing=0;
  let amount=0, bounce=0;
  const urlMode=new URLSearchParams(location.search);
  if(urlMode.get('renderer')==='canvas'||urlMode.has('flat')) selector.value='canvas';

  function resize(){
    const ratio=Math.min(device.label==='Canvas 2D'?1.35:2,window.devicePixelRatio||1);
    width=Math.max(1,Math.round(surface.clientWidth*ratio));
    height=Math.max(1,Math.round(surface.clientHeight*ratio));
    device.resize(width,height);
    dirty=true;
  }
  function mount(forceCanvas=false){
    device?.dispose();
    let canvas=document.createElement('canvas');
    let next;
    if(!forceCanvas && selector.value==='auto') {
      try {
        next=gpuStage(canvas,parts,()=>{mount(true);});
      } catch(err){console.warn('WebGL 無法啟動，使用 Canvas 2D',err);}
    }
    if(!next) {
      canvas=document.createElement('canvas');
      next=canvasStage(canvas);
    }
    device=next;
    surface.replaceChildren(canvas);
    $('engine').textContent=device.label;
    resize();
  }

  function pose(dt) {
    const amp=amount/65, rhythm=t*TAU*124/60;
    beat=smooth(beat,mode==='idle'?0:1,8,dt);
    sing=smooth(sing,mode==='sing'?1:0,10,dt);
    gx=smooth(gx,$('follow').checked?targetX:0,9,dt);
    gy=smooth(gy,$('follow').checked?targetY:0,9,dt);
    if(t>=nextBlink){actionBlink=t;nextBlink=t+2.7+Math.random()*2.4;}
    const blinkTime=t-actionBlink;
    const blink=blinkTime<.21?Math.sin(Math.PI*Math.pow(blinkTime/.21,.77))**2:0;
    const vowel=.36+.50*Math.sin(1.5*rhythm+.25)+.22*Math.sin(rhythm*2.5)+.16*Math.cos(rhythm/2);
    const opening=(1-sing)*manual.mouth+sing*clamp(vowel,0,1);
    const round=sing*Math.max(0,Math.sin(.50*rhythm));
    const breath=Math.sin(1.83*t-.25), pivot=Math.sin(t*1.55);
    const nodTime=t-nod, shakeTime=t-shake;
    const accent=nodTime<.77?Math.sin(nodTime*TAU/.77)*Math.sin(Math.PI*nodTime/.77):0;
    const hairCue=shakeTime<1?Math.sin(shakeTime*TAU*1.5)*Math.sin(Math.PI*shakeTime)**2:0;
    const pulse=beat*Math.cos(rhythm);
    const lift=amp*(-5.7*breath+9*pulse)+accent*12;
    const shift=amp*(8.8*pivot+11*beat*Math.sin(.5*rhythm))+gx*5+hairCue*13;
    const turn=amp*(.034*Math.sin(1.43*t+.5)+.043*beat*Math.sin(rhythm*.5-.48)) +
      gx*.065+gy*.016+accent*.08+hairCue*.144;
    const swing=amp*(.044*Math.cos(t*1.83)+.084*beat*Math.sin(rhythm+.22));

    // 虛擬舞台沿用待機立繪的 1024 × 1536 座標，鞋底落在 y=1514。
    const ratio=height/surface.clientHeight;
    const floor=height*.91-22*ratio;
    const far=Math.min(width/635,(floor-.036*height)/1492);
    const near=Math.min(width/598,height/766);
    const scale=far+(near-far)*zoom;
    const center=width/2-514*scale;
    const top=(floor-1514*far)*(1-zoom)+height*.054*zoom;
    rig.animate({
      dt,scale,center,top,shift,lift,roll:turn,nod:accent,twist:gy*.012+.029*accent,
      energy:swing+hairCue*.38,breath,pulse,amp,gx,gy,blink,opening,round,
      manual,bounce:bounce/75,look:amp*2.4*Math.sin(1.81*t)
    });
    device.draw(parts);
  }

  function setView(next) {
    view=next;
    const split=view==='parts';
    stage.classList.toggle('split',split);
    stage.classList.toggle('close',view==='close');
    $('parts').hidden=!split; surface.style.visibility=split?'hidden':'visible';
    stageViews.forEach(b=>b.setAttribute('aria-pressed',b.dataset.view===view));
    if(!split) zoom=view==='close'?1:0;
    dirty=true;
    updateStatus();
  }
  function updateStatus(){
    $('status').textContent=view==='parts'?'拆件檢視':paused?'已暫停':motionNames[mode];
    const play=paused || view==='parts';
    const button=$('toggle');
    button.title=play?'播放動作':'暫停動作';
    button.setAttribute('aria-label',button.title);
    button.querySelector('use').setAttribute('href',play?'#play':'#pause');
  }
  function resume(){
    if(view==='parts') setView(zoom?'close':'full');
    paused=false;updateStatus();
  }
  function setMode(name) {
    mode=name;
    modes.forEach(b=>b.setAttribute('aria-pressed',b.dataset.mode===mode));
    updateStatus();
  }
  function levels(){
    for(const name of controls) {
      const n=$(name);
      n.style.setProperty('--fill',100*(n.value-n.min)/(n.max-n.min)+'%');
      if(channels.includes(name))manual[name]=n.value/100;
      $('val-'+name).value=n.value+'%';
    }
    amount=+$('amount').value;bounce=+$('bounce').value;dirty=true;
  }
  for(const b of stageViews) b.onclick=()=>setView(b.dataset.view);
  for(const b of modes) b.onclick=()=>{setMode(b.dataset.mode);resume();};
  for(const name of controls) $(name).oninput=()=>{
    if(view==='parts')setView(channels.includes(name)?'close':'full');
    levels();
  };
  function setDetail(show) {
    $('main-controls').hidden=show;
    $('fine-controls').hidden=!show;
    $('detail').setAttribute('aria-expanded',String(show));
    $('detail').textContent=show?'返回動作':'細部控制';
    if(show) {setView('close');setMode('idle');sing=0;}
  }
  $('detail').onclick=()=>setDetail($('fine-controls').hidden);
  $('follow').onchange=()=>{dirty=true;};
  $('blink').onclick=()=>{resume();actionBlink=t;nextBlink=t+3.6;};
  $('bow').onclick=()=>{resume();nod=t;};
  $('sway').onclick=()=>{resume();shake=t;};
  $('toggle').onclick=()=>{
    if(paused || view==='parts') resume();
    else {paused=true;updateStatus();}
  };
  $('restore').onclick=()=>{
    t=0;nod=shake=actionBlink=-2;beat=sing=gx=gy=targetX=targetY=0;nextBlink=2.1;
    rig.reset();setDetail(false);
    for(const name of controls) $(name).value=$(name).defaultValue;
    $('follow').checked=true;
    paused=reduce;levels();setMode('idle');setView('full');
  };
  selector.onchange=()=>mount();
  function track(e){
    const rect=stage.getBoundingClientRect();
    targetX=clamp((e.clientX-rect.left)/rect.width*2-1,-1,1);
    targetY=clamp((e.clientY-rect.top)/rect.height*2-1,-1,1);
  }
  stage.addEventListener('pointermove',track);
  stage.addEventListener('pointerdown',track);
  stage.addEventListener('pointerleave',()=>{targetX=targetY=0;});
  document.addEventListener('visibilitychange',()=>{last=0;});
  const meter=document.querySelector('.meter');
  function frame(now) {
    requestAnimationFrame(frame);
    if(document.hidden || view==='parts' || (paused&&!dirty)){last=0;return;}
    // 相容模式限制更新頻率，背景分頁及暫停狀態不重繪。
    if(!dirty && last && now-last<(device.label==='Canvas 2D'?32:15)) return;
    const dt=last&&!paused?Math.min(.067,(now-last)/1000):0;
    last=now; t+=dt;
    try {pose(dt);}catch(err){
      if(device.label==='Canvas 2D') throw err;
      console.warn('WebGL 中斷，切換至 2D',err);mount(true);pose(0);
    }
    dirty=false;
    meter.style.setProperty('--progress',((t%8)/8*100)+'%');
    const pad=n=>String(Math.floor(n)).padStart(2,'0');
    const stamp=pad(t/60)+':'+pad(t%60);
    if($('time').textContent!==stamp) $('time').textContent=stamp;
  }
  levels(); updateStatus();mount();
  new ResizeObserver(resize).observe(surface);
  requestAnimationFrame(frame);
}
start().catch(err=>{
  console.error(err);
  $('notice').hidden=false;
  $('notice').textContent='無法載入動態預覽，請確認瀏覽器支援 Canvas 2D。';
});
