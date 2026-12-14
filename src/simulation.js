// Camera and vehicle poses are serializable. World is Y up, zero azimuth is north.
const startPose=()=>({x:1.65,z:0,yaw:1.116,speed:0,steer:0,vx:0,vz:0})
function startCamera(){
 const narrow=smooth((1.12-innerWidth/innerHeight)/.7)
 return {x:-3,y:3.74+narrow*.85,z:19.4+narrow*1.5,yaw:.041+.068*narrow,pitch:.055}
}
function zone(x,z){
 if(x<-56&&z>-49)return '西侧冰廊'
 if(z<-78)return '星环湖'
 if(abs(z+49)<13&&abs(x)<16)return '冰桥下方'
 if(z<-36)return '蓝晶峡谷'
 if(z>21)return '南部冰湾'
 return '冰桥前湾'
}
// The player uses kinematic motion. Elliptical footprints match the individual
// ice outcrops. Two contact discs keep the ends of the long rover clear.
function avoid(p,r,y=0,car=false){
 let contact=false
 for(const offset of car?[-1.06,1.06]:[0]){
   let x=car?p.x+offset*sin(p.yaw):p.x,z=car?p.z-offset*cos(p.yaw):p.z
   for(const rock of coast){
     const dx=x-rock.x,dz=z-rock.z
     if(abs(dx)>rock.w+r||abs(dz)>rock.d+r||y>rock.h+.3)continue
     const w=rock.w+r,d=rock.d+r
     const dist=sqrt((dx/w)**2+(dz/d)**2)
     if(dist>=1||dist<1e-5)continue
     const mx=dx*(1/dist-1),mz=dz*(1/dist-1)
     p.x+=mx;p.z+=mz;x+=mx;z+=mz
     if(car){
       const nx=dx/(w*w),nz=dz/(d*d),dot=(p.vx*nx+p.vz*nz)/(nx*nx+nz*nz)
       if(dot<0){p.vx-=nx*dot;p.vz-=nz*dot}
     }
     contact=true
   }
 }
 const rr=hypot(p.x,p.z)
 if(rr>260){p.x*=260/rr;p.z*=260/rr;contact=true}
 return contact
}
function driveVehicle(car,throttle,steering,boost,brake,dt){
  const smoothing=brake?10:abs(throttle)>.01?1.52:1.64
  const desired=brake?0:throttle*(throttle>0?(boost?16.5:9.8):6.1)
  car.speed=damp(car.speed,desired,smoothing,dt)
  if(abs(car.speed)<.012)car.speed=0
  car.steer=damp(car.steer,steering,7.75,dt)
  const rate=.84+min(.47,abs(car.speed)*.09)
  car.yaw+=car.steer*rate*dt*(car.speed<-.25?-1:1)
  car.vx=damp(car.vx,sin(car.yaw)*car.speed,brake?11:5.4,dt)
  car.vz=damp(car.vz,-cos(car.yaw)*car.speed,brake?11:5.4,dt)
  car.x+=car.vx*dt;car.z+=car.vz*dt
  const hit=avoid(car,1.5,0,true)
  if(hit)car.speed*=Math.exp(-3.2*dt)
  return hit
}
// Clip the chase-camera boom against the nearest ice, including when the
// camera's endpoint would be behind a narrow ice fin.
function safeBoom(pos,car){
  const x=pos.x-car.x,z=pos.z-car.z,len=hypot(x,z)
  let cut=1
  for(const b of coast){
    if(abs(b.x-car.x)>len+b.w+1||abs(b.z-car.z)>len+b.d+1)continue
    const w=b.w+.42,d=b.d+.42
    const rx=(car.x-b.x)/w,rz=(car.z-b.z)/d,dx=x/w,dz=z/d
    const dot=rx*dx+rz*dz
    if(dot>=0)continue
    const a=dx*dx+dz*dz
    const disc=dot*dot-a*(rx*rx+rz*rz-1)
    if(disc<=0)continue
    const u=(-dot-sqrt(disc))/a
    if(u<=.01||u>cut||b.h+.42<mix(2.24,pos.y,u))continue
    cut=u
  }
  if(cut<1){
    const r=max(1.2,len*cut-.32)
    pos.x=car.x+x*r/len;pos.z=car.z+z*r/len
    if(r<6.6)pos.y=max(pos.y,min(5.95,2.75+(6.6-r)*.77))
  }
}
function drawRadar(progress,bearing){
  const c=$('radar').getContext('2d')
  c.resetTransform();c.clearRect(0,0,248,248);c.translate(124,124)
  c.strokeStyle='#cbfffe86';c.lineWidth=1.1
  for(let r of [34,71,106]){
    c.beginPath();c.arc(0,0,r,0,TAU);c.stroke()
  }
  for(let i=0;i<60;i++){
    c.beginPath();c.moveTo(0,106);c.lineTo(0,i%5?102:97);c.stroke();c.rotate(TAU/60)
  }
  c.rotate(-bearing)
  for(const r of [45,68,88]){
    c.rotate(r*.1);c.fillStyle='#aaf8fe88'
    c.beginPath();c.arc(r,0,2.3,0,TAU);c.fill()
  }
  const a=progress*TAU*3
  const g=c.createConicGradient(a,0,0)
  g.addColorStop(0,'#94ffff00');g.addColorStop(.82,'#94ffff00');g.addColorStop(1,'#94ffff88')
  c.fillStyle=g;c.beginPath();c.arc(0,0,106,0,TAU);c.fill()
  c.beginPath();c.moveTo(0,0);c.lineTo(cos(a)*106,sin(a)*106);c.stroke()
}
function createController(ctx){
 const {canvas,camera,model,uniforms:u,hidden,lake}=ctx
 const state=document.body.classList,dialog=$('manual')
 const trail=trails(hidden),snow=snowfall(hidden,u),shower=meteorField(ctx.scene,u,camera),sound=soundscape()
 const car=startPose(),view=startCamera(),keys=new Set(),touch={x:0,y:0}
 const coarse=matchMedia('(pointer:coarse)').matches
 const on=(id,flag)=>$(id).setAttribute('aria-pressed',String(flag))
 const icon=(id,name)=>$(id).querySelector('use').setAttribute('href','#'+name)
 const ray=new T.Raycaster(),pt=new T.Vector2()
 const axis=(a,b,c,d)=>Number(keys.has(a)||keys.has(b))-Number(keys.has(c)||keys.has(d))
 const held=(...list)=>list.some(k=>keys.has(k))
 let mode='free',t=0,since=0,manual=false,entering=false,initial=true,night=false,quiet=false
 let rotate=0,elevation=0,distance=10.3,lastTurn=-99,zoom=0,tourTime=0,scan=-1,lastNotice=0
 let speedBias=0,driveTilt=0,still=0,firstScan=false,nextScan=false,meteor=false,photo=false
 let mouse=null,pinch=null,driveOffset=0
 const touches=new Map()
 const body=$('stick'),joystick=body.querySelector('i')
 let activeMenu=null
 function closeMenu(focus=false){
    if(!activeMenu)return
    const {menu,button}=activeMenu
    activeMenu=null
    menu.hidden=true;button.setAttribute('aria-expanded','false')
    if(focus)button.focus({preventScroll:true})
 }
 function picker(id,letter){
    const button=$(id+'Btn'),menu=$(id+'Menu'),root=button.parentElement
    const options=[...menu.querySelectorAll('button')],title=menu.getAttribute('aria-label')
    const item={button,menu,options,open,select,shortcut:'Key'+letter,level:+button.dataset.level}
    function open(){
      closeMenu();still=0;activeMenu=item
      menu.hidden=false;button.setAttribute('aria-expanded','true')
      options[item.level].focus({preventScroll:true})
    }
    function select(level,announce=false){
      item.level=level
      const name=options[level].textContent.trim()
      options.forEach((opt,i)=>opt.setAttribute('aria-checked',String(i===level)))
      button.dataset.level=level
      button.querySelector('span').textContent=id==='meteor'&&!level?title:name
      if(id==='meteor')icon('meteorBtn',level===2?'radiant':'meteor')
      button.setAttribute('aria-label',title+'，'+name)
      button.title=name+'，点击选择'+title+'，'+letter+' 循环切换'
      closeMenu()
      if(announce||coarse)notify(id==='meteor'&&!level?'流星雨已关闭':name,1.25)
    }
    button.onclick=()=>menu.hidden?open():closeMenu()
    options.forEach((opt,i)=>opt.onclick=e=>{
      select(i)
      if(e.detail===0)button.focus({preventScroll:true})
    })
    root.addEventListener('focusout',e=>{
      if(activeMenu===item&&e.relatedTarget&&!root.contains(e.relatedTarget))closeMenu()
    })
    return item
 }
 const snowSetting=picker('snow','N'),meteorSetting=picker('meteor','Y')
 const pickers=[snowSetting,meteorSetting]
 document.addEventListener('pointerdown',e=>{
   if(activeMenu&&!activeMenu.button.parentElement.contains(e.target))closeMenu()
 },true)
 function notify(text,length=2.5){
    if(quiet)return
    $('toast').textContent=text;$('toast').classList.add('show');lastNotice=t+length
 }
 function toggleHUD(force){
    closeMenu();quiet=force??!quiet;state.toggle('hidden',quiet)
    $('toast').classList.remove('show')
    if(quiet){$('toast').textContent=coarse?'轻点画面恢复界面':'按 H 或轻点画面恢复界面';$('toast').classList.add('show');lastNotice=t+2}
 }
 function showMode(){
   closeMenu();state.toggle('drive',mode==='drive');state.remove('cinema')
   for(const m of ['free','drive','tour'])on(m+'Btn',mode===m)
   icon('tourBtn',mode==='tour'?'stop':'play')
   $('tourBtn').lastElementChild.textContent=mode==='tour'?'接手':'巡航'
   $('tips').innerHTML=mode==='drive'?
     '<b>W S</b> 油门 / 倒车 <i></i> <b>A D</b> 转向 <i></i> <b>空格</b> 刹车':
     mode==='tour'?'自动巡航中 <i></i> 移动或拖动接手':
     '<svg><use href="#mouse"/></svg> 拖动环视 <i></i> <b>WASD</b> 移动 <i></i> 滚轮推拉'
 }
 function stopScan(){scan=-1;u.scanTime.value=-1;state.remove('scanning')}
 function clearInput(){
    closeMenu();keys.clear();mouse=null;pinch=null;touches.clear()
    touch.x=touch.y=0;joystick.style.transform='';zoom=0
 }
 function home(){
    clearInput();stopScan();toggleHUD(false);mode='free';initial=true
    Object.assign(car,startPose());Object.assign(view,startCamera());zoom=0
    trail.clear();showMode();u.echoTime.value=5;u.meteor.value=6
    rotate=elevation=driveOffset=0;distance=10.3;entering=false;since=t
 }
 function change(next){
    if(next===mode&&mode!=='tour')return
    if(mode==='tour')stopScan()
    if(next==='tour'){
      home();tourTime=0;firstScan=nextScan=meteor=false
    }
    since=t;mode=next;still=0
    car.speed=car.vx=car.vz=car.steer=0;zoom=0
    if(mode==='drive'){
      entering=initial;initial=false
      distance=10.3;rotate=0;elevation=0;lastTurn=-99;driveOffset=0
      if(hypot(view.x-car.x,view.z-car.z)>33||view.y>12){
        view.x=car.x-sin(car.yaw)*10;view.z=car.z+cos(car.yaw)*10
        view.y=3;view.yaw=car.yaw;view.pitch=-.047
      }
      notify(coarse?'推动左侧摇杆驾驶':'W / S　油门与倒车　 ·　 A / D　转向')
    }
    if(mode==='free'){entering=false;speedBias=driveTilt=0}
    showMode()
 }
 function takeOver(drive=false){
    still=0;state.remove('cinema')
    if(mode==='tour'){initial=false;change(drive?'drive':'free')}
 }
 function startScan(){
   if(scan>=0)return
   closeMenu();scan=0;u.scanTime.value=0
   state.add('scanning');$('toast').classList.remove('show')
   sound.ping(945,1.46);sound.ping(645,1.4,.58)
 }
 function updateScan(dt){
   if(scan<0)return
   scan+=dt;u.scanTime.value=scan
   const f=min(scan/4.05,1),done=f===1
   const dist=hypot(view.x-car.x,view.z-car.z)
   const p=u.sensor.value
   if(mode==='free'&&dist>26)p.set(view.x+7*sin(view.yaw),view.z-7*cos(view.yaw))
   else p.set(car.x,car.z)
   const area=zone(p.x,p.y)
   $('percent').textContent=String(floor(f*100)).padStart(3,'0')+'%'
   document.querySelector('.line i').style.width=f*100+'%'
   $('region').textContent=done?'扫描完成 · '+area:area==='冰桥下方'||area==='蓝晶峡谷'?'冰洞测绘中':area==='星环湖'?'冰湖测深中':'冰层探测中'
   drawRadar(f,car.yaw)
   if(scan>=4.95){stopScan();sound.ping(1250,.84)}
 }
 function meteorShower(yaw=view.yaw,pitch=max(.27,view.pitch+.25)){
   u.meteor.value=0;u.origin.value.set(yaw,pitch);sound.ping(1159,2.7)
 }
 function hitTest(x,y){
   pt.set(x/innerWidth*2-1,1-y/innerHeight*2)
   ray.setFromCamera(pt,camera)
   const item=ray.intersectObjects([model.rover,...blocks,lake],true).find(h=>!h.object.isSprite)
   if(item){
     if(item.object!==lake&&!blocks.includes(item.object)){
       if(mode==='free')change('drive')
       else startScan()
       return
     }
     u.echo.value.copy(item.point);u.echoTime.value=0;sound.ping(item.object===lake?495:285,2.84)
   }else{
     const d=ray.ray.direction
     meteorShower(Math.atan2(d.x,-d.z),Math.asin(d.y))
   }
 }
 function toggleGuide(){
   if(dialog.open){dialog.close();return}
   clearInput();manual=true;sound.step(0,true);dialog.showModal()
 }
 dialog.addEventListener('close',()=>{manual=false;clearInput();canvas.focus()})
 dialog.onclick=e=>{const p=dialog.getBoundingClientRect();if(e.target===dialog&&(e.clientX<p.left||e.clientX>p.right||e.clientY<p.top||e.clientY>p.bottom))dialog.close()}
 function fullScreen(){
    const doc=document,root=doc.documentElement
    if(doc.fullscreenElement||doc.webkitFullscreenElement)(doc.exitFullscreen||doc.webkitExitFullscreen).call(doc)
    else if(root.requestFullscreen||root.webkitRequestFullscreen)
      Promise.resolve((root.requestFullscreen||root.webkitRequestFullscreen).call(root)).catch(()=>notify('请用浏览器菜单进入全屏'))
    else notify('可旋转设备横屏探索')
 }
 const actions={
   freeBtn:()=>change('free'),driveBtn:()=>change('drive'),tourBtn:()=>change(mode==='tour'?'free':'tour'),
   scanBtn:startScan,touchScan:startScan,resetBtn:home,eyeBtn:()=>toggleHUD(),helpBtn:toggleGuide,closeBtn:toggleGuide,
   nightBtn:()=>{night=!night;on('nightBtn',night)},
   fullBtn:fullScreen,photoBtn:()=>{photo=true},
   audioBtn:()=>{const flag=sound.toggle();on('audioBtn',flag);icon('audioBtn',flag?'sound':'mute')}
 }
 for(let [id,fn] of Object.entries(actions)){
   $(id).addEventListener('click',e=>{e.currentTarget.blur();fn()})
 }
 const shortcuts={Digit1:'freeBtn',Digit2:'driveBtn',KeyM:'audioBtn',KeyL:'nightBtn',KeyH:'eyeBtn',
   KeyE:'scanBtn',KeyP:'photoBtn',KeyR:'resetBtn',KeyT:'tourBtn',KeyF:'fullBtn',Slash:'helpBtn'}
 window.addEventListener('keydown',e=>{
   if(manual||e.ctrlKey||e.metaKey||e.altKey)return
   const setting=pickers.find(p=>e.code===p.shortcut)
   if(setting){
      e.preventDefault()
      if(!e.repeat)setting.select((setting.level+1)%setting.options.length,true)
      return
   }
   if(activeMenu){
     if(e.code==='Escape'){e.preventDefault();closeMenu(true);return}
     if(['ArrowDown','ArrowUp','Home','End'].includes(e.code)){
       e.preventDefault()
       const {options}=activeMenu,n=options.length,i=options.indexOf(document.activeElement)
       const to=e.code==='Home'?0:e.code==='End'?n-1:(i+(e.code==='ArrowDown'?1:n-1))%n
       options[to].focus({preventScroll:true});return
     }
     if(!['Space','Enter','NumpadEnter'].includes(e.code))closeMenu()
   }else if(['ArrowUp','ArrowDown'].includes(e.code)){
     const focused=pickers.find(p=>p.button===document.activeElement)
     if(focused){e.preventDefault();focused.open();return}
   }
   if(e.code==='Escape'){
      if(quiet)toggleHUD(false)
      else if(scan>=0)stopScan()
      else if(mode!=='free')change('free')
      return
   }
   if(e.code==='Space'&&document.activeElement.tagName==='BUTTON')return
   if(e.code in shortcuts){
     e.preventDefault()
     if(!e.repeat)actions[shortcuts[e.code]]()
   }else if(/^(Key[WASDQ]|Arrow(Left|Right|Up|Down)|Shift(Left|Right)|Space)$/.test(e.code)){
     e.preventDefault()
     if(mode==='tour')takeOver(true)
     keys.add(e.code)
   }
 })
 window.addEventListener('keyup',e=>keys.delete(e.code))
 window.addEventListener('blur',clearInput)
 document.addEventListener('visibilitychange',()=>{if(document.hidden){clearInput();sound.step(0,true)}})
 function look(dx,dy){
   takeOver()
   const sens=clamp(1.95/innerHeight,.0014,.0045)
   if(mode==='drive'){
     rotate=angle(rotate+dx*sens);elevation=clamp(elevation+dy*sens,-.22,.96);lastTurn=t
   }else{
     view.yaw+=dx*sens;view.pitch=clamp(view.pitch-dy*sens,-1.44,1.44)
   }
 }
 function scroll(n){
   takeOver()
   if(mode==='drive')distance=clamp(distance+n*.015,6.15,17)
   else zoom=clamp(zoom-n*.052,-30,30)
 }
 canvas.addEventListener('wheel',e=>{e.preventDefault();scroll(e.deltaY*(e.deltaMode===1?12:1))},{passive:false})
 canvas.addEventListener('pointerdown',e=>{
   if(e.button!==0||manual)return
   canvas.setPointerCapture(e.pointerId)
   touches.set(e.pointerId,[e.clientX,e.clientY])
   if(touches.size===1)mouse={x:e.clientX,y:e.clientY,path:0,id:e.pointerId}
   else {mouse=null;pinch=null}
 })
 canvas.addEventListener('pointermove',e=>{
   if(mode==='tour'){still=0;state.remove('cinema')}
   if(!touches.has(e.pointerId))return
   touches.set(e.pointerId,[e.clientX,e.clientY])
   if(touches.size===2){
     const [a,b]=[...touches.values()],r=hypot(a[0]-b[0],a[1]-b[1])
     if(pinch!=null)scroll((pinch-r)*3.2)
     pinch=r;return
   }
   if(!mouse||e.pointerId!==mouse.id)return
   const dx=e.clientX-mouse.x,dy=e.clientY-mouse.y
   mouse.path+=hypot(dx,dy);mouse.x=e.clientX;mouse.y=e.clientY
   if(mouse.path>3)look(dx,dy)
 })
 function up(e){
    touches.delete(e.pointerId)
    if(e.type==='pointerup'&&mouse&&mouse.path<5){
      if(quiet)toggleHUD(false)
      else if(mode==='tour')takeOver()
      else hitTest(e.clientX,e.clientY)
    }
    mouse=pinch=null
 }
 canvas.addEventListener('pointerup',up);canvas.addEventListener('pointercancel',up)
 let stickId=null
 function tilt(e){
   if(e.pointerId!==stickId)return
   const b=body.getBoundingClientRect()
   const dx=e.clientX-b.x-b.width/2,dy=e.clientY-b.y-b.height/2
   const mag=max(34,hypot(dx,dy))
   touch.x=dx/mag;touch.y=-dy/mag
   joystick.style.transform='translate('+touch.x*34+'px,'+(-touch.y*34)+'px)'
 }
 body.onpointerdown=e=>{takeOver(true);stickId=e.pointerId;body.setPointerCapture(stickId);tilt(e)}
 body.onpointermove=tilt
 body.onpointerup=body.onpointercancel=()=>{stickId=null;touch.x=touch.y=0;joystick.style.transform=''}

 function freeMove(dt,right,fwd,boost){
   const a=view.yaw, dy=Number(keys.has('Space'))-Number(keys.has('KeyQ'))
   const rate=(boost?17:6.7)/max(1,hypot(fwd,right))
   const step=zoom*(1-Math.exp(-11*dt));zoom-=step
   const advance=fwd*rate*dt+step*cos(view.pitch)
   const side=right*rate*dt
   view.x+=advance*sin(a)+side*cos(a);view.z+=-advance*cos(a)+side*sin(a)
   view.y=clamp(view.y+dy*dt*5.5+step*sin(view.pitch),.68,42)
   for(const [cx,cz,scale,rot] of [[0,-49,1,0],[-78,-10,.89,.54]]){
     const x=(view.x-cx)/scale,z=(view.z-cz)/scale
     const xx=abs(x*cos(rot)+z*sin(rot)),zz=abs(z*cos(rot)-x*sin(rot))
     if(xx<12&&zz<6.9){
       const limit=scale*(6.58-3*smooth((xx-4.1)/6.))
       if(view.y<12*scale)view.y=min(view.y,limit)
       else view.y=max(view.y,21.2*scale)
     }
   }
   avoid(view,.63,view.y)
   const dx=view.x-car.x,dz=view.z-car.z,dist=hypot(dx,dz)
   if(view.y<4.55&&dist<2.92){
      view.x=car.x+dx*2.92/max(.001,dist);view.z=car.z+dz*2.92/max(.001,dist)
   }
 }
 function follow(dt,turn,throttle,boost){
   if(entering){
     if(abs(turn)>.08||t-since>1.32)entering=false
     else {
       car.yaw=damp(car.yaw,-.034,4.7,dt)
       throttle*=smooth((t-since-.26)/.64)
     }
   }
   const hit=driveVehicle(car,throttle,turn,boost,keys.has('Space'),dt)
   if(hit&&hypot(car.x,car.z)>259&&t>lastNotice+.8)notify('已到冰原边缘，请转向',2)
   if(t-lastTurn>1.56&&abs(car.speed)>.32&&!mouse){
     rotate=damp(rotate,0,2.72,dt);elevation=damp(elevation,0,2.7,dt)
   }
   const f=1-Math.exp(-dt*5.4)
   driveOffset+=angle(rotate-driveOffset)*f
   driveTilt=mix(driveTilt,elevation,f)
   speedBias=damp(speedBias,min(1,abs(car.speed)/10),3,dt)
   const a=car.yaw+driveOffset+.097*car.steer*speedBias
   const targetDist=distance+speedBias*.69
   const boom=targetDist*cos(driveTilt)
   const pos={x:car.x-sin(a)*boom,z:car.z+cos(a)*boom,
     y:max(1.05,2.84+.144*(targetDist-10.3)+targetDist*sin(driveTilt)+.15*speedBias)}
   if(abs(pos.z+49)<8.4&&abs(pos.x)<16||abs(pos.z+10)<13&&abs(pos.x+78)<17)pos.y=min(pos.y,5.78)
   safeBoom(pos,car)
   avoid(pos,.46,pos.y)
   const first=t-since<1.7,rate=first?3.22:10.7
   for(let k of ['x','z','y'])view[k]=damp(view[k],pos[k],rate,dt)
   const dx=car.x-view.x,dz=car.z-view.z
   const len=hypot(dx,dz)
   if(len<4.3)view.y=max(view.y,4.56)
   const yaw=Math.atan2(dx,-dz)
   view.yaw+=angle(yaw-view.yaw)*(first?1-Math.exp(-rate*dt):1)
   const p=Math.atan2(2.24-view.y,max(2.8,len))
   view.pitch=damp(view.pitch,p,first?3.4:10,dt)
 }
 // One continuous shot, including two survey passes. Hand control can interrupt it.
 function tour(dt){
   const old=tourTime;tourTime+=dt;still+=dt
   const time=tourTime
   const ramp=(from,to)=>smooth((time-from)/(to-from))
   const intro=ramp(.4,5),align=ramp(1.22,4.35)
   const travel=(time)=>{
      const u=max(0,time-7.4)
      return u<1.6?2.8125*u*u:u<13.7?9*(u-.8):116.1+9*min(3.5,u-13.7)-1.285714*min(3.5,u-13.7)**2
   }
   const dist=travel(time)
   car.speed=(dist-travel(old))/max(.00001,dt)
   car.z=-dist;car.x=1.65*(1-smooth(dist/40))+4.2*smooth((dist-69)/60)
   car.yaw=1.116*(1-align)-.044*align*(1-smooth(dist/35))+.096*smooth((dist-70)/57)
   const end=ramp(18.8,25.4),pass=ramp(10,13.56)*(1-ramp(13.56,16.54))
   const a=mix(.234,0,intro)+sin(intro*PI)*.25+.41*pass+end*.34
   const d=mix(19.96,10.39,intro)+end*11.2
   view.x=car.x-d*sin(a);view.z=car.z+d*cos(a)
   view.y=mix(3.74,2.84,intro)+1.23*sin(intro*PI)-.47*pass+end*2.9
   view.yaw=mix(.041,a,intro)+end*.016
   view.pitch=mix(.055,-.055,intro)-sin(intro*PI)*.075+end*.133+.03*pass
   if(time>4.6&&!firstScan){firstScan=true;startScan()}
   if(time>12.35&&!nextScan){nextScan=true;startScan()}
   if(time>20.6&&!meteor){meteor=true;meteorShower(.12,.313)}
   state.toggle('cinema',still>3.5&&!activeMenu)
   if(time>=26.91){initial=false;change('free')}
 }
 function tick(dt,time){
   t=time
   if(t>lastNotice)$('toast').classList.remove('show')
   let right=clamp(axis('KeyD','ArrowRight','KeyA','ArrowLeft')+touch.x,-1,1)
   let forward=clamp(axis('KeyW','ArrowUp','KeyS','ArrowDown')+touch.y,-1,1)
   let boost=held('ShiftLeft','ShiftRight')
   if(mode==='tour')tour(dt)
   else if(mode==='drive')follow(dt,right,forward,boost)
   else freeMove(dt,right,forward,boost)
   updateScan(dt)
   u.night.value=damp(u.night.value,night?1:0,1.86,dt)
   u.echoTime.value+=dt;u.meteor.value+=dt
   snow.step(dt,t,snowSetting.level)
   shower.step(dt,t,meteorSetting.level,view)
   trail.step(car,dt,t)
   sound.step(car.speed,false,u.storm.value,u.gust.value)
 }
 let oldText=''
 function update(dt,time){
   if(mode==='drive'){
     const deg=Math.round((car.yaw*180/PI%360+360)%360)%360
     const speed=Math.round(hypot(car.vx,car.vz)*3.6)
     const key=String(deg)+'/'+speed+zone(car.x,car.z)
     if(key!==oldText){
       $('speed').textContent=String(speed).padStart(2,'0')
       $('heading').textContent=String(deg).padStart(3,'0')+'°'
       $('bearing').textContent=['N','NE','E','SE','S','SW','W','NW'][Math.round(deg/45)%8]
       $('place').textContent=zone(car.x,car.z)
       oldText=key
     }
   }
 }
 function afterRender(){
   if(!photo)return
   photo=false
   canvas.toBlob(blob=>{
     if(!blob){notify('未能生成照片');return}
     const href=URL.createObjectURL(blob),a=document.createElement('a')
     a.href=href;a.download='Nivalis-07-'+Date.now()+'.png'
     document.body.appendChild(a);a.click();a.remove()
     setTimeout(()=>URL.revokeObjectURL(href),18000)
     $('flash').animate([{opacity:.8},{opacity:0}],{duration:355});sound.ping(1105,.25)
     notify('已拍摄 · '+zone(view.x,view.z))
   },'image/png')
 }
 showMode()
 return {tick,update,afterRender,view,car,change,home,get paused(){return manual},get capturing(){return photo},get mode(){return mode},get snowLevel(){return snowSetting.level},get meteorLevel(){return meteorSetting.level},get scan(){return scan},get tourTime(){return tourTime}}
}
