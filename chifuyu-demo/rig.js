import {expressions,surface} from './expression.js';
import {layers} from './layers.js';

const mix=(a,b,u)=>a+(b-a)*u;
const clamp=(v,k)=>Math.max(-k,Math.min(k,v));
function ease(x,a,b){
  const u=Math.min(1,Math.max(0,(x-a)/(b-a)));
  return u*u*(3-2*u);
}
function spring(frequency){
  let p=0,v=0;
  return {
    advance(goal,dt){
      while(dt>0){
        const step=Math.min(1/120,dt);
        v+=((goal-p)*frequency*frequency-1.3*v*frequency)*step;
        p+=step*v;dt-=step;
      }
      return p;
    },
    reset(){p=v=0;}
  };
}
function part({box,image},stops=[]){
  const [,y,,h]=box;
  const rows=[0,...stops.map(t=>t-y),h].map(v=>({v,x:0,y:v}));
  return {box,image,rows,matrix:[],dirty:false};
}

function compose([a,b,c,d,e,f],[u,v,w,k,x,y]){
  return [a*u+c*v,b*u+d*v,a*w+c*k,b*w+d*k,a*x+c*y+e,b*x+d*y+f];
}
function joint(x,y,angle,sy=1){
  const c=Math.cos(angle),s=Math.sin(angle);
  return [c,s,-s*sy,c*sy,x-c*x+s*sy*y,y-s*x-c*sy*y];
}
function place(p,frame){
  p.matrix=compose(frame,[1,0,0,1,p.box[0],p.box[1]]);
}

// 中央瀏海移動後，髮梢下方露出同一張臉的額頭和鼻樑底色。
function fringeLining(idle){
  const box=[501,147,82,90],g=surface(82,90);
  g.translate(-501,-147);
  g.clip(new Path2D('M507 146 Q505 186 521 211 L506 225 Q521 230 530 226 Q540 234 550 233 L544 218 Q573 202 576 176 L577 158Z'));
  g.drawImage(idle,491,182,12,15,501,146,80,62);
  g.drawImage(idle,518,233,21,12,501,208,80,30);
  // 眉毛穿過瀏海的部分向內延伸，讓撥開髮束時仍是連續的一筆。
  g.lineCap='round';g.lineWidth=2.6;g.strokeStyle='#352e32';
  g.stroke(new Path2D('M500 176 Q506 175 515 176 M557 183 Q567 182 582 187'));
  return {image:g.canvas,box};
}

export function assemble(images){
  const art=layers(images.idle),face=expressions(images);
  const body=part(art.body,[278,303,330,365,409,465,531,658,815,1000,1220,1370,1450]);
  const head=part(art.head), tuft=part(art.tuft),lining=part(fringeLining(images.idle));
  const braids=art.braids.map(({box,image,knot})=>part({box,image},
    [box[1]+9,355,368,380,knot-17,knot-5,knot+7,box[1]+box[3]-7]));
  const fringe=art.bangs.map(layer=>part(layer));
  const eyes=face.eyes.map(e=>part(e)),mouth=part(face.mouth);
  const parts=[body,...braids,head,...eyes,mouth,lining,...fringe,tuft];
  const springs=[14.5,12,16,18,15,20].map(spring);
  const [left,right,center,sideL,sideR,sprout]=springs;
  const [l,r]=face.eyes;
  const previews=[
    ['身體',body.image],['頭部',head.image],['左瀏海與髮夾',fringe[0].image],
    ['中央瀏海',fringe[1].image],['右瀏海',fringe[2].image],['呆毛',tuft.image],
    ['左眼框',l.frame],['右眼框',r.frame],['左虹膜',l.iris],['右虹膜',r.iris],
    ['左眼閉合',l.lid],['右眼閉合',r.lid],['淡笑',face.smile],['開口',face.open],
    ['左麻花辮',art.braids[0].previews[0]],['左蝴蝶結',art.braids[0].previews[1]],
    ['右麻花辮',art.braids[1].previews[0]],['右蝴蝶結',art.braids[1].previews[1]]
  ];

  function animate({dt,scale,center:origin,top,shift,lift,roll,nod,twist,energy,breath,pulse,amp,
                    gx,gy,blink,opening,round,manual,bounce,look}){
    const world=[scale,0,0,scale,origin,top];
    const lean=clamp(roll,.125);
    const headX=shift+gx*1.3+.35*look;
    const headY=lift+gy*1.3+nod*2+amp*.8*breath;
    const frame=compose(world,compose([1,0,0,1,headX,headY],joint(514,283,lean,1-twist)));
    // 鎖骨以上跟隨頭骨，從髖部到鞋底逐步收回位移。
    function spine(y){
      const neck=1-ease(y,273,375),trunk=1-ease(y,360,1030),legs=1-ease(y,670,1410);
      const x=mix(shift*(.5*legs+.5*trunk),headX,neck);
      const dy=mix(lift*trunk+pulse*amp*1.3*legs,headY,neck);
      return [x,dy];
    }
    place(body,world);
    for(const row of body.rows){
      const [x,y]=spine(row.v+body.box[1]);
      row.x=x;row.y=row.v+y;
    }
    const swing=energy-.5*lean;
    const drift=[left.advance(swing+.025*breath*amp,dt),right.advance(swing-.022*breath*amp,dt)];
    for(let i=0;i<2;i++){
      const p=braids[i],manualOffset=i?manual.right:manual.left;
      const force=clamp(drift[i]*30*bounce+manualOffset*9.5,11);
      place(p,world);
      for(const row of p.rows){
        const y=p.box[1]+row.v,[dx,dy]=spine(y);
        // 手指握住辮尾，髮結和中段有慣性，頭尾回到各自固定點。
        const weight=ease(row.v,0,51)*(1-ease(row.v,p.box[3]-54,p.box[3]));
        row.x=dx+force*weight;
        row.y=row.v+dy+weight*force*(i?.065:-.105);
      }
    }
    place(head,frame);
    for(let i=0;i<2;i++){
      const open=(1-blink)*(i?manual.eyeR:manual.eyeL);
      eyes[i].dirty=face.eyes[i].update(open,gx,gy);
      place(eyes[i],frame);
    }
    mouth.dirty=face.mouth.update(opening,round);
    place(mouth,frame);place(lining,frame);
    const winds=[sideL,center,sideR].map(s=>s.advance(swing,dt));
    fringe.forEach((p,i)=>{
      const {px,py}=art.bangs[i];
      const wind=clamp(winds[i]*bounce,.25);
      const angle=clamp(wind+.255*manual.fringe,.42)*[.05,.144,.045][i];
      place(p,compose(frame,joint(px,py,angle)));
    });
    const flick=sprout.advance(swing*1.25,dt)*bounce+.04*manual.fringe;
    place(tuft,compose(frame,joint(521,52,clamp(flick,.265))));
  }
  return {parts,previews,animate,reset:()=>springs.forEach(s=>s.reset())};
}
