async function main(){
 const canvas=$('world'),renderer=new T.WebGLRenderer({canvas,antialias:true,powerPreference:'high-performance',alpha:false,preserveDrawingBuffer:true})
 const scene=new T.Scene(),camera=new T.PerspectiveCamera(50,1,.06,1300)
 const mirrorCam=new T.PerspectiveCamera(),mirror=new T.WebGLRenderTarget(4,4,{depthBuffer:true})
 mirror.texture.colorSpace=T.SRGBColorSpace
 const loader=new T.TextureLoader()
 const [skyTex,glace,frozen]=await Promise.all(Object.values(assets).map(src=>loader.loadAsync(src)))
 for(const tex of [glace,frozen]){
   tex.wrapS=tex.wrapT=T.RepeatWrapping;tex.anisotropy=Math.min(8,renderer.capabilities.getMaxAnisotropy())
 }
 const uniforms={
   horizon:U(skyTex),glacier:U(glace),lake:U(frozen),grain:U(noiseMap()),mirrorMap:U(mirror.texture),
   clockTime:U(0),night:U(0),storm:U(0),gust:U(0),drift:U(new T.Vector2()),screenSize:U(new T.Vector2()),scanTime:U(-1),echoTime:U(10),echo:U(new V()),
   meteor:U(10),origin:U(new T.Vector2(0,.4)),sensor:U(new T.Vector2()),car:U(new T.Vector2()),forwardDir:U(new T.Vector2(0,-1))
 }
 const sky=new T.Mesh(new T.SphereGeometry(20,48,32),skyMaterial(uniforms))
 sky.frustumCulled=false;sky.renderOrder=20;scene.add(sky)
 const count=buildValley(scene,wallMaterial(uniforms))
 uniforms.shore=U(coastOcclusion())
 const hidden=new T.Group();scene.add(hidden)
 const lake=new T.Mesh(new T.PlaneGeometry(1640,1640),lakeMaterial(uniforms))
 lake.rotation.x=-PI/2;hidden.add(lake)
 const hemi=new T.HemisphereLight(0xe1f2ff,0x69819d,1.49)
 const sunLight=new T.DirectionalLight(0xfff3da,2.4);sunLight.position.set(55,42,-65)
 const fill=new T.DirectionalLight(0xc5e5ff,1.13);fill.position.set(-34,25,49)
 scene.add(hemi,sunLight,fill)
 const probe=new T.WebGLCubeRenderTarget(128,{type:T.HalfFloatType})
 const env=new T.CubeCamera(.08,350,probe)
 env.position.set(0,2,0);hidden.visible=false;env.update(renderer,scene);hidden.visible=true
 scene.environment=probe.texture;scene.environmentIntensity=1.12
 const model=buildRover(scene)
 scene.fog=new T.FogExp2(0xb3d3e4,0)
 // A tight frustum resolves the rover's fine mechanical details.
 renderer.shadowMap.enabled=true
 renderer.shadowMap.type=T.PCFSoftShadowMap
 renderer.shadowMap.autoUpdate=false
 sunLight.castShadow=true
 Object.assign(sunLight.shadow.camera,{left:-4,right:4,bottom:-4,top:4,near:.2,far:28})
 sunLight.shadow.camera.updateProjectionMatrix()
 sunLight.shadow.mapSize.set(1024,1024)
 sunLight.shadow.bias=-.00024;sunLight.shadow.normalBias=.012
 scene.add(sunLight.target)
 model.rover.traverse(o=>{
   if(o.isMesh&&o.material.isMeshStandardMaterial)o.castShadow=o.receiveShadow=true
 })
 let quality=1
 function resize(photo=false){
   const w=innerWidth,h=innerHeight
   const ratio=photo===true?Math.min(4096/Math.max(w,h),Math.sqrt(5040000/(w*h))):Math.min(devicePixelRatio||1,2,Math.sqrt(3880000/(w*h)))*quality
   renderer.setPixelRatio(ratio);renderer.setSize(w,h,false)
   renderer.getDrawingBufferSize(uniforms.screenSize.value)
   camera.aspect=w/h
   camera.fov=clamp(50+Math.max(0,1.23-camera.aspect)*24,50,76)
   camera.updateProjectionMatrix()
   const factor=photo===true?.83:clamp(1410/(w*ratio),.46,.85)
   mirror.setSize(Math.ceil(w*ratio*factor),Math.ceil(h*ratio*factor))
 }
 resize()
 addEventListener('resize',resize)
 canvas.addEventListener('webglcontextlost',e=>{e.preventDefault();$('loading').classList.remove('done');$('loadText').textContent='显卡连接中断，正在恢复…'})
 canvas.addEventListener('webglcontextrestored',()=>location.reload())
 const ctx={canvas,camera,model,scene,renderer,uniforms,hidden,lake,mirror,resize}
 const ctrl=createController(ctx)
 let last=0,t=0,frames=0,measure=0,ms=0
 function frame(now){
   const dt=last&&!ctrl.paused?min(.08,(now-last)/1000):0;last=now
   if(ctrl.paused){requestAnimationFrame(frame);return}
   t+=dt
   ctrl.tick(dt,t)
   const {view,car}=ctrl
   camera.position.set(view.x,view.y,view.z)
   camera.rotation.set(view.pitch,-view.yaw,0,'YXZ')
   camera.updateMatrixWorld()
   uniforms.clockTime.value=t
   uniforms.car.value.set(car.x,car.z);uniforms.forwardDir.value.set(sin(car.yaw),-cos(car.yaw))
   const night=uniforms.night.value,storm=uniforms.storm.value,gust=uniforms.gust.value
   scene.fog.density=storm*(.029+.017*gust)
   scene.fog.color.setRGB(.408,.568,.692).multiplyScalar(1-night*.878)
   hemi.intensity=1.53-night*.91;sunLight.intensity=(2.48-night*2)*(1-.67*storm);fill.intensity=1.08-night*.52
   scene.environmentIntensity=1.18-night*.62
   moveRover(model,car,camera,t,dt)
   sunLight.position.set(car.x+7.6,7.4,car.z-9.8)
   sunLight.target.position.set(car.x,1.75,car.z)
   renderer.shadowMap.needsUpdate=true
   ctrl.update(dt,t)
   const capturing=ctrl.capturing
   if(capturing)resize(true)
   mirrorPass(renderer,scene,camera,mirrorCam,hidden,mirror)
   renderer.render(scene,camera)
   ctrl.afterRender()
   if(capturing)resize()
   if(!frames++){$('loading').classList.add('done');console.info('Nivalis',count,renderer.info.render)}
   if(frames>30&&dt>.001&&document.visibilityState==='visible'){
     ms+=dt;measure++
     if(measure>=84){
       const fps=measure/ms
       if(fps<29&&quality>.68){quality=Math.max(.68,quality-.12);resize()}
       if(fps>56&&quality<1){quality=Math.min(1,quality+.04);resize()}
       ms=measure=0
     }
   }
   requestAnimationFrame(frame)
 }
 if(location.search.includes('qa'))window.ice={ctx,ctrl,stats:()=>({t,frames,quality,render:{...renderer.info.render}})}
 requestAnimationFrame(frame)
}
main().catch(err=>{console.error(err);$('loadText').textContent='无法载入 3D 画面，请在启用硬件加速的新版 Chrome 或 Safari 中打开。'})
