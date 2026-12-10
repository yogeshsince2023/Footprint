// Fit the projected bounds to the actual canvas, excluding the header and docked panels.
const compact=matchMedia("(max-width:1000px), (max-height:550px)");
let showSite=false;
const playing=()=>intro||tour||xf||walking;
function fitScene(){
  const focus=showSite?new THREE.Box3().setFromObject(siteGroup).union(box):box;
  const center=focus.getCenter(new THREE.Vector3());
  const direction=(showSite?new THREE.Vector3(.55,1.32,1):new THREE.Vector3(.15,2.9,1)).normalize();
  const right=new THREE.Vector3().crossVectors(camera.up,direction).normalize();
  const up=new THREE.Vector3().crossVectors(direction,right);
  const half=Math.tan(camera.fov*Math.PI/360);
  let distance=1;
  for(const x of [focus.min.x,focus.max.x])for(const y of [focus.min.y,focus.max.y])for(const z of [focus.min.z,focus.max.z]){
    const p=new THREE.Vector3(x,y,z).sub(center);
    distance=Math.max(distance,p.dot(direction)+Math.max(Math.abs(p.dot(up)),Math.abs(p.dot(right))/camera.aspect)/half);
  }
  orbit.enabled=true;
  orbit.target.copy(center);
  camera.position.copy(center).addScaledVector(direction,distance*1.055);
  camera.far=Math.max(500,distance*4);camera.updateProjectionMatrix();
  orbit.update();
  home.copy(camera.position);
}
function resizeView(){
 if(typeof rec!=="undefined"&&rec)return;
 const stage=$("stage"),w=Math.max(1,stage.clientWidth),h=Math.max(1,stage.clientHeight);
 camera.aspect=w/h;camera.updateProjectionMatrix();renderer.setSize(w,h);
 if(!playing())fitScene();
}
function panel(on){
 document.body.classList.toggle("panel",on);
 $("panel").classList.toggle("on",on);
 $("panel").setAttribute("aria-expanded",String(on));
 if(!compact.matches)resizeView();
}
$("panel").onclick=()=>panel(!document.body.classList.contains("panel"));
$("fit").onclick=()=>{
 if(xf)stopXform(); if(tour)stopTour(); if(walking)stopWalk();
 if(intro){intro=null;growers.forEach(o=>o.scale.y=1);lawn.visible=true;furnGroup.visible=$("furn").classList.contains("on");}
 if(compact.matches)panel(false);
 hl.visible=false;selectedRoom=null;$("roomInfo").style.display="none";
 if($("plan").style.display==="block")showPlan();
 fitScene();
};
$("site").hidden=!S;
$("site").onclick=()=>{
 if(playing())return;
 showSite=!showSite;siteGroup.visible=showSite;$("site").classList.toggle("on",showSite);
 if(compact.matches)panel(false);
 fitScene();
};
$("actions").addEventListener("click",e=>{
 if(e.target.closest("button,a"))$("more").open=false;
});
document.addEventListener("pointerdown",e=>{
 if(!$("more").contains(e.target))$("more").open=false;
 if(compact.matches&&e.target===renderer.domElement)panel(false);
});
addEventListener("keydown",e=>{if(e.key==="Escape"){$("more").open=false;if(compact.matches)panel(false);}});
compact.addEventListener("change",()=>panel(!compact.matches));
addEventListener("resize",resizeView);
panel(!compact.matches);
resizeView();
