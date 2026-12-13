// 結合原立繪的表情與 Gemini 的分層圖集，再把展示頁和 Three.js 一起打包。
// 執行 node teto-demo/build.mjs，所有輸出都在本目錄。
import { build } from 'esbuild';
import { execFileSync } from 'node:child_process';
import { readFileSync, mkdirSync, writeFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import { join } from 'node:path';

const dir = fileURLToPath(new URL('.', import.meta.url));
const read = name => readFileSync(join(dir, name), 'utf8');
// 左右皆以畫面為準。矩形四邊預留數個透明像素供貼圖取樣。
const sheets = {
  'atlas.png': {
    body:['身體',168,200,356,814],ribbon:['髮飾',720,764,104,164]
  },
  'hair-atlas.png': {
    headBase:['頭底',90,30,317,419],bangL:['左瀏海',608,131,196,309],
    bangC:['中瀏海',96,639,249,225],bangR:['右瀏海',740,626,193,326]
  },
  'features-atlas.png': {
    open:['微張',310,868,148,68],oh:['圓口',864,859,65,80]
  },
  'twins-atlas.png': {
    curlL0:['左髮根',72,49,355,288],curlL1:['左髮中段',102,371,291,282],
    curlL2:['左髮尾',152,688,203,302],curlR0:['右髮根',598,49,354,289],
    curlR1:['右髮中段',630,372,291,282],curlR2:['右髮尾',672,692,192,299]
  }
};
function ffmpeg(args, input) {
  return execFileSync('ffmpeg', ['-v','error', ...args], { input, maxBuffer: 8 * 1024 * 1024 });
}
const layers = {};
mkdirSync(join(dir,'layers'),{recursive:true});
function pack(name,label,png){
  writeFileSync(join(dir,'layers',name+'.png'),png);
  layers[name]={label,src:'data:image/png;base64,'+png.toString('base64')};
}
for(const [sheet, boxes] of Object.entries(sheets)){
  const raw = ffmpeg(['-i',join(dir,sheet),'-f','rawvideo','-pix_fmt','rgba','-']);
  if(raw.length !== 1024*1024*4) throw Error('Expected 1024 x 1024 RGBA in '+sheet);
  const claimed = new Uint8Array(1024*1024);
  for(const [name,[label,x,y,w,h]] of Object.entries(boxes)){
    const rgba = Buffer.alloc(w*h*4);
    let pixels=0;
    for(let j=0;j<h;j++) for(let i=0;i<w;i++){
      const p=(y+j)*1024+x+i;
      if(!raw[4*p+3]) continue;
      if(claimed[p]++) throw Error('Overlapping parts in '+sheet);
      raw.copy(rgba,(j*w+i)*4,p*4,p*4+4);
      pixels++;
    }
    if(!pixels||pixels===w*h) throw Error('Check transparency of '+name);
    const png=ffmpeg(['-f','rawvideo','-pix_fmt','rgba','-s',w+'x'+h,'-i','-','-frames:v','1','-c:v','png','-f','image2pipe','-'],rgba);
    pack(name,label,png);
  }
  // 身體和口型只取用部分圖格。其餘兩張圖集檢查是否漏切。
  const missing=claimed.reduce((n,v,i)=>n+(!v && raw[4*i+3]>24 ? 1 : 0),0);
  if((sheet==='hair-atlas.png'||sheet==='twins-atlas.png') && missing>15) throw Error(sheet+': unassigned pixels '+missing);
}
// 三個表情使用相同的原圖座標，展示頁內僅需嵌入五官的取樣區。
for(const [key,suffix] of [['portrait',''],['blink','-blink'],['talk','-mouth']]){
  const file=join(dir,'../assets/characters/teto-idle'+suffix+'.png');
  const png=ffmpeg(['-i',file,'-vf','format=rgba,crop=176:136:424:196',
    '-frames:v','1','-c:v','png','-f','image2pipe','-']);
  pack(key,key,png);
}
const result = await build({
  entryPoints:[join(dir,'motion.js')], bundle:true, write:false, minify:true, format:'iife',
  banner:{js:'/*! Three.js\n'+read('../node_modules/three/LICENSE')+'\n*/'},
  target:'es2020', define:{__LAYERS__:JSON.stringify(layers)}, legalComments:'inline',
});
const css = read('screen.css');
const code = result.outputFiles[0].text.replace(/<\/script/gi, '<\\/script');
const page = read('screen.html').replace('/* STYLE */',()=>css).replace('/* SCRIPT */',()=>code);
writeFileSync(join(dir,'index.html'),page);
console.log('Saved offline index.html, '+Buffer.byteLength(page)+' bytes, '+Object.keys(layers).length+' textures.');
