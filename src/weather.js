// Each group is a stable subset of one world-space snow field. Fading the
// groups independently keeps existing flakes on their paths during changes.
function snowfall(hidden,u){
  const random=rng(815031),counts=[0,3150,10200,39500]
  const seed=new Float32Array(counts[3]*4),traits=new Float32Array(counts[3]*4)
  for(let i=0;i<counts[3];i++){
    const j=i*4
    seed.set([random(),random(),random(),random()],j)
    traits.set([random(),random(),random(),i<counts[1]?0:i<counts[2]?1:2],j)
  }
  const g=new T.InstancedBufferGeometry()
  g.setIndex([0,1,2,0,2,3])
  g.setAttribute('position',new T.Float32BufferAttribute([-1,-1,0, 1,-1,0, 1,1,0, -1,1,0],3))
  g.setAttribute('seed',new T.InstancedBufferAttribute(seed,4))
  g.setAttribute('traits',new T.InstancedBufferAttribute(traits,4))
  const layers=U(new V(1,0,0)),wind=U(new V()),transport=U(new V())
  const mat=new T.ShaderMaterial({
    uniforms:{layers,wind,transport,time:u.clockTime,night:u.night,storm:u.storm,
        resolution:u.screenSize,car:u.car,heading:u.forwardDir},
    depthWrite:false,transparent:true,
    vertexShader:`
      uniform vec3 layers,wind,transport;
      uniform vec2 resolution,car,heading;
      uniform float time,night,storm;
      attribute vec4 seed,traits;
      varying vec2 q;
      varying vec3 tint;
      varying float opacity,blur,spin,streak;
      void main(){
        float layer=traits.w;
        float weight=layer<.5?layers.x:layer<1.5?layers.y:layers.z;
        float coarse=step(.77,traits.z);
        float size=traits.x*traits.x;
        float speed=mix(.74,1.27,seed.w);
        vec3 box=mix(vec3(49.,31.,49.),vec3(22.,16.,22.),coarse);
        float phase=traits.y*413.7+time*(.55+.8*seed.x);
        vec3 swing=vec3(.36*sin(phase)+.12*sin(phase*2.31),.084*cos(1.91*phase),.31*cos(phase*1.23));
        vec3 flutter=vec3(.27*sin(phase*2.3),.59*cos(phase*3.1),.42*cos(phase*1.9));
        vec3 offset=transport*vec3(speed,.61+traits.z*.71,.85+traits.y*.32)+swing+storm*flutter;
        vec3 relative=mod(seed.xyz*box+offset-cameraPosition+.5*box,box)-.5*box;
        vec3 world=cameraPosition+relative;
        vec3 eye=mat3(viewMatrix)*relative;
        float d=length(relative),z=-eye.z;
        if(z<.43||world.y<.01||d>box.x*.51){
          gl_Position=vec4(2.,2.,2.,1.);
          return;
        }
        float depthFade=(1.-smoothstep(.29,.5,d/box.x))*smoothstep(.53,2.5,d);
        depthFade*=1.-smoothstep(.38,.5,abs(relative.y)/box.y);
        float glimmer=pow(.5+.5*cos(phase*2.13),5.);
        vec2 delta=world.xz-car;
        float front=dot(delta,heading);
        float light=smoothstep(2.,3.,front)*(1.-smoothstep(5.,16.,front))*
          (1.-smoothstep(.25,1.85,abs(world.y-1.98+.163*front)))*
          (1.-smoothstep(.65,1.68+.16*max(0.,front),abs(dot(delta,vec2(heading.y,-heading.x)))));
        tint=mix(vec3(.80,.926,1.),vec3(.995,1.,1.),glimmer*.68+size*.31);
        tint*=1.-night*.26;
        tint=mix(tint,vec3(1.,.931,.738),light*.85);
        float alpha=(.46+.36*size+.24*glimmer)*(.81+traits.y*.19);
        opacity=weight*depthFade*min(1.,alpha+.43*light)*(1.-.16*storm);
        blur=1.-smoothstep(1.25,5.8,d);
        spin=phase*(traits.z>.5?1.:-1.);
        // Project the local wind into screen space so looking upwind, downwind
        // and across the gust produces different lengths and directions.
        vec3 v=mat3(viewMatrix)*(wind*vec3(speed,.61+traits.z*.71,.85+traits.y*.32)+vec3(.33*cos(phase),.12*sin(phase)-storm*2.2*sin(phase*3.1),.26*sin(1.23*phase)));
        vec2 motion=v.xy+v.z*eye.xy/z;
        float projected=length(motion);
        vec2 along=projected>.0001?motion/projected:vec2(0.,1.);
        vec2 across=vec2(-along.y,along.x);
        float unit=resolution.y/900.;
        float radius=clamp((20.+size*38.)/d,1.95,9.3)*(.94+.20*coarse);
        float reach=min(35.,projected*(.6+traits.z*.65)*6.3/d);
        radius=mix(radius,radius*.47+.18,storm);
        radius+=blur*(3.+size*5.);
        streak=reach/(radius+reach);
        vec2 halfAxes=vec2(radius+reach,radius)*unit;
        halfAxes.y=max(.85,halfAxes.y);
        halfAxes.x=max(halfAxes.y,halfAxes.x);
        vec4 ndc=projectionMatrix*vec4(eye,1.);
        ndc.xy+=(along*position.x*halfAxes.x+across*position.y*halfAxes.y)*2.*ndc.w/resolution;
        gl_Position=ndc;
        q=position.xy;
      }`,
    fragmentShader:`
      varying vec2 q;
      varying vec3 tint;
      varying float opacity,blur,spin,streak;
      void main(){
        float d=length(q);
        float lobes=.5+.5*cos(6.*(atan(q.y,q.x)+spin));
        float flake=1.-smoothstep(.055,.57+.25*lobes,d);
        float trail=1.-smoothstep(.02,.93,d);
        float alpha=mix(flake,trail,smoothstep(.2,.82,streak));
        alpha=mix(alpha,.60*(1.-smoothstep(.09,1.,d)),blur);
        gl_FragColor=vec4(tint,opacity*(alpha+.13*exp(-4.25*d*d)));
      }`
  })
  const field=new T.Mesh(g,mat)
  field.name='Windborne snow';field.frustumCulled=false;field.renderOrder=30;hidden.add(field)
  function step(dt,time,level){
    const fade=(v,enabled,k)=>{
      const next=damp(v,enabled?1:0,k,dt)
      return next<.002?0:next>.998?1:next
    }
    const a=layers.value
    a.x=fade(a.x,level>0,5.4);a.y=fade(a.y,level>1,4.2);a.z=fade(a.z,level>2,3.15)
    g.instanceCount=counts[a.z>0?3:a.y>0?2:a.x>0?1:0]
    field.visible=g.instanceCount>0
    const strength=u.storm.value=fade(u.storm.value,level===3,level===3?1.94:3.5)
    const gust=u.gust.value=smooth(.49+.34*sin(time*1.25)+.18*sin(time*2.72+1.63)+.13*sin(time*.62))
    const breeze=.22+.21*a.y+.12*sin(time*.48)
    wind.value.set(breeze+strength*(12+12.5*gust),-.69-.2*a.y-strength*(2.47+1.6*gust),
       .12+.18*sin(time*.32)+strength*(2.7+sin(time*1.47)*2.45))
    transport.value.addScaledVector(wind.value,dt)
    u.drift.value.set(transport.value.x,transport.value.z)
  }
  return {step}
}
