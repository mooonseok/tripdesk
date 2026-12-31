// Build a portable, self-contained page from the public example modules.
import {readFileSync,writeFileSync} from 'node:fs'
import {buildSample} from './sample.mjs'

const read=name=>readFileSync(new URL(name,import.meta.url),'utf8')
const data=(text,type)=>'data:'+type+';base64,'+Buffer.from(text).toString('base64')
const svg=file=>data(read(file),'image/svg+xml')
const images=Object.fromEntries(buildSample().trips.map(t=>[t.src,svg(t.src)]))
function inline(file){
 const source=read(file).replace(/from '(\.\/[\w-]+\.mjs)'/g,
  (_,path)=>"from '"+data(inline(path),'text/javascript')+"'")
 return file==='app.mjs'
  ? 'const imageMap='+JSON.stringify(images)+'\n'+source.replace('+city.src+', '+imageMap[city.src]+')
  : source
}
const html=read('index.html')
 .replace('<link rel="stylesheet" href="./style.css">',()=>'<style>'+read('style.css')+'</style>')
 .replaceAll('./mark.svg',svg('mark.svg'))
 .replace('<script type="module" src="./app.mjs"></script>',()=>'<script type="module">'+inline('app.mjs')+'</script>')
writeFileSync('Tripdesk.html',html)
