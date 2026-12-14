const {chromium}=require(process.env.PLAYWRIGHT_PATH||'playwright')
const {pathToFileURL}=require('url'),{resolve}=require('path'),check=require('assert').strict
const path=process.env.SHOTS||require('node:fs').mkdtempSync(require('node:path').join(require('node:os').tmpdir(),'nivalis-weather-'))
const mobile=process.argv.includes('mobile')
;(async()=>{
 const browser=await chromium.launch({channel:'chrome',headless:true,args:['--enable-unsafe-swiftshader','--ignore-gpu-blocklist']})
 try{
 const p=await browser.newPage({viewport:mobile?{width:390,height:844}:{width:1440,height:810},isMobile:mobile,hasTouch:mobile,deviceScaleFactor:mobile?2:1,offline:true,acceptDownloads:true})
 const errors=[]
 p.on('pageerror',e=>{errors.push(e.stack);console.log(e.stack)})
 p.on('console',m=>{if(m.type()==='error'){errors.push(m.text());console.log(m.text().slice(0,1600))}})
 await p.goto(pathToFileURL(resolve('index.html')).href+'?qa')
 const wait=ms=>p.waitForTimeout(ms)
 const until=f=>p.waitForFunction(f,null,{timeout:11000})
 await until(()=>window.ice&&ice.stats().frames>20)
 await wait(520)
 const click=selector=>p[mobile?'tap':'click'](selector,{timeout:3300})
 const label=['不下雪','小雪','中雪','暴雪']
 const level=async n=>{
   const res=await p.evaluate(()=>[ice.ctrl.snowLevel,document.querySelector('#snowBtn span').textContent,
     document.querySelector('#snowMenu [aria-checked=true]').textContent.trim(),document.getElementById('snowMenu').hidden])
   check.deepEqual(res,[n,label[n],label[n],true])
 }
 const choose=async n=>{
   await click('#snowBtn')
   await click('#snowMenu button:nth-of-type('+(n+1)+')')
   await level(n)
 }
 const shot=async name=>{
   console.log(name,await p.evaluate(()=>[ice.ctrl.mode,ice.ctrl.snowLevel,ice.ctx.uniforms.storm.value.toFixed(2),ice.ctx.uniforms.gust.value.toFixed(2),ice.stats().frames,ice.stats().quality]))
   await p.screenshot({path:path+'/weather-'+(mobile?'phone-':'')+name+'.png',timeout:20000})
 }
 await level(1)
 await shot('light')
 await click('#snowBtn')
 check.deepEqual(await p.locator('#snowMenu button').allTextContents(),label)
 await shot('menu')
 await click('#snowBtn')
 await level(1)
 if(mobile){
   await choose(3);await wait(2450);await shot('storm')
   await p.setViewportSize({width:844,height:390})
   await click('#snowBtn');await wait(200);await shot('wide')
   await click('#snowMenu button:nth-of-type(3)');await wait(2000);await level(2)
   await choose(0);await wait(1700);await shot('none')
 }else{
   await choose(2);await wait(1740);await shot('medium')
   await click('#audioBtn');await choose(3)
   await wait(2210);await shot('blizzard')
   await until(()=>ice.ctx.uniforms.gust.value>.85);await shot('wind')
   await click('#driveBtn');await wait(2550);await shot('drive')
   await p.keyboard.down('w');await wait(2540);await p.keyboard.up('w')
   check.ok(await p.evaluate(()=>ice.ctrl.car.z<-5))
   await p.keyboard.press('l');await wait(1780);await shot('night')
   await p.keyboard.press('e');await wait(1340);await shot('scan')
   await p.keyboard.press('Escape');await p.keyboard.press('r');await level(3)
   await p.keyboard.press('l');await p.keyboard.press('n');await level(0)
   await wait(2300);await shot('none')
   check.ok(await p.evaluate(()=>!ice.ctx.scene.getObjectByName('Windborne snow').visible&&ice.ctx.uniforms.storm.value===0))
   for(const n of [1,2,3,0,1]){await p.keyboard.press('n');await level(n)}
   await click('#snowBtn');await p.keyboard.press('ArrowDown');await p.keyboard.press('Enter');await level(2)
   await click('#snowBtn');await p.keyboard.press('Escape');await level(2)
   await click('#snowBtn');await p.mouse.click(21,260);await level(2)
   await choose(3);await wait(2130)
   const [download]=await Promise.all([p.waitForEvent('download',{timeout:9000}),p.keyboard.press('p')])
   await download.saveAs(path+'/weather-photo.png')
 }
 check.deepEqual(errors,[]);console.log('PASS',path)
 }finally{await browser.close()}
})().catch(e=>{console.error(e);process.exitCode=1})
