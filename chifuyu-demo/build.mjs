// 執行 node chifuyu-demo/build.mjs。只寫入本目錄的離線展示頁。
import {build} from 'esbuild';
import {execFileSync} from 'node:child_process';
import {readFileSync,writeFileSync} from 'node:fs';
import {fileURLToPath} from 'node:url';
import {join} from 'node:path';

const dir=fileURLToPath(new URL('.',import.meta.url));
const read=name=>readFileSync(join(dir,name),'utf8');
function texture(suffix){
  const path=join(dir,'../assets/characters/chifuyu-idle'+suffix+'.png');
  const source=readFileSync(path);
  if(source.readUInt32BE(16)!==1024 || source.readUInt32BE(20)!==1536)
    throw Error('千冬立繪尺寸必須為 1024 × 1536');
  // 變體只需要下方的臉部區域，保留原畫中的相對位置。
  const bytes=suffix?execFileSync('ffmpeg',['-v','error','-i',path,
    '-vf','format=rgba,crop=184:156:432:160','-frames:v','1','-c:v','png','-f','image2pipe','-']):source;
  return 'data:image/png;base64,'+bytes.toString('base64');
}
const textures={idle:texture(''),blink:texture('-blink'),talk:texture('-mouth')};
const result=await build({
  entryPoints:[join(dir,'motion.js')],bundle:true,write:false,minify:true,format:'iife',
  banner:{js:'/*! Three.js\n'+read('../node_modules/three/LICENSE')+'\n*/'},
  target:'es2020',define:{__TEXTURES__:JSON.stringify(textures)},legalComments:'inline'
});
const js=result.outputFiles[0].text.replace(/<\/script/gi,'<\\/script');
const page=read('screen.html').replace('/* STYLE */',()=>read('screen.css')).replace('/* SCRIPT */',()=>js);
writeFileSync(join(dir,'index.html'),page);
console.log('chifuyu-demo/index.html',Buffer.byteLength(page),'bytes');
