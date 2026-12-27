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
async function financeUI(seriesApi){
  const window=new Node(),document=new Node(),nodes={}
  document.createElement=t=>new Node(t)
  document.createElementNS=(_,t)=>new Node(t)
  document.getElementById=k=>nodes[k]??=document.appendChild(new Node(k))
  document.querySelector=k=>document.getElementById(k)
  document.getElementById('sheet').hidden=true
  const year=new Date().getFullYear()
  const operations=[['@abcdef','01-01',1234],['Прочее','12-31',1000],['@abcdef','12-31',700]]
    .map(([category,day,amount],i)=>({id:i+1,category,date:(i===2?year-1:year)+'-'+day,amount,type:'expense',scope:'shared'}))
  const data=[{id:'abcdef',title:'Дача',notes:'active',scope:'shared',category:'expense'}]
  window.ModoCategories={view:async()=>({items:structuredClone(data)}),save:async c=>{
    if(c.id)Object.assign(data.find(x=>x.id===c.id),c)
    else data.push({...c,id:'bcdefa'})
  }}
  const budgets=[]
  window.ModoPlans={view:async()=>({items:structuredClone(budgets)}),save:async p=>{
    if(p.id)Object.assign(budgets.find(x=>x.id===p.id),p)
    else budgets.push({...p,id:budgets.length+1})
  }}
  const view=async()=>({items:structuredClone(operations)})
  window.ModoFinance={view,read:view,guard:{active:false},sync:async()=>window.dispatchEvent(new Event('modo-finance-change'))}
  window.ModoSeries=seriesApi
  await vm.runInNewContext(source('../finance.js'),{window,document,Event,crypto:require('node:crypto'),setInterval(){}})
  const by=name=>document.find(n=>n['aria-label']===name)
  const select=(name,value)=>{const n=by(name);n.value=value;n.dispatchEvent(new Event('change'))}
  const click=async title=>{const btn=document.find(n=>n.tag==='button'&&n.text===title);await btn.handlers.click[0].call(btn);await tick()}
  return {by,select,click,nodes,data,year,budgets,operations,window,document}
}
test('Unavailable scheduling keeps ordinary finance available and retries on reconnect',async()=>{
  let up=false
  const ui=await financeUI(async()=>{
    if(!up)throw Error('unavailable')
    return {today:'2026-12-15',items:[]}
  })
  await tick()
  const section=ui.document.find(n=>n.tag==='details'&&n.textContent.includes('По расписанию'))
  assert.equal(section.hidden,true)
  assert.match(ui.nodes['fin-summary'].textContent,/29,34/)
  up=true
  ui.window.dispatchEvent(new Event('online'))
  await tick()
  assert.equal(section.hidden,false)
})
test('Schedule stays outside totals until confirmation, one-off changes never edit the template',async()=>{
  const calls=[],items=[]
  let operations
  const api=async(action,p)=>{
    assert.equal(action,'manage')
    if(p.p_action){
      calls.push(p)
      if(p.p_action==='create')items.push({...p.p_body,id:p.p_id,scope:p.p_shared?'shared':'private',version:1})
      if(p.p_action==='confirm'){
        operations.push({...p.p_body,scope:items[0].scope,id:'posted'})
        items[0].date='2027-01-31';items[0].version++
      }
    }
    return {today:'2026-12-31',items:structuredClone(items)}
  }
  const ui=await financeUI(api)
  operations=ui.operations
  const {nodes,click,select,by,document}=ui
  const submit=async()=>{await nodes['sheet-panel'].find(n=>n.tag==='form').handlers.submit[0](new Event('submit'));await tick()}
  const before=nodes['fin-summary'].textContent
  await click('+ Расписание')
  select('Доступ','shared')
  by('Сумма в рублях').value='115,23'
  by('Дата').value='2026-12-31'
  by('Окончание').value='2026-12-20'
  await submit()
  assert.equal(calls.length,0)
  by('Окончание').value=''
  await submit()
  assert.equal(items[0].freq,'month')
  assert.equal(items[0].scope,'shared')
  assert.equal(nodes['fin-summary'].textContent,before)
  await click('Проверить и подтвердить')
  assert.equal(by('Дата').disabled,true)
  by('Сумма в рублях').value='110'
  await submit()
  assert.equal(calls[1].p_action,'confirm')
  assert.equal(calls[1].p_version,1)
  assert.equal(operations.at(-1).amount,11000)
  assert.equal(items[0].amount,11523)
  assert.notEqual(nodes['fin-summary'].textContent,before)
  assert.equal(document.find(n=>n.text==='Проверить и подтвердить'),undefined)
  await click('Расписание')
  assert.equal(by('Сумма в рублях').value,'115,23')
  assert.equal(by('Дата').value,'2027-01-31')
  select('Повторять','week')
  await submit()
  assert.equal(calls[2].p_action,'edit')
  assert.equal(calls[2].p_body.freq,'week')
  assert.equal(operations.length,4)
})
test('Monthly budgets, scope isolation, automatic goals and persistent adjustment',async()=>{
  const {by,select,click,nodes,year,budgets,operations,window}=await financeUI()
  const sheet=nodes['sheet-panel']
  async function submit(){
    const form=sheet.find(n=>n.tag==='form')
    await form.handlers.submit[0](new Event('submit'));await tick()
  }
  for(const name of ['','@abcdef','@abcdef']){
    await click('+ Бюджет')
    select('Доступ плана','shared')
    by('Лимит, ₽').value=name?'15':'10'
    by('Месяц бюджета').value=year+'-01'
    select('Расчёт',name)
    await submit()
  }
  assert.match(nodes['fin-plans'].textContent,/Превышение на 2,34/)
  assert.match(nodes['fin-plans'].textContent,/Осталось 2,66/)
  assert.equal(budgets.length,2)
  assert.match(sheet.textContent,/Лимит на этот месяц уже есть/)
  await click('Отмена')
  operations.push({scope:'private',date:year+'-01-01',type:'income',category:'Зарплата',amount:5000},
    {scope:'private',date:year+'-01-01',type:'expense',category:'Прочее',amount:900},
    {scope:'shared',date:year+'-01-01',type:'income',category:'Зарплата',amount:7000})
  window.dispatchEvent(new Event('modo-finance-change'));await tick()
  for(const name of ['По категории','По разнице']){
    await click('+ Цель')
    by('Название цели').value=name
    by('Целевая сумма, ₽').value='100'
    by('Начало').value=year+'-01-01'
    by('Срок').value=year+'-12-31'
    if(name==='По категории')select('Расчёт','Зарплата')
    by('Ручная поправка, ₽').value='3,45'
    await submit()
  }
  assert.match(nodes['fin-plans'].textContent,/53,45/)
  assert.match(nodes['fin-plans'].textContent,/44,45/)
  operations[3].amount=6000
  window.dispatchEvent(new Event('modo-finance-change'));await tick()
  assert.match(nodes['fin-plans'].textContent,/63,45/)
  assert.match(nodes['fin-plans'].textContent,/54,45/)
  assert.equal(budgets[2].offset,345)
  await click('В архив')
  assert.equal(budgets[0].archived,true)
  await click('Архив')
  await click('Восстановить')
  assert.equal(budgets[0].archived,false)
})
test('Simultaneous changes to a plan require conflict resolution',async()=>{
  const {reconcile}=await import('./sync.js')
  const body={type:'goal',amount:10000,offset:500,archived:false,notes:'Дом',date:'2026-01-01',due:'2027-01-01',category:''}
  const row={base:{version:1,body,deleted_at:null},body:{...body,offset:900},deleted:null}
  reconcile(row,{version:2,body:{...body,amount:20000},deleted_at:null})
  assert.ok(row.conflict)
})
test('Year, inclusive dates and category filter recalculate chart without changing balance',async()=>{
  const {select,nodes,year}=await financeUI()
  select('Период','year')
  assert.match(nodes['fin-chart'].textContent,/22,34/)
  select('Фильтр по категории','@abcdef')
  assert.match(nodes['fin-chart'].textContent,/12,34/)
  select('Период','all')
  assert.match(nodes['fin-chart'].textContent,/19,34/)
  select('Период','range')
  select('С',year+'-01-01');select('По',year+'-01-01')
  assert.match(nodes['fin-chart'].textContent,/12,34/)
  assert.match(nodes['fin-summary'].textContent,/29,34/)
  assert.doesNotMatch(nodes['fin-list'].textContent,/Прочее/)
})
test('Custom categories keep links across rename, archive and restore, separated by access',async()=>{
  const {by,select,click,nodes,data}=await financeUI()
  select('Период','all')
  await click('Мои категории')
  by('Новая категория').value='Кофе'
  await click('Добавить категорию')
  assert.equal(data[1].scope,'private')
  select('Доступ категории','shared')
  by('Название · Дача').value='Сад'
  await click('Сохранить')
  assert.match(nodes['fin-chart'].textContent,/Сад/)
  await click('В архив')
  assert.match(nodes['fin-list'].textContent,/Сад · архив/)
  assert.match(nodes['fin-chart'].textContent,/19,34/)
  nodes['fin-add'].click()
  assert.match(by('Категория').textContent,/Кофе/)
  select('Доступ','shared')
  assert.doesNotMatch(by('Категория').textContent,/Кофе|Сад/)
  await click('Мои категории')
  select('Доступ категории','shared')
  await click('Архив категорий')
  await click('Восстановить')
  nodes['fin-add'].click()
  select('Доступ','shared')
  assert.match(by('Категория').textContent,/Сад/)
  select('Доступ','private')
  assert.doesNotMatch(by('Категория').textContent,/Сад/)
})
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

