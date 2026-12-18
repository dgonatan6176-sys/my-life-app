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
  assert(w.memory.has(origin+'plant-model.js?v=1'))
  assert(w.memory.has(origin+'calendar.js?v=1'))
  assert(w.memory.has(origin+'library.js?v=1'))
  assert(w.memory.has(origin+'growth.js?v=2'))
  assert(w.memory.has(origin+'pilot/sync.js?v=9')&&w.memory.has(origin+'pilot/planner.mjs'))
  assert(![...w.memory.keys()].some(x=>!x.startsWith(origin)||x.includes('test.')))
})
test('cached navigation, scripts and font survive network failure',async()=>{
  const w=worker()
  await w.install()
  w.ctx.fetch=async()=>{throw new TypeError('offline')}
  for(const name of ['','?plants=local','?plants=cloud','?planner=cloud','?planner=local','?habits=local','?finance=local','?finance=cloud','index.html','manrope.ttf','pilot/ui.js?v=13']){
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

const report=require('./analytics.js')
test('Analytics uses inclusive dates and integer kopecks',()=>{
  const data=report('finance',[
    {date:'2024-02-29',type:'income',amount:103},
    {date:'2024-03-01',type:'expense',amount:75},
    {date:'2024-03-02',type:'expense',amount:100}
  ],'2024-02-29','2024-03-01')
  assert.deepEqual(data.pairs.map(p=>p[1]),[103,75])
  assert.equal(data.value,'0,28 ₽')
  assert.equal(data.rows.length,2)
})
test('Analytics separates completion date from currently overdue deadlines',()=>{
  const data=report('planner',[
    {title:'a',done:true,doneAt:new Date(2024,1,29,23).getTime(),due:''},
    {title:'b',done:false,due:'2024-02-29'},
    {title:'c',done:false,due:'2024-03-01'},
    {title:'d',done:false,due:''}
  ],'2024-02-29','2024-03-01','2024-03-01')
  assert.deepEqual(data.pairs.map(p=>p[1]),[1,1])
})
test('Analytics respects historical habit schedules and multiple marks',async()=>{
  const model=await import('./habit-model.js')
  const data=report('habits',[{title:'a',start:'2024-02-29','s2024-02-29':'4/2','s2024-03-01':'5/1','m2024-02-29_1':true,'m2024-03-01_1':true}],'2024-02-20','2024-03-02','2024-03-02',model)
  assert.equal(data.value,'67%')
  assert.equal(data.rows[0][1],'2 из 3')
})
test('Analytics counts plant care by event date',()=>{
  const data=report('plants',[{name:'a',waterings:[{date:'2024-02-29'},{date:'2024-03-02'}],feedings:[{date:'2024-03-01'}]}],'2024-02-29','2024-03-01')
  assert.deepEqual(data.pairs.map(p=>p[1]),[1,1])
})
test('General analytics includes only workout data in the requested period',()=>{
  const result=report('growth',[
    {date:'2026-12-16',kind:'workout',title:'Тест',minutes:'25'},
    {date:'2026-12-16',kind:'workout',title:'Тест',minutes:'10'},
    {date:'2026-12-16',kind:'diary',title:'Личное'},
    {date:'2026-12-15',kind:'workout',minutes:'100'}
  ],'2026-12-16','2026-12-17')
  assert.equal(result.value,'35 мин')
  assert.deepEqual(result.pairs.map(x=>x[1]),[2,1])
  assert.equal(result.rows.length,2)
})
