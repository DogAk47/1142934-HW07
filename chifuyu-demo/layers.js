import {cut,surface} from './expression.js';

// 座標均為原稿像素。每條辮子上端連到耳下，末端固定在手指旁。
const plaits=[
  {box:[418,330,94,128],knot:420,
   path:'M424 330 L475 330 Q485 351 479 367 Q497 378 489 409 Q503 405 502 413 L503 426 Q503 431 495 431 Q505 438 508 458 H467 Q465 448 469 435 Q462 439 459 432 L454 419 Q454 413 462 412 Q439 399 444 374 Q418 363 424 330Z'},
  {box:[550,327,76,118],knot:412,
   path:'M553 327 L605 327 Q625 348 607 366 Q623 381 608 400 Q621 397 621 404 L622 416 Q622 423 612 422 Q617 428 620 434 L610 445 H585 L586 425 Q579 429 575 419 L571 409 Q570 405 576 404 Q560 393 567 372 Q550 361 553 327Z'}
];

const fringeData=[
  [[414,70,108,146],'M431 131 Q468 84 513 72 L518 126 Q496 184 456 207 L437 207 Q416 182 431 131Z',502,104],
  [[498,66,87,168],'M513 89 Q541 57 565 90 Q585 125 577 168 Q572 199 541 217 Q542 224 549 230 Q537 232 530 222 Q518 226 508 223 Q518 219 522 213 Q496 174 513 89Z',534,94],
  [[564,89,74,151],'M567 97 Q618 116 632 186 L609 233 L597 222 Q597 211 585 190 Q575 161 567 97Z',571,114]
];

// 辮子蓋住的衣料用局部漸層延續帽T和白襯衫的陰影，避免露出舊的髮絲。
function braidLayer(idle,body,{box,path,knot},side){
  const [x,y,w,h]=box;
  const image=cut(idle,box,path);
  body.save();
  body.translate(-304,-254);
  const edge=new Path2D(path);
  body.clip(edge);
  // 頭尾各留兩像素供兩段網格疊合，縮放時不會漏出亮色衣料。
  body.beginPath();body.rect(x,y+2,w,h-4);body.clip();
  const cotton=body.createLinearGradient(0,335,0,439);
  cotton.addColorStop(0,'#938ca4');
  cotton.addColorStop(.29,'#dfd9e5');
  cotton.addColorStop(.58,'#efe9f2');
  cotton.addColorStop(1,'#d8d2e1');
  body.fillStyle=cotton;
  body.fillRect(x,y,w,h);
  const denim=body.createLinearGradient(0,335,0,435);
  denim.addColorStop(0,'#19458b');
  denim.addColorStop(.46,'#3281ee');
  denim.addColorStop(.79,'#377ce2');
  denim.addColorStop(1,'#204d9b');
  const jacket=new Path2D(side?
    'M591 319 Q605 370 598 453 H635 V319Z':
    'M410 322 H447 Q461 394 485 462 H410Z');
  body.fillStyle=denim;body.fill(jacket);
  body.lineWidth=1.5;body.strokeStyle='#172440';body.stroke(jacket);
  if(!side){
    body.strokeStyle='#143368';body.lineWidth=2;
    body.stroke(new Path2D('M412 357 Q440 384 473 409'));
  }
  body.restore();
  const split=knot-y-14;
  return {image,box,knot,previews:[cut(image,[0,0,w,split]),cut(image,[0,split,w,h-split])]};
}

function neckline(g,idle){
  // 沿下顎向上延伸頸部和耳後頭髮，在頭轉動時保持覆蓋。
  const curve=[[438,260],[449,263],[459,277],[471,288],[488,301],[506,312],
    [520,318],[535,311],[554,302],[568,293],[576,283],[584,268],[595,265]];
  for(let i=1;i<curve.length;i++){
    const [x0,y0]=curve[i-1],[x1,y1]=curve[i];
    for(let x=x0;x<x1;x++){
      const y=Math.round(y0+(y1-y0)*(x-x0)/(x1-x0));
      g.drawImage(idle,x,y,1,2,x-304,0,1,y-254);
    }
  }
  g.globalCompositeOperation='destination-out';
  const alpha=g.createLinearGradient(0,0,0,22);
  alpha.addColorStop(0,'#000');alpha.addColorStop(1,'#0000');
  g.fillStyle=alpha;g.fillRect(0,0,g.canvas.width,22);
  g.globalCompositeOperation='source-over';
}

export function layers(idle){
  const body=surface(456,1282);
  body.drawImage(idle,-304,-254);
  neckline(body,idle);
  // 耳旁上翹的髮絲跟隨頭部，下方身體層不重複顯示。
  body.clearRect(340-304,0,34,15);
  body.clearRect(640-304,0,56,15);
  const braids=plaits.map((spec,i)=>braidLayer(idle,body,spec,i));
  const box=[332,42,358,280];
  const head=cut(idle,box,'M332 42 H503 L520 51 Q543 44 592 58 L627 64 L690 88 V322 H332Z');
  const g=head.getContext('2d');
  g.save();
  g.globalCompositeOperation='destination-out';
  const fade=g.createLinearGradient(0,276,0,302);
  fade.addColorStop(0,'#0000');fade.addColorStop(1,'#000');
  g.fillStyle=fade;
  g.fillRect(332,275,112,47);g.fillRect(592,275,98,47);
  g.restore();
  // 頭底在下巴處沿外輪廓結束，保留原本的線稿和頸影。
  g.save();g.globalCompositeOperation='destination-out';g.fillStyle='#000';
  g.fill(new Path2D('M444 275 L451 268 Q459 284 483 298 Q512 319 523 317 Q554 304 570 291 L583 270 L592 275 V324 H444Z'));
  g.restore();
  const tuftBox=[513,8,110,54];
  const tuft=cut(idle,tuftBox,'M513 8 H623 V62 L580 53 L535 46 L523 52 L520 58 L517 51Z');
  const bangs=fringeData.map(([box,path,px,py])=>({box,px,py,image:cut(idle,box,path)}));
  return {body:{box:[304,254,456,1282],image:body.canvas},head:{image:head,box},
    braids,bangs,tuft:{box:tuftBox,image:tuft}};
}
