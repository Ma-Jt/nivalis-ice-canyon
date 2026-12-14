let glowMap
function glow(parent,xyz,color,w,h,type){
  if(!glowMap){
    const c=document.createElement('canvas');c.width=c.height=192
    const ctx=c.getContext('2d'),grad=ctx.createRadialGradient(96,96,0,96,96,96)
    for(const [p,a] of [[0,1],[.05,.94],[.13,.63],[.24,.3],[.53,.085],[.8,.018],[1,0]])grad.addColorStop(p,'rgba(255,255,255,'+a+')')
    ctx.fillStyle=grad;ctx.fillRect(0,0,192,192);glowMap=new T.CanvasTexture(c)
  }
  const material=new T.SpriteMaterial({fog:false,map:glowMap,color,blending:T.AdditiveBlending,transparent:true,depthWrite:false})
  const o=new T.Sprite(material);o.position.set(...xyz);o.scale.set(w,h,1);parent.add(o)
  return {o,type}
}
function moveRover(model,car,cam,t,dt){
  const {rover,body,wheels,lights,dish}=model
  const {x,z,yaw,speed,steer}=car
  rover.position.set(x,0,z);rover.rotation.y=-yaw
  body.rotation.x=.0013*sin(t*14)*Math.min(1,abs(speed)/3)
  body.rotation.z=.00164*speed*steer
  dish.rotation.y=.42+sin(t*.34)*.22
  for(const {pivot,roll,s,i} of wheels){
    pivot.rotation.y=-(1-i)*steer*.39
    roll.rotation.x-=dt*speed*(1-s*steer*.155)/.648
  }
  const dir=new V().subVectors(cam.position,rover.position).normalize()
  const face=dir.x*sin(yaw)-dir.z*cos(yaw)
  for(const {o,type} of lights){
    o.material.opacity=type==='blink'?(.17+.83*pow(max(sin(t*4),0),10)):
        type==='front'?(.64+.36*smooth((face+.5)*1.31)):(.14+.82*smooth((.4-face)*1.5))
  }
}

