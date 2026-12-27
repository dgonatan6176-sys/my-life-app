// A signal only requests a normal authenticated pull. Never render socket data.
const targets={tasks:'ModoPlanner',habits:'ModoHabits',plans:'ModoPlans',categories:'ModoCategories',
 finance:'ModoFinance',plants:'ModoGarden',growth:'ModoGrowth',calendar:'ModoCalendar',library:'ModoLibrary',series:'ModoFinance'}

export function startLive(uid,endpoint,apikey,session,env=window){
 const doc=env.document, topic='realtime:modo-sync'
 const url=endpoint.replace('https://','wss://').replace('/auth/v1','/realtime/v1/websocket')+
   '?apikey='+encodeURIComponent(apikey)+'&vsn=1.0.0'
 let socket,token,seq=0,join,ping,retry,timeout,pulse,flush,stopped=false,delay=1200,ready=false
 const dirty=new Set()
 function available(){
   const current=session()
   return !stopped&&!doc.hidden&&env.navigator.onLine!==false&&current?.uid===uid&&current.until>Date.now()&&current.access
 }
 function queue(name){
   if(!Object.hasOwn(targets,name))return
   dirty.add(name)
   if(flush)return
   flush=env.setTimeout(()=>{
     flush=null
     const jobs=[...dirty];dirty.clear()
     if(!available())return
     for(const key of jobs){
       const repo=env[targets[key]]
       try{Promise.resolve(key==='series'?repo?.refreshSeries?.():repo?.sync?.()).catch(()=>{})}catch{}
     }
   },160)
 }
 function disconnect(){
   const old=socket
   socket=null;token=null;ping=null;ready=false
   env.clearTimeout(retry);env.clearTimeout(timeout);env.clearInterval(pulse)
   env.clearTimeout(flush);flush=null;dirty.clear()
   if(old){old.onclose=old.onerror=old.onmessage=old.onopen=null;try{old.close()}catch{}}
 }
 function failed(){
   disconnect()
   if(!available())return
   retry=env.setTimeout(update,delay+Math.random()*400)
   delay=Math.min(60000,delay*2)
 }
 function send(event,payload,ref){
   try{socket.send(JSON.stringify({topic:event==='heartbeat'?'phoenix':topic,event,payload,ref,join_ref:event==='heartbeat'?null:join}))}
   catch{failed()}
 }
 function update(){
   const access=available()
   if(!access){disconnect();return}
   if(socket&&access===token)return
   disconnect()
   token=access
   let ws
   try{ws=socket=new env.WebSocket(url)}catch{failed();return}
   timeout=env.setTimeout(failed,15000)
   ws.onclose=ws.onerror=failed
   ws.onopen=()=>{
     if(available()!==token){update();return}
     join=String(++seq)
     send('phx_join',{access_token:token,config:{broadcast:{ack:false,self:false},presence:{key:'',enabled:false},
       private:false,postgres_changes:[{event:'*',schema:'modo_live',table:'signals',filter:'recipient=eq.'+uid}]}},join)
   }
   ws.onmessage=message=>{
     if(ws!==socket)return
     if(available()!==token){update();return}
     let m
     try{m=JSON.parse(message.data)}catch{return}
     if(m?.topic==='phoenix'&&m.event==='phx_reply'&&ping&&m.ref===ping){ping=null;return}
     if(m?.topic!==topic)return
     if(['phx_close','phx_error'].includes(m.event)||m.payload?.status==='error'){failed();return}
     if(m.event==='phx_reply'&&m.ref===join&&m.payload?.status==='ok'&&!ready){
       ready=true;delay=1200;env.clearTimeout(timeout)
       pulse=env.setInterval(()=>{
         if(available()!==token){update();return}
         if(ping){failed();return}
         ping=String(++seq);send('heartbeat',{},ping)
       },24000)
       // Reconcile any commits missed while the channel was disconnected.
       Object.keys(targets).forEach(queue)
       return
     }
     if(ready&&m.event==='system'&&m.payload?.extension==='postgres_changes'&&m.payload?.status==='ok')Object.keys(targets).forEach(queue)
     if(!ready||m.event!=='postgres_changes')return
     const d=m.payload?.data
     if(d?.schema==='modo_live'&&d.table==='signals'&&d.record?.recipient===uid)queue(d.record.module)
   }
 }
 const handlers=[[doc,'visibilitychange',update],[env,'online',update],[env,'offline',disconnect],[env,'pagehide',disconnect],[env,'pageshow',update]]
 for(const [target,event,fn] of handlers)target.addEventListener(event,fn)
 update()
 return {update,stop(){stopped=true;disconnect();for(const [target,event,fn] of handlers)target.removeEventListener(event,fn)}}
}
