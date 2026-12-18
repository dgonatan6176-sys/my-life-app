export const calendar=true
const sources={event:'События',reminder:'Напоминания',planner:'Планер',habits:'Привычки',finance:'Финансы',series:'Расписания',plants:'Растения',diary:'Дневник',workout:'Тренировки'}
const apis={calendar:'ModoCalendar',planner:'ModoPlanner',habits:'ModoHabits',finance:'ModoFinance',plants:'ModoGarden',growth:'ModoGrowth'}
const modes={date:'Без времени',all:'Весь день',time:'Интервал'}
const repeats={none:'Без повтора',daily:'Каждый день',weekdays:'По дням недели',weekly:'Каждую неделю',monthly:'Каждый месяц',yearly:'Каждый год',custom:'Через несколько дней'}
const weekdays=['Пн','Вт','Ср','Чт','Пт','Сб','Вс']
const pad=n=>String(n).padStart(2,'0')
const key=d=>[String(d.getFullYear()).padStart(4,'0'),pad(d.getMonth()+1),pad(d.getDate())].join('-')
const parse=s=>new Date(s+'T12:00:00')
const today=()=>key(new Date())
const format=(s,options)=>parse(s).toLocaleDateString('ru-RU',options)
const human=s=>format(s,{weekday:'short',day:'numeric',month:'long'})
const weekDay=s=>parse(s).getDay()||7
export function shift(s,n){
  const d=parse(s)
  d.setDate(d.getDate()+n)
  return key(d)
}
export function monthShift(s,n){
  const d=parse(s),day=d.getDate()
  d.setDate(1);d.setMonth(d.getMonth()+n+1);d.setDate(0)
  d.setDate(Math.min(day,d.getDate()))
  return key(d)
}
export function period(date,view,start=1){
  const first=date.slice(0,8)+'01'
  if(view==='day')return [date,date]
  if(view==='list')return [first,shift(monthShift(first,1),-1)]
  const anchor=view==='week'?date:first
  const a=shift(anchor,-((weekDay(anchor)-start+7)%7))
  const end=shift(monthShift(first,1),-1)
  return [a,view==='week'?shift(a,6):shift(end,(start+6-weekDay(end)+7)%7)]
}
export function occurs(t,s){
  if(s<t.date||t.until&&s>t.until)return false
  if(t.rule==='none')return s===t.date
  if(t.rule==='daily')return true
  if(t.rule==='weekdays')return t.days.includes(String(weekDay(s)))
  if(t.rule==='weekly')return weekDay(s)===weekDay(t.date)
  if(t.rule==='custom')return ((Date.parse(s)-Date.parse(t.date))/86400000)%Number(t.step)===0
  const start=parse(t.date),d=parse(s)
  const n=12*(d.getFullYear()-start.getFullYear())+d.getMonth()-start.getMonth()
  return (t.rule==='monthly'||t.rule==='yearly'&&n%12===0)&&monthShift(t.date,n)===s
}
export function instances(row,dates){
  const found=[]
  for(const s of dates){
    if(occurs(row.timing,s)&&!row['x_'+s])found.push({date:s,original:s,timing:row.timing,title:row.title,category:row.category,notes:row.notes})
  }
  for(const [k,v] of Object.entries(row)){
    if(k.startsWith('x_')&&v&&!v.skip&&dates.includes(v.date)&&occurs(row.timing,k.slice(2))){
      found.push({...v,original:k.slice(2),timing:v})
    }
  }
  return found
}
export const short=r=>[r.title,r.timing.date,r.category].filter(Boolean).join(' · ')
export const describe=r=>[short(r),repeats[r.timing.rule],r.notes].filter(Boolean).join(' · ')
export const versionLabel=(v,prior)=>v.deleted_at?'Удаление':prior?.deleted_at?'Восстановление':prior?'Изменение':'Создание'
export function entries(data,dates,scope,helpers={}){
  const list=[],included=new Set(dates)
  for(const [module,items] of Object.entries(data))for(const r of items){
    if(scope!=='all'&&scope!==r.scope)continue
    function add(date,type,title,category='',extra={}){
      if(included.has(date))list.push({date,type,title,category,module,row:r,...extra})
    }
    if(module==='calendar'){
      for(const event of instances(r,dates))add(event.date,r.kind,event.title,event.category,event)
    }else if(module==='planner'){
      const repeat=r.repeat?JSON.parse(r.repeat):null
      for(const date of dates){
        if(date!==r.due&&(!repeat||!occurs(repeat,date)||r.done&&date>r.due))continue
        add(date,'planner',r.title,r.category,{done:r.done||date<r.due,timing:r.time?{mode:'time',from:r.time,to:r.time}:undefined})
      }
    }
    else if(module==='habits'){
      for(const date of dates){
        if(date<r.start||!helpers.model)continue
        const p=helpers.model.progress(r,date)
        if(p.total)add(date,'habits',r.title+' · '+p.count+'/'+p.total,'',{done:p.complete})
      }
    }else if(module==='finance'||module==='series'){
      if(r.paused)continue
      const category=helpers.cat?.(r.category)||r.category
      const amount=(r.amount/100).toLocaleString('ru-RU',{maximumFractionDigits:2})
      add(r.date,module,category+' · '+(r.type==='income'?'+':'−')+amount+' ₽',category)
    }else if(module==='plants'){
      for(const w of r.waterings)add(w.date,'plants',r.name+' · Полив','Полив')
      for(const f of r.feedings)add(f.date,'plants',r.name+' · Подкормка','Подкормка')
      if(r.reminder)add(r.reminder,'plants',r.name+' · '+(r.reminderText||'Уход'),'Напоминание')
    }else if(module==='growth'&&['diary','workout'].includes(r.kind)){
      add(r.date,r.kind,r.title+(r.kind==='workout'?' · '+r.minutes+' мин':''),r.kind==='workout'?r.title:'')
    }
  }
  return list.sort((a,b)=>a.date.localeCompare(b.date)||(a.timing?.from||'').localeCompare(b.timing?.from||'')||a.title.localeCompare(b.title,'ru'))
}
// Use local calendar days, including through daylight saving changes.
export function dayProgress(tasks,habits,day,model){
 let done=0,total=0
 for(const item of tasks){
   if(item.due!==day&&(!item.repeat||item.due<day||!occurs(JSON.parse(item.repeat),day)))continue
   total++
   if(item.done||item.due>day)done++
 }
 for(const h of habits){
   if(h.start&&h.start>day)continue
   const p=model?model.progress(h,day):{total:1,complete:h.done?.[day]}
   if(p.total){total++;if(p.complete)done++}
 }
 return {done,total}
}
export function trainingWeek(rows,day){
 const days=Array.from({length:7},(_,i)=>({date:shift(day,i-6),minutes:0}))
 let sessions=0,minutes=0
 for(const r of rows){
   if(r.kind!=='workout')continue
   const d=days.find(x=>x.date===r.date)
   if(!d)continue
   const n=Number(r.minutes)||0
   d.minutes+=n;minutes+=n;sessions++
 }
 return {sessions,minutes,days}
}
export function upcoming(data,day,clock,cat){
 const dates=Array.from({length:7},(_,i)=>shift(day,i))
 return entries(data,dates,'all',{cat}).filter(e=>{
   if(e.done||e.type==='plants'&&e.category!=='Напоминание')return false
   if(e.date===day&&e.timing?.mode==='time'&&e.timing.to<clock)return false
   return true
 }).sort((a,b)=>a.date.localeCompare(b.date)||(a.timing?.from||'24:00').localeCompare(b.timing?.from||'24:00')).slice(0,3)
}
const by=id=>document.getElementById('cal-'+id)
function el(tag,cls='',text){
  const n=document.createElement(tag);n.className=cls
  if(text!==undefined)n.textContent=text
  return n
}
function button(label,fn,cls='cal-link'){
  const b=el('button',cls,label);b.type='button';b.onclick=fn
  return b
}
function options(n,values){
  const old=n.value
  n.replaceChildren(...values.map(([k,v])=>new Option(v,k)))
  if(values.some(([k])=>k===old))n.value=old
}
function field(form,name,label,value,kind='text'){
  const wrap=el('label','cal-field',label)
  const select=typeof kind==='object'
  const node=el(select?'select':kind==='textarea'?'textarea':'input','field'+(select?' field-select':''))
  if(select)options(node,Object.entries(kind))
  else if(kind!=='textarea')node.type=kind
  node.name=name;node.value=value
  wrap.append(node);form.append(wrap)
  return node
}
const access={private:'Личное',shared:'Общее'}
const defaultPrefs={first:'1',start:'08:00',end:'22:00',clock:'24'}
export function displayTime(t,prefs){
  if(!t||t.mode!=='time')return t?.mode==='all'?'Весь день':''
  function time(v){
    if(prefs.clock==='24')return v
    const h=Number(v.slice(0,2))
    return (h%12||12)+v.slice(2)+(h>=12?' PM':' AM')
  }
  return t.from===t.to?time(t.from):time(t.from)+' – '+time(t.to)
}
export async function init(repo){
  const dialog=by('dialog'),out=by('content'),screen=document.getElementById('screen-calendar')
  const storage=window.ModoData.adapters.localStorage(),prefKey='calendar.prefs.1'
  let prefs=defaultPrefs
  try{prefs={...defaultPrefs,...JSON.parse(storage.get(prefKey))}}catch{}
  let view='month',selected=today(),data={},ticket=0,unavailable=[]
  const close=()=>dialog.close()
  function head(title){
    const row=el('div','cal-line'),h=el('h2','card-title',title)
    h.id='cal-title'
    const x=button('×',close,'cal-close');x.setAttribute('aria-label','Закрыть')
    row.append(h,x);dialog.replaceChildren(row)
    if(!dialog.open)dialog.showModal()
    dialog.scrollTop=0
  }
  function settings(){
    head('Настройки календаря')
    const form=el('form','cal-form')
    const first=field(form,'first','Начало недели',prefs.first,Object.fromEntries(weekdays.map((d,i)=>[i+1,d])))
    const clock=field(form,'clock','Формат времени',prefs.clock,{12:'12 часов',24:'24 часа'})
    const start=field(form,'start','Начало дня',prefs.start,'time'),end=field(form,'end','Конец дня',prefs.end,'time')
    const error=el('p','field-error'),submit=el('button','btn btn-primary','Сохранить')
    form.append(el('p','card-text','События вне этих часов отмечаются отдельно. Настройки сохраняются на устройстве.'),error,submit)
    form.onsubmit=e=>{
      e.preventDefault()
      if(!start.value||!end.value||start.value>=end.value){error.textContent='Укажи начало раньше окончания.';return}
      const next={first:first.value,clock:clock.value,start:start.value,end:end.value}
      try{storage.set(prefKey,JSON.stringify(next));prefs=next;close();render()}catch{error.textContent='Не удалось сохранить настройки.'}
    }
    dialog.append(form)
  }
  async function commit(record,remove,focus){
    dialog.inert=true
    try{
      await repo.save(record,remove)
      if(focus){selected=focus;resetFilters()}
      close()
      await load()
    }catch{
      const err=el('p','field-error','Запись изменилась или устройство недоступно. Открой запись заново.')
      dialog.append(err);err.scrollIntoView({block:'nearest'})
    }finally{dialog.inert=false}
  }
  function editor(event,one=false){
    const old=event?.row,base=one?event:old,t=one?event.timing:old?.timing
    head(!old?'Новая запись':one?'Только этот повтор':'Изменить запись')
    const form=el('form','cal-form')
    const kind=field(form,'kind','Тип',old?.kind||'event',{event:'Событие',reminder:'Напоминание'})
    const scope=field(form,'scope','Доступ',old?.scope||'private',access)
    kind.disabled=scope.disabled=!!old
    const warning=el('p','cal-warning')
    form.append(warning)
    function warn(){
      warning.textContent=[scope.value==='shared'?'Запись увидят оба участника.':'',kind.value==='reminder'?'Напоминание в календаре, без push-уведомления.':''].filter(Boolean).join(' ')
    }
    kind.onchange=scope.onchange=warn;warn()
    const title=field(form,'title','Название',base?.title||'')
    title.required=true;title.maxLength=150
    const date=field(form,'date','Дата',one?event.date:t?.date||selected,'date')
    date.required=true;date.min='0001-01-01';date.max='9999-12-31'
    const mode=field(form,'mode','Время',t?.mode||'date',modes)
    const pair=el('div','cal-pair');form.append(pair)
    const from=field(pair,'from','С',t?.from||'09:00','time'),to=field(pair,'to','До',t?.to||'10:00','time')
    mode.onchange=()=>{pair.hidden=mode.value!=='time'};mode.onchange()
    const rule=field(form,'rule','Повторять',one?'none':t?.rule||'none',repeats)
    rule.parentNode.hidden=one
    const days=el('div','cal-days')
    weekdays.forEach((d,i)=>{
      const b=button(d,()=>b.setAttribute('aria-pressed',String(b.getAttribute('aria-pressed')!=='true')))
      b.setAttribute('aria-pressed',String((t?.days||String(weekDay(date.value))).includes(String(i+1))))
      days.append(b)
    })
    form.append(days)
    const step=field(form,'step','Интервал в днях',t?.step||'1','number')
    step.min=1;step.max=9999
    const until=field(form,'until','Повторять по дату включительно',one?'':t?.until||'','date')
    until.max='9999-12-31'
    rule.onchange=()=>{
      days.hidden=rule.value!=='weekdays'
      step.disabled=step.parentNode.hidden=rule.value!=='custom'
      until.disabled=until.parentNode.hidden=rule.value==='none'
    }
    rule.onchange()
    const category=field(form,'category','Категория',base?.category||'')
    category.maxLength=80
    const notes=field(form,'notes','Заметки',base?.notes||'','textarea')
    notes.maxLength=4000;notes.rows=3
    const err=el('p','field-error'),submit=el('button','btn btn-primary','Сохранить')
    form.append(err,submit);dialog.append(form)
    form.onsubmit=e=>{
      e.preventDefault()
      const fail=msg=>{err.textContent=msg}
      const weekdays=[...days.children].map((b,i)=>b.getAttribute('aria-pressed')==='true'?i+1:'').join('')
      if(!title.value.trim())return fail('Введите название.')
      if(!pair.hidden&&(!from.value||!to.value||from.value>=to.value))return fail('Конец интервала должен быть позже начала.')
      if(!days.hidden&&!weekdays)return fail('Выбери дни недели.')
      if(!step.disabled&&!step.value)return fail('Укажи интервал.')
      if(!until.disabled&&until.value&&until.value<date.value)return fail('Конечная дата раньше первой.')
      const timing={date:date.value,mode:mode.value,from:pair.hidden?'':from.value,to:pair.hidden?'':to.value,rule:rule.value,
        days:days.hidden?'':weekdays,step:step.disabled?'1':String(+step.value),until:until.disabled?'':until.value}
      const info={title:title.value.trim(),notes:notes.value.trim(),category:category.value.trim()}
      const record=one?{...old,['x_'+event.original]:{...timing,...info}}:
        {...old,...info,scope:scope.value,kind:kind.value,createdAt:old?.createdAt??Date.now(),timing}
      if(!one&&old){
        const orphan=Object.keys(old).filter(k=>k.startsWith('x_')&&old[k]&&!occurs(timing,k.slice(2)))
        if(orphan.length)return fail('Сначала верни изменённые повторы в расписание или сохрани их даты в серии.')
      }
      let focus=date.value
      if(timing.rule==='weekdays')while(!timing.days.includes(String(weekDay(focus))))focus=shift(focus,1)
      if(timing.until&&focus>timing.until)return fail('В этот период нет выбранных дней недели.')
      commit(record,false,focus)
    }
  }
  function details(event){
    const r=event.row,series=r.timing.rule!=='none'
    head(event.title)
    const line=[human(event.date),displayTime(event.timing,prefs),access[r.scope],event.category].filter(Boolean)
    dialog.append(el('p','card-text',line.join(' · ')))
    if(event.notes)dialog.append(el('p','cal-text',event.notes))
    const actions=el('div','cal-form')
    if(series){
      const label=repeats[r.timing.rule]+(r.timing.rule==='custom'?' · '+r.timing.step:r.timing.rule==='weekdays'?' · '+[...r.timing.days].map(n=>weekdays[n-1]).join(', '):'')
      actions.append(el('p','card-text',label+(r.timing.until?' · по '+r.timing.until:'')),
        button('Изменить этот повтор',()=>editor(event,true),'btn btn-primary'),
        button('Изменить всю серию',()=>editor(event),'btn btn-secondary'),
        button('Пропустить этот повтор',()=>{
          if(confirm('Скрыть только этот повтор?'))commit({...r,['x_'+event.original]:{skip:true}},false)
        }))
    }else actions.append(button('Изменить',()=>editor(event),'btn btn-primary'))
    actions.append(button(series?'Всю серию в корзину':'В корзину',()=>{
      if(confirm('Переместить '+(series?'всю серию':'запись')+' в корзину?'+(r.scope==='shared'?' Изменение увидят оба участника.':'')))commit(r,true)
    }))
    dialog.append(actions,repo.history(r,close))
  }
  function exceptions(){
    head('Изменённые повторы')
    let count=0
    for(const row of data.calendar||[]){
      for(const [k,v] of Object.entries(row)){
        if(!k.startsWith('x_')||!v)continue
        count++
        const box=el('div','cal-exception')
        box.append(el('p','',row.title+' · '+access[row.scope]),
          el('p','card-text',k.slice(2)+(v.skip?' · Пропущено':' → '+v.date+' · '+v.title)),
          button('Вернуть по расписанию',()=>{
            if(confirm('Вернуть исходный повтор вместо изменения?'))commit({...row,[k]:null},false,k.slice(2))
          }))
        dialog.append(box)
      }
    }
    if(!count)dialog.append(el('p','card-text','Изменённых и пропущенных повторов нет.'))
  }
  function open(event){
    const {module,row}=event
    if(module==='calendar')return details(event)
    const tab=module==='series'?'finance':module
    document.querySelector('[data-tab="'+tab+'"]').click()
    if(module==='plants')return window.ModoPlants.openCard(row.id)
    if(module==='series')return window.ModoFinance.openSchedule(row.id)
    window[apis[module]]?.openLinked?.(row.id)
  }
  function move(n){
    selected=view==='day'?shift(selected,n):view==='week'?shift(selected,n*7):monthShift(selected,n)
    render()
  }
  function eventNode(event){
    const b=button('',()=>open(event),'glass-card cal-event')
    b.dataset.type=event.type
    const t=event.timing
    let time=displayTime(t,prefs)
    if(t?.mode==='time'&&(t.from<prefs.start||t.to>prefs.end))time+=' · Вне часов дня'
    b.append(el('span','cal-caption',[time,sources[event.type],access[event.row.scope]].filter(Boolean).join(' · ')))
    b.append(el('span','cal-name',(event.done?'✓ ':'')+event.title))
    if(event.category&&['event','reminder','planner'].includes(event.type))b.append(el('small','',event.category))
    return b
  }
  function render(){
    const a=by('source').value,s=by('scope').value,c=by('category')
    const [first,last]=period(selected,view,+prefs.first),dates=[]
    for(let d=first;d<=last&&dates.length<42;d=shift(d,1))dates.push(d)
    const helpers={model:window.ModoHabits?.model,cat:window.ModoCategoryName}
    const all=entries(data,dates,s,helpers).filter(e=>!a||a===e.type)
    const cats=new Set(all.map(e=>e.category).filter(Boolean))
    if(c.value)cats.add(c.value)
    options(c,[['','Все категории'],...[...cats].sort((x,y)=>x.localeCompare(y,'ru')).map(k=>[k,k])])
    const list=all.filter(e=>!c.value||e.category===c.value)
    by('filter').textContent=a||s!=='all'||c.value?'Фильтры •':'Фильтры'
    for(const b of by('views').children){
      b.setAttribute('aria-pressed',String(b.value===view))
      b.classList.toggle('is-active',b.value===view)
    }
    out.replaceChildren()
    const frame=el('div','glass-card cal-panel'),nav=el('div','cal-line')
    const prev=button('‹',()=>move(-1),'month-step'),next=button('›',()=>move(1),'month-step')
    prev.setAttribute('aria-label','Назад');next.setAttribute('aria-label','Вперёд')
    prev.disabled=first<='0001-02-01';next.disabled=last>='9999-11-30'
    const heading=view==='day'?format(selected,{day:'numeric',month:'long',year:'numeric'}):
      view==='week'?format(first,{day:'numeric',month:'short'})+' – '+format(last,{day:'numeric',month:'short',year:'numeric'}):
      format(selected,{month:'long',year:'numeric'})
    const jump=el('label','cal-jump',heading)
    const picker=el('input')
    picker.type='date';picker.value=selected;picker.min='0001-02-01';picker.max='9999-11-30'
    picker.setAttribute('aria-label','Перейти к дате')
    picker.onchange=()=>{if(picker.value&&picker.validity.valid){selected=picker.value;render()}}
    jump.append(picker);nav.append(prev,jump,next);frame.append(nav)
    const groups=new Map(dates.map(date=>[date,[]]))
    for(const item of list)groups.get(item.date).push(item)
    const now=today()
    if(view==='month'||view==='week'){
      const grid=el('div','cal-grid')
      for(let i=0;i<7;i++)grid.append(el('small','',weekdays[(+prefs.first-1+i)%7]))
      for(const [date,events] of groups){
        const cell=button('',()=>{selected=date;render()},'cal-day')
        cell.setAttribute('aria-pressed',String(selected===date))
        cell.setAttribute('aria-label',human(date)+' · записей '+events.length)
        if(date===now)cell.setAttribute('aria-current','date')
        if(view==='month'&&date.slice(0,7)!==selected.slice(0,7))cell.classList.add('cal-muted')
        const dots=el('span','cal-dots')
        for(const type of [...new Set(events.map(e=>e.type))].slice(0,3)){
          const dot=el('i');dot.dataset.type=type;dots.append(dot)
        }
        cell.append(el('span','',Number(date.slice(8))),dots);grid.append(cell)
      }
      frame.append(grid)
    }
    out.append(frame)
    if(unavailable.length)out.append(el('p','card-text','Нет данных · '+unavailable.join(', ')))
    const range=view==='list'||view==='week'?dates:[selected]
    let count=0
    for(const date of range){
      const items=groups.get(date)||[]
      if(!items.length&&date!==selected)continue
      if(view==='list'&&!items.length)continue
      const title=el('div','cal-line cal-heading')
      if(view==='week'&&date===selected)title.classList.add('cal-selected')
      title.append(el('h2','',human(date)),el('small','',items.length||''))
      out.append(title)
      for(const item of items)out.append(eventNode(item))
      count+=items.length
      if(!items.length)out.append(el('p','card-text','На эту дату записей нет.'))
    }
    if(!count&&view==='list')out.append(el('p','card-text','В этом месяце записей нет.'))
  }
  async function load(){
    if(screen.hidden)return
    const n=++ticket,next={},missing=[]
    await Promise.all(Object.entries(apis).map(async([name,api])=>{
      try{
        const result=await window[api]?.view()
        if(result?.status!=='ok')throw Error()
        next[name]=result.items
      }catch{missing.push(({calendar:'События',growth:'Саморазвитие'})[name]||sources[name])}
    }))
    if(n!==ticket||screen.hidden)return
    next.series=window.ModoFinance?.calendarSeries?.()||[]
    data=next;unavailable=missing;render()
  }
  function resetFilters(){
    by('source').value='';by('scope').value='all';by('category').value=''
    by('filters').hidden=true;by('filter').setAttribute('aria-expanded','false')
  }
  options(by('source'),[['','Все модули'],...Object.entries(sources)])
  by('views').onclick=e=>{
    const b=e.target.closest('button')
    if(b){view=b.value;render()}
  }
  by('filter').onclick=()=>{
    by('filters').hidden=!by('filters').hidden
    by('filter').setAttribute('aria-expanded',String(!by('filters').hidden))
  }
  by('reset').onclick=()=>{resetFilters();render()}
  for(const name of ['scope','source','category'])by(name).onchange=()=>{
    if(name!=='category')by('category').value=''
    render()
  }
  by('today').onclick=()=>{selected=today();render()}
  by('settings').onclick=()=>{screen.querySelector('.module-more').open=false;settings()}
  by('exceptions').onclick=()=>{screen.querySelector('.module-more').open=false;exceptions()}
  repo.home={dayProgress,trainingWeek,upcoming,time:t=>displayTime(t,prefs)}
  repo.showDay=date=>{resetFilters();view='day';selected=date;render();load()}
  repo.openLinked=async id=>{
    const r=(await repo.view()).items.find(x=>x.id===id)
    if(!r)return
    resetFilters();selected=r.timing.date
    for(let n=0;n<7&&!occurs(r.timing,selected);n++)selected=shift(selected,1)
    await load()
    const event=instances(r,[selected])[0]
    if(event)details({...event,row:r})
    else editor({row:r})
  }
  by('add').onclick=()=>editor()
  by('add').disabled=false
  document.querySelector('[data-tab="calendar"]').addEventListener('click',load)
  for(const name of [...Object.keys(apis),'series','categories'])window.addEventListener('modo-'+name+'-change',load)
  document.addEventListener('visibilitychange',()=>{if(!document.hidden)load()})
  await load()
}
