// 所有控制點都以 1024 × 1536 的原稿為準。臉部貼圖只在表情改變時更新。
export function surface(w,h){
  const c=document.createElement('canvas');
  c.width=w;c.height=h;
  return c.getContext('2d');
}

export function cut(image,box,path,ox=0,oy=0){
  const [x,y,w,h]=box, g=surface(w,h);
  g.translate(-x,-y);
  if(path)g.clip(new Path2D(path));
  g.drawImage(image,ox,oy);
  return g.canvas;
}

function animated(box,paint){
  const [x,y,w,h]=box,g=surface(w,h);
  let last='';
  return {box,image:g.canvas,update(...values){
    const key=values.map(v=>Math.round(v*100)).join('/');
    if(last===key)return false;
    last=key;
    g.clearRect(0,0,w,h);
    g.save();g.translate(-x,-y);
    paint(g,...values);
    g.restore();
    return true;
  }};
}

const contours=[
  {box:[450,197,62,46],anchor:[481,235,.035],
   outline:'M452 212 L459 209 L466 206 L466 203 Q494 199 508 214 L511 220 Q500 242 476 239 L464 234 L459 218Z',
   white:'M463 217 Q481 204 500 215 L505 219 Q503 235 487 237 Q467 241 463 217Z',
   iris:[467,208,32,32],disk:'M469 214 Q481 206 495 211 C499 228 489 241 477 236 Q467 231 469 214Z',
   lid:'M456 227 Q480 233 505 226 L510 233 Q481 246 459 237Z'},
  {box:[548,206,51,45],anchor:[571,240,.063],
   outline:'M549 226 Q555 210 574 211 Q587 212 596 225 L592 229 Q581 252 555 246 L551 237Z',
   white:'M553 229 Q560 215 578 221 L587 227 Q581 245 565 245 Q551 245 553 229Z',
   iris:[551,216,27,32],disk:'M553 229 Q559 217 576 218 C576 233 570 247 560 245 Q551 244 553 229Z',
   lid:'M548 235 L553 231 Q570 236 590 231 L593 241 Q576 250 550 240Z'}
];

function buildEye({idle,blink},shape){
  const {box,anchor:[ax,ay,slope]}=shape;
  const [x,y,w,h]=box;
  const rest=cut(idle,box);
  const lash=cut(idle,box,shape.outline);
  const lid=cut(blink,box,shape.lid,432,160);
  const iris=cut(idle,shape.iris,shape.disk);
  const aperture=new Path2D(shape.white);
  const frame=surface(w,h);
  frame.translate(-x,-y);
  frame.drawImage(lash,x,y);
  const shade=frame.createLinearGradient(0,ay-19,0,ay-9);
  shade.addColorStop(0,'#c6c0c4');shade.addColorStop(1,'#fffefe');
  frame.fillStyle=shade;frame.fill(aperture);
  // 以閉眼原稿的上眼皮為底。在睜閉之間，原畫的睫毛遮住圓形虹膜。
  const closed=cut(blink,box,null,432,160);
  const skin=surface(w,h);
  skin.drawImage(closed,0,0);
  skin.translate(-x,-y);
  skin.clip(new Path2D(shape.lid));
  skin.drawImage(closed,0,ay-y-10,w,2,x,ay-10,w,20);
  const layer=animated(box,(g,f,gx,gy)=>{
    if(f<.035){g.drawImage(closed,x,y);return;}
    const gaze=Math.max(Math.abs(gx),Math.abs(gy));
    if(f>.994 && gaze<.01){g.drawImage(rest,x,y);return;}
    const base=f>.994?rest:skin.canvas;
    g.drawImage(base,x,y);
    g.save();
    g.transform(1,(1-f)*slope,0,f,0,(1-f)*(ay-ax*slope));
    if(f<=.994)g.drawImage(lash,x,y);
    g.clip(aperture);
    g.fillStyle=shade;g.fill(aperture);
    g.setTransform(1,0,0,1,-x,-y);
    g.drawImage(iris,shape.iris[0]+gx*3.3,shape.iris[1]+gy*1.9);
    g.restore();
    if(f>.994 && gaze<.22){
      g.globalAlpha=1-gaze/.22;
      g.drawImage(rest,x,y);
    }
    if(f<.32){
      g.globalAlpha=Math.min(1,(.32-f)/.26);
      g.drawImage(closed,x,y);
    }
  });
  return {...layer,frame:frame.canvas,iris,lid};
}

export function expressions(images){
  const eyes=contours.map(shape=>buildEye(images,shape));
  const box=[504,266,40,34];
  const smile=cut(images.idle,box);
  const open=cut(images.talk,box,null,432,160);
  const mouth=animated(box,(g,amount,round)=>{
    const f=Math.min(1,amount);
    g.drawImage(smile,box[0],box[1]);
    if(f<.025)return;
    // 以原本的嘴角為中心收放，發圓唇音時只縮窄橫向。
    const width=40*(.88+.12*f-.31*round);
    const height=34*(.16+.84*f);
    g.globalAlpha=Math.min(1,f*7);
    g.drawImage(smile,2,1,36,6,506,277,36,10);
    g.drawImage(open,524-width/2,281+2*f-height/2,width,height);
  });
  return {eyes,mouth,
    smile:cut(smile,[2,7,34,15],'M5 12 Q17 18 32 13 L31 16 Q17 22 5 15Z'),
    open:cut(open,[2,2,36,30],'M5 13 C9 1 34 1 35 13 Q33 30 19 30 Q5 29 5 13Z')
  };
}
