import {connect} from './sync.js'
export async function mount(uid,rpc) {
  const db=await connect(uid,rpc)
  const bar=document.querySelector('#tasks-filter')
  const status=document.querySelector('#screen-planner .subtitle')
  const extra=document.createElement('div')
  const bin=document.createElement('details')
  const tools=document.createElement('div')
  tools.className='chips'
  bar.before(tools,extra,bin)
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
  const trash=button('Корзина',()=>{bin.open=!bin.open})
  tools.append(button('Обновить',()=>sync()),trash)
  const summary=make('summary','Скрыть корзину','card-text')
  bin.append(summary)
  const describe=(body,deleted)=>[deleted?'Удалено':'',body.title,body.notes,body.due,body.category,body.done?'Выполнено':'Активно'].filter(Boolean).join(' · ')
  const items=rows=>rows.filter(r=>!r.deleted&&!r.rejected&&!r.conflict)
    .map(r=>({...r.body,id:r.id,rev:r.rev,scope:r.shared?'shared':'private'}))
  const view=async()=>({status:'ok',items:items(await db.list())})
  let last='',running=false,again=false,timer,delay=15000,unsent=false
  status.setAttribute('role','status')
  const disconnected=()=>globalThis.navigator?.onLine===false
  function showOffline(){
    status.textContent=unsent?'Без сети · изменения на устройстве':'Без сети · сохранённые задачи'
  }
  function notify(rows){
    unsent=rows.some(db.pending)
    if(disconnected())showOffline()
    const stamp=JSON.stringify(rows.map(r=>[r.id,r.rev,r.deleted,r.rejected,!!r.conflict]))
    if(stamp===last)return
    last=stamp
    window.dispatchEvent(new Event('modo-planner-change'))
    extra.replaceChildren()
    bin.replaceChildren(summary)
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
        card.append(make('p','Выберите версию задачи целиком','card-title'),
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
        card.append(make('p',r.body.title,'card-title'),make('p',r.shared?'Общее':'Личное','card-text'),
          button('Восстановить',()=>apply('restore')))
        bin.append(card)
      }
    }
    trash.textContent='Корзина · '+count
    bin.hidden=!count
    trash.hidden=!count
  }
  async function save(task,remove){
    const {id,scope,rev,...body}=task
    await db.edit(rev?{id,rev}:null,body,remove?new Date().toISOString():null,scope==='shared')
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
      status.textContent=rows.some(r=>r.conflict)?'Нужно выбрать версию':rows.some(db.pending)?'Есть изменения на устройстве':'Синхронизировано'
      delay=rows.some(r=>db.pending(r)&&!r.conflict&&!r.rejected)?2000:15000
    }catch(e){
      status.textContent=({forbidden:'Нет доступа к задаче',session:'Войдите снова',limit:'Получен неполный список',invalid:'Проверьте данные задачи'})[e.message]||'Нет связи · изменения на устройстве'
      delay=Math.min(120000,delay*2)
    }finally{
      running=false
      timer=setTimeout(()=>{if(!document.hidden)sync()},again?100:delay)
      again=false
      notify(await db.list())
    }
  }
  status.textContent='Синхронизация…'
  notify(await db.list())
  window.addEventListener('offline',showOffline)
  document.addEventListener('visibilitychange',()=>{if(!document.hidden)sync()})
  const copy=value=>structuredClone(value)
  return {guard:{active:false},get hasPending(){return unsent},view,read:view,save,snapshot:copy,restore:copy,sync}
}
