import {connect} from './sync.js?v=11'
const stampText=value=>new Date(value).toLocaleString('ru-RU',{dateStyle:'medium',timeStyle:'short'})
function remaining(row,now=Date.now()){
  if(!row.base?.server_now || !row.base.deleted_at || row.base.deleted_at!==row.deleted)
    return {text:'Срок начнётся после подтверждения сервером',expired:false}
  const end=Date.parse(row.deleted)+168*3600000
  const minutes=Math.ceil((end-now-(row.clockOffset||0))/60000)
  if(minutes<=0)return {text:'Срок восстановления истёк',expired:true}
  const parts=[Math.floor(minutes/1440)+' дн.',Math.floor(minutes%1440/60)+' ч.',minutes%60+' мин.']
  return {text:'Осталось '+parts.filter(x=>!x.startsWith('0 ')).join(' ')+' · до '+stampText(end),expired:false}
}
function versionLabel(row,prior){
  if(row.deleted_at)return 'Удаление'
  if(prior?.deleted_at)return 'Возврат из корзины'
  if(!prior)return 'Создание'
  const names={title:'название',notes:'заметки',category:'категория',due:'срок',time:'время',priority:'приоритет',assignee:'исполнитель',repeat:'повторение',checks:'чек-лист',subtasks:'подзадачи',links:'связи',done:'статус',amount:'сумма',type:'тип',date:'дата'}
  const changed=Object.keys(names).filter(k=>row.body[k]!==prior.body[k])
  return changed.length?'Изменены поля · '+changed.map(k=>names[k]).join(', '):'Изменение'
}

