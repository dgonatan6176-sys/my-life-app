import {shift,monthShift,occurs} from './calendar.js?v=3'
const rules={none:'Без повтора',daily:'Ежедневно',weekdays:'По дням недели',weekly:'Еженедельно',monthly:'Ежемесячно',yearly:'Ежегодно',custom:'Через несколько дней'}
const priorityNames={normal:'Обычный',high:'Высокий',low:'Низкий'}
const sources={habits:['Привычки','ModoHabits'],plants:['Растения','ModoGarden'],finance:['Финансы','ModoFinance'],growth:['Саморазвитие','ModoGrowth'],library:['Библиотека','ModoLibrary'],calendar:['Календарь','ModoCalendar']}
const lists={subtasks:'Подзадачи',checks:'Чек-лист'}
const lines=s=>s?s.split('\n'):[]
export function nextDue(t){
 if(!t.repeat||!t.due)return ''
 const r=JSON.parse(t.repeat)
 let d=t.due
 if(r.rule==='monthly'||r.rule==='yearly'){
   const months=(+d.slice(0,4)- +r.date.slice(0,4))*12 + Number(d.slice(5,7))-Number(r.date.slice(5,7))
   d=monthShift(r.date,months+(r.rule==='monthly'?1:12))
 }else if(r.rule==='weekdays'){
   for(let i=0;i<7;i++){d=shift(d,1);if(occurs(r,d))break}
 }else d=shift(d,r.rule==='custom'?Number(r.step):r.rule==='weekly'?7:1)
 return d.length===10&&d>t.due&&(!r.until||d<=r.until)?d:''
}
export function advance(t){
 const next=!t.done&&nextDue(t)
 if(!next)return false
 t.due=next
 for(const key of Object.keys(lists))if(t[key])t[key]=t[key].replace(/^\+/gm,'-')
 return true
}
export function allowed(scope,row){return row.scope==='shared'||scope==='private'&&row.scope==='private'}
async function targets(scope){
 const out=new Map()
 await Promise.all(Object.entries(sources).map(async ([name,[title,api]])=>{
   try{
     const data=await window[api]?.view()
     for(const r of data?.items||[]){
       if(!allowed(scope,r))continue
       const value=name==='finance'?[r.date,window.ModoCategoryName?.(r.category)||r.category,r.amount/100+' ₽'].join(' · '):r.title||r.name
       out.set(name+':'+r.id,title+' · '+value)
     }
   }catch{}
 }))
 return out
}
const el=(tag,cls,text)=>{
 const n=document.createElement(tag)
 if(cls)n.className=cls
 if(text)n.textContent=text
 return n
}
function btn(label,action){
 const b=el('button','chip',label);b.type='button';b.onclick=action;return b
}
function field(box,label,type,value){
 const wrap=el('label','pt-field',label)
 const select=typeof type==='object'
 const n=el(select?'select':type==='textarea'?'textarea':'input','field'+(select?' field-select':''))
 if(select)for(const [k,v] of Object.entries(type))n.add(new Option(v,k))
 else if(type!=='textarea')n.type=type
 n.value=value||''
 wrap.append(n);box.append(wrap)
 return n
}
function fold(box,name){
 const d=el('details','pt-fold')
 d.append(el('summary','',name));box.append(d);return d
}
export function label(t,seat){
 const who=t.scope!=='shared'?'':!t.assignee||t.assignee==='both'?'Оба':!seat?'Участник '+t.assignee:String(seat)===t.assignee?'Я':'Второй участник'
 const items=[...lines(t.subtasks),...lines(t.checks)]
 return [who,t.priority&&t.priority!=='normal'?priorityNames[t.priority]:'',t.repeat?'↻ '+rules[JSON.parse(t.repeat).rule]:'',items.length?items.filter(s=>s.startsWith('+')).length+'/'+items.length:''].filter(Boolean).join(' · ')
}
export function editor(form,old,scope,due,seat,seed){
 const task=old||{}
 const access=()=>old?old.scope:scope.value
 const box=el('div','pt-options');form.append(box)
 const pair=el('div','pt-pair');box.append(pair)
 const time=field(pair,'Время','time',task.time)
 const priority=field(pair,'Приоритет',priorityNames,task.priority||'normal')
 const who=field(box,'Исполнитель',seat?{both:'Оба',[seat]:'Я',[3-seat]:'Второй участник'}:{both:'Оба',1:'Участник 1',2:'Участник 2'},task.assignee||'both')
 const t=task.repeat?JSON.parse(task.repeat):{}
 const series=fold(box,'Повторение · '+rules[t.rule||'none'])
 const rule=field(series,'Расписание',rules,t.rule||'none')
 const days=el('div','pt-days')
 ;['Пн','Вт','Ср','Чт','Пт','Сб','Вс'].forEach((s,i)=>{
   const b=btn(s,()=>b.setAttribute('aria-pressed',String(b.getAttribute('aria-pressed')!=='true')))
   b.setAttribute('aria-pressed',String(!!t.days?.includes(String(i+1))));days.append(b)
 })
 series.append(days)
 const step=field(series,'Интервал в днях','number',t.step||'2')
 step.min=1;step.max=9999
 const until=field(series,'Последний день включительно · необязательно','date',t.until)
 const hint=el('p','card-text','После выполнения срок перейдёт на следующий повтор. Отметки пунктов сбросятся. Правка расписания действует на будущие повторы.')
 series.append(hint)
 rule.onchange=()=>{
   series.firstChild.textContent='Повторение · '+rules[rule.value]
   days.hidden=rule.value!=='weekdays';step.parentElement.hidden=rule.value!=='custom'
   hint.hidden=until.parentElement.hidden=rule.value==='none'
 }
 rule.onchange()
 const edits={}
 for(const [key,name] of Object.entries(lists)){
   const group=fold(box,name+(task[key]?' · '+lines(task[key]).length:''))
   const input=edits[key]=field(group,'Каждый пункт с новой строки','textarea',lines(task[key]).map(s=>s.slice(1)).join('\n'))
   input.rows=3;input.maxLength=3200
 }
 const refs=fold(box,'Связанные записи')
 const chosen=new Set(task.links?task.links.split(','):[])
 if(seed){chosen.add(seed.ref);refs.open=true}
 const tags=el('div','pt-links')
 const pick=field(refs,'Добавить связь',{'':'Выберите запись'})
 refs.append(tags)
 let serial=0,values=new Map()
 function draw(){
   refs.firstChild.textContent='Связанные записи · '+chosen.size
   tags.replaceChildren()
   for(const k of chosen)tags.append(btn((values.get(k)||'Недоступная запись')+' ×',()=>{chosen.delete(k);draw()}))
 }
 async function update(){
   who.parentElement.hidden=access()!=='shared'
   const n=++serial
   pick.disabled=true
   const next=await targets(access())
   if(serial!==n)return
   values=next
   pick.replaceChildren(new Option('Выберите запись',''))
   for(const [k,v] of values)pick.add(new Option(v,k))
   pick.disabled=false;draw()
 }
 scope.onchange=()=>{
   chosen.clear();tags.replaceChildren()
   if(seed&&(access()==='private'||seed.scope==='shared'))chosen.add(seed.ref)
   draw();update()
 }
 pick.onchange=()=>{if(pick.value)chosen.add(pick.value);pick.value='';draw()}
 draw();update()
 return ()=>{
   const d=due.value
   const checks={}
   for(const [key,input] of Object.entries(edits)){
     const before=lines(task[key])
     const rows=input.value.split('\n').map(s=>s.trim()).filter(Boolean)
     if(rows.length>50||rows.some(s=>s.length>150))throw Error('До 50 пунктов в списке, до 150 символов в каждом.')
     checks[key]=rows.map(s=>{
       const i=before.findIndex(x=>x.slice(1)===s)
       return i<0?'-'+s:before.splice(i,1)[0]
     }).join('\n')
   }
   if(chosen.size>10)throw Error('Выберите до 10 связанных записей.')
   if((time.value||rule.value!=='none')&&!d)throw Error('Укажите дату для времени или повтора.')
   if(d&&(!due.validity.valid||d.length!==10||+d.slice(0,4)<100))throw Error('Проверьте дату.')
   let repeat=''
   if(rule.value!=='none'){
     const r={date:d,rule:rule.value,days:days.hidden?'':[...days.children].map((b,i)=>b.getAttribute('aria-pressed')==='true'?i+1:'').join(''),step:rule.value==='custom'?String(+step.value):'1',until:until.value}
     if(!Number.isInteger(+r.step)||+r.step<1||+r.step>9999)throw Error('Интервал от 1 до 9999 дней.')
     if(r.until&&r.until<d)throw Error('Окончание повтора раньше срока задачи.')
     if(!occurs(r,d))throw Error('Дата первого срока должна входить в выбранные дни недели.')
     if(task.due===d&&t.rule===r.rule&&t.days===r.days&&t.step===r.step)r.date=t.date
     repeat=JSON.stringify(r)
   }
   return {...checks,links:[...chosen].join(','),time:time.value,priority:priority.value,assignee:access()==='shared'?who.value:'',repeat}
 }
}
export function detail(panel,task,seat,change,close){
 const box=el('div','pt-options')
 const meta=label(task,seat)
 if(meta)box.append(el('p','card-text',meta))
 for(const [key,name] of Object.entries(lists)){
   const entries=lines(task[key])
   if(!entries.length)continue
   const group=el('div','pt-group')
   group.append(el('p','card-title',name))
   entries.forEach((s,i)=>{
     const button=btn(s.slice(1),async()=>{
       const updated=entries.slice()
       updated[i]=(s[0]==='+'?'-':'+')+s.slice(1)
       button.disabled=true
       await change(key,updated.join('\n'))
       button.disabled=false
     })
     button.className='pt-item'
     button.setAttribute('aria-pressed',String(s[0]==='+'))
     group.append(button)
   })
   box.append(group)
 }
 if(task.links&&!window.ModoLinks){
   const refs=el('div','pt-links');box.append(refs)
   targets(task.scope).then(values=>{
     for(const ref of task.links.split(',')){
       if(!values.has(ref)){refs.append(el('small','','Связанная запись недоступна'));continue}
       refs.append(btn(values.get(ref),async()=>{
         if(!(await targets(task.scope)).has(ref)||!refs.isConnected)return
         const [name,id]=ref.split(':')
         close()
         document.querySelector('[data-tab="'+name+'"]').click()
         if(name==='plants')window.ModoPlants.openCard(id)
         else window[sources[name][1]].openLinked(id)
       }))
     }
   })
 }
 panel.append(box)
}