// Two preallocated buffers hold tread imprints and the ice chips ejected by the tyres.
function trails(hidden){
  const length=670, pieces=480, track=new T.BufferGeometry()
  const pos=new Float32Array(length*18),uv=new Float32Array(length*12),stamp=new Float32Array(length*6).fill(-500)
  const corners=[-1,0,1,0,1,1,-1,0,1,1,-1,1]
  for(const [name,arr,n] of [['position',pos,3],['uv',uv,2],['stamp',stamp,1]])track.setAttribute(name,new T.BufferAttribute(arr,n).setUsage(T.DynamicDrawUsage))
  const now=U(0)
  const mat=new T.ShaderMaterial({depthWrite:false,transparent:true,side:T.DoubleSide,uniforms:{now},
    vertexShader:`uniform float now; attribute float stamp; varying vec2 tex; varying float fade;
      void main(){ tex=uv;fade=1.-smoothstep(1.,21.,now-stamp);gl_Position=projectionMatrix*viewMatrix*vec4(position,1.);}`,
    fragmentShader:`varying vec2 tex;varying float fade;void main(){
      float k=abs(tex.x);
      float stripe=smoothstep(.20,.33,abs(fract(tex.y*7.5+k*.39)-.5));
      float opacity=(.12+.18*stripe+.05*step(.82,k))*(1.-smoothstep(.81,1.,k));
      gl_FragColor=vec4(vec3(.053,.118,.169),opacity*fade);
      #include <colorspace_fragment>
    }`})
  const tracks=new T.Mesh(track,mat);tracks.frustumCulled=false;hidden.add(tracks)
  const chips=new Float32Array(pieces*3).fill(-120),v=new Float32Array(pieces*3)
  const g=new T.BufferGeometry();g.setAttribute('position',new T.BufferAttribute(chips,3).setUsage(T.DynamicDrawUsage))
  const spray=new T.Points(g,new T.PointsMaterial({size:.034,color:0xe2fdff,transparent:true,opacity:.51,blending:T.AdditiveBlending,depthWrite:false}))
  spray.frustumCulled=false;hidden.add(spray)
  let prev=null,idx=0,bits=0,d=0
  function clear(){
    stamp.fill(-500);chips.fill(-120);prev=null;track.attributes.stamp.needsUpdate=true
  }
  function step(car,dt,t){
    now.value=t
    const {x,z,speed,yaw}=car,s=sin(yaw),c=cos(yaw)
    const len=prev?hypot(x-prev.x,z-prev.z):0
    const aft=speed<0?-1.5:1.5
    if(!prev||len>2.5||prev.aft!==aft){prev={x,z,s,c,aft};return}
    if(len>.153){
      for(const side of [-1,1]){
        for(let i=0;i<6;i++){
          const p=idx*6+i,k=corners[i*2],f=corners[i*2+1],a=(side*1.16+k*.31)
          const r=f?{x,z,s,c}:prev
          pos[p*3]=r.x-r.s*aft+a*r.c;pos[p*3+1]=.009;pos[p*3+2]=r.z+r.c*aft+a*r.s
          uv[p*2]=k;uv[p*2+1]=d+f*len;stamp[p]=t
        }
        idx=(idx+1)%length
      }
      d+=len;prev={x,z,s,c,aft}
      for(let a of Object.values(track.attributes))a.needsUpdate=true
    }
    for(let i=0;i<min(35,floor(dt*abs(speed)*25));i++){
      const k=bits*3;bits=(bits+1)%pieces
      const a=(rand()<.5?-1:1)*range(.9,1.49)
      chips[k]=x-s*aft+c*a;chips[k+1]=.063;chips[k+2]=z+c*aft+s*a
      v[k]=range(-1,1)-speed*s*.21;v[k+1]=range(.18,1.07)+.09*abs(speed);v[k+2]=range(-1,1)+speed*c*.21
    }
    for(let i=0;i<chips.length;i+=3){
      if(chips[i+1]<0)continue
      v[i+1]-=dt*6.1
      for(let k=i;k<i+3;k++)chips[k]+=v[k]*dt
    }
    g.attributes.position.needsUpdate=true
  }
  return {step,clear}
}
// A quiet filtered wind bed, electric drive motor and short resonant ice pings.
// No AudioContext or output is created until explicitly enabled.
function soundscape(){
  let ac,volume,motor,drive,windGain,filter,howl,howlGain,enabled=false
  function init(){
    ac=new AudioContext()
    volume=ac.createGain();volume.gain.value=0;volume.connect(ac.destination)
    if(window.ice){
      const output=ac.createMediaStreamDestination()
      volume.connect(output);window.ice.audio=output.stream
    }
    const buffer=ac.createBuffer(1,ac.sampleRate*6,ac.sampleRate)
    const data=buffer.getChannelData(0)
    for(let i=0;i<data.length;i++)data[i]=range(-1,1)
    const wind=ac.createBufferSource();wind.buffer=buffer;wind.loop=true
    filter=ac.createBiquadFilter();filter.type='lowpass';filter.frequency.value=395;filter.Q.value=.6
    const motion=ac.createOscillator(),level=ac.createGain()
    motion.frequency.value=.064;level.gain.value=155;motion.connect(level).connect(filter.frequency);motion.start()
    windGain=ac.createGain();howlGain=ac.createGain();howlGain.gain.value=0
    howl=ac.createBiquadFilter();howl.type='bandpass';howl.Q.value=3.6
    wind.connect(filter).connect(windGain).connect(volume)
    wind.connect(howl).connect(howlGain).connect(volume);wind.start()
    for(const f of [82.41,123.47,164.78,246.94]){
      const osc=ac.createOscillator(),g=ac.createGain()
      osc.frequency.value=f;g.gain.value=.017;osc.connect(g).connect(volume);osc.start()
    }
    motor=ac.createOscillator();motor.type='triangle';motor.frequency.value=40;drive=ac.createGain()
    drive.gain.value=0;motor.connect(drive).connect(volume);motor.start()
  }
  function ping(freq=510,duration=1.7,delay=0){
    if(!enabled)return
    for(let i=0;i<3;i++){
      const osc=ac.createOscillator(),g=ac.createGain(),time=ac.currentTime+delay+i*.19
      osc.frequency.setValueAtTime(freq,time);osc.frequency.exponentialRampToValueAtTime(freq*.74,time+duration*.23)
      g.gain.setValueAtTime(.0001,time);g.gain.exponentialRampToValueAtTime(.14/(i+1),time+.028);g.gain.exponentialRampToValueAtTime(.0001,time+duration)
      osc.connect(g).connect(volume);osc.start(time);osc.stop(time+duration+.04)
    }
  }
  return {ping,toggle(){
    if(!ac)init()
    if(ac.state==='suspended')ac.resume()
    enabled=!enabled;volume.gain.setTargetAtTime(enabled?.255:0,ac.currentTime,.12)
    if(enabled)ping(660)
    return enabled
  },step(speed,muted,storm=0,gust=0){
    if(!enabled)return
    const t=ac.currentTime
    const rush=muted?0:storm*(.53+.47*gust)
    filter.frequency.setTargetAtTime(395+750*rush,t,.12)
    windGain.gain.setTargetAtTime(1+.93*rush,t,.14)
    howl.frequency.setTargetAtTime(230+gust*230,t,.24)
    howlGain.gain.setTargetAtTime(1.6*rush,t,.28)
    drive.gain.setTargetAtTime(muted?0:min(.25,abs(speed)*.025),t,.09)
    motor.frequency.setTargetAtTime(33+abs(speed)*4.3,t,.12)
  }}
}
