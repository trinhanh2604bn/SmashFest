import * as T from 'three';

// Keep the UV layout, rolled seams and highlights baked into the archive's atlases.
function printedMap(original, skin) {
  const img = original.image;
  const canvas = document.createElement('canvas');
  canvas.width = img.width; canvas.height = img.height;
  const ctx = canvas.getContext('2d');
  ctx.drawImage(img,0,0);
  const pixels = ctx.getImageData(0,0,canvas.width,canvas.height);
  const data = pixels.data;
  for(let i=0;i<data.length;i+=4) {
    const r=data[i],g=data[i+1],b=data[i+2];
    const x=(i/4 % canvas.width)/canvas.width, y=Math.floor(i/4/canvas.width)/canvas.height;
    const grey=Math.max(r,g,b)-Math.min(r,g,b)<27;
    const red=r>g*1.45 && r>b*1.4, rim=b>r*1.08;
    const yellow=r>145 && g>85 && b<g*.65;
    let rgb;
    if(skin==='violet') rgb=rim?[240,195,91]:red?[120,50,149]:[70,25,99];
    if(skin==='gold'||skin==='high') rgb=rim?[247,210,118]:red||yellow?[32,124,72]:[238,187,85];
    if(skin==='gold'&&x<.723&&y>.426&&y<.763){
      const v=(y-.426)/.337, phase=x/.073*Math.PI*2;
      const leaf=Math.max(0,Math.cos(phase))**3;
      rgb=v<.085+.09*leaf || v>.935+.025*Math.sin(phase)?[17,108,58]:[239,185,73];
    }
    if(skin==='wave') {
      const wave=(x+.14*Math.sin(y*9))%0.65;
      rgb=rim||grey&&wave>.32?[215,224,235]:wave>.22?[49,154,245]:[54,75,188];
    }
    if(skin==='steel') {
      // Yellow star ink is brighter than the brown recessed panel or its orange frame.
      rgb=g>150 && g/r>.68?[50,204,255]:g/r>.47?[129,151,171]:[48,57,76];
    }
    if(skin==='crateX') {
      const panel=x>.33 && x<.68 && y>.30 && y<.67;
      const u=(x-.33)/.35,v=(y-.30)/.37;
      rgb=panel&&(Math.abs(u-v)<.085||Math.abs(u+v-1)<.085)?[246,170,64]:[179,103,33];
    }
    if(rgb) {
      const shade=(skin==='gold'||skin==='violet')&&!rim?.97:.65+.35*Math.max(r,g,b)/255;
      for(let j=0;j<3;j++) data[i+j]=rgb[j]*shade;
    }
  }
  ctx.putImageData(pixels,0,0);
  const map=new T.CanvasTexture(canvas);
  map.flipY=false;map.colorSpace=T.SRGBColorSpace;
  return map;
}

export function finishTarget(model, skin, damaged) {
  const materials=new Map();
  model.traverse(mesh=>{
    if(!mesh.isMesh)return;
    const source=mesh.material;
    if(!materials.has(source)){
      const recolor=['violet','gold','high','wave','steel','crateX'].includes(skin) && !(skin==='steel'&&damaged);
      const map=recolor && source.map ? printedMap(source.map,skin) : source.map;
      const material=new T.MeshStandardMaterial({map,color:0xffffff,metalness:.62,roughness:.31,side:T.DoubleSide});
      materials.set(source,material);
    }
    mesh.material=materials.get(source);
  });
}

// Some archive exports pack several disconnected pieces into one indexed primitive.
export function unpackSheets(root) {
  const meshes=[];
  root.traverse(m=>{if(m.isMesh&&m.geometry.index)meshes.push(m)});
  for(const mesh of meshes) {
    const geo=mesh.geometry, pos=geo.attributes.position, indices=geo.index.array;
    const parent=Array.from({length:pos.count},(_,i)=>i);
    function find(i){while(parent[i]!==i){parent[i]=parent[parent[i]];i=parent[i]}return i}
    const weld=new Map();
    for(let i=0;i<pos.count;i++){
      const key=[pos.getX(i),pos.getY(i),pos.getZ(i)].map(v=>Math.round(v*10000)).join(',');
      if(weld.has(key))parent[i]=weld.get(key);
      else weld.set(key,i);
    }
    for(let i=0;i<indices.length;i+=3){
      const a=find(indices[i]);parent[find(indices[i+1])]=a;parent[find(indices[i+2])]=a;
    }
    const pieces=new Map();
    for(let i=0;i<indices.length;i+=3){
      const id=find(indices[i]);if(!pieces.has(id))pieces.set(id,[]);
      pieces.get(id).push(indices[i],indices[i+1],indices[i+2]);
    }
    if(pieces.size<2)continue;
    const group=new T.Group();group.position.copy(mesh.position);group.quaternion.copy(mesh.quaternion);group.scale.copy(mesh.scale);
    for(const tris of pieces.values()){
      const indexed=geo.clone();indexed.setIndex(tris);
      const part=indexed.toNonIndexed();indexed.dispose();part.computeBoundingBox();
      group.add(new T.Mesh(part,mesh.material));
    }
    mesh.parent.add(group);mesh.removeFromParent();
  }
}
