// 兩眼各有一份眼框和虹膜。先把瞳孔限制在當前的眼白內，再把它交給兩個繪圖後端。
function sheet(w,h) {
  const canvas=document.createElement('canvas');
  canvas.width=w; canvas.height=h;
  return canvas.getContext('2d');
}
function cached(ctx,draw){
  let key;
  return {image:ctx.canvas,update(...values){
    const stamp=values.map(v=>Math.round(v*80)).join('/');
    if(stamp===key) return false;
    key=stamp;
    ctx.clearRect(0,0,ctx.canvas.width,ctx.canvas.height);
    ctx.save();
    draw(ctx,...values);
    ctx.restore();
    return true;
  }};
}

// 使用立繪的 1024 × 1536 座標。所有遮罩都在載入時建立，兩個繪圖後端共用。
function sample(texture,box,outline,ink=false){
  const [x,y,w,h]=box, ctx=sheet(w,h);
  ctx.save();
  ctx.translate(-x,-y);
  ctx.clip(new Path2D(outline));
  ctx.drawImage(texture,424,196);
  ctx.restore();
  if(ink){
    // 讓眉毛、閉眼線條和微笑的淡邊透出底層膚色。
    const pixels=ctx.getImageData(0,0,w,h), data=pixels.data;
    for(let i=0;i<data.length;i+=4){
      const alpha=Math.max(0,Math.min(1,(216-data[i+1])/108));
      data[i+3]*=alpha;
      if(alpha>0 && alpha<1){
        // 去掉半透明線條已混入的底色，避免疊回臉上時輪廓變淡。
        data[i]=(data[i]-255*(1-alpha))/alpha;
        data[i+1]=(data[i+1]-216*(1-alpha))/alpha;
        data[i+2]=(data[i+2]-201*(1-alpha))/alpha;
      }
    }
    ctx.putImageData(pixels,0,0);
  }
  return {image:ctx.canvas,box};
}

const contours=[
  {
    side:'L',name:'左',box:[440,224,64,50],anchor:[470,261,.18],
    eye:'M443 242 L449 239 L451 236 L458 234 L463 231 L473 227 Q493 227 500 244 L500 251 L490 266 Q466 279 453 260 L445 245 Z',
    white:'M451 246 Q460 236 472 237 Q488 238 496 251 Q495 266 475 268 Q453 269 451 246Z',
    iris:[455,234,33,35],disk:'M460 240 Q466 233 479 236 Q489 240 483 255 C478 271 455 271 457 250 Q457 243 460 240Z',
    lid:'M445 252 L448 248 Q472 260 492 254 L494 265 L463 271 L451 267 L445 263Z',
    brow:[475,206,35,28],arch:'M481 210 Q495 215 508 229 L507 233 Q493 222 481 210Z'
  },
  {
    side:'R',name:'右',box:[534,240,54,48],anchor:[560,278,.10],
    eye:'M538 261 L546 249 Q563 238 573 245 L581 250 L579 253 L584 257 L584 264 L586 267 L581 266 Q568 291 543 284Z',
    white:'M539 263 Q551 248 568 254 Q582 258 571 273 Q561 285 545 280 Q539 278 539 263Z',
    iris:[539,249,31,34],disk:'M543 263 Q550 250 563 251 C571 253 566 277 554 280 Q540 283 542 269Z',
    lid:'M537 273 L540 266 Q558 273 576 271 L578 280 L571 286 L550 285Z',
    brow:[551,223,35,19],arch:'M554 237 Q564 228 582 226 L582 230 Q572 230 554 239Z'
  }
];

function eye(images,shape,previews){
  const {side,name,box,anchor:[ax,ay,slope]}=shape;
  const [x,y,w,h]=box;
  const rest=sample(images.portrait,box,shape.eye);
  const frame=sheet(w,h);
  frame.drawImage(rest.image,0,0);
  const lid=sample(images.blink,box,shape.lid,true);
  const iris=sample(images.portrait,shape.iris,shape.disk);
  const [ix,iy]=iris.box;
  const aperture=new Path2D(shape.white);
  frame.save();
  frame.translate(-x,-y);
  const shade=frame.createLinearGradient(0,ay-23,0,ay-7);
  shade.addColorStop(0,'#b4a8ae');shade.addColorStop(1,'#fffdfb');
  frame.fillStyle=shade;
  frame.fill(aperture);
  frame.restore();
  previews['eye'+side]={label:name+'眼框',image:frame.canvas};
  previews['iris'+side]={label:name+'虹膜',image:iris.image};

  const layer=cached(sheet(w,h),(ctx,f,gx,gy)=>{
    // 眼皮收向各自的閉眼線，虹膜保持原比例，只受眼瞼開口裁切。
    const closed=Math.max(0,Math.min(1,(.32-f)/.24));
    ctx.translate(-x,-y);
    // 完全睜眼且視線回中時，保留原畫每一筆。開始移動才漸入分層眼球。
    const motion=Math.min(1,Math.max(1-f,Math.abs(gx),Math.abs(gy))*10);
    if(motion===0){
      ctx.drawImage(rest.image,x,y);
      return;
    }
    if(closed<1){
      ctx.save();
      ctx.globalAlpha=1-closed;
      ctx.transform(1,(1-f)*slope,0,f,0,(1-f)*(ay-ax*slope));
      ctx.drawImage(frame.canvas,x,y);
      ctx.clip(aperture);
      ctx.setTransform(1,0,0,1,-x,-y);
      ctx.drawImage(iris.image,ix+gx*3.8,iy+gy*2.25);
      ctx.restore();
    }
    if(motion<1){
      ctx.globalAlpha=1-motion;
      ctx.drawImage(rest.image,x,y);
    }
    if(closed>0){
      ctx.globalAlpha=closed;
      ctx.drawImage(lid.image,x,y);
    }
  });
  return {...layer,box};
}

export function expressions(images){
  const previews={};
  const eyes=contours.map(shape=>eye(images,shape,previews));
  const brows=contours.map(({side,name,brow,arch})=>{
    const detail=sample(images.portrait,brow,arch,true);
    previews['brow'+side]={label:name+'眉',image:detail.image};
    return detail;
  });
  const smile=sample(images.portrait,[484,299,41,19],
    'M486 300 Q502 315 524 308 L523 316 Q495 320 486 306Z',true);
  const ah=sample(images.talk,[485,296,41,30],
    'M489 304 Q491 296 508 300 Q525 302 522 310 Q516 325 502 323 Q489 318 489 304Z');
  previews.smile={label:'微笑',image:smile.image};
  previews.ah={label:'開口',image:ah.image};
  const box=[482,294,48,36];
  const mouth=cached(sheet(box[2],box[3]),(ctx,amount,round)=>{
    const f=Math.min(1,amount);
    ctx.translate(-box[0],-box[1]);
    if(f<.14){
      ctx.globalAlpha=1-Math.min(1,f/.14);
      ctx.drawImage(smile.image,...smile.box);
    }
    if(f>0){
      ctx.globalAlpha=Math.min(1,f/.14);
      if(f>=.46 && round<=.52){
        // 原圖的開口已有頭部傾角，保留微露的牙齒與不對稱的嘴角。
        const h=8+22*f;
        ctx.drawImage(ah.image,485,304-8*f,41,h);
      }else{
        const w=round>.52?16+f*4:35, h=6+20*f;
        ctx.translate(505,307+4*f);
        ctx.rotate(.18);
        ctx.drawImage(round>.52?images.oh:images.open,-w/2,-h/2,w,h);
      }
    }
  });
  return {eyes,brows,mouth:{...mouth,box},previews};
}
