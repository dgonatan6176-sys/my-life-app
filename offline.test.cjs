const {test}=require('node:test')
const assert=require('node:assert/strict')
const vm=require('node:vm')
const fs=require('node:fs')
const path=require('node:path')
const source=file=>fs.readFileSync(path.join(__dirname,file),'utf8')
const auth=source('auth.js')
const origin='https://modo.invalid/'
function worker(){
  const hooks={},memory=new Map()
  const cache={put:(url,value)=>memory.set(url,value),match:url=>Promise.resolve(memory.get(url))}
  const ctx=vm.createContext({URL,Promise,Response,
    self:{skipWaiting(){this.ready=true},clients:{matchAll:async()=>[]},registration:{scope:origin},addEventListener:(k,fn)=>hooks[k]=fn},
    caches:{open:async()=>cache},
    fetch:async url=>{
      const requested=new URL(url).pathname.slice(1)
      if(requested==='index.html')throw new Error('non-canonical URL')
      const file=requested||'index.html'
      return new Response(fs.readFileSync(path.join(__dirname,file)),{headers:{'Content-Type':file==='index.html'?'text/html':'application/octet-stream'}})
    }})
  vm.runInContext(source('sw.js'),ctx)
  function request(url,mode='navigate',method='GET'){
    let response
    hooks.fetch({request:{url,method,mode},respondWith:p=>response=p})
    return response
  }
  return {ctx,memory,request,install:()=>new Promise((resolve,reject)=>hooks.install({waitUntil:p=>p.then(resolve,reject)}))}
}
test('shell includes every declared static dependency',async()=>{
  const w=worker()
  await w.install()
  const deps=[...source('index.html').matchAll(/(?:src|href)="([^"?][^"]*)"/g)].map(m=>m[1])
  deps.push(...JSON.parse(auth.match(/const modules=(\[.*?\]);/)[1]),auth.match(/import\('\.\/(.*?)'\)/)[1])
  for(const name of deps)assert(w.memory.has(origin+name),name)
  assert(w.memory.has(origin+'habit-model.js?v=1'))
  assert(w.memory.has(origin+'pilot/sync.js?v=5')&&w.memory.has(origin+'pilot/planner.mjs'))
  assert(![...w.memory.keys()].some(x=>!x.startsWith(origin)||x.includes('test.')))
})
test('cached navigation, scripts and font survive network failure',async()=>{
  const w=worker()
  await w.install()
  w.ctx.fetch=async()=>{throw new TypeError('offline')}
  for(const name of ['','?planner=cloud','?planner=local','?habits=local','?finance=local','?finance=cloud','index.html','manrope.ttf','pilot/ui.js?v=8']){
    assert.equal((await w.request(origin+name)).status,200)
  }
})
test('no cached credentials, API, callback or denied navigation',async()=>{
  const w=worker()
  await w.install()
  w.ctx.fetch=async()=>new Response('denied',{status:403})
  assert.equal((await w.request(origin)).status,403)
  for(const url of [origin+'?code=x',origin+'auth/v1/user',origin+'rest/v1/rpc/modo_pilot_read','https://other.invalid/'])assert.equal(w.request(url),undefined)
  assert.equal(w.request(origin,'navigate','POST'),undefined)
})
test('a complete offline update can activate with a tab still open',async()=>{
  const w=worker()
  await w.install()
  assert.equal(w.ctx.self.ready,true)
})
test('unexpected login page stops installation',async()=>{
  const w=worker()
  w.ctx.fetch=async()=>new Response('login',{headers:{'Content-Type':'text/html'}})
  await assert.rejects(w.install())
  assert.equal(w.ctx.self.ready,undefined)
})
const session={uid:'a',access:'example',refresh:'example',verifiedAt:Date.now()-3600000,until:Date.now()-500}
async function boot(saved,online,error){
  let opened,cleared=false,notice
  const ctx=vm.createContext({navigator:{onLine:online},key:'x',saved,Date,offlineLimit:86400000,
    read:()=>cleared?null:saved,screen:(mode,text)=>notice=text,watch(){},connection(){},
    localStorage:{removeItem(){cleared=true}},api:async()=>{throw error},openApp:user=>{opened=user.id}})
  const checks=auth.slice(auth.indexOf('function canResume'),auth.indexOf('function connection'))
  const start=auth.indexOf('let user;',auth.indexOf("message.textContent='Проверяем вход"))
  const finish=auth.indexOf('await openApp(user);',start)
  assert(start>0&&finish>start)
  await vm.runInContext(checks+'\n(async()=>{'+auth.slice(start,finish)+'await openApp(user)})()',ctx)
  return {opened,cleared,notice}
}
test('confirmed device reopens offline with expired access token',async()=>{
  assert.equal((await boot(session,false)).opened,'a')
  assert.equal((await boot(session,true,new TypeError('offline'))).opened,'a')
})
test('old, unverified and incomplete sessions remain locked',async()=>{
  for(const patch of [{verifiedAt:Date.now()-86400001},{verifiedAt:undefined},{verifiedAt:Date.now()+60000},{uid:''},{access:null}]){
    assert.equal((await boot({...session,...patch},false)).opened,undefined)
  }
})
test('server denials never fall back to a cached session',async()=>{
  for(const status of [400,401,403]){
    const result=await boot(session,true,{status})
    assert.equal(result.opened,undefined)
    assert.equal(result.cleared,true)
  }
})
