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
  // Only the steel block glows: its star ink lights up cyan in the video.
  const glow = skin==='steel' ? new ImageData(canvas.width,canvas.height) : null;
  for(let i=0;i<data.length;i+=4) {
    const r=data[i],g=data[i+1],b=data[i+2];
    const x=(i/4 % canvas.width)/canvas.width, y=Math.floor(i/4/canvas.width)/canvas.height;
    const grey=Math.max(r,g,b)-Math.min(r,g,b)<27;
    const red=r>g*1.45 && r>b*1.4, rim=b>r*1.08;
    const yellow=r>145 && g>85 && b<g*.65;
    // Star ink edges are orange; only the deep red wave counts as the lighter band on the violet tin.
    const deepRed=red && g<115;
    let rgb;
    if(skin==='violet') rgb=rim?[240,195,91]:deepRed?[120,50,149]:[70,25,99];
    // Tall can: gold body, green only on the ribbons of the lid.
    if(skin==='high') rgb=rim?[247,210,118]:yellow&&!red?[32,124,72]:[236,176,52];
    if(skin==='gold') rgb=rim?[240,200,104]:[214,150,32];
    if(skin==='gold'&&x<.723&&y>.426&&y<.763){
      // Each half of the side shares this strip. The video shows about three leaves per half hanging
      // a third of the way down from the top seam, and a thin scalloped band above the base.
      const v=(y-.426)/.337, phase=(x-.062)/.2135*Math.PI*2;
      const leaf=Math.max(0,Math.cos(phase))**1.2;
      const lobes=.05*Math.abs(Math.sin(phase*2.5));
      rgb=v<.07+.27*leaf-lobes || v>.93+.025*Math.cos(phase*2)?[16,96,52]:[214,150,32];
    }
    if(skin==='wave') {
      const wave=(x+.14*Math.sin(y*9))%0.65;
      rgb=rim||grey&&wave>.32?[215,224,235]:wave>.22?[49,154,245]:[54,75,188];
    }
    if(skin==='steel') {
      // Crate atlas: star ink is (226,172,3), the orange frame (240,148,0) with (247,191,0) bevels,
      // the planks (180,69,22). The video shows a dark navy face, a gunmetal frame and a cyan star.
      const star=r<238 && g/r>.7 && b<60;
      rgb=star?[92,226,255]:g/r>.5?(r>=245?[140,150,166]:[72,80,96]):[20,27,44];
      if(star){const k=i;glow.data[k]=40;glow.data[k+1]=190;glow.data[k+2]=255;glow.data[k+3]=255;}
      else glow.data[i+3]=255;
    }
    // Cones in the recording: white and silver with a blue band where the archive paints red.
    if(skin==='cone-blue' && red) rgb=[40,98,222];
    // Crates in the recording have plain orange plank panels: paint the star ink over, warm the planks.
    if(skin==='crate'){
      if(r<238 && g/r>.7 && b<60) rgb=[198,88,16];
      else if(g/r<.5) rgb=[198,88,16];
      else rgb=[255,158,20];
    }
    // Tins in the recording: silver with a dark blue swoosh (the archive's red) and light blue accents.
    if(skin==='can-blue') rgb=red?[30,62,178]:yellow?[104,168,240]:rim?[214,222,234]:[226,231,240];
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
  if(glow){
    const light=document.createElement('canvas');light.width=canvas.width;light.height=canvas.height;
    light.getContext('2d').putImageData(glow,0,0);
    map.userData.glow=new T.CanvasTexture(light);
    Object.assign(map.userData.glow,{flipY:false,colorSpace:T.SRGBColorSpace});
  }
  return map;
}

export function finishTarget(model, skin, damaged) {
  const materials=new Map();
  model.traverse(mesh=>{
    if(!mesh.isMesh)return;
    const source=mesh.material;
    if(!materials.has(source)){
      const recolor=['violet','gold','high','wave','steel','crateX','cone-blue','crate','can-blue'].includes(skin) && !(skin==='steel'&&damaged);
      const map=recolor && source.map ? printedMap(source.map,skin) : source.map;
      // Wooden crates stay matt; the tins keep their metal sheen.
      const wood=skin==='crate';
      const material=new T.MeshStandardMaterial({map,color:0xffffff,metalness:wood?0:.62,roughness:wood?.62:.31,side:T.DoubleSide});
      if(map?.userData.glow)Object.assign(material,{emissive:new T.Color(0xffffff),emissiveMap:map.userData.glow,emissiveIntensity:1.15});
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
