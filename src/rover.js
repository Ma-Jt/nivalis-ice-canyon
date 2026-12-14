// Small hard-surface modeling kit. Weld the static pieces into material batches,
// keeping axles, mast and lights separate so they can move independently.
function bevel(w,h,d,r){
  if(!r)return new T.BoxGeometry(w,h,d)
  r=Math.min(r,w*.48,h*.48,d*.48)
  const geom=new T.BoxGeometry(w,h,d,4,4,4),p=geom.attributes.position,n=geom.attributes.normal
  const v=new V(),q=new V(),size=new V(w/2,h/2,d/2),k=new V()
  for(let i=0;i<p.count;i++){
    v.fromBufferAttribute(p,i)
    for(const a of ['x','y','z']){
      const half=size[a],b=v[a]
      if(abs(b)<half*.85)v[a]=Math.sign(b)*(half-r*.97)
      q[a]=clamp(v[a],r-half,half-r)
    }
    k.subVectors(v,q).normalize()
    v.copy(q).addScaledVector(k,r)
    p.setXYZ(i,v.x,v.y,v.z);n.setXYZ(i,k.x,k.y,k.z)
  }
  return geom
}
function batchParts(){
  let batches=new Map()
  function piece(g,m,x,y,z,rx=0,ry=0,rz=0){
    const a=new T.Matrix4().makeRotationFromEuler(new T.Euler(rx,ry,rz))
    a.setPosition(x,y,z);g.applyMatrix4(a)
    if(!batches.has(m))batches.set(m,{p:[],n:[],uv:[],idx:[]})
    const {p,n,uv,idx}=batches.get(m),start=p.length/3
    for(const v of g.attributes.position.array)p.push(v)
    for(const v of g.attributes.normal.array)n.push(v)
    for(const v of g.attributes.uv.array)uv.push(v)
    if(g.index){for(const i of g.index.array)idx.push(start+i)}
    else for(let i=start;i<p.length/3;i++)idx.push(i)
    g.dispose()
  }
  function box(m,x,y,z,w,h,d,r=0,rx=0,ry=0,rz=0){piece(bevel(w,h,d,r),m,x,y,z,rx,ry,rz)}
  function cylinder(m,x,y,z,r,h,axis='y',segments=20,r2=r){
    piece(new T.CylinderGeometry(r,r2,h,segments),m,x,y,z,axis==='z'?PI/2:0,0,axis==='x'?PI/2:0)
  }
  function ring(m,x,y,z,r,t,axis='x',ns=44){
    piece(new T.TorusGeometry(r,t,8,ns),m,x,y,z,axis==='y'?PI/2:0,axis==='x'?PI/2:0)
  }
  function wire(m,r,...pts){
    const cur=new T.CatmullRomCurve3(pts.map(p=>new V(...p)))
    piece(new T.TubeGeometry(cur,Math.max(4,pts.length*4),r,7,false),m,0,0,0)
  }
  function finish(group=new T.Group()){
    for(const [m,b] of batches){
      let geo=new T.BufferGeometry()
      for(const [key,data,num] of [['position',b.p,3],['normal',b.n,3],['uv',b.uv,2]])geo.setAttribute(key,new T.Float32BufferAttribute(data,num))
      geo.setIndex(b.idx)
      const o=new T.Mesh(geo,m)
      group.add(o)
    }
    batches.clear()
    return group
  }
  return {piece,box,cylinder,ring,wire,finish}
}
function plate(){
  const c=document.createElement('canvas');c.width=1024;c.height=400
  const ctx=c.getContext('2d')
  ctx.fillStyle='#243342';ctx.fillRect(0,0,1024,400)
  ctx.lineWidth=5;ctx.strokeStyle='#8d9caa';ctx.strokeRect(15,15,994,370)
  ctx.fillStyle='#f5fcff';ctx.font='bold 194px Arial';ctx.fillText('07',67,264)
  ctx.font='bold 65px Arial';ctx.fillText('N I V A L I S',381,201)
  ctx.fillStyle='#ffaf3d';ctx.fillRect(383,237,548,11)
  ctx.fillStyle='#bbc9d1';ctx.font='bold 22px monospace';ctx.fillText('EXPLORATION    /    POLAR DIVISION',385,295)
  for(const x of [48,970])for(const y of [46,350]){ctx.beginPath();ctx.arc(x,y,11,0,TAU);ctx.fill()}
  const t=new T.CanvasTexture(c);t.colorSpace=T.SRGBColorSpace;t.anisotropy=8
  return new T.MeshStandardMaterial({map:t,roughness:.54,metalness:.25})
}
function buildRover(scene){
  function paint(color,roughness=.57,metalness=.36){return new T.MeshStandardMaterial({color,roughness,metalness})}
  const enamel=paint(0xd4dcd9,.34,.29),gray=paint(0x758898,.42,.52),metal=paint(0xb9c5ce,.33,.72)
  const iron=paint(0x293746,.4,.6),black=paint(0x101a21,.56,.35),rubber=paint(0x151a21,.87,.02)
  const tireB=paint(0x212831,.74,.08),yellow=paint(0xf8a32c,.39,.34),gold=paint(0xf6b944,.37,.43)
  const glass=paint(0x0e2431,.108,.59),lens=paint(0x116783,.13,.5)
  const wear=noiseMap()
  for(const material of [enamel,metal,gray,iron,black,rubber,tireB,yellow,gold]){
    material.onBeforeCompile=program=>{
      program.uniforms.wearMap=U(wear)
      program.vertexShader='varying vec3 localPos;\n'+program.vertexShader.replace('#include <begin_vertex>','#include <begin_vertex>\nlocalPos = position;')
      program.fragmentShader='varying vec3 localPos; uniform sampler2D wearMap;\n'+program.fragmentShader.replace('#include <color_fragment>',`
        #include <color_fragment>
        vec2 a=localPos.xz+localPos.y*vec2(.417,.931);
        vec3 raw=texture2D(wearMap,a*.497).rgb;
        float stain=texture2D(wearMap,a*.029).g;
        diffuseColor.rgb*=.82+.14*raw.x+.24*stain;
        diffuseColor.rgb+=vec3(.67,.8,1.)*pow(max(0.,raw.y-.6),3.)*.25;
      `)
    }
  }
  const lamp=c=>new T.MeshBasicMaterial({color:c})
  const led=lamp(0xfff8df),rear=lamp(0xff4f22),signal=lamp(0xffb131),ledTeal=lamp(0x7dfafa),label=plate()
  const rover=new T.Group();rover.name='Nivalis | survey rover 07';scene.add(rover)
  const body=new T.Group();rover.add(body)
  const {box,cylinder:cyl,wire,ring,piece,finish}=batchParts()
  // Undercarriage and independently articulated bogies.
  box(iron,0,.77,.02,1.93,.56,4.24,.11)
  box(black,0,.98,.06,2.18,.27,4.65,.055)
  const wheels=[]
  const axle=[-1.51,0,1.51]
  for(const z of axle){
    cyl(iron,0,.64,z,.162,2.36,'x');cyl(gray,0,.61,z,.244,.53,'x')
    for(const s of [-1,1]){
      wire(metal,.063,[.61*s,.74,z+.34],[.86*s,.54,z],[1.07*s,.65,z])
      cyl(yellow,s*.9,.83,z,.055,.58)
    }
  }
  for(const s of [-1,1]){
    const b=batchParts()
    b.cylinder(rubber,0,0,0,.605,.527,'x',54)
    b.ring(rubber,s*.198,0,0,.51,.108)
    b.ring(tireB,s*.291,0,0,.482,.013)
    b.ring(tireB,s*.279,0,0,.393,.023)
    b.cylinder(iron,s*.281,0,0,.363,.074,'x',44)
    b.ring(metal,s*.321,0,0,.328,.024)
    b.cylinder(gray,s*.324,0,0,.265,.046,'x',40)
    b.cylinder(black,s*.361,0,0,.172,.05,'x',24)
    b.ring(metal,s*.38,0,0,.144,.022)
    b.cylinder(iron,s*.392,0,0,.108,.04,'x',10)
    b.cylinder(gold,s*.412,0,0,.047,.024,'x',8)
    for(let i=0;i<32;i++){
      const a=i*TAU/32
      for(const side of [-1,1]){
        const t=a+.019*side
        b.box(i%4?tireB:rubber,side*.137,.616*cos(t),.616*sin(t),.304,.064,.079,0,t,.26*side,0)
        if(side===s)b.box(tireB,side*.279,.567*cos(t),.567*sin(t),.05,.128,.052,0,t+.3,0,0)
      }
      if(i%2===0)b.cylinder(black,s*.348,.217*cos(a),.217*sin(a),.034,.015,'x',8)
      if(i%4===0)b.cylinder(metal,s*.345,.29*cos(a),.29*sin(a),.026,.032,'x',6)
    }
    const wheel=b.finish()
    for(let i=0;i<3;i++){
      let pivot=new T.Group(),roll=wheel.clone()
      pivot.position.set(s*1.166,.648,axle[i]);pivot.add(roll);rover.add(pivot)
      wheels.push({pivot,roll,s,i})
    }
  }
  // Deck, impact beams, side steps and hazard bars.
  box(enamel,0,1.36,0,2.855,.147,4.56,.038)
  box(iron,0,1.46,.02,2.69,.08,4.38,.026)
  box(gray,0,1.19,0,1.92,.33,4.17,.042)
  for(let s of [-1,1]){
    box(iron,1.398*s,1.428,0,.118,.154,4.69,.024)
    box(yellow,1.33*s,1.506,.03,.072,.021,4.53)
    box(enamel,1.456*s,1.397,0,.012,.036,4.51)
    for(let i=0;i<10;i++)box(metal,1.465*s,1.46,-2.12+.464*i,.017,.026,.035)
    for(let e of [-1,1]){
      box(black,s*1.132,1.44,2.30*e,.642,.143,.084,.023)
      for(let n=0;n<5;n++)box(yellow,s*(.932+.103*n),1.445,2.345*e,.045,.112,.012,0,0,0,s*.48)
    }
  }
  // Hermetic observation cabin. Separate tinted panes, wipers and sill seals.
  box(enamel,0,1.768,-1.161,2.322,.686,2.015,.087)
  box(iron,0,2.274,-1.143,2.258,.976,1.956,.074)
  box(black,0,2.285,-1.205,2.32,.789,1.919,.065)
  box(glass,0,2.331,-2.158,2.16,.649,.064,.028,-.105)
  box(metal,0,2.305,-2.207,.053,.728,.045,.009,-.1)
  box(enamel,0,2.746,-1.159,2.48,.168,2.21,.059)
  box(iron,0,2.851,-1.163,1.26,.075,1.06,.035)
  box(gray,0,2.889,-1.16,1.21,.047,1.04,.018)
  for(const s of [-1,1]){
    for(const z of [-1.68,-.78])box(glass,1.166*s,2.334,z,.045,.632,.801,.019)
    for(const z of [-2.088,-1.24,-.35])box(gray,1.198*s,2.325,z,.039,.688,.045,.011)
    box(metal,s*1.192,1.963,-1.22,.042,.041,1.77)
    box(iron,s*1.171,1.812,-1.21,.045,.26,1.73,.017)
    box(yellow,s*1.199,1.596,-1.18,.066,.131,1.947,.012)
    piece(new T.PlaneGeometry(.508,.198),label,s*1.198,1.81,-1.676,0,s*PI/2,0)
    box(metal,s*1.206,1.802,-.79,.062,.046,.283,.009)
    box(black,s*1.222,2.3,-2.031,.14,.259,.151,.035)
    wire(black,.027,[s*.86,2.024,-2.25],[s*.58,2.237,-2.235],[s*.25,2.39,-2.222])
    wire(iron,.029,[s*.88,2.813,-1.845],[s*.88,2.939,-1.764],[s*.88,2.94,-.66],[s*.88,2.789,-.571])
    box(iron,s*.85,1.71,-2.196,.576,.315,.132,.036)
    for(let i=-1;i<=1;i++)cyl(led,s*.85+i*.14,1.727,-2.275,.066,.059,'z')
    box(signal,s*1.166,1.665,-2.167,.074,.11,.069,.018)
  }
  box(iron,0,1.701,-2.19,1.058,.368,.163,.042)
  for(let i=0;i<5;i++)box(gray,0,1.575+i*.062,-2.275,.946,.021,.025)
  for(let s of [-1,1]){
    for(let i=0;i<4;i++){
      const z=.49+i*.427
      cyl(metal,1.27*s,2.033,z,.022,.058,'x',7)
      cyl(metal,1.27*s,1.658,z,.022,.058,'x',7)
    }
    for(const z of [-1.852,-.564])cyl(iron,1.209*s,1.614,z,.023,.065,'x',7)
    wire(metal,.014,[1.224*s,2.29,-2.038],[1.308*s,2.26,-2.017],[1.336*s,1.96,-1.975],[1.186*s,1.92,-1.918])
    box(iron,s*1.269,1.487,-1.916,.244,.044,.303,.012)
  }
  box(metal,0,1.18,-2.25,2.301,.147,.225,.04)
  // Rear instrument rack and loading bays.
  box(iron,0,1.742,1.096,2.3,.613,2.04,.078)
  box(enamel,0,1.79,1.186,2.219,.515,2.014,.055)
  box(black,0,2.091,1.107,2.219,.16,2.004,.033)
  box(iron,0,2.176,1.116,2.406,.103,2.091,.021)
  for(const s of [-1,1]){
    box(gray,s*1.152,1.835,1.14,.144,.533,1.684,.033)
    box(iron,s*1.23,1.851,1.14,.03,.282,1.378,.01)
    for(let i=0;i<12;i++)box(black,s*1.248,1.86,.55+.108*i,.039,.199,.051,.008)
    for(const z of [.32,1.887]){
      box(black,s*1.204,1.889,z,.195,.656,.171,.033)
      box(gray,s*1.266,1.925,z,.088,.127,.106,.021)
    }
    box(yellow,s*1.19,1.589,1.17,.119,.046,1.28)
    box(iron,s*.537,2.386,1.413,.883,.412,1.091,.06)
    for(let i=0;i<5;i++)box(gray,s*.537,2.26+i*.063,1.968,.463,.026,.047)
    box(metal,s*.537,2.597,1.418,.866,.035,1.05,.014)
    for(let k of [-1,1]){
      box(black,s*.537+k*.298,2.433,1.413,.115,.423,1.123,.019)
      box(metal,s*.537+k*.298,2.492,1.98,.109,.119,.028,.007)
      box(iron,s*.537+k*.298,2.492,1.999,.057,.066,.015)
    }
    box(black,s*.892,1.926,2.211,.341,.336,.125,.045)
    box(signal,s*.892,1.986,2.28,.141,.031,.015)
    box(iron,s*.854,1.518,2.202,.521,.244,.19,.027)
    for(let i=0;i<3;i++)box(rear,s*.847,1.44+i*.074,2.316,.371,.043,.032,.01)
    box(yellow,s*.642,1.297,2.334,.126,.113,.104,.011)
  }
  box(gray,0,1.683,2.209,1.371,.807,.19,.036)
  box(black,0,1.681,2.315,1.146,.632,.06,.013)
  piece(new T.PlaneGeometry(1.086,.447),label,0,1.733,2.349)
  for(let s of [-1,1]){
    box(metal,s*.611,1.666,2.333,.078,.7,.04,.009)
    for(let i=0;i<4;i++)cyl(iron,s*.611,1.412+i*.165,2.36,.021,.022,'z',8)
  }
  box(iron,0,.946,2.207,2.143,.389,.329,.064)
  box(gray,0,1.129,2.273,2.227,.081,.251,.022)
  for(let s of [-1,1]){
    ring(yellow,s*.596,.932,2.418,.092,.023,'z')
    for(let i=0;i<3;i++)box(metal,.903*s,.821+.091*i,2.372,.299,.035,.044,0,0,0,.32*s)
  }
  for(let i=0;i<9;i++)box(i%2?rear:black,(i-4)*.076,1.018,2.384,.045,.075,.024,0,0,0,-.36)
  // Camera head, power cabling, high-gain dish and telemetry whip.
  box(black,0,2.683,.444,2.02,.075,.837,.019)
  for(const x of [-.804,.707]){
    cyl(gray,x,2.493,.318,.077,.431)
    cyl(black,x,2.707,.45,.118,.125)
  }
  cyl(iron,-.743,3.158,.523,.067,1.09)
  for(const y of [2.818,3.383,3.636])cyl(metal,-.743,y,.523,.081,.053)
  wire(black,.016,[-.72,3.589,.56],[-.893,3.48,.57],[-.809,3.31,.609],[-.838,2.789,.67],[-.669,2.585,1.09])
  box(gray,-.743,3.815,.523,.531,.239,.293,.028)
  box(black,-.743,3.815,.682,.479,.188,.041,.015)
  for(let s of [-1,1]){
    cyl(lens,-.743+s*.129,3.817,.718,.054,.041,'z')
    cyl(ledTeal,-.743+s*.129,3.823,.744,.017,.018,'z')
  }
  cyl(iron,.898,3.31,1.727,.021,2.112);cyl(black,.898,2.655,1.727,.047,.45)
  cyl(signal,.898,4.391,1.727,.045,.11);cyl(gold,.898,4.326,1.727,.056,.039)
  wire(black,.017,[.898,2.68,1.727],[.819,2.933,1.59],[.57,2.725,.67],[.28,2.718,.523])
  cyl(gray,.327,2.874,.52,.064,.412)
  const dish=new T.Group();dish.position.set(.327,3.166,.524);dish.rotation.set(.73,.38,0)
  body.add(dish)
  const db=batchParts(),curve=[]
  for(let i=0;i<=12;i++)curve.push(new T.Vector2(.41*i/12,.108*(i/12)**2))
  const dishMat=paint(0xced9d3,.38,.39);dishMat.side=T.DoubleSide
  db.piece(new T.LatheGeometry(curve,48),dishMat,0,0,0)
  db.ring(iron,0,.108,0,.405,.014,'y')
  db.cylinder(black,0,.234,0,.041,.108)
  for(let i=0;i<3;i++)db.wire(gray,.006,[sin(i*TAU/3)*.39,.105,cos(i*TAU/3)*.39],[0,.241,0])
  db.finish(dish)
  finish(body)
  const lights=[]
  for(const s of [-1,1]){
    lights.push(glow(body,[s*1.087,1.705,-2.46],0xffedc7,3.32,2.1,'front'))
    lights.push(glow(body,[s*1.16,1.591,-2.93],0xfff8dc,1.4,1.48,'front'))
    const beam=new T.Mesh(new T.PlaneGeometry(1,1,1,1),beamShader())
    beam.position.set(s*.92,1.72,-2.30)
    beam.frustumCulled=false;body.add(beam)
    lights.push(glow(body,[s*.85,1.739,-2.38],0xfff9e4,3.11,.24,'front'))
    lights.push(glow(body,[s*.848,1.537,2.405],0xff4114,1.99,1.32,'tail'))
    lights.push(glow(body,[s*.848,1.537,2.41],0xff8b3d,1.95,.32,'tail'))
  }
  lights.push(glow(body,[.898,4.4,1.727],0xffb24d,.74,.74,'blink'))
  return {rover,body,wheels,lights,dish}
}

