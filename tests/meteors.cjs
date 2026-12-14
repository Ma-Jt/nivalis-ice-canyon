const {chromium}=require(process.env.PLAYWRIGHT_PATH||'playwright')
const {pathToFileURL}=require('url'),{resolve}=require('path'),check=require('assert').strict
const path=process.env.SHOTS||require('node:fs').mkdtempSync(require('node:path').join(require('node:os').tmpdir(),'nivalis-stars-'))
const mobile=process.argv.includes('mobile')
;(async()=>{
 const browser=await chromium.launch({channel:'chrome',headless:true,args:['--enable-unsafe-swiftshader','--ignore-gpu-blocklist']})
 try {
 const p=await browser.newPage({viewport:mobile?{width:390,height:844}:{width:1440,height:810},isMobile:mobile,hasTouch:mobile,deviceScaleFactor:mobile?2:1,offline:true,acceptDownloads:true})
 const errors=[]
 p.on('pageerror',e=>{errors.push(e.stack);console.error(e.stack)})
 p.on('console',e=>{if(e.type()==='error'){errors.push(e.text());console.error(e.text().slice(0,1500))}})
 await p.goto(pathToFileURL(resolve('index.html')).href+'?qa')
 const wait=n=>p.waitForTimeout(n)
 const until=cond=>p.waitForFunction(cond,null,{timeout:11000})
 const click=sel=>p[mobile?'tap':'click'](sel,{timeout:3800})
 const key=k=>p.keyboard.press(k)
 const suffix=mobile?'phone-':''
 await until(()=>window.ice&&ice.stats().frames>20)
 await p.evaluate(()=>{window.field=ice.ctx.scene.getObjectByName('Meteor shower')})
 await wait(470)
 const shot=async name=>{
   console.log(name,await p.evaluate(()=>[ice.ctrl.meteorLevel,field.visible,field.geometry.instanceCount,ice.ctrl.snowLevel,ice.stats().frames,ice.stats().quality]))
   await p.screenshot({path:path+'/meteor-'+suffix+name+'.png',timeout:24000})
 }
 const menu=async level=>{
   await click('#meteorBtn')
   await click('#meteorMenu button:nth-of-type('+(level+1)+')')
   await verify(level)
 }
 const verify=async n=>{
   check.deepEqual(await p.evaluate(()=>[ice.ctrl.meteorLevel,document.querySelector('#meteorMenu [aria-checked=true]').textContent,document.querySelector('#meteorMenu').hidden,document.querySelector('#meteorBtn').dataset.level]),[n,['关闭','小流星雨','超级流星雨爆发'][n],true,String(n)])
 }
 await verify(0)
 check.equal(await p.evaluate(()=>field.visible),false)
 await click('#snowBtn');await click('#meteorBtn')
 check.equal(await p.locator('#snowMenu').isVisible(),false)
 check.deepEqual(await p.locator('#meteorMenu button').allTextContents(),['关闭','小流星雨','超级流星雨爆发'])
 await shot('menu')
 await click('#meteorMenu button:nth-of-type(2)')
 await verify(1)
 await until(()=>field.visible&&field.geometry.attributes.motion.getY(0)>.84)
 await shot('single')
 check.equal(await p.evaluate(()=>field.geometry.instanceCount),1)
 await until(()=>field.geometry.attributes.motion.getY(0)>field.geometry.attributes.motion.getZ(0)+.14)
 await shot('fading')
 await until(()=>!field.visible)
 await until(()=>field.visible)
 check.equal(await p.evaluate(()=>field.geometry.instanceCount),1)
 await menu(2);await wait(2470)
 await shot('burst')
 check.ok(await p.evaluate(()=>field.visible&&field.geometry.instanceCount>20))
 if(mobile){
   await p.setViewportSize({width:844,height:390});await wait(980)
   await click('#meteorBtn');await shot('wide')
   await click('#meteorMenu button:first-of-type');await verify(0)
   await wait(810)
   await p.setViewportSize({width:320,height:568})
   await click('#meteorBtn');await shot('narrow')
   await click('#meteorMenu button:nth-of-type(3)');await verify(2)
   await menu(0)
 }else{
   await p.mouse.move(722,520);await p.mouse.down();await p.mouse.move(786,357,{steps:10});await p.mouse.up()
   await wait(2130);await shot('sky')
   await key('l');await key('n');await wait(2020);await shot('night')
   await verify(2)
   await key('n');await wait(2650)
   await shot('storm')
   check.equal(await p.evaluate(()=>field.visible),false)
   await key('n');await wait(2150)
   check.ok(await p.evaluate(()=>field.visible&&ice.ctrl.snowLevel===0))
   await shot('clear')
   const [download]=await Promise.all([p.waitForEvent('download',{timeout:9000}),key('p')])
   await download.saveAs(path+'/meteor-photo.png')
   await key('2');await wait(1740);await verify(2);await shot('drive')
   await key('r');await verify(2);await key('y');await verify(0)
   await wait(795)
   check.equal(await p.evaluate(()=>field.visible||field.geometry.instanceCount!==0),false)
   await p.mouse.click(689,89);await wait(190)
   check.ok(await p.evaluate(()=>ice.ctx.uniforms.meteor.value<1&&!field.visible))
   await key('y');await verify(1)
   await click('#meteorBtn');await key('ArrowDown');await key('Enter');await verify(2)
   await click('#meteorBtn');await key('Escape');await verify(2)
   await click('#meteorBtn');await key('ArrowDown');await key('Enter');await verify(0)
   await menu(2);await key('t');await wait(550);await verify(2)
   await key('Escape');await verify(2)
   await menu(0)
 }
 // Leave room for the longest selection, including when the drive tips are showing.
 await p.evaluate(()=>{
   document.getElementById('driveBtn').click()
   document.querySelector('#meteorMenu button:last-child').click()
   document.querySelector('#snowMenu button').click()
   document.getElementById('meteorBtn').click()
 })
 for(const width of (mobile?[320,360,375,418,419,430,535,610,621,768,844]:[621,900,951,1024,1100,1101,1140,1220,1221,1280,1440])){
    await p.setViewportSize({width,height:mobile&&width>620?375:810})
    const clipped=await p.evaluate(()=>{
      const list=['#tips','#deck','#meteorMenu','#photoBtn']
      return list.filter(id=>{
        const rect=document.querySelector(id).getBoundingClientRect()
        return rect.left<-.3||rect.right>innerWidth+.3||rect.top<0||rect.bottom>innerHeight
      })
    })
    if(clipped.length)throw Error('Clipped at '+width+' px: '+clipped)
 }
 await click('#meteorMenu button:first-of-type')
 await wait(750)
 check.equal(await p.evaluate(()=>field.visible),false)
 check.deepEqual(errors,[])
 console.log('PASS',path)
 }finally{await browser.close()}
})().catch(e=>{console.error(e);process.exitCode=1})

