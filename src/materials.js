// Layered surface shaders. Artwork is sampled in display space, then decoded
// for Three's linear reflection buffer, PBR lighting and output conversion.
const U=value=>({value})
function noiseMap(){
  const bytes=new Uint8Array(256*256*4)
  for(let i=0;i<bytes.length;i++)bytes[i]=floor(rand()*255)
  const t=new T.DataTexture(bytes,256,256)
  t.wrapS=t.wrapT=T.RepeatWrapping;t.magFilter=T.LinearFilter
  t.generateMipmaps=true;t.minFilter=T.LinearMipMapLinearFilter;t.needsUpdate=true
  return t
}
const common=`
uniform sampler2D grain;
uniform float clockTime,night,scanTime,echoTime,storm,gust;
uniform vec2 drift;
uniform vec2 car,forwardDir,origin,sensor;
uniform vec3 echo;
const vec3 sun=vec3(.60,.185,-.778);
float sat(float x){return clamp(x,0.,1.);}
float sq(float a){return a*a;}
float wave(float x){return 1./(1.+sq(x));}
float n(vec2 p){return texture2D(grain,p/256.).r;}
float fb(vec2 uv){
  return n(uv)*.5+n(uv*2.08)*.28+n(uv*4.4)*.14+n(uv*8.6)*.08;
}
// Moving sheets of suspended powder at different distances. Sample them in
// world space, so their parallax, heading and speed agree with the ice surface.
float snowSheet(vec3 p,vec2 scale,float speed){
  vec2 xz=p.xz-drift*speed;
  vec2 q=vec2(xz.x+.37*xz.y,p.y-.135*xz.y+.062*xz.x)*scale;
  return fb(q+vec2(.38,.79)*n(q*.57));
}
vec3 snowVeil(vec3 c,vec3 ray,float dist){
  if(storm<.001)return c;
  vec3 nearP=cameraPosition+ray*min(6.5,dist*.72);
  vec3 farP=cameraPosition+ray*min(19.,dist*.93);
  float f=snowSheet(nearP,vec2(.21,1.21),.69);
  float h=snowSheet(farP,vec2(.163,.64),.83);
  float plume=smoothstep(.36,.74,.52*f+.48*h);
  float opticalDepth=pow(max(dist-2.,.0),1.19)*(.020+.016*gust)*(.66+.98*plume);
  float obscured=(1.-exp(-opticalDepth))*storm;
  float sunSide=pow(sat(dot(ray,sun)),6.);
  vec3 iceMist=mix(vec3(.50,.64,.745),vec3(.828,.898,.935),.29+.34*plume+.21*gust);
  iceMist+=.12*sunSide+.10*(f-.5)+.052*ray.y;
  iceMist=mix(iceMist,iceMist*vec3(.332,.413,.523),night);
  return mix(c,iceMist,obscured);
}
float gridLine(vec2 v){
  vec2 w=max(fwidth(v),vec2(.0001));
  vec2 g=abs(fract(v-.5)-.5)/w;
  return max(0.,1.-.8*min(g.x,g.y))*(1.-smoothstep(.1,.9,max(w.x,w.y)));
}
vec3 echoLight(vec3 p){
  float r=distance(p,echo);
  return vec3(.12,.61,.78)*wave((r-echoTime*11.)*6.)*max(0.,1.-echoTime*.57);
}
vec3 lamps(vec2 p, float height){
  vec2 delta=p-car;
  float across=abs(dot(delta,vec2(-forwardDir.y,forwardDir.x)));
  float along=dot(delta,forwardDir);
  float front=max(0.,along-2.15);
  float gl=exp(-sq((across-.84)/(.45+.195*front))*.84);
  gl+=.6*exp(-sq((across+.84)/(.45+.195*front)));
  gl*=smoothstep(1.85,3.55,along)*(1.-smoothstep(4.,26.,along))/(.72+.012*front*front);
  float back=smoothstep(1.98,2.68,-along);
  float red=wave((across-.9)*4.)*exp(min(along+2.25,0.)*.74)*back;
  return vec3(1.,.89,.62)*gl*.69*wave(height*.68)+vec3(.86,.084,.022)*red*.6*wave(height*1.6);
}
vec3 haze(vec3 c,vec3 p,vec3 rd){
  float dist=distance(cameraPosition,p);
  float fog=1.-exp(-dist*(.0029+.0041*exp(-max(p.y,0.)*.43)));
  float b=pow(max(0.,dot(rd,sun)),18.);
  vec3 h=mix(vec3(.21,.34,.45),vec3(.70,.82,.84),b*.9)*(1.-.6*night);
  return mix(c,h,sat(fog+smoothstep(120.,340.,dist)*.53));
}
`
const endColor=`
  gl_FragColor=vec4(pow(clamp(col,0.,1.),vec3(2.2)),1.);
  #include <colorspace_fragment>
}`
function skyMaterial(uniforms){
 return new T.ShaderMaterial({uniforms,side:T.BackSide,depthWrite:false,
 vertexShader:`varying vec3 vRay;
 void main(){vRay=position;vec4 clip=projectionMatrix*vec4(mat3(viewMatrix)*position,1.);gl_Position=clip.xyww;}`,
 fragmentShader:common+`
 varying vec3 vRay;
 uniform sampler2D horizon;
 uniform float meteor;
 float star(vec2 v,float freq){
   vec2 p=v*freq; vec4 s=texture2D(grain,(floor(p)+.5)/256.);
   return smoothstep(.952,1.,s.x)*exp(-dot(fract(p)-s.yz,fract(p)-s.yz)*390.)*(.42+.28*sin(clockTime*.91+s.x*1000.));
 }
 void main(){
   vec3 dir=normalize(vRay);
   float a=atan(dir.x,-dir.z),e=asin(clamp(dir.y,-1.,1.));
   float u=.356+a/2.16;
   float t=mod(u,6.2831853/2.16);
   float around=smoothstep(.985,1.028,t)*(1.-smoothstep(2.85,2.91,t));
   float other=.03+.374*(.5+.5*sin(t*6.45+sin(t*3.4)));
   float v=.079+e*1.18;
   vec3 photo=texture2D(horizon,vec2(clamp(t,.003,.999),clamp(v,.005,.997))).rgb;
   vec3 back=texture2D(horizon,vec2(other,clamp(v*(1.18+.18*cos(t*4.2)),.004,.995))).rgb;
   vec3 col=mix(photo,back,around);
   if(t>2.85)col=mix(back,texture2D(horizon,vec2(.002,clamp(v,.001,.999))).rgb,smoothstep(2.85,2.90888,t));
   col=mix(col,vec3(.009,.025,.061),smoothstep(.77,1.13,v));
   float ar=sat((col.g-col.r)*3.)*sat(1.-abs(col.b-col.g)*4.);
   col*=vec3(.88,1.,1.01);
   col*=1.+ar*(.07*cos(a*8.+clockTime*.47)+.06*sin(a*17.+e*5.-clockTime*.63));
   col=mix(col,col*vec3(.31,.49,.67)+ar*vec3(.015,.24,.19),night);
   // A second, animated auroral curtain runs behind and above the camera.
   vec2 polar=dir.xz/max(.16,dir.y+.28);
   float d=e-.345-.069*sin(4.*a+clockTime*.09)-.048*cos(7.*a-.15*clockTime)-.035*fb(polar*9.);
   float curtain=smoothstep(-.055,.05,d)*exp(-5.*max(d,0.));
   float rays=fb(vec2(a*60.+2.*sin(a*8.+e*.57)+clockTime*1.06,e*3.));
   col+=vec3(.013,.78,.61)*curtain*pow(rays,1.6)*(.59+around*.26+night*.72)*(1.-smoothstep(.21,.53,a)*(1.-smoothstep(.9,1.3,a)));
   col+=(star(vec2(a,e),89.)+star(vec2(a,e),47.)*.74)*smoothstep(.19,.52,e)*(.49+.56*night)*(1.-sat(col.g*2.));
   float cloud=fb(vec2(a*4.3+clockTime*.004,e*49.))+fb(vec2(a*12.9-clockTime*.011,e*112.))*.35;
   float valleyMist=wave((e-.060)*19.)*smoothstep(.05,.965,cloud)*.37;
   col=mix(col,vec3(.521,.609,.674)*(1.-night*.71),valleyMist);
   float glow=pow(max(dot(sun,dir),0.),110.)*(1.-night);
   col+=vec3(.25,.19,.10)*glow;
   col=mix(col,vec3(.185,.298,.398)*(1.-.64*night),1.-smoothstep(-.045,.062,e));
   if(meteor>=0.&&meteor<3.4){
     for(int i=0;i<3;i++){
       float f=float(i),mt=meteor-f*.42;
       vec2 delta=vec2(a-origin.x,e-origin.y)-vec2(mt*.54-.46,-mt*.16+.16+f*.05);
       delta.x=atan(sin(delta.x),cos(delta.x));
       float trail=exp(min(0.,delta.x*10.))*wave((delta.y+.296*delta.x)*1200.)*step(delta.x,0.);
       col+=vec3(.62,.95,1.)*(trail+.76*wave(length(delta)*151.))*smoothstep(0.,.21,mt)*(1.-smoothstep(.92,1.83,mt));
     }
   }
   col=snowVeil(col,dir,105.);
 `+endColor})
}
function wallMaterial(uniforms){
 return new T.ShaderMaterial({uniforms,side:T.DoubleSide,
 vertexShader:`
 attribute vec3 detail;
 varying vec3 P,N,ice;
 void main(){
   P=position;N=normal;ice=detail;
   gl_Position=projectionMatrix*viewMatrix*vec4(position,1.);
 }`,
 fragmentShader:common+`
 uniform sampler2D glacier,lake;
 varying vec3 P,N,ice;
 void main(){
   vec3 p=P;
   vec3 flatN=normalize(cross(dFdx(p),dFdy(p)));
   vec3 normal=normalize(mix(flatN,normalize(N)*(gl_FrontFacing?1.:-1.),.59));
   vec3 ray=normalize(p-cameraPosition);
   if(p.y<-.006)discard;
   vec3 weight=pow(abs(normal),vec3(3.6));
   weight/=dot(weight,vec3(1.));
   vec2 plane=vec2(p.x+.72*p.z,p.y);
   vec2 warp=texture2D(grain,(plane+vec2(0.,-p.x*.3))*.0016).rg-.5;
   vec3 coords=p+vec3(warp.y,warp.x,warp.y)*.49;
   coords.y+=.062*p.x-.042*p.z;
   vec3 face=texture2D(glacier,coords.zy/vec2(10.3,13.8)).rgb*weight.x+
        texture2D(glacier,coords.xz/10.7+.23).rgb*weight.y+
        texture2D(glacier,coords.xy/vec2(12.8,14.3)+.63).rgb*weight.z;
   vec2 seams=vec2(p.x+p.z*.68,p.y+p.z*.26-p.x*.13);
   vec3 inner=texture2D(glacier,seams*.162+ray.xy*.039+warp*.14).rgb;
   vec3 fissure=texture2D(lake,seams*.139).rgb;
   float under=fb(vec2(p.x-p.z*.62,p.y*.58)*.41);
   float bright=sat((face.g-.13)*1.1+.3*inner.g);
   float rim=pow(1.-sat(dot(-ray,normal)),3.);
   float top=sat(normal.y);
   float lum=ice.x*ice.z*(.60+.31*dot(normal,vec3(-.57,.68,.39))+.12*top);
   float sunDist=dot(ray,sun);
   float through=pow(max(0.,sunDist),14.)*(1.-night*.9);
   float veins=smoothstep(.31,.75,under*.7+inner.g*.54);
   float shafts=fb(vec2((p.x-p.z*.57)*1.1,p.y*.11));
   float ss=ice.x*(.22+.74*shafts)*(.44+veins*.75+bright*.28);
   vec3 core=mix(face,face*inner*2.,.35);
   vec3 col=core*lum*(.97+through*.15);
   col+=vec3(.027,.25,.24)*ss*bright*(.58+through*.66);
   col+=vec3(.07,.108,.128)*rim+vec3(.04,.08,.11)*top+fissure*.46;
   col+=vec3(.047,.11,.126)*ss*veins;
   vec3 microN=normalize(normal+vec3(face.b-inner.b,inner.g-.4,face.g-.36)*.43);
   float refl=max(0.,dot(reflect(ray,microN),sun));
   col+=vec3(.87,.96,1.)*(.6*pow(refl,90.)+.18*pow(refl,15.))*(.6+inner.b);
   float snow=smoothstep(.61,.99,top*.73+ice.y*.5+.32*under-.29*face.g+.16*inner.b);
   vec3 snowColor=vec3(.415,.515,.636)*(.54+.5*top+.24*dot(normal,sun))*(.48+.32*ice.z+.36*face.g+.39*inner.r);
   col=mix(col,snowColor,snow*.83);
   col*=.81+.34*inner.r+.09*n(seams*29.);
   col+=vec3(.09,.11,.13)*pow(sat(inner.g+.16),4.);
   col+=fissure*.48;
   col*=.61+.39*smoothstep(-.24,1.15,p.y);
   col=col/(1.+.52*max(0.,max(max(col.r,col.g),col.b)-.71));
   col*=vec3(.93,.976,1.)*(1.-.57*night);
   col+=night*ss*bright*vec3(.0,.17,.156);
   col+=vec3(.8,1.,.87)*through*pow(sat(sunDist),46.)*(.02+.28*ss);
   col+=lamps(p.xz,p.y);
   col*=vec3(1.,1.,1.-.092*through);
   col+=vec3(.12,.13,.12)*sq(1.-top)*pow(bright,4.);
   float stratified=smoothstep(.27,.76,fb(vec2(p.x*.2+p.z*.18,p.y*3.5)+warp*1.1));
   col*=.92+.134*stratified;
   col=haze(col,p,ray);
   vec2 solar=vec2(atan(ray.x,-ray.z)-.655,ray.y-.217);
   float scatter=.31*wave(length(solar)*10.)+.68*wave(length(solar)*57.)
               +.24*wave(abs(solar.y)*730.)*wave(solar.x*5.);
   col+=vec3(1.,.897,.662)*scatter*(1.-night)*smoothstep(8.,27.,length(cameraPosition-p));
   if(scanTime>=0. && scanTime<5.){
     float diff=length(p.xz-sensor);
     float mask=smoothstep(0.,.3,scanTime)*(1.-smoothstep(3.6,4.68,scanTime));
     float phi=abs(fract((diff-scanTime*10.)/12.+.5)-.5)*12.;
     float gl=gridLine(vec2((p.x+p.z)*1.27,p.y*1.27));
     float ridge=2.+.42*sin(p.x+p.z*.71)+.39*sin(p.z*1.78)+.7*under;
     col+=vec3(.01,.78,.92)*(gl*.32+wave(phi*3.)*.79+wave((p.y-ridge)*4.)*.52)*mask*(1.-smoothstep(15.,35.,diff));
   }
   if(echoTime<2.)col+=echoLight(p);
   col=snowVeil(col,ray,length(p-cameraPosition));
 `+endColor})
}
function lakeMaterial(uniforms){
 return new T.ShaderMaterial({uniforms,
 vertexShader:`
 varying vec3 P;
 varying vec4 clip;
 void main(){
   P=(modelMatrix*vec4(position,1.)).xyz;
   clip=projectionMatrix*viewMatrix*vec4(P,1.);
   gl_Position=clip;
 }`,
 fragmentShader:common+`
 uniform sampler2D lake,mirrorMap,shore;
 varying vec3 P;
 varying vec4 clip;
 void main(){
   vec2 p=P.xz;
   vec3 view=P-cameraPosition;
   float dist=length(view);
   vec3 ray=view/dist;
   float slope=sat(-ray.y);
   mat2 r=mat2(.86,.51,-.51,.86);
   vec3 fine=texture2D(lake,p*.078).rgb;
   vec3 deep=texture2D(lake,r*(p*.039+ray.xz*.014)).rgb;
   float clouds=fb(p*.27);
   float cracks=max(0.,fine.b+deep.g*.63-.24);
   vec2 ripple=texture2D(grain,p*.013).rg*.6+texture2D(grain,p*.043).rg*.27
           +texture2D(grain,p*.13).rg*.13-.5;
   vec2 frost=texture2D(grain,p*.44).rg-.5;
   vec2 uv=vec2(clip.x,-clip.y)/clip.w*.5+.5;
   float blur=.00068+.0026*clouds+.005*cracks;
   vec2 shift=(ripple*.0027+frost*.0019)*vec2(.65,1.);
   uv+=shift*min(dist*.27,1.5);
   vec3 reflectC=texture2D(mirrorMap,uv).rgb*.5;
   reflectC+=texture2D(mirrorMap,uv+vec2(.35,.9)*blur).rgb*.25;
   reflectC+=texture2D(mirrorMap,uv-vec2(.35,.9)*blur).rgb*.25;
   reflectC=pow(max(reflectC,vec3(0.)),vec3(.4545));
   vec3 base=vec3(.009,.051,.095)+fine*vec3(.65,.86,.91)+deep*vec3(.42,.52,.67);
   base+=vec3(.043,.108,.136)*pow(clouds,2.4);
   float fresnel=.21+.525*pow(1.-slope,2.8);
   vec3 col=mix(base*(1.-.51*night),reflectC*vec3(.79,.876,.95),fresnel);
   col+=vec3(.68,.87,1.)*(cracks*1.65+max(0.,fine.g-.093)*.54)*(1.-.65*night);
   vec2 diff=p-car;
   vec2 local=vec2(dot(diff,vec2(-forwardDir.y,forwardDir.x)),dot(diff,forwardDir));
   float ao=smoothstep(.78,1.45,length(local/vec2(1.73,2.75)));
   col*=.31+.69*ao;
   vec2 ocUV=(p+vec2(128.,170.))/256.;
   float shoreMask=texture2D(shore,ocUV).r*(1.-smoothstep(.43,.5,max(abs(ocUV.x-.5),abs(ocUV.y-.5))));
   col*=1.-.43*shoreMask;
   float dust=fb(p*vec2(.84,1.43)+.42*ripple)*.6+.4*n(p*7.3);
   col+=vec3(.35,.55,.71)*smoothstep(.48,1.,dust)*(.22+.71*shoreMask)*(1.-.71*night);
   col+=max(0.,texture2D(lake,r*p*.101).g-.098)*vec3(.63,.88,.97)*(1.-.6*night);
   vec2 reflDir=normalize(view.xz);
   float glint=pow(max(0.,dot(reflDir,normalize(sun.xz))),106.);
   float grit=pow(max(.0,.68+frost.x*.71+ripple.y*.59),4.);
   col+=vec3(1.,.865,.681)*glint*(.22*grit+.026)*smoothstep(.0,6.,dist)*(1.-night);
   col+=lamps(p,0.)*(.72+.44*grit);
   vec3 mist=vec3(.20,.32,.413)*(1.-.64*night);
   col=mix(col,mist,(1.-exp(-max(dist-12.,0.)*.010))*.92);
   if(scanTime>=0. && scanTime<5.){
     diff=p-sensor;float radius=length(diff);
     float phase=abs(fract((radius-scanTime*10.)/9.7+.5)-.5)*9.7;
     float mask=smoothstep(.0,.16,scanTime)*(1.-smoothstep(3.7,4.67,scanTime));
     mask*=(1.-smoothstep(19.,36.,radius))*(1.-smoothstep(scanTime*16.,scanTime*16.+1.,radius));
     float rings=wave(phase*14.)+.24*wave(phase*3.);
     float grid=gridLine(diff*1.48)*sat(1.1-.07*radius);
     col+=vec3(.04,.81,1.)*(rings+grid*.28)*mask;
   }
   if(echoTime<2.)col+=echoLight(P);
   if(storm>.001){
     // The wind scours the lake in narrow, fast-moving ribbons.
     vec2 a=p-drift*.57;
     float grains=fb(a*vec2(.62,6.6)+vec2(0.,fb(a*.37)*1.36));
     float ribbon=fb((p-drift*.39)*vec2(.17,1.55));
     float powder=smoothstep(.435,.83,.61*ribbon+.39*grains);
     vec3 snowInk=mix(vec3(.74,.854,.91),vec3(.19,.302,.41),night);
     col=mix(col,snowInk,storm*powder*(.33+.44*gust)*(.34+.66*ao));
   }
   col=snowVeil(col,ray,dist);
 `+endColor})
}
function mirrorPass(renderer,scene,camera,mirrorCam,hidden,target){
  mirrorCam.copy(camera,false)
  mirrorCam.position.y*=-1
  const f=camera.getWorldDirection(new V());f.y*=-1
  mirrorCam.up.set(0,1,0)
  mirrorCam.lookAt(f.add(mirrorCam.position))
  hidden.visible=false
  renderer.setRenderTarget(target)
  renderer.render(scene,mirrorCam)
  renderer.setRenderTarget(null)
  hidden.visible=true
}