test('Unified trash filters both scopes, sorts and expires at 168 server hours',()=>{
  const ctx=vm.createContext({})
  vm.runInContext(source('ui.js').split('export async')[0].replace(/^import .*\n/,''),ctx)
  const now=Date.parse('2026-12-18T12:00:00Z')
  function item(source,scope,h){
    const deleted=new Date(now-h*3600000).toISOString()
    return {source,scope,row:{deleted,base:{deleted_at:deleted,server_now:deleted}}}
  }
  const a=item('A','private',10),b=item('B','shared',1),expired=item('B','private',168)
  const groups=new Map([['A',[a]],['B',[expired,b]]])
  assert.deepEqual(Array.from(ctx.trashRows(groups,'','',now)),[b,a])
  assert.deepEqual(Array.from(ctx.trashRows(groups,'A','private',now)),[a])
  assert.equal(ctx.trashRows(groups,'A','shared',now).length,0)
  b.row.clockOffset=167*3600000
  assert.equal(ctx.trashRows(groups,'','shared',now).length,0)
  b.row.base=null
  assert.equal(ctx.trashRows(groups,'','shared',now).length,1)
})

test('Home combines agenda, progress, quick actions and activity without changing saved layout',async()=>{
  const window=new Node(),document=new Node(),nodes={}
  document.createElement=t=>new Node(t)
  document.getElementById=k=>nodes[k]??=document.appendChild(new Node(k))
  document.querySelector=k=>document.getElementById(k)
  document.getElementById('home-progress').style.setProperty=()=>{}
  const cal=await import('../calendar.js')
  const today=cal.shift(new Date().toLocaleDateString('sv-SE'),0)
  const saved=JSON.stringify([{name:'finance',mode:'hide'},{name:'planner',mode:'full'}])
  window.ModoData={adapters:{localStorage:()=>({get:()=>saved})},view:()=>({status:'ok',items:[]})}
  const repo=items=>({view:async()=>({status:'ok',items})})
  window.ModoCalendar={...repo([{kind:'event',title:'Visit',timing:{date:today,rule:'none',mode:'date'}}]),home:{...cal,time:()=>''}}
  window.ModoPlanner=repo([{title:'Task',due:today,done:false}])
  window.ModoGrowth=repo([{kind:'workout',date:today,minutes:35},{kind:'diary',title:'Do not show',date:today}])
  vm.runInNewContext(source('../home.js'),{document,window,setInterval(){}})
  await tick()
  const cards=nodes['home-cards']
  assert.match(cards.textContent,/Visit/)
  assert.match(cards.textContent,/35 мин/)
  assert.doesNotMatch(cards.textContent,/Do not show|Финансы|Не удалось/)
  assert.match(nodes['home-progress'].textContent,/0 из 1/)
  let added=false
  document.getElementById('task-add').addEventListener('click',()=>{added=true})
  cards.find(n=>n['aria-label']==='Добавить · Задача').click()
  assert.ok(added)
})
