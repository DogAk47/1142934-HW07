import {
  WebGLRenderer, Scene, OrthographicCamera, CanvasTexture, Mesh,
  PlaneGeometry, MeshBasicMaterial, SRGBColorSpace, LinearFilter, DoubleSide
} from 'three';

// 每個部件的矩陣和各節的左右端點都由同一套動作計算，兩種後端共用。
export function canvasStage(canvas) {
  const ctx = canvas.getContext('2d', {willReadFrequently:true});
  if (!ctx) throw Error('無法啟動 Canvas 2D');
  ctx.imageSmoothingEnabled = true;
  return {
    label:'Canvas 2D',
    resize(w,h) { canvas.width=w; canvas.height=h; ctx.imageSmoothingQuality='high'; },
    dispose(){},
    draw(parts) {
      ctx.resetTransform();
      ctx.clearRect(0,0,canvas.width,canvas.height);
      for (const {image, matrix, rows} of parts) {
        const [a,b,c,d,e,f] = matrix;
        if (rows.length === 2) {
          ctx.setTransform(a,b,c,d,e,f);
          ctx.drawImage(image,0,0);
          continue;
        }
        // 身體的分段落在同一條整數像素邊界，讓雙腳固定、肩膀可隨呼吸起伏。
        for(let i=1;i<rows.length;i++) {
          const p=rows[i-1], q=rows[i];
          const top=Math.round(f+d*p.y), bottom=Math.round(f+d*q.y);
          const h=bottom-top;
          if(h<=0 || top>=canvas.height || bottom<0) continue;
          ctx.setTransform(a,0,a*(q.x-p.x)/h,1,e+a*p.x,top);
          ctx.drawImage(image,0,p.v,image.width,q.v-p.v,0,0,image.width,h);
        }
      }
    }
  };
}

export function gpuStage(canvas,parts,onLost) {
  const options = {alpha:true, antialias:false, failIfMajorPerformanceCaveat:true};
  const gl = canvas.getContext('webgl2', options);
  if(!gl) return null;
  const ext = gl.getExtension('WEBGL_debug_renderer_info');
  const name = gl.getParameter(ext ? ext.UNMASKED_RENDERER_WEBGL : gl.RENDERER);
  if (/swiftshader|basic render|llvmpipe|software|lavapipe/i.test(name)) {
    gl.getExtension('WEBGL_lose_context')?.loseContext();
    return null;
  }
  const renderer = new WebGLRenderer({canvas,context:gl,...options});
  renderer.setClearColor(0,0);
  const camera = new OrthographicCamera(0,1,0,1,.1,5);
  camera.position.z=1;
  const scene = new Scene();
  const sprites = parts.map(({image,rows},index)=>{
    const texture=new CanvasTexture(image);
    texture.colorSpace=SRGBColorSpace;
    if(image instanceof HTMLCanvasElement) {
      texture.minFilter=LinearFilter;
      texture.generateMipmaps=false;
    }
    const geometry = new PlaneGeometry(1,1,1,rows.length-1);
    const material = new MeshBasicMaterial({map:texture,transparent:true,depthWrite:false,depthTest:false,side:DoubleSide});
    material.forceSinglePass=true;
    const mesh = new Mesh(geometry,material);
    mesh.frustumCulled=false;
    mesh.renderOrder=index;
    scene.add(mesh);
    // 非均勻的骨架節點也保留原圖的 UV。
    rows.forEach((r,j)=>{
      for(let k=0;k<2;k++) geometry.attributes.uv.setY(2*j+k,1-r.v/image.height);
    });
    return mesh;
  });
  canvas.addEventListener('webglcontextlost',onLost);
  return {
    label:'WebGL 2',
    resize(w,h){
      renderer.setSize(w,h,false);
      camera.right=w; camera.bottom=h; camera.updateProjectionMatrix();
    },
    dispose(){
      canvas.removeEventListener('webglcontextlost',onLost);
      sprites.forEach(m=>{m.material.map.dispose();m.material.dispose();m.geometry.dispose();});
      renderer.dispose();
      if(!gl.isContextLost()) renderer.forceContextLoss();
    },
    draw(parts){
      parts.forEach(({image,matrix,rows,dirty},i)=>{
        const [a,b,c,d,e,f]=matrix;
        const mesh=sprites[i], xyz=mesh.geometry.attributes.position;
        if(dirty) mesh.material.map.needsUpdate=true;
        for(let j=0;j<rows.length;j++) {
          const {x,y}=rows[j];
          const left=a*x+c*y+e, top=b*x+d*y+f;
          xyz.setXYZ(2*j,left,top,0);
          xyz.setXYZ(2*j+1,left+a*image.width,top+b*image.width,0);
        }
        xyz.needsUpdate=true;
      });
      renderer.render(scene,camera);
    }
  };
}
