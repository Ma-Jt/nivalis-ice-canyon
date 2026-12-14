// Each trail is a short strip on a tangent plane of the celestial sphere.
// Only the launch distribution depends on the view. The world-space rays then
// stay fixed, including when the reflection camera renders the same strip.
function meteorField(scene,u,camera){
  const limit=224,random=rng(173953),between=(a,b)=>mix(a,b,random())
  const geom=new T.InstancedBufferGeometry()
  geom.instanceCount=0
  geom.setIndex([0,1,2,0,2,3])
  geom.setAttribute('position',new T.Float32BufferAttribute([0,-1,0,1,-1,0,1,1,0,0,1,0],3))
  function buffer(name,n){
    const a=new T.InstancedBufferAttribute(new Float32Array(limit*n),n).setUsage(T.DynamicDrawUsage)
    geom.setAttribute(name,a)
    return a
  }
  const origin=buffer('launch',3),along=buffer('course',3),cross=buffer('across',3)
  const motion=buffer('motion',4),style=buffer('appearance',4)
  const attributes=[origin,along,cross,motion,style]
  const material=new T.ShaderMaterial({
    uniforms:{storm:u.storm,night:u.night},
    transparent:true,depthWrite:false,blending:T.AdditiveBlending,side:T.DoubleSide,
    vertexShader:`
      attribute vec3 launch,course,across;
      attribute vec4 motion,appearance;
      varying vec4 life,look;
      varying vec3 local;
      void main(){
        life=motion;look=appearance;
        float pad=.049*appearance.y;
        float front=motion.x*clamp(motion.y/motion.z,0.,1.);
        float rear=motion.x*max(0.,(motion.y-motion.w)/motion.z);
        vec2 xy=vec2(mix(rear-pad,front+pad,position.x),position.y*pad);
        vec3 ray=launch+course*xy.x+across*xy.y;
        local=vec3(xy,ray.y);
        vec4 clip=projectionMatrix*vec4(mat3(viewMatrix)*ray,1.);
        gl_Position=clip.xyww;
      }`,
    fragmentShader:`
      uniform float storm,night;
      varying vec4 life,look;
      varying vec3 local;
      float rand1(float v){return fract(sin(v*12.7821)*3471.173);}
      float sqr(float x){return x*x;}
      float envelope(float phase){
        return smoothstep(.0,.125,phase)*(1.-smoothstep(.775,1.,phase));
      }
      void main(){
        float scale=look.y;
        float pixel=max(.00005,length(vec2(dFdx(local.y),dFdy(local.y))));
        float phase=life.y/life.z;
        float at=local.x/life.x;
        float age=max(0.,life.y-at*life.z);
        float aft=age/life.w;
        float hot=envelope(phase);
        float fire=envelope(at)*(1.-smoothstep(.0,1.,aft));
        float altitude=smoothstep(.125,.213,local.z);
        if(altitude<.001||max(hot,fire)<.001)discard;
        float seed=look.w;
        float flare=.65+.61*exp(-sqr((phase-.72-.06*sin(seed))*11.));
        float burn=hot*(flare+.055*sin(seed+life.y*36.)+.03*cos(seed+life.y*63.));
        float power=look.x*altitude*sqr(1.-storm)*(1.-.09*night);
        vec3 snowBlue=vec3(.34,.69,1.);
        vec3 tint=look.z<.54?snowBlue:look.z<.73?vec3(.29,1.,.89):
                  look.z<.89?vec3(.64,.49,1.):vec3(1.,.65,.29);
        vec3 hotWhite=mix(tint,vec3(1.,.994,.966),.81);
        float distanceToHead=local.x-life.x*min(phase,1.);
        vec2 p=vec2(distanceToHead,local.y)/scale;
        float r=length(p);
        // White-hot nucleus, soft coloured envelope, fine diffraction glint.
        float nucleus=exp(-sqr(r/.00258));
        float bloom=1./(1.+sqr(r/.0051));
        float halo=exp(-sqr(r/.019));
        float spikes=exp(-abs(p.x)*61.-abs(p.y)*1370.)+
                     exp(-abs(p.y)*91.-abs(p.x)*1540.);
        vec3 light=burn*(hotWhite*(2.3*nucleus+.92*bloom+.53*spikes)
                     +tint*(1.33*bloom+.147*halo))*(1.-smoothstep(.031,.049,r));

        // A hot filament cools into a drifting, much softer ion trail.
        float coreWidth=scale*(.00089-.00043*min(1.,aft));
        float aa=sqrt(sqr(coreWidth)+.32*sqr(pixel));
        float offset=.0016*aft*aft*(sin(27.*local.x+seed)+.53*sin(63.*local.x+seed*2.));
        float off=abs(local.y+offset);
        float filament=exp(-sqr(off/aa))*coreWidth/aa;
        float plume=exp(-sqr(off/(scale*(.0028+.0039*aft))));
        float aura=exp(-sqr(off/(scale*(.009+.004*aft))));
        float intensity=fire*(1.-smoothstep(-.0008,.0011,distanceToHead));
        float heat=exp(-aft*4.1);
        vec3 cooled=mix(tint,hotWhite,heat*.88);
        light+=intensity*(cooled*(1.37*filament*(.48+.75*heat))+
                 tint*((.29+.45*heat)*plume+(.067+.10*heat)*aura));

        // Fragments are keyed to positions along this particular path. They
        // remain behind after the head burns out, rather than following it.
        if(scale>.87&&fire>.015){
          float k=local.x*87.+seed;
          float cell=floor(k);
          float q=rand1(cell+seed);
          float scatter=(q-.47)*(.001+aft*.027);
          float dx=(fract(k)-.18-.6*rand1(cell+31.))*.01149;
          float width=.00035+.00061*rand1(cell-52.)+.24*pixel;
          float spark=exp(-sqr(dx/(width*1.42))-sqr((local.y-scatter)/width));
          float pulse=(.63+.37*sin(41.*age+390.*q))*smoothstep(.09,.52,rand1(cell+7.));
          light+=spark*pulse*intensity*smoothstep(.01,.19,aft)*mix(hotWhite,tint,.4)*1.46;
        }
        gl_FragColor=vec4(light*power,1.);
      }`
  })
  material.forceSinglePass=true
  const mesh=new T.Mesh(geom,material)
  mesh.frustumCulled=false;mesh.name='Meteor shower';mesh.visible=false
  mesh.renderOrder=-25;scene.add(mesh)
  const paths=Array.from({length:limit},()=>({base:new V(),axis:new V(),side:new V()}))
  const forward=new V(),right=new V(),up=new V()
  let count=0,previous=0,next=0,started=0
  function launch(view,solo,first,age){
    if(count===limit)return
    const m=paths[count++]
    const a=view.yaw,p=clamp(view.pitch,-.11,1.46)
    forward.set(sin(a)*cos(p),sin(p),-cos(a)*cos(p))
    right.set(cos(a),0,sin(a))
    up.set(-sin(a)*sin(p),cos(p),cos(a)*sin(p))
    const h=Math.tan(camera.fov*PI/360),w=h*camera.aspect
    const narrow=clamp((.64-w)*2.55,0,1)
    const bottom=clamp(Math.tan(.168-p),-h*.94,h*.68)
    let x,y,dx,dy
    if(solo){
      // Give a single bright meteor a complete visible path even on portrait screens.
      const reach=first?.785:between(.48,1.15)
      const endX=w*(first?-.46:between(-.85,.73-reach))
      const startX=endX+w*reach
      const startY=mix(bottom,h,first?.825:between(.66,.95))
      const endY=mix(bottom,h,first?.188:between(.115,.32))
      x=(startX+endX)/2;y=(startY+endY)/2
      dx=endX-startX;dy=endY-startY
      m.power=between(1.08,1.36);m.scale=between(1.05,1.31)
      m.flight=between(1.44,1.91);m.linger=between(1.,1.33)
    }else{
      // The fan shares a radiant above and to the right. Vary distance,
      // velocity and luminosity independently, with a few bright fireballs.
      const size=random(),hero=first||size>.866
      x=first?-.08*w:between(-1.17,1.27)*w
      y=first?mix(bottom,h,.48):between(bottom-.09,h+.145)
      const slope=clamp((1.02+.28*narrow-y)/(1.62-x*.83/max(w,.6))+between(-.062,.062),.17,1.54)
      const span=(hero?between(.58,1.04):between(.153,.52))*(1-.29*narrow)
      dx=-span/hypot(1,slope);dy=dx*slope
      m.power=hero?between(.91,1.38):between(.23,.52)+.42*size
      m.scale=hero?between(.91,1.28):.34+size*.51
      m.flight=span/between(.31,.68)+.135
      m.linger=hero?between(.83,1.24):between(.44,.91)
    }
    m.span=hypot(dx,dy)
    m.base.copy(forward).addScaledVector(right,x-.5*dx).addScaledVector(up,y-.5*dy)
    m.axis.copy(right).multiplyScalar(dx/m.span).addScaledVector(up,dy/m.span)
    m.side.copy(up).multiplyScalar(dx/m.span).addScaledVector(right,-dy/m.span)
    m.tint=first?.18:random();m.seed=between(10,600);m.age=age;m.fade=1;m.retire=false
  }
  function step(dt,t,level,view){
    const changed=level!==previous
    if(changed){
      previous=level;next=0;started=t
      for(let i=0;i<count;i++)paths[i].retire=true
    }
    if(!level&&!count)return
    if(level===1&&t>=next){
      launch(view,true,changed,0)
      next=t+between(3.3,6.4)
    }else if(level===2){
      const time=t-started
      const area=clamp(camera.aspect*.60,.68,1.45)*(1+.25*smooth(view.pitch/.55))
      const rate=area*(42+21*sqrWave(time)+29*Math.exp(-time*2.3))
      if(changed)launch(view,false,true,.07)
      while(t>=next){
        launch(view,false,false,t-next)
        next+=between(.43,1.57)/rate
      }
    }
    for(let i=0;i<count;){
      const m=paths[i]
      m.age+=dt
      if(m.retire)m.fade-=dt*1.9
      if(m.age>=m.flight+m.linger||m.fade<=0){
         paths[i]=paths[--count];paths[count]=m
         continue
      }
      origin.setXYZ(i,m.base.x,m.base.y,m.base.z)
      along.setXYZ(i,m.axis.x,m.axis.y,m.axis.z)
      cross.setXYZ(i,m.side.x,m.side.y,m.side.z)
      motion.setXYZW(i,m.span,m.age,m.flight,m.linger)
      style.setXYZW(i,m.power*smooth(m.fade),m.scale,m.tint,m.seed)
      i++
    }
    geom.instanceCount=count
    mesh.visible=count>0&&u.storm.value<.985
    if(mesh.visible)for(const attr of attributes)attr.needsUpdate=true
  }
  function sqrWave(t){return (.5+.5*cos(t*1.67+.62*sin(t*.93)))**2}
  return {step}
}
