// Generate finish maps at room scale so adjacent materials retain believable dimensions.
function floorFinish(mesh,room,finish,items) {
 const material=mesh.material;
 const old=material.map;
 if(!finish){
  if(old){old.dispose();material.map=null;material.needsUpdate=true;}
  return;
 }
 const xs=room.poly.map(p=>p[0]),ys=room.poly.map(p=>p[1]);
 const x=Math.min(...xs),y=Math.min(...ys),w=Math.max(...xs)-x,h=Math.max(...ys)-y;
 if(w<=0||h<=0)return;
 const wood=/wood|oak|ash |walnut|laminate|timber|parquet|teak/i.test(finish.name);
 const scale=Math.min(160,1024/Math.max(w,h));
 const canvas=document.createElement("canvas");
 canvas.width=Math.max(1,Math.round(w*scale));canvas.height=Math.max(1,Math.round(h*scale));
 const ctx=canvas.getContext("2d");
 let seed=31;
 const random=()=>((seed=(1664525*seed+1013904223)>>>0)/4294967296);
 const tileW=wood?1.42:.68,tileH=wood?.19:.68;
 ctx.scale(canvas.width/w,canvas.height/h);
 ctx.fillStyle="#b6afa9";ctx.fillRect(0,0,w,h);
 for(let j=0;j*tileH<h;j++){
  for(let i=wood?-random():0;i*tileW<w;i++){
   const u=i*tileW,v=j*tileH;
   const tone=Math.round(255-random()*(wood?48:13));
   ctx.fillStyle="rgb("+tone+","+tone+","+tone+")";
   ctx.fillRect(u,v,tileW-.006,tileH-.006);
   if(wood){
    ctx.strokeStyle="rgba(88,55,21,.065)";ctx.lineWidth=.006;
    for(let k=0;k<10;k++){
     const t=v+tileH*random();
     ctx.beginPath();ctx.moveTo(u,t);ctx.quadraticCurveTo(u+tileW*.55,t+.025*random(),u+tileW,t);ctx.stroke();
    }
   }
  }
 }
 ctx.beginPath();
 room.poly.forEach(([u,v],i)=>ctx[i?"lineTo":"moveTo"](u-x,h-v+y));ctx.closePath();
 ctx.lineJoin="round";
 for(const width of [.52,.31,.17,.08,.035]){
  ctx.strokeStyle="rgba(65,50,40,.105)";ctx.lineWidth=width;ctx.stroke();
 }
 for(const item of items){
  if(item.room!==room.id)continue;
  const a=item.x0-x,b=h+item.z0+y;
  ctx.shadowColor="#38221099";ctx.shadowBlur=scale*.135;
  ctx.fillStyle="rgba(50,35,23,.45)";
  ctx.fillRect(a+.025,b+.025,item.x1-item.x0-.05,item.z1-item.z0-.05);
 }
 const uv=mesh.geometry.attributes.uv,pos=mesh.geometry.attributes.position;
 for(let i=0;i<uv.count;i++)uv.setXY(i,(pos.getX(i)-x)/w,(-pos.getZ(i)-y)/h);
 uv.needsUpdate=true;
 old?.dispose();
 const texture=new THREE.CanvasTexture(canvas);
 texture.anisotropy=Math.min(4,renderer.capabilities.getMaxAnisotropy());
 material.map=texture;
 material.bumpMap=texture;
 material.bumpScale=wood?.008:.004;
 material.roughness=wood?.52:.42;
 material.needsUpdate=true;
}
