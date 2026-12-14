// Builds a file:// compatible page using only Node's standard library.
import { readFileSync, writeFileSync } from 'node:fs'
import { fileURLToPath } from 'node:url'
process.chdir(fileURLToPath(new URL('.',import.meta.url)))
const read=n=>readFileSync(n,'utf8')
const images=Object.fromEntries(['horizon','glacier','lake'].map(key=>[
  key,'data:image/webp;base64,'+readFileSync('assets/'+key+'.webp').toString('base64')]))
const scripts=['world','materials','rover','effects','weather','meteors','simulation','app'].map(k=>read('src/'+k+'.js')).join('\n')
const engine=read('vendor/three.module.min.js').replace(/export\s*\{([^}]+)\};?\s*$/,(s,names)=>
  'return {'+names.split(',').map(alias=>alias.trim().split(/\s+as\s+/).reverse().join(':')).join(',')+'};')
const source='/*! '+read('vendor/THREE-LICENSE.txt')+' */\nconst THREE=(()=>{'+engine+'})();\nconst assets='+JSON.stringify(images)+';\n'+scripts
const html=read('src/page.html').replace('/*CSS*/',()=>read('src/style.css')).replace('/*JS*/',()=>source.replace(/<\/script/gi,'<\\/script'))
writeFileSync('index.html',html)
console.log('Nivalis  •  '+(Buffer.byteLength(html)/1048576).toFixed(2)+' MiB')