// Shared view uses the same revision-checked actions as the module bins.
function trashRows(groups,source,scope,now=Date.now()){
  return [...groups.values()].flat()
    .filter(x=>(!source||x.source===source)&&(!scope||x.scope===scope)&&!remaining(x.row,now).expired)
    .sort((a,b)=>Date.parse(b.row.deleted)-Date.parse(a.row.deleted))
}
function registerBin(source,make){
  const root=document.getElementById?.('modo-trash')
  if(root?.tagName!=='DETAILS')return ()=>{}
  if(!root.publishBin){
    const groups=new Map()
    const title=root.querySelector('summary'),module=root.querySelector('[name=module]')
    const access=root.querySelector('[name=access]'),list=root.querySelector('.trash-list')
    const note=root.querySelector('[role=status]')
    const clear=make('button','Очистить корзину','btn btn-secondary')
    clear.type='button'
    const panel=make('dialog','','overview-add')
    panel.setAttribute('aria-label','Очистка корзины')
    const prompt=make('p','','card-text')
    const cancel=make('button','Отмена','btn btn-secondary')
    const accept=make('button','Удалить навсегда','btn btn-primary')
    cancel.type=accept.type='button'
    const actions=make('div','','sheet-actions')
    actions.style.flexWrap='wrap'
    actions.append(cancel,accept)
    panel.append(make('h2','Очистить корзину?','card-title'),prompt,actions)
    note.before(clear,panel)
    let busy=false,selection=[]
    const eligible=x=>x.row.base?.deleted_at===x.row.deleted&&x.row.deleted&&x.row.base?.version&&!x.pending
    clear.onclick=()=>{
      if(busy)return
      selection=trashRows(groups,module.value,access.value)
      if(!selection.length)return
      if(selection.length>500){note.textContent='За один раз можно удалить до 500 записей. Выберите раздел или тип доступа.';return}
      if(navigator.onLine===false||selection.some(x=>!eligible(x))){
        note.textContent='Для очистки подключитесь к интернету и дождитесь синхронизации.';return
      }
      const shared=selection.filter(x=>x.scope==='shared').length
      prompt.textContent='Записей для удаления: '+selection.length+'. '+(shared?'Общих записей: '+shared+'. Они исчезнут у обоих участников. ':'')+'История и вложения тоже будут удалены. Восстановить данные будет невозможно.'
      panel.showModal();cancel.focus()
    }
    cancel.onclick=()=>panel.close()
    accept.onclick=async()=>{
      if(busy||!panel.open)return
      const selected=selection
      panel.close()
      busy=true;note.textContent='Очищаем корзину…';draw()
      const refreshers=[...new Set(selected.map(x=>x.refresh))]
      try{
        const count=await root.emptyBin(selected.map(x=>({kind:x.kind,id:x.row.id,scope:x.scope,version:x.row.base.version,deleted:x.row.deleted})))
        if(count!==selected.length)throw Error('count')
        for(const item of selected)groups.set(item.source,groups.get(item.source).filter(x=>x.row.id!==item.row.id||x.row.deleted!==item.row.deleted))
        note.textContent='Удалено навсегда: '+count+'.'
      }catch{
        note.textContent='Очистка не подтверждена. Проверьте подключение и обновите список.'
      }finally{
        await Promise.allSettled(refreshers.map(fn=>fn()))
        busy=false;draw()
      }
    }
    let ticks=[]
    let total=0
    function draw(){
      const all=trashRows(groups,'','')
      total=all.length
      title.textContent='Корзина · '+all.length
      ticks=[]
      list.replaceChildren()
      if(!root.open)return
      const rows=trashRows(groups,module.value,access.value)
      clear.hidden=!rows.length
      clear.disabled=busy
      clear.textContent=(module.value||access.value?'Удалить по фильтру':'Очистить корзину')+' · '+rows.length
      module.disabled=access.disabled=busy
      if(!rows.length)list.append(make('p',all.length?'По этим фильтрам записей нет.':'Корзина пуста.','card-text'))
      for(const item of rows){
        const card=make('article','','trash-item')
        const time=make('p','','card-text')
        const update=()=>{time.textContent=remaining(item.row).text}
        ticks.push(update);update()
        const undo=make('button','Восстановить','chip')
        undo.type='button';undo.disabled=busy
        undo.onclick=async()=>{
          if(remaining(item.row).expired){draw();return}
          if(item.scope==='shared'&&!confirm('Вернуть общую запись для обоих участников?'))return
          undo.disabled=true
          try{
            note.textContent='Восстанавливаем…'
            note.textContent=await item.restore()
          }catch{note.textContent='Не удалось восстановить. Проверьте срок и обновите раздел.'}
          finally{undo.disabled=false}
        }
        card.append(make('p',item.source,'card-text'),
          make('p',item.title,'card-title'),time,undo)
        list.append(card)
      }
    }
    root.publishBin=(name,items)=>{
      if(!groups.has(name)){
        const option=make('option',name);option.value=name;module.append(option)
      }
      groups.set(name,items)
      draw()
    }
    root.ontoggle=module.onchange=access.onchange=()=>{note.textContent='';draw()}
    const refresh=()=>{
      if(trashRows(groups,'','').length!==total)draw()
      else ticks.forEach(t=>t())
    }
    setInterval(refresh,30000)
    document.addEventListener('visibilitychange',refresh)
  }
  return items=>root.publishBin(source,items)
}

