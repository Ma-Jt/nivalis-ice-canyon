const T=THREE, V=T.Vector3, PI=Math.PI, TAU=PI*2
const $=id=>document.getElementById(id), clamp=(n,a,b)=>Math.max(a,Math.min(b,n))
const mix=(a,b,t)=>a+(b-a)*t, smooth=n=>(n=clamp(n,0,1),n*n*(3-2*n))
const damp=(a,b,k,dt)=>mix(a,b,1-Math.exp(-k*dt)), angle=a=>Math.atan2(Math.sin(a),Math.cos(a))
const {sin,cos,pow,abs,sqrt,hypot,floor,max,min}=Math
const rng=seed=>()=>((seed=Math.imul(1664525,seed)+1013904223|0)>>>0)/4294967296
const rand=rng(44017), range=(a,b)=>mix(a,b,rand())
const field=Float32Array.from({length:65536},()=>rand()*2-1)
function noise(x,y,z=0){
  const i=floor(x),j=floor(y),k=floor(z),h=i+157*j+7171*k
  x=smooth(x-i);y=smooth(y-j);z=smooth(z-k)
  const row=h=>mix(field[h&65535],field[(h+1)&65535],x)
  return mix(mix(row(h),row(h+157),y),mix(row(h+7171),row(h+7328),y),z)
}
function rough(x,y,z){
  return noise(x,y,z)+.51*noise(x*2.11+17,y*2.07,z*2.15)+.24*noise(x*4.47,y*4.2,z*4.17)+.14*noise(x*9.31,y*9.27,z*8.93)
}
// A metre is one world unit. Heading zero looks down -Z. All near-field geometry
// uses a continuous 3-D displacement field, including the underside of the bridges.
const coast=[], blocks=[], surfaceCells=new Map()
const newBatch=()=>({p:[],info:[],indices:[]})
function grid(key,nu,nv,vertex){
  if(!surfaceCells.has(key))surfaceCells.set(key,newBatch())
  const {p,info,indices}=surfaceCells.get(key)
  const start=p.length/3
  for(let j=0;j<=nv;j++)for(let i=0;i<=nu;i++){
    const [x,y,z,light,snow,ao]=vertex(i/nu,j/nv,i,j)
    p.push(x,y,z);info.push(light,snow,ao)
    if(i<nu&&j<nv){
      const a=start+j*(nu+1)+i,b=a+nu+1
      if((i+j)&1) indices.push(a,b,b+1,a,b+1,a+1)
      else indices.push(a,b,a+1,a+1,b,b+1)
    }
  }
}
function cellName(x,z){return floor(x/32)+'_'+floor(z/32)}
// kinds: 0 vertical serac, 1 wind-broken block, 2 snowdrift, 3 needle.
function berg(x,z,w,d,h,kind=0,light=.75,snow=.12,base=-.65){
  const key=cellName(x,z), big=max(d,w,h)
  const near=abs(x)<48&&z<35&&z>-112
  const res=near?1:.56
  const nu=clamp(Math.round((12+1.5*big)*res),8,48),nv=clamp(Math.round((3+1.5*h+w)*res),4,44)
  const face=range(.45,.96),lean=range(-.46,.46)*w,dip=range(-.32,.32)*d
  const facet=range(0,TAU), chop=range(0,24),cut=range(-.18,.18),cap=range(.61,.94)
  const mass=kind===2?.138:kind===3?.07:kind===1?.192:.146
  function vertex(u,t){
    const a=u*TAU, c=cos(a),s=sin(a)
    // Rounded angular cross section with tall fluted facets.
    let r=1/(abs(c)**(2/face)+abs(s)**(2/face))**(face/2)
    r*=1+.055*sin(a*5+facet)+.09*cos(a*3+facet)+.036*sin(a*12)
    if(kind===0)r*=(1-.19*t)*(1-pow(max(0,(t-cap)/(1-cap)),1.75))**.32
    if(kind===1)r*=pow(1-t**1.45,.86)
    if(kind===2)r*=pow(1-t**1.24,.56)
    if(kind===3)r*=pow(1-t**1.6,.52)
    const ru=r, X=x+c*w*r+lean*t,Z=z+s*d*r+dip*t
    const Y=base+t*(h-base)+t*r*h*(s*cut+.133*c+.105*sin(3*a+facet))
    const amp=mass*min(w,d,6.2),scale=2.1/max(min(w,d),.65)
    const g=rough(X*scale,Y*scale*(kind===0?.22:.71)+chop,Z*scale)
    const v=rough((X+42)*scale,Y*scale*.78,Z*scale)
    const offset=amp*(g+.55*v)+.085*min(big,1.5)*noise(X*3,Y*3,Z*3)
    const y=Y+min(.67,amp)*(.48*v+.5*g)*min(1,t*6)+.022*min(big,2)*noise(X*5,Y*5,Z*5)
    return [X+offset*c*ru,y,Z+offset*s*ru,light*(.94+.14*t+.07*g),snow,
        clamp(.55+.38*t+.1*g+.11*v+.14*smooth(y/2.2),.32,1.1)]
  }
  grid(key,nu,nv,vertex)
  if(h>.72&&base<1.2)coast.push({x,z,w:w*1.01,d:d*1.01,h})
}
function flank(x,z,w,d,h,amount,l,snow){
  berg(x,z,w,d,h,0,l,snow)
  for(let i=0;i<amount;i++){
    const a=(i/amount)*TAU+range(-.55,.55)
    const k=range(.2,.58)
    berg(x+cos(a)*w*.82,z+sin(a)*d*.82,w*k,d*k,h*range(.28,1.09),rand()<.43?1:0,l*range(.67,1.14),snow*range(.6,1.7))
  }
}
function rubble(x,z,s,brightness){
  berg(x,z,s*1.4,s,s*.42,2,.67,.78)
  for(let i=0;i<7;i++){
    const size=range(.1,.58)*s
    berg(x+range(-s,s),z+range(-s,s),size,size*range(.58,1.36),size*range(.36,1.4),1,brightness*range(.43,.86),range(.06,.65),-.14)
  }
}
function bridge(cx,cz,scale,rot){
  const tr=(x,z)=>[cx+scale*(x*cos(rot)-z*sin(rot)),cz+scale*(z*cos(rot)+x*sin(rot))]
  const key=cellName(cx,cz)
  grid(key,104,76,(u,v)=>{
    const x=(u-.5)*33,a=TAU*v
    const roof=8.9-.5*cos(x*.45)-4.9*smooth((abs(x)-5)/7)+.78*noise(x*.45,0,7)
    const ridge=17.3+1.56*sin(.63*x)+.9*sin(x*1.18)+.95*noise(x,4)
    const y=mix(roof,ridge,.5+.5*Math.sign(cos(a))*pow(abs(cos(a)),.56))
    const z=(5.3+sin(x*.48))*Math.sign(sin(a))*pow(abs(sin(a)),.69)+.57*sin(x*.38)
    let g=rough(x*.56,y*.61,z*.68),f=rough(3+x*.83,y*.16,z*.42)
    let [X,Z]=tr(x+.29*g,z+.76*f+.26*g+1.1*sin(a)*taper(x))
    function taper(x){return .64*sin(2*x)+.22*sin(.53*x)}
    return [X,(y+.68*g+.46*f)*scale,Z,.67+.1*g,.16,clamp(.78+.17*cos(a)+.15*f+.08*g,.37,1)]
  })
  for(let side of [-1,1]){
    let [x,z]=tr(side*13,0)
    flank(x,z,5*scale,6.4*scale,17*scale,5,side<0?.59:1,.14)
    for(let j=0;j<6;j++){
      let [bx,bz]=tr(side*range(10.3,13.5),range(-6.3,6.4))
      berg(bx,bz,range(1.2,2.4)*scale,range(1.4,3)*scale,range(7,19)*scale,0,side<0?.63:1,.09)
    }
    for(let i=0;i<4;i++){
      const [bx,bz]=tr(side*range(10,12),range(-8,8))
      rubble(bx,bz,range(1.1,2.5)*scale,.8)
    }
  }
  for(let j=0;j<33;j++){
    const x=range(-9,9),[X,Z]=tr(x,range(-3.3,3.3))
    const y=8.9-.5*cos(x*.45)-4.9*smooth((abs(x)-5)/7)+.78*noise(x*.45,0,7)
    const r=range(.035,.18)*scale
    grid(key,6,3,(u,t)=>[X+cos(u*TAU)*t*r,(y+1.5-(1-t)*(1.7+3*r))*scale,Z+sin(u*TAU)*t*r,1.25,.04,.8])
  }
}
function buildValley(scene,material){
  bridge(0,-49,1,0)
  // The asymmetric silhouette reserves the upper third for the aurora.
  const main=[
   [-20,-1,7,9,2.8],[-20,-14,6.3,9,5.4],[-22,-24,8,10,6.6],[-22,-34,9,8,9],
   [-21,-48,8,12,15],[-16,-63,6,9,7.9],[-24,-74,10,10,5],[-32,-85,9,10,4],
   [26,2,7,12,8],[25,-10,7,9,12],[23,-19,7.5,8,16.4],[20,-29,7.5,8.5,21.7],
   [23,-40,10,10,20],[23,-51,8.5,10,26.5],[19,-64,7,12,18.5],[27,-77,10,9,21],[37,-87,9,11,10]
  ]
  for(const [x,z,w,d,h] of main){
    const s=Math.sign(x),l=s>0?range(.94,1.32):range(.46,.68)
    flank(x,z,w,d,h,5,l,s>0?.09:.29)
    for(let i=0;i<5;i++){
      const k=range(1.1,3.2)
      berg(x-s*w*range(.76,1.04),z+range(-d,d),k,k*range(.58,1.32),range(.16,.87)*h,rand()>.48?0:1,l*range(.72,1.08),range(.04,.38))
    }
    for(let j=0;j<3;j++)rubble(x-s*w*1.1,z+range(-d,d),range(1.5,3.4),l)
  }
  berg(-12.8,-17,1.9,2.2,9.5,3,.79,.12)
  berg(-10.6,-40,2.2,3.1,16,0,.51,.13)
  berg(14.5,-19,1.65,2.5,15,0,1.42,.04)
  for(let s of [-1,1])for(let i=0;i<6;i++){
    let z=10-i*14+range(-3,3)
    berg(s*33,z,13,15,range(13,23)*(s>0?1:.69),1,s>0?.93:.58,.32)
  }
  // Islands beyond the bridge and the return channel to the west.
  bridge(-78,-10,.89,.54)
  const islands=[[-67,-85,11,12,16],[-82,-53,13,12,10],[-102,-28,12,12,14],
    [-71,32,11,9,21],[-45,45,13,10,18],[-29,29,8,11,13],[-10,54,17,13,8],
    [25,37,13,12,13],[54,9,12,15,14],[63,-41,8,14,9],[83,-79,10,12,23],
    [-88,-135,20,13,6],[-43,-132,12,7,4],[87,-158,18,14,14],[131,-66,22,18,16]]
  for(const [x,z,w,d,h] of islands){
    flank(x,z,w,d,h,6,range(.64,1.15),.24)
    for(let i=0;i<4;i++)rubble(x+cos(i*1.57)*w,z+sin(i*1.57)*d,range(2.1,6),.86)
  }
  for(let i=0;i<40;i++){
    const a=range(.68,TAU-.48),r=range(153,230)
    berg(r*sin(a),-r*cos(a),range(12,29),range(9,22),range(6,35),1,.62,.62)
  }
  // Scree at the waterline. Local fragments break up the silhouettes of
  // the larger blocks without changing the width of the usable channel.
  for(const side of [-1,1]){
    for(let i=0;i<72;i++){
      const z=range(-81,4)
      let x=50
      for(const r of coast){
        if(r.x*side<0||r.h<1.75||abs(r.z-z)>r.d)continue
        x=min(x,abs(r.x)-r.w*sqrt(1-((r.z-z)/r.d)**2))
      }
      if(x>19)continue
      const size=range(.19,.84)
      berg((x+range(-.93,.9))*side,z,size*1.1,size*1.43,size*range(.39,1.02),1,range(.48,1.0),range(.2,.74),-.14)
      if(i%4===0)berg((x+.22)*side,z,range(.78,1.6),range(1.5,4.5),range(.18,.61),2,.77,.86,-.12)
    }
  }
  for(const [x,z,h,w] of [[15,-18,18.5,2.2],[19,-27,24.4,2.9],[14.5,-38,22.5,2.8],[12.1,-40,18.5,1.85],[21.6,-14,19,2.45],[-17,-25,11,1.7]]){
    berg(x,z,w,2.65,h,0,.86,.085)
    berg(x-1.1,z+.23,w*.47,1.32,h*.91,3,1.1,.07)
  }
  let count=0
  for(const [name,{p,indices,info}] of surfaceCells){
    const g=new T.BufferGeometry()
    g.setAttribute('position',new T.Float32BufferAttribute(p,3))
    g.setAttribute('detail',new T.Float32BufferAttribute(info,3))
    g.setIndex(indices);g.computeVertexNormals();g.computeBoundingSphere();g.computeBoundingBox()
    const m=new T.Mesh(g,material)
    m.name='glacier '+name;scene.add(m);blocks.push(m)
    count+=indices.length/3
  }
  surfaceCells.clear()
  return count
}
// Rasterize a static, two-scale contact term from the same ground footprints
// used by navigation. This only needs rebuilding when the geography changes.
function coastOcclusion(){
  const s=1024,mask=new Uint8Array(s*s)
  for(const b of coast){
    if(abs(b.x)>136||abs(b.z+42)>136)continue
    const x0=(b.x+128)*4,y0=(b.z+170)*4,w=b.w*4,d=b.d*4
    const left=max(0,floor(x0-w-16)),right=min(s,x0+w+16)
    for(let j=max(0,floor(y0-d-16));j<min(s,y0+d+16);j++){
      for(let i=left;i<right;i++){
        const a=(i-x0)/w,v=(j-y0)/d
        const dist=max(0,(sqrt(a*a+v*v)-.83)*min(w,d)*.25)
        const value=(.67*Math.exp(-dist*2.4)+.33*Math.exp(-dist*.65))*min(1,b.h*.71)
        const idx=i+s*j;mask[idx]=max(mask[idx],round8(value))
      }
    }
  }
  function round8(value){return Math.floor(value*255)}
  const tex=new T.DataTexture(mask,s,s,T.RedFormat)
  tex.magFilter=tex.minFilter=T.LinearFilter;tex.needsUpdate=true
  return tex
}
