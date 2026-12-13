import {expressions} from './expression.js';

function part(image,lines=[0,image.height]){
  return {image,rows:lines.map(v=>({v,x:0,y:v})),matrix:[],dirty:false};
}
function spring(){
  let position=0, velocity=0;
  return {
    update(target,dt,omega){
      // 小步積分，避免低幀率時彈簧發散。
      while(dt>0) {
        const step=Math.min(1/120,dt);
        velocity+=((target-position)*omega*omega-1.1*omega*velocity)*step;
        position+=velocity*step; dt-=step;
      }
      return position;
    },
    reset(){position=velocity=0;}
  };
}

const rotation=(x,y,a)=>{
  const c=Math.cos(a),s=Math.sin(a);
  return [c,s,-s,c,x-c*x+s*y,y-s*x-c*y];
};
// 關節用父層的局部座標，子節沿用前一節的位移和角度。
function compose([a,b,c,d,e,f],[u,v,w,k,x,y]){
  return [a*u+c*v,b*u+d*v,a*w+c*k,b*w+d*k,a*x+c*y+e,b*x+d*y+f];
}
function place(p,frame,x,y,w,h){
  p.matrix=compose(frame,[w/p.image.width,0,0,h/p.image.height,x,y]);
}

// 模型補畫的重疊髮束以局部遮罩分界；不覆寫來源圖片。
function mask(image,path){
  const canvas=document.createElement('canvas');
  canvas.width=image.width;canvas.height=image.height;
  const ctx=canvas.getContext('2d');
  ctx.clip(new Path2D(path));
  ctx.drawImage(image,0,0);
  return canvas;
}

function shadedNeck(image){
  const out=document.createElement('canvas');
  out.width=image.width;out.height=image.height;
  const ctx=out.getContext('2d');
  ctx.drawImage(image,0,0);
  // 耳下的頸側往外展，鎖骨、項鍊與肩膀保留原圖的位置。
  ctx.clearRect(117,0,57,39);
  for(let y=0;y<39;y++){
    const curve=(1-y/39)**2;
    ctx.drawImage(image,122,y,47,1,122-5*curve,y,47+15*curve,1);
  }
  ctx.globalCompositeOperation='source-atop';
  const shade=ctx.createLinearGradient(140,24,129,51);
  shade.addColorStop(0,'rgba(134,42,45,.25)');
  shade.addColorStop(1,'rgba(134,42,45,0)');
  ctx.fillStyle=shade;
  ctx.fillRect(116,0,50,53);
  return out;
}

// 把下顎輪廓投到脖子上，只更新頸部的小塊材質，不連帶更新整張身體。
function jawShadow(body,skull){
  const canvas=document.createElement('canvas');
  canvas.width=58;canvas.height=64;
  const ctx=canvas.getContext('2d');
  const layer=part(canvas);
  const tint=ctx.createLinearGradient(0,34,0,62);
  tint.addColorStop(0,'rgba(112,27,32,.35)');
  tint.addColorStop(1,'rgba(112,27,32,0)');
  function update(world,head,shift,shoulderY) {
    const x=448+shift, y=311+shoulderY;
    const [a,b,c,d,e,f]=head;
    ctx.clearRect(0,0,58,64);
    ctx.save();
    ctx.setTransform(a,b,c,d,e-x,f-y);
    ctx.drawImage(skull,370,24,253.6,335.2);
    ctx.globalAlpha=.4;
    ctx.drawImage(skull,370,28,253.6,335.2);
    ctx.restore();
    ctx.save();
    ctx.globalCompositeOperation='source-in';
    ctx.fillStyle=tint;
    ctx.fillRect(0,0,58,64);
    ctx.globalCompositeOperation='destination-in';
    ctx.drawImage(body,-190,-13,body.width*1.499,body.height*1.499);
    ctx.restore();
    layer.matrix=compose(world,[1,0,0,1,x,y]);
    layer.dirty=true;
  }
  return {layer,update};
}

