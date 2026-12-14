// Capture only the local WebGL canvas and its generated sound, without HTML controls.
const {chromium}=require(process.env.PLAYWRIGHT_PATH||'playwright')
const {pathToFileURL}=require('url'),{resolve}=require('path')
;(async()=>{
 const browser=await chromium.launch({channel:'chrome',headless:true,args:['--enable-unsafe-swiftshader','--ignore-gpu-blocklist']})
 try {
 const p=await browser.newPage({viewport:{width:1920,height:1080},acceptDownloads:true})
 p.on('pageerror',e=>console.log('ERROR',e.message))
 p.on('console',m=>console.log(m.type(),m.text().slice(0,350)))
 await p.goto(pathToFileURL(resolve('index.html')).href+'?qa')
 await p.waitForFunction(()=>window.ice&&ice.stats().frames>50)
 await p.click('#audioBtn')
 await p.waitForTimeout(400)
 const meteors=process.argv.includes('--meteors')
 const weather=meteors||process.argv.includes('--weather')
 if(weather&&!meteors){
   await p.click('#snowBtn');await p.click('#snowMenu button:first-of-type')
   await p.waitForTimeout(1600)
 }
 const dl=p.waitForEvent('download',{timeout:75000})
 const info=await p.evaluate(async ({weather,meteors})=>{
   const base=ice.ctx.canvas
   const src=weather?document.createElement('canvas'):base
   if(weather){src.width=1920;src.height=1080}
   const stream=src.captureStream(30)
   stream.addTrack(ice.audio.getAudioTracks()[0])
   const mimeType='video/mp4;codecs="avc1.640028,mp4a.40.2"'
   const recorder=new MediaRecorder(stream,{mimeType,videoBitsPerSecond:13500000,audioBitsPerSecond:160000})
   const chunks=[]
   let frames=ice.stats().frames
   recorder.ondataavailable=e=>{if(e.data.size>0)chunks.push(e.data)}
   const stop=new Promise((res,rej)=>{recorder.onstop=res;recorder.onerror=rej})
   recorder.start(2000)
   if(weather){
      const g=src.getContext('2d',{alpha:false}),started=performance.now()
      let driving=false,moving=false,brake=false,night=false
      const key=(code,down)=>dispatchEvent(new KeyboardEvent(down?'keydown':'keyup',{code}))
      await new Promise(done=>{
        const loop=now=>{
          const sec=(now-started)/1000
          let selected,levels
          if(meteors){
            selected=sec<1.78||sec>21.38?0:sec<9.53?1:2
            if(ice.ctrl.meteorLevel!==selected)document.querySelectorAll('#meteorMenu button')[selected].click()
            const arc=Math.max(0,Math.min(1,(sec-8.08)/8.3))
            const s=arc*arc*(3-2*arc)
            ice.ctrl.view.pitch=.055+.433*s
            ice.ctrl.view.yaw=.041+.113*s
            if(sec>15.35&&!night){
              document.getElementById('nightBtn').click()
              document.querySelector('#snowMenu button').click()
              night=true
            }
            levels=['流星雨关闭','小流星雨','超级流星雨爆发']
          }else{
            selected=sec<2.4?0:sec<6.6?1:sec<11.1?2:sec<19.1?3:1
            if(ice.ctrl.snowLevel!==selected)document.querySelectorAll('#snowMenu button')[selected].click()
            if(sec>14.7&&!driving){driving=true;ice.ctrl.change('drive')}
            if(sec>16.15&&!moving){moving=true;key('KeyW',true)}
            if(sec>21&&!brake){brake=true;key('KeyW',false)}
            levels=['不下雪','小雪','中雪','暴雪']
          }
          g.drawImage(base,0,0,1920,1080)
          g.fillStyle='rgba(2,18,32,.76)'
          g.beginPath();g.roundRect(67,61,meteors?305:217,65,33);g.fill()
          g.fillStyle='#eefcff';g.font='500 26px "PingFang SC",sans-serif';g.textBaseline='middle'
          g.fillText(levels[selected],94,94)
          for(let j=0;j<levels.length;j++){
            g.fillStyle=j===selected?'#a9fff8':'#adc9d260'
            g.beginPath();g.roundRect((meteors?293:193)+16*j,98-j*4,9,9+j*4,4);g.fill()
          }
          if(sec<22.5)requestAnimationFrame(loop);else done()
        }
        requestAnimationFrame(loop)
      })
   }else{
     ice.ctrl.change('tour')
     await new Promise(r=>{
        const loop=()=>{if(ice.ctrl.mode!=='tour')r();else requestAnimationFrame(loop)}
        loop()
     })
   }
   document.getElementById('audioBtn').click()
   await new Promise(r=>setTimeout(r,620))
   recorder.stop();await stop
   const data=new Blob(chunks,{type:'video/mp4'})
   const link=document.createElement('a');link.download='Nivalis.mp4'
   link.href=URL.createObjectURL(data)
   link.click()
   return {bytes:data.size,frames:ice.stats().frames-frames,quality:ice.stats().quality}
 },{weather,meteors})
 console.log(info)
 await (await dl).saveAs(resolve(process.argv[2]||'preview/flight.mp4'))
 }finally{await browser.close()}
})().catch(e=>{console.error(e);process.exitCode=1})
