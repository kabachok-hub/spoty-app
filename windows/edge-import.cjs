const fs=require('node:fs'),path=require('node:path'),{spawn}=require('node:child_process'),{randomUUID}=require('node:crypto'),{createInterface}=require('node:readline')
let active
function stop(){
  const s=active
  if(!s)return
  active=null
  s.child.stdin.end('close'+'\n')
  for(const respond of s.queue.splice(0))respond({closed:true})
}
function ask(s,payload){
  return new Promise(resolve=>{
    const timer=setTimeout(()=>{resolve({closed:true});if(s===active)stop()},13500)
    s.queue.push(data=>{clearTimeout(timer);resolve(data)})
    s.child.stdin.write((payload.reader?Buffer.from(payload.reader).toString('base64'):(payload.action==='go'?'go '+payload.route:'read'))+'\n')
  })
}
async function collection(data,focus){
  if(data.action==='start'){
    if(active || data.route!=='/collection/tracks')throw Error('Invalid start')
    const child=spawn(path.join(process.resourcesPath,'music-view','MusicView.exe'),[],{windowsHide:false,stdio:['pipe','pipe','ignore']})
    const s=active={id:randomUUID(),child,queue:[],route:data.route,stats:{}}
    const finish=()=>{if(s===active)stop()}
    child.on('error',finish);child.on('exit',finish);child.stdin.on('error',finish)
    createInterface({input:child.stdout}).on('line',line=>{
      try{
        const result=JSON.parse(line)
        if(result.entered && !s.entered && active===s){s.entered=true;focus()}
        if(result.failed){finish();return}
        s.queue.shift()?.(result)
      }catch{finish()}
    })
    const answer=await ask(s,{reader:fs.readFileSync(path.join(__dirname,'renderer','collection-reader.js'),'utf8')})
    if(!answer.ready)throw Error('WebView2 unavailable')
    return {id:s.id}
  }
  const s=active
  if(!s||s.id!==data.id)return {closed:true}
  if(data.action==='close'){stop();return {}}
  if(data.action==='go'){
    if(!/^\/(collection(\/(tracks|albums|artists|playlists))?|playlist\/[A-Za-z0-9]{22})$/.test(data.route))throw Error('Invalid route')
    s.route=data.route
  }
  if(!['go','read'].includes(data.action))throw Error('Invalid action')
  const result=await ask(s,{action:data.action,route:s.route})
  return result
}
module.exports={collection,stop}