export function assemble(images){
  const face=expressions(images);
  const body=part(shadedNeck(images.body),[0,16,32,72,139,248,376,565,725,814]);
  const skull=part(images.headBase), clip=part(images.ribbon);
  const shadow=jawShadow(body.image,skull.image);
  const eyes=face.eyes.map(e=>part(e.image)), mouth=part(face.mouth.image);
  const brows=face.brows.map(b=>part(b.image));
  const locks=['L','R'].map(side=>[0,1,2].map(i=>part(images['curl'+side+i])));
  const fringe=[
    part(mask(images.bangL,'M0 0H196V174Q100 156 72 185Q37 199 0 197Z')),
    part(mask(images.bangC,'M156 0H250V225H112L150 174Q167 143 168 87Q166 72 149 49Z')),
    part(mask(images.bangR,'M68 0H193V255L125 236Q115 203 110 139Q109 91 68 41Z'))
  ];
  const parts=[body,shadow.layer,...locks[0].slice().reverse(),...locks[1].slice().reverse(),
    skull,...eyes,...brows,mouth,fringe[2],fringe[0],fringe[1],clip];
  const chains=locks.map(()=>[spring(),spring(),spring()]);
  const strands=fringe.map(spring),bowSpring=spring();
  const dampers=[...chains.flat(),...strands,bowSpring];

  function animate({dt,scale,center,top,shift,lift,roll,nod,twist,energy,breath,pulse,amp,
      gx,gy,blink,opening,round,manual,bounce,look}) {
    const world=[scale,0,0,scale,center,top];
    // 頭骨和脖子共用耳下的關節。頸頂藏在臉內，頸根固定在鎖骨。
    const shoulderY=lift+2.2*amp*pulse;
    const rise=Math.max(0,Math.min(1,-shoulderY/16));
    const neckX=shift+gx*1.6+look*.55;
    // 抬頭靠轉動表現。肩膀上抬時，限制下巴與鎖骨的相對距離。
    const neckY=shoulderY+5+4*rise*rise*(3-2*rise)+gy*1.2+nod*1.8+amp*breath*.5;
    body.matrix=compose(world,[1.499,0,0,1.499,258,298]);
    for(const r of body.rows){
      const upper=1-Math.max(0,Math.min(1,(r.v-70)/205));
      const lower=1-Math.max(0,Math.min(1,(r.v-230)/490));
      const neck=Math.max(0,Math.min(1,(32-r.v)/16));
      const base=lift*upper+2.2*amp*pulse*lower;
      r.x=(shift*(.44*lower+.56*upper)+(neckX-shift)*neck)/1.499;
      r.y=r.v+(base+(neckY-base-12)*neck)/1.499;
    }
    const joint=compose([1,0,0,1,neckX,neckY],
      compose(rotation(477,317,roll),[1,0,0,1-twist,-8,317*twist]));
    const head=compose(world,joint);
    shadow.update(world,joint,shift,shoulderY);
    // 中段和尾端從上個支點繼承運動，彼此交疊，彎曲時不會拉開髮圈。
    const anchors=[
      [[405,150,295,108,132,102],[365,193,311,178,106,93],[373,261,333,242,78,108]],
      [[608,156,574,119,120,97],[639,200,584,186,106,91],[631,267,588,249,75,103]]
    ];
    for(let side=0;side<2;side++){
      const direction=side===0?1:-1;
      const offset=side===0?manual.left:manual.right;
      let parent=head, lag=energy-roll*.79-direction*breath*.018*amp;
      for(let j=0;j<3;j++){
        const [px,py,x,y,w,h]=anchors[side][j];
        const theta=chains[side][j].update(lag,dt,14.8-side*1.2-j*1.85);
        const flex=Math.max(-.34,Math.min(.34,theta))*bounce*[.74,.48,.42][j];
        const a=flex+offset*direction*[.17,.114,.09][j];
        parent=compose(parent,rotation(px,py,a));
        place(locks[side][j],parent,x,y,w,h);
        lag=theta*.73+energy*.21;
      }
    }

    place(skull,head,370,19,253.6,335.2);
    // 原稿的左右眼已有透視和傾角，只套用頭底與原稿間的位移。
    const features=compose(head,[1,0,0,1,-4+gx*2.3,5+gy*1.5]);
    for(let i=0;i<2;i++){
      const openness=(1-blink)*(i?manual.eyeR:manual.eyeL);
      eyes[i].dirty=face.eyes[i].update(openness,gx,gy);
      const [ex,ey,ew,eh]=face.eyes[i].box;
      place(eyes[i],features,ex,ey-1.5,ew,eh);
      const liftBrow=(1-openness)*1.5-opening*2.5;
      const [x,y,w,h]=face.brows[i].box;
      // 眉尾埋入會移動的側瀏海，保留原本斜挑的眉峰。
      place(brows[i],features,x-(i?6:1),y+liftBrow-1,w+(i?10:3),h);
    }
    mouth.dirty=face.mouth.update(opening,round);
    const [mx,my,mw,mh]=face.mouth.box;
    place(mouth,features,mx+2,my,mw,mh);

    const roots=[
      [528,112,386,100,157,242],[536,115,387,98,199,174],[550,114,480,80,154,261]
    ];
    for(let i=0;i<3;i++){
      const [px,py,x,y,w,h]=roots[i];
      const response=strands[i].update(.56*energy-.8*roll,dt,14+i*2.2);
      const angle=[.009,.068,-.015][i]+(response*bounce+manual.fringe*.32)*[.24,.30,.20][i];
      place(fringe[i],compose(head,rotation(px,py,angle)),x,y,w,h);
    }
    const tilt=bowSpring.update(-roll*.46+energy*.55,dt,16);
    place(clip,compose(head,rotation(416,130,tilt*bounce)),362,17,94,148);
  }
  return {parts,animate,previews:face.previews,reset:()=>dampers.forEach(s=>s.reset())};
}
