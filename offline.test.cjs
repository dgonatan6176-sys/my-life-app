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
  assert(w.memory.has(origin+'plant-model.js?v=2'))
  assert(w.memory.has(origin+'task-tools.js?v=4'))
  assert(w.memory.has(origin+'live.js?v=1'))
  assert(w.memory.has(origin+'calendar.js?v=6'))
  assert(w.memory.has(origin+'library.js?v=5'))
  assert(w.memory.has(origin+'growth.js?v=19'))
  assert(w.memory.has(origin+'shelf-cranes.png'))
  assert(w.memory.has(origin+'pilot/sync.js?v=12')&&w.memory.has(origin+'pilot/planner.mjs'))
  assert(![...w.memory.keys()].some(x=>!x.startsWith(origin)||x.includes('test.')))
})
test('cached navigation, scripts and font survive network failure',async()=>{
  const w=worker()
  await w.install()
  w.ctx.fetch=async()=>{throw new TypeError('offline')}
  for(const name of ['','?plants=local','?plants=cloud','?planner=cloud','?planner=local','?habits=local','?finance=local','?finance=cloud','index.html','manrope.ttf','pilot/ui.js?v=19']){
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

test('Realtime isolates signals, batches duplicate changes and resumes after offline or token rotation',async()=>{
  const {startLive}=await import('./live.js')
  const sockets=[],jobs=new Map(),events={},calls=[]
  let token='first',id=0
  const env={
    navigator:{onLine:true},
    WebSocket:class{
      constructor(url){this.url=url;sockets.push(this)}
      send(raw){this.sent=JSON.parse(raw)}
      close(){this.closed=true}
      reply(event,payload){this.onmessage({data:JSON.stringify({event,topic:this.sent.topic,ref:this.sent.ref,payload})})}
    },
    setTimeout(fn,ms){jobs.set(++id,{fn,ms});return id},clearTimeout(k){jobs.delete(k)},
    setInterval(){},clearInterval(){},
    addEventListener(k,fn){events[k]=fn},removeEventListener(k){delete events[k]},
    ModoFinance:{sync(){calls.push('finance')},refreshSeries(){calls.push('series')}},
    ModoPlanner:{sync(){calls.push('tasks')}}
  }
  env.document=env
  function flush(){
    for(const [key,x] of jobs)if(x.ms===160){jobs.delete(key);x.fn()}
  }
  const live=startLive('a','https://example.invalid/auth/v1','public',()=>({uid:'a',access:token,until:Date.now()+60000}),env)
  const s=sockets[0];s.onopen()
  assert.equal(s.sent.payload.config.postgres_changes[0].filter,'recipient=eq.a')
  assert.equal(s.url.includes(token),false)
  s.reply('phx_reply',{status:'ok'});flush()
  assert.deepEqual(calls.sort(),['finance','series','tasks']);calls.length=0
  const signal=(recipient,module)=>s.reply('postgres_changes',{data:{schema:'modo_live',table:'signals',record:{recipient,module}}})
  signal('b','tasks');signal('a','constructor');signal('a','finance');signal('a','finance');flush()
  assert.deepEqual(calls,['finance'])
  token='second';live.update()
  assert.ok(s.closed);sockets[1].onopen();assert.equal(sockets[1].sent.payload.access_token,'second')
  env.navigator.onLine=false;events.offline();assert.ok(sockets[1].closed)
  env.navigator.onLine=true;events.online();assert.equal(sockets.length,3)
  env.hidden=true;events.visibilitychange();assert.ok(sockets[2].closed)
  env.hidden=false;events.visibilitychange();sockets[3].onerror()
  assert.ok([...jobs.values()].some(x=>x.ms>=1200&&x.ms<1700))
  live.stop();assert.equal(jobs.size,0);assert.equal(Object.keys(events).length,0)
})

test('Personalization follows system appearance, preserves menu links and handles storage errors',()=>{
  const cache=new Map(), ids={}, events={}
  class Element {
    constructor(){this.children=[];this.dataset={};this.value=''}
    append(...xs){this.children.push(...xs)}
    replaceChildren(...xs){this.children=xs}
    setAttribute(k,v){this[k]=v}
    getAttribute(k){return this[k]}
    querySelectorAll(){return this.children}
  }
  const get=id=>ids[id]??=new Element()
  const media={matches:true,addEventListener(k,fn){events.media=fn}}
  const root=new Element()
  const modules=['calendar','growth'].map(k=>{const n=new Element();n.dataset.tab=k;return n})
  const document={getElementById:get,createElement:()=>new Element(),documentElement:root,
    querySelectorAll:()=>modules,querySelector:get}
  const themes=['light','dark','system'].map(v=>{const el=new Element();el.value=v;return el})
  get('appearance').append(...themes)
  const storage={get:k=>cache.get(k)??null,set:(k,v)=>cache.set(k,v),remove:k=>cache.delete(k)}
  const window={matchMedia:()=>media,ModoData:{adapters:{localStorage:()=>storage}},addEventListener(k,fn){events[k]=fn}}
  vm.runInNewContext(source('personal.js'),{window,document})
  assert.equal(root.dataset.theme,'light')
  themes[2].onclick();assert.equal(root.dataset.theme,'dark')
  media.matches=false;events.media();assert.equal(root.dataset.theme,'light')
  themes[1].onclick();events.media();assert.equal(root.dataset.theme,'dark')
  const checks=get('visible-list').children.map(n=>n.children[0])
  for(const c of checks){c.checked=false;c.onchange()}
  assert.ok(modules.every(n=>n.hidden))
  assert.equal(get('drawer-empty').hidden,false)
  assert.equal(get('visible-total').textContent,'0 из 2')
  get('show-modules').onclick()
  assert.ok(modules.every(n=>!n.hidden))
  assert.equal(window.ModoPersonal?.profile,undefined)
  assert.doesNotMatch(source('settings.js'),/Как к вам обращаться|Сохранить имя/)
  storage.set=()=>{throw Error('quota')}
  themes[0].onclick()
  assert.equal(root.dataset.theme,'dark')
  assert.match(get('personal-status').textContent,/Не удалось/)
  cache.set('appearance.v1','broken');cache.set('drawer.hidden.v1','bad JSON')
  events.storage()
  assert.equal(root.dataset.theme,'light')
  assert.ok(modules.every(n=>!n.hidden))
})

test('Connections handle reverse, duplicate, missing, private and restored references',()=>{
  const window={}
  vm.runInNewContext(source('connections.js'),{window})
  const {resolve}=window.ModoLinks
  const plant={id:'p',scope:'shared'}
  const task={id:'a',title:'Care',links:'plants:p,plants:p',scope:'shared'}
  const note={id:'b',title:'How to',links:['plants:p','planner:a'],scope:'private'}
  assert.equal(resolve('plants',plant,{planner:[task],library:[note]}).results.length,2)
  assert.equal(resolve('plants',plant,{planner:[task],library:[]}).results.length,1)
  assert.equal(resolve('plants',{...plant,scope:'private'},{planner:[task]}).results.length,0)
  const test=resolve('planner',{...task,links:'library:b'},{library:[{...note,scope:'shared'}]})
  assert.equal(test.results.length,1)
  assert.ok(test.results[0].back&&test.results[0].direct)
  assert.equal(resolve('library',note,{plants:[{...plant,deleted:true}]}).missing,2)
  assert.equal(resolve('library',note,{plants:[plant]}).missing,1)
  const hidden=resolve('planner',{...task,links:'library:b'},{library:[{...note,links:[]}]})
  assert.equal(hidden.results.length,0)
  assert.equal(hidden.missing,1)
})
test('Linked record panel checks availability again and opens existing draft with source id',async()=>{
  class N{
    constructor(){this.children=[];this.isConnected=true}
    add(x){this.append(x)}
    append(...xs){this.children.push(...xs)}
    replaceChildren(...xs){this.children=xs}
    setAttribute(){}
  }
  const window={},document={createElement:()=>new N(),querySelector:()=>({click(){}})}
  const tasks=[{id:'a',title:'Visit',scope:'shared',links:'calendar:c'},{id:'b',scope:'shared',title:'Next'}]
  let opened,closed=0
  const repo=items=>({view:async()=>({status:'ok',items})})
  const record={id:'c',scope:'shared'}
  window.ModoCalendar=repo([record]);window.ModoLibrary=repo([])
  window.ModoPlanner={...repo(tasks),openLinked:id=>{opened=id},createLinked:seed=>{opened=seed}}
  vm.runInNewContext(source('connections.js'),{window,document,Option:class{},queueMicrotask(){}})
  const wrap=window.ModoLinks.panel('calendar',record,()=>closed++,new N())
  const area=wrap.children[0];area.open=true
  await area.ontoggle()
  const [,list,,pick]=area.children
  assert.equal(list.children.length,1)
  tasks.shift()
  await list.children[0].onclick()
  assert.equal(closed,0)
  assert.equal(list.children.length,0)
  pick.value='0'
  await pick.onchange()
  assert.equal(closed,1)
  assert.equal(opened.ref,'calendar:c')
  assert.equal(opened.editId,'b')
})

test('activation only removes outdated caches for this scope',async()=>{
  const main='https://modo.invalid/my-life-app/'
  const scope=main+'staging/'
  const prefix=root=>'modo:public:'+encodeURIComponent(root)+':'
  const old=prefix(scope)+'old'
  const removed=[]
  let activate,active,claimed=false
  const ctx=vm.createContext({URL,
    self:{registration:{scope},clients:{claim(){claimed=true}},
      addEventListener(name,fn){if(name==='activate')activate=fn}},
    caches:{keys:async()=>[old,active,prefix(main)+'old','modo-shell-20261218-6','foreign'],
      delete:async name=>removed.push(name)}})
  vm.runInContext(source('sw.js'),ctx)
  active=vm.runInContext('VERSION',ctx)
  assert.ok(active.startsWith(prefix(scope)))
  await new Promise(resolve=>activate({waitUntil:resolve}))
  assert.deepEqual(removed,[old])
  assert.ok(claimed)
})

test('Solo accepts usernames and rejects mail and blank names',()=>{
 const match=auth.match(/function validLogin[^\n]+/)[0]
 const valid=vm.runInNewContext(match+';validLogin')
 for(const login of ['morning_7','Утро-42','мойЛогин'])assert.equal(valid(login),true)
 for(const login of ['','aa','name@example.com','name with spaces','x'.repeat(33)])assert.equal(valid(login),false)
 assert.doesNotMatch(auth,/type="email"|\/recover['"]/)
})