export async function mount(uid,rpc,model=null,finance=false,catalog=false) {
  const garden=model?.garden, growth=model?.growth, library=model?.library, calendar=model?.calendar, journal=garden||growth||library||calendar
  const plans=catalog==='plans'
  const db=await connect(uid,rpc,'primary',calendar?'calendar':library?'library':growth?'growth':garden?'plants':plans?'plans':catalog?'categories':finance?'finance':model?'habits':'tasks')
  const bar=document.querySelector(calendar?'#cal-content':library?'#lib-content':growth?'#grow-content':garden?'#plants-list':plans?'#fin-plans':catalog?'#fin-category-tools':finance?'#fin-summary':model?'#habits-list':'#tasks-filter')
  const status=document.querySelector(calendar?'#screen-calendar .subtitle':library?'#screen-library .subtitle':growth?'#screen-growth .subtitle':garden?'#screen-plants .subtitle':plans?'#fin-plan-status':catalog?'#fin-category-status':finance?'#screen-finance .subtitle':model?'#screen-habits .subtitle':'#screen-planner .subtitle')
  const extra=document.createElement('div')
  const bin=document.createElement('details')
  const tools=document.createElement('div')
  tools.className='chips'
  const menu=bar.closest?.('.screen')?.querySelector('.module-tools')
  if(menu&&!catalog){
    menu.prepend(tools)
    bar.before(extra,bin)
  }else bar.before(tools,extra,bin)
  const make=(tag,text,cls='')=>{
    const e=document.createElement(tag)
    e.textContent=text;e.className=cls
    return e
  }
  const button=(label,fn)=>{
    const b=make('button',label,'chip')
    b.type='button'
    b.onclick=async()=>{
      b.disabled=true
      try {await fn()}catch{status.textContent='Не удалось сохранить. Обновите список.'}
      finally {b.disabled=false}
    }
    return b
  }
  const sourceName=calendar?'Календарь':library?'Библиотека':growth?'Саморазвитие':garden?'Растения':finance?'Финансы':model?'Привычки':'Планер'
  const publish=catalog?()=>{}:registerBin(sourceName,make)
  const trash=button('Корзина',()=>{
    bin.open=!bin.open
    if(menu&&bin.open){
      menu.parentElement.open=false
      summary.focus()
    }
  })
  if(!catalog)tools.append(button('Обновить',async()=>{
    if(finance)await Promise.all([window.ModoCategories?.sync?.(),window.ModoPlans?.sync?.()])
    await sync()
  }),trash)
  const summary=make('summary','Скрыть корзину','card-text')
  bin.append(summary)
  let timers=[]
  const tick=()=>timers.forEach(update=>update())
  if(typeof setInterval==='function')setInterval(tick,30000)
  document.addEventListener('visibilitychange',tick)
  const describe=plans?(b=>[b.type==='goal'?b.notes:'Бюджет',b.date,b.due,b.category?(window.ModoCategoryName?.(b.category)??b.category):b.type==='goal'?'Разница доходов и расходов':'Все расходы',b.amount/100+' ₽',b.offset?'Поправка '+b.offset/100+' ₽':'',b.archived?'Архив':''].filter(Boolean).join(' · ')):catalog?(b=>[b.title,b.category==='income'?'Доход':'Расход',b.notes==='archived'?'Архив':'Активна'].join(' · ')):finance?((b,deleted)=>[deleted?'Удалено':'',b.type==='income'?'Доход':'Расход',(b.amount/100).toLocaleString('ru-RU',{style:'currency',currency:'RUB'}),window.ModoCategoryName?.(b.category)??b.category,b.date,b.notes].filter(Boolean).join(' · ')):model?.describe||((body,deleted)=>[deleted?'Удалено':'',body.title,body.notes,body.due,body.time,body.category,window.ModoPlanner?.tools?.label({...body,scope:body.assignee?'shared':'private'},window.ModoPlanner.seat),body.subtasks,body.checks,body.links?'Связей: '+body.links.split(',').length:'',body.done?'Выполнено':'Активно'].filter(Boolean).join(' · '))
  const items=rows=>rows.filter(r=>(!window.ModoSolo||!r.shared)&&!r.deleted&&!r.rejected&&!r.conflict)
    .map(r=>({...r.body,id:r.id,rev:r.rev,scope:r.shared?'shared':'private'}))
    .map(item=>garden?model.decode(item):item)
  const view=async()=>({status:'ok',items:items(await db.list())})
  let last='',running=false,again=false,timer,delay=15000,unsent=false
  status.setAttribute('role','status')
  const disconnected=()=>globalThis.navigator?.onLine===false
  function showOffline(){
    if(catalog&&!unsent){status.textContent='';return}
    status.textContent=unsent?'Без сети · изменения на устройстве':'Без сети · сохранённые записи'
  }
  function notify(rows){
    if(window.ModoSolo)rows=rows.filter(r=>!r.shared)
    unsent=rows.some(db.pending)
    if(disconnected())showOffline()
    const stamp=JSON.stringify(rows.map(r=>[r.id,r.rev,r.deleted,r.rejected,!!r.conflict,!!r.base?.server_now]))
    if(stamp===last){tick();return}
    last=stamp
    window.dispatchEvent(new Event(calendar?'modo-calendar-change':library?'modo-library-change':growth?'modo-growth-change':garden?'modo-plants-change':plans?'modo-plans-change':catalog?'modo-categories-change':finance?'modo-finance-change':model?'modo-habits-change':'modo-planner-change'))
    extra.replaceChildren()
    bin.replaceChildren(summary)
    timers=[]
    const deletedItems=[]
    let count=0
    for(const r of rows){
      if(!r.deleted&&!r.conflict&&!r.rejected)continue
      const card=make('div','','glass-card')
      card.style.cssText='display:grid;gap:10px;margin:12px 0;overflow-wrap:anywhere'
      const apply=async(action)=>{
        await db.edit(r,r.body,action==='restore'?null:r.deleted,r.shared,action)
        notify(await db.list())
        sync()
      }
      if(r.conflict){
        card.append(make('p','Выберите версию записи целиком','card-title'),
          make('p','На устройстве · '+describe(r.body,r.deleted),'card-text'),
          make('p','В облаке · '+describe(r.conflict.body,r.conflict.deleted_at),'card-text'),
          button('Оставить мою',()=>apply('local')),button('Принять облачную',()=>apply('remote')))
        extra.append(card)
      }else if(r.rejected){
        card.append(make('p',describe(r.body,r.deleted),'card-title'),
          make('p','Черновик сохранён только на устройстве. Сервер отклонил запись.','card-text'),
          button('Повторить отправку',()=>apply('retry')),
          button('Удалить черновик',async()=>{
            if(confirm('Удалить локальный черновик без восстановления?')){
              await db.discardRejected(r.id,r.rev);notify(await db.list());sync()
            }
          }))
        extra.append(card)
      }else{
        count++
        const countdown=make('p','','card-text')
        const undo=button('Восстановить',async()=>{
          if(catalog||!remaining(r).expired)await apply('restore')
        })
        timers.push(()=>{
          const state=catalog?{text:r.base?.deleted_at?'Можно восстановить':'Ожидает синхронизации',expired:false}:remaining(r)
          countdown.textContent=state.text
          undo.hidden=state.expired
        })
        card.append(make('p',(growth||library||calendar)?model.short(r.body):finance?describe(r.body):r.body.title,'card-title'),countdown,undo)
        bin.append(card)
        deletedItems.push({row:r,source:sourceName,refresh:sync,pending:db.pending(r),
          kind:calendar?'calendar':library?'library':growth?'growth':garden?'plants':finance?'finance':model?'habits':'tasks',
          title:card.firstChild?.textContent||r.body.title,scope:r.shared?'shared':'private',
          restore:async()=>{
            if(remaining(r).expired)throw Error('expired')
            await db.edit(r,r.body,null,r.shared,'restore')
            notify(await db.list())
            await sync()
            const latest=(await db.list()).find(x=>x.id===r.id)
            if(!latest||latest.deleted||latest.conflict||latest.rejected)return 'Проверьте запись в разделе «'+sourceName+'». Возможно, срок истёк.'
            return db.pending(latest)?'Запрос сохранён на устройстве. При подключении сервер проверит срок.':'Восстановлено · '+sourceName
          }})
      }
    }
    publish(deletedItems)
    trash.textContent='Корзина · '+count
    bin.hidden=!count
    trash.hidden=!count
    tick()
  }
  function history(task,close){
    const section=make('details','')
    const heading=make('summary','История изменений','card-title')
    heading.style.cssText='cursor:pointer;padding:16px 0'
    const content=make('div','')
    section.append(heading,content)
    let ticket=0
    section.ontoggle=async()=>{
      const request=++ticket
      content.replaceChildren()
      if(!section.open)return
      const note=make('p','Загружаем версии…','card-text')
      content.append(note)
      if(disconnected()){note.textContent='Для просмотра истории подключитесь к интернету.';return}
      try{
        const versions=await rpc('read',{p_task:task.id})
        const local=(await db.list()).find(r=>r.id===task.id)
        if(request!==ticket||!section.isConnected)return
        if(!versions.length){note.textContent='В облаке пока нет доступных версий.';return}
        versions.sort((a,b)=>b.version-a.version)
        const head=versions[0]
        const ready=local && local.rev===task.rev && !db.pending(local) &&
          !local.conflict && !head.deleted_at && local.base.version===head.version
        note.textContent=journal?'Изменения от новых к старым':ready?model?'Можно вернуть название и расписание. Отметки сохранятся.':'При восстановлении появится новая версия. Предыдущие останутся в истории.':
          'Дождитесь синхронизации и откройте запись заново.'
        versions.forEach((v,i)=>{
          const card=make('div','','glass-card')
          card.style.cssText='display:grid;gap:8px;margin:12px 0;overflow-wrap:anywhere'
          card.append(make('p','№ '+v.version+(i===0?' · Текущая':'')+(window.ModoSolo?'':' · '+(v.changed_by===uid?'Вы':'Второй участник')),'card-title'),
            make('p',stampText(v.changed_at)+' · '+(model?.versionLabel||versionLabel)(v,versions[i+1]),'card-text'),
            make('p',describe(v.body,v.deleted_at),'task-notes'))
          const different=journal?false:finance?['type','amount','category','date','notes'].some(k=>v.body[k]!==head.body[k]):model?v.body.title!==head.body.title||model.plan(v.body)!==model.plan(head.body):['title','notes','category','due','done','time','priority','assignee','repeat','checks','subtasks','links'].some(k=>v.body[k]!==head.body[k])
          if(i && ready && !v.deleted_at && different){
            const feedback=make('p','','card-text')
            const restore=button('Восстановить версию № '+v.version,async()=>{
              if(!confirm('Вернуть содержимое версии № '+v.version+'?'+(local.shared?' Изменения увидят оба участника.':'')))return
              try{
                await db.restoreVersion(task,head.version,model?{...v,body:model.restoreBody(head.body,v.body)}:v)
                close()
                notify(await db.list())
                sync()
              }catch(e){
                feedback.textContent=['stale','conflict'].includes(e.message)?
                  'Запись изменилась. Откройте её заново.':'Ответ не получен. Проверьте историю после подключения.'
                sync()
              }
            })
            card.append(restore,feedback)
          }
          content.append(card)
        })
      }catch{note.textContent='Не удалось загрузить историю. Закройте и снова откройте список версий.'}
    }
    if(!catalog&&window.ModoLinks){
      const type=calendar?'calendar':library?'library':growth?'growth':garden?'plants':finance?'finance':model?'habits':'planner'
      return window.ModoLinks.panel(type,task,close,section)
    }
    return section
  }
  if(finance)window.addEventListener('modo-category-labels',async()=>{last='';notify(await db.list())})
  async function save(task,remove){
    const {id,scope,rev,...body}=task
    if(window.ModoSolo&&scope==='shared')throw Error('forbidden')
    await db.edit(rev?{id,rev}:null,garden?model.encode(task):body,remove?new Date().toISOString():null,scope==='shared')
    const rows=await db.list()
    notify(rows)
    sync()
    return {ok:true,items:items(rows)}
  }
  async function sync(){
    if(disconnected()){showOffline();return}
    if(running){again=true;return}
    running=true;clearTimeout(timer)
    try{
      const rows=await db.sync()
      status.textContent=catalog&&!rows.some(r=>db.pending(r)||r.conflict||r.rejected)?'':rows.some(r=>r.conflict)?'Нужно выбрать версию':rows.some(db.pending)?'Есть изменения на устройстве':'Синхронизировано'
      delay=rows.some(r=>db.pending(r)&&!r.conflict&&!r.rejected)?2000:15000
    }catch(e){
      status.textContent=({forbidden:'Нет доступа к записи',session:'Войдите снова',limit:'Получен неполный список',invalid:'Проверьте данные записи'})[e.message]||'Нет связи · изменения на устройстве'
      delay=Math.min(120000,delay*2)
    }finally{
      running=false
      timer=setTimeout(()=>{if(!document.hidden)sync()},again?100:delay)
      again=false
      notify(await db.list())
    }
  }
  status.textContent=catalog?'':'Синхронизация…'
  notify(await db.list())
  window.addEventListener('offline',showOffline)
  document.addEventListener('visibilitychange',()=>{if(!document.hidden)sync()})
  const copy=value=>structuredClone(value)
  return {guard:{active:false},get hasPending(){return unsent},view,read:view,save,snapshot:copy,restore:copy,sync,history}
}