// A soft, forward-directed volume around each lamp. Widen each section in
// screen-facing space so it has a continuous profile while orbiting the rover.
function beamShader(){
 return new T.ShaderMaterial({
  transparent:true,depthWrite:false,blending:T.AdditiveBlending,side:T.DoubleSide,
  vertexShader:`
   varying vec2 slice;
   void main(){
     vec3 start=(modelViewMatrix*vec4(0.,0.,0.,1.)).xyz;
     vec3 along=normalize(mat3(modelViewMatrix)*vec3(0.,-.195,-1.));
     vec3 across=normalize(cross(start,along));
     float span=uv.x*8.6;
     float width=.48+span*.24;
     vec3 point=start+along*span+across*width*(uv.y*2.-1.);
     slice=vec2(span,(uv.y*2.-1.)*width);
     gl_Position=projectionMatrix*vec4(point,1.);
   }`,
  fragmentShader:`
   varying vec2 slice;
   void main(){
      float side=abs(slice.y)/(.48+slice.x*.24);
      float alpha=(1.-smoothstep(0.,1.,side))*(1.-smoothstep(.1,8.6,slice.x));
      alpha*=.45/(1.+slice.x*.82);
      gl_FragColor=vec4(1.,.926,.78,alpha);
   }`
 })
}
