const {test}=require('node:test')
const assert=require('node:assert/strict')
const vm=require('node:vm'),fs=require('node:fs'),path=require('node:path')
const source=file=>fs.readFileSync(path.join(__dirname,file),'utf8')
class Node {
  constructor(tag){this.tag=tag;this.children=[];this.handlers={};this.style={};this.classList={toggle(){},add(){}}}
  appendChild(n){this.children.push(n);n.parentNode=this;return n}
  append(...args){args.forEach(n=>this.appendChild(n))}
  insertBefore(n){this.appendChild(n)}
  before(...args){this.parentNode.append(...args)}
  replaceChild(n,old){this.children[this.children.indexOf(old)]=n;n.parentNode=this}
  replaceChildren(...args){this.children=[];this.append(...args)}
  get firstChild(){return this.children[0]}
  set textContent(t){this.text=t;this.children=[]}
  get textContent(){return (this.text||'')+this.children.map(n=>n.textContent).join(' ')}
  setAttribute(k,v){this[k]=v}
  getAttribute(k){return this[k]}
  addEventListener(k,f){(this.handlers[k]??=[]).push(f)}
  dispatchEvent(e){for(const f of this.handlers[e.type]||[])f(e)}
  click(){this.dispatchEvent(new Event('click'))}
  focus(){}
  add(n){this.appendChild(n);this.value??=n.value}
  find(fn){if(fn(this))return this;for(const c of this.children){const found=c.find(fn);if(found)return found}}
}
const tick=()=>new Promise(resolve=>setImmediate(resolve))
test('Cloud finance keeps kopecks, separates scope and never touches legacy data',async()=>{
  const window=new Node(),document=new Node(),nodes={}
  document.createElement=t=>new Node(t)
  document.createElementNS=(_,t)=>new Node(t)
  document.getElementById=k=>nodes[k]??=document.appendChild(new Node(k))
  document.querySelector=k=>document.getElementById(k)
  document.getElementById('sheet').hidden=true
  let rows=[],legacy=0
  const db={list:async()=>structuredClone(rows),pending:()=>true,
    edit:async(row,body,deleted,shared)=>{
      rows.push({id:String(rows.length+1),rev:'1',body,deleted,shared})
    }}
  window.ModoData={view:name=>{if(name==='finance')legacy++;return {items:[],status:'ok'}}}
  const ctx=vm.createContext({window,document,Event,navigator:{onLine:false},structuredClone,
    connect:async(...args)=>{assert.equal(args[3],'finance');return db},setInterval(){},setTimeout(){},clearTimeout(){}})
  vm.runInContext(source('ui.js').replace(/^import .*\n/,'').replace('export async','async'),ctx)
  window.ModoFinance=await ctx.mount('demo',null,null,true)
  await vm.runInContext(source('../finance.js'),ctx)
  vm.runInContext(source('../home.js'),ctx)
  for(const [access,sum] of [['private','10,01'],['shared','20,50']]){
    nodes['fin-add'].click()
    const form=nodes['sheet-panel'].find(n=>n.tag==='form')
    const selector=form.find(n=>n['aria-label']==='Доступ')
    assert.equal(selector.value,'private')
    selector.value=access
    form.find(n=>n['aria-label']==='Сумма в рублях').value=sum
    await form.handlers.submit[0](new Event('submit'));await tick()
  }
  assert.deepEqual(rows.map(r=>[r.body.amount,r.shared]),[[1001,false],[2050,true]])
  assert.match(nodes['fin-summary'].textContent,/30,51/)
  assert.match(nodes['home-cards'].textContent,/30,51/)
  document.find(n=>n['aria-label']==='Доступ к операциям').children[2].click()
  assert.match(nodes['fin-summary'].textContent,/20,50/)
  assert.doesNotMatch(nodes['fin-list'].textContent,/10,01/)
  assert.equal(window.ModoFinance.hasPending,true)
  assert.equal(legacy,0)
})
test('Financial conflicts keep amount, direction and category consistent',async()=>{
  const {reconcile}=await import('./sync.js')
  const body={amount:100,type:'income',category:'Прочее',notes:'',date:'2026-12-14',createdAt:1}
  function run(change){
    const row={base:{version:1,body,deleted_at:null},body:{...body,amount:250},deleted:null}
    reconcile(row,{version:2,body:{...body,...change},deleted_at:null})
    return row
  }
  assert.ok(run({type:'expense'}).conflict)
  assert.ok(run({amount:350}).conflict)
  assert.deepEqual(run({notes:'test'}).body,{...body,amount:250,notes:'test'})
})
test('Habit form, independent marks, Home and offline state',async()=>{
  const model=await import('../habit-model.js')
  const window=new Node(),document=new Node(),nodes={}
  document.createElement=t=>{
    const n=new Node(t),classes=new Set()
    n.classList={contains:k=>classes.has(k),toggle:(k,v)=>v?classes.add(k):classes.delete(k),add:k=>classes.add(k)}
    n.style.setProperty=()=>{}
    return n
  }
  document.getElementById=k=>nodes[k]??=document.appendChild(new Node(k))
  document.querySelector=k=>document.getElementById(k)
  document.getElementById('sheet').hidden=true
  let rows=[],rev=0,legacy=0
  const db={list:async()=>structuredClone(rows),pending:()=>true,
    edit:async(row,body,deleted,shared)=>{
      if(row)assert.equal(row.rev,rows[0].rev)
      rows=[{id:'demo',body,rev:++rev,deleted,shared:row?rows[0].shared:shared}]
    }}
  window.ModoData={view:name=>{if(name==='habits')legacy++;return {items:[],status:'ok'}}}
  const ctx=vm.createContext({window,document,Event,navigator:{onLine:false},structuredClone,
    connect:async(...args)=>{assert.equal(args[3],'habits');return db},setInterval(){},setTimeout(){},clearTimeout(){},
    Option:class extends Node{constructor(t,v){super('option');this.value=v}}})
  vm.runInContext(source('ui.js').replace(/^import .*\n/,'').replace('export async','async'),ctx)
  window.ModoHabits=await ctx.mount('demo',null,model)
  window.ModoHabits.model=model
  await vm.runInContext(source('../habits.js'),ctx)
  vm.runInContext(source('../home.js'),ctx)
  nodes['habit-add'].click()
  const form=document.find(n=>n.tag==='form')
  form.find(n=>n.type==='text').value='Чтение'
  const access=form.find(n=>n['aria-label']==='Доступ')
  assert.equal(access.value,'private')
  access.value='shared'
  form.find(n=>n['aria-label']==='Выполнений в день').value='2'
  await form.handlers.submit[0](new Event('submit'));await tick()
  assert.equal(rows[0].shared,true)
  assert.equal(model.plan(rows[0].body),'1234567/2')
  for(const slot of [1,2]){
    nodes['habits-list'].find(n=>n['aria-label']==='Чтение · отметка '+slot).click()
    await tick()
    assert.equal(model.progress(rows[0].body,model.today()).count,slot)
    assert.match(nodes['home-cards'].textContent,slot===1?/0 из 1/:/1 из 1/)
  }
  assert.equal(window.ModoHabits.hasPending,true)
  assert.equal(legacy,0)
  nodes['habits-list'].find(n=>n['aria-label']==='Меню привычки: Чтение').click()
  assert.match(nodes['sheet-panel'].textContent,/История изменений/)
})
test('Planner and Home share cloud data without local writes',async()=>{
  const window=new Node(),document=new Node(),nodes={}
  document.createElement=t=>new Node(t)
  document.getElementById=k=>nodes[k]??=document.appendChild(new Node(k))
  document.querySelector=k=>document.getElementById(k)
  document.getElementById('sheet').hidden=true
  let rows=[],rev=0,localReads=0
  const db={list:async()=>structuredClone(rows),sync:async()=>structuredClone(rows),pending:()=>false,
    edit:async(row,body,deleted,shared)=>{
      if(row)assert.equal(row.rev,rows[0].rev)
      rows=[{id:'server-id',body,rev:++rev,deleted,shared:row?rows[0].shared:shared}]
    }}
  window.ModoData={view:name=>{if(name==='planner')localReads++;return {items:[],status:'ok'}}}
  const ctx=vm.createContext({window,document,Event,structuredClone(value){
    if(this&&this.guard)throw TypeError('Illegal invocation')
    return structuredClone(value)
  },connect:async()=>db,setTimeout(){},clearTimeout(){},Option:class extends Node{constructor(t,v){super('option');this.value=v}}})
  vm.runInContext(source('ui.js').replace(/^import .*\n/,'').replace('export async','async'),ctx)
  const past={...{title:'Old title',category:'Дом',notes:'',due:'',done:false}}
  const rpc=async(action,p)=>{
    assert.equal(action,'read')
    assert.equal(p.p_task,'server-id')
    return [past,rows[0].body].map((body,i)=>({body,version:i+1,task_id:p.p_task,
      changed_at:'2026-12-14T10:00:00Z',changed_by:i?'partner':'demo'}))
  }
  window.ModoPlanner=await ctx.mount('demo',rpc)
  await vm.runInContext(source('../planner.js'),ctx)
  vm.runInContext(source('../home.js'),ctx)
  nodes['task-add'].click()
  const form=document.find(n=>n.tag==='form')
  form.find(n=>n.type==='text').value='Cloud test'
  const scope=form.find(n=>n['aria-label']==='Доступ')
  assert.equal(scope.value,'private')
  scope.value='shared'
  await form.handlers.submit[0](new Event('submit'))
  await tick()
  assert.equal(rows[0].shared,true)
  assert.equal(rows[0].body.title,'Cloud test')
  assert.equal('scope' in rows[0].body,false)
  assert.match(nodes['home-cards'].textContent,/Cloud test/)
  const filter=document.find(n=>n['aria-label']==='Доступ к задачам')
  filter.children[1].click()
  assert.doesNotMatch(nodes['tasks-list'].textContent,/Cloud test/)
  filter.children[2].click()
  assert.match(nodes['tasks-list'].textContent,/Cloud test/)
  nodes['tasks-list'].find(n=>n.className?.includes('habit-check')).click()
  await tick()
  assert.equal(rows[0].body.done,true)
  assert.doesNotMatch(nodes['home-cards'].textContent,/Cloud test/)
  rows[0].rev++;rows[0].body.done=false;rows[0].body.title='From partner'
  await window.ModoPlanner.sync();await tick()
  for(const name of ['home-cards','tasks-list'])assert.match(nodes[name].textContent,/From partner/)
  assert.equal(localReads,0)
  rows[0].base={version:2}
  const current=(await window.ModoPlanner.read()).items[0]
  let restored=false,closed=false
  db.restoreVersion=async(task,v,entry)=>{
    assert.equal(task.id,'server-id')
    assert.equal(v,2)
    assert.equal(entry.body.title,'Old title')
    restored=true
  }
  ctx.confirm=()=>true
  const history=window.ModoPlanner.history(current,()=>{closed=true})
  history.isConnected=true
  history.open=true
  await history.ontoggle()
  assert.match(history.textContent,/Второй участник/)
  assert.match(history.textContent,/Вы/)
  await history.find(n=>n.text==='Восстановить версию № 1').onclick()
  assert.ok(restored&&closed)
})
test('trash uses server time and never starts a countdown before acknowledgement',()=>{
  const ctx=vm.createContext({})
  vm.runInContext(source('ui.js').split('export async')[0].replace(/^import .*\n/,''),ctx)
  const deleted='2026-12-01T10:00:00Z'
  const row={deleted,base:{deleted_at:deleted}}
  assert.match(ctx.remaining(row).text,/подтверждения/)
  row.base.server_now=deleted
  row.clockOffset=120000
  const deadline=Date.parse(deleted)+168*3600000-120000
  assert.equal(ctx.remaining(row,deadline-1).expired,false)
  assert.match(ctx.remaining(row,deadline-1).text,/1 мин/)
  assert.equal(ctx.remaining(row,deadline).expired,true)
  assert.equal(ctx.remaining(row,deadline+1).expired,true)
})
