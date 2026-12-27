export const garden=true
// Independent event keys let two offline devices log care without replacing a list.
export function encode(plant){
  const {name:title,notes,image,createdAt,reminder='',reminderText=''}=plant
  const body={title,notes,image,createdAt,reminder,reminderText}
  if(plant.careSchedule)body.careSchedule=plant.careSchedule
  for(const [prefix,list] of [['w_',plant.waterings],['f_',plant.feedings]]){
    for(const {id,...event} of list){
      let key=prefix+id
      if(!/^[wf]_[a-zA-Z0-9_-]{1,80}$/.test(key)||key in body)key=prefix+crypto.randomUUID()
      body[key]=event
    }
  }
  return body
}
export function decode(row){
  const {id,rev,scope,title:name,notes,image,createdAt,reminder,reminderText}=row
  const plant={id,rev,scope,name,notes,image,createdAt,reminder,reminderText,waterings:[],feedings:[]}
  if(row.careSchedule)plant.careSchedule=row.careSchedule
  for(const [key,value] of Object.entries(row)){
    if(value&&/^[wf]_/.test(key))plant[key[0]==='w'?'waterings':'feedings'].push({...value,id:key.slice(2)})
  }
  return plant
}
export function describe(body,deleted){
  const care=Object.entries(body).filter(([k])=>/^[wf]_/.test(k)).map(([k,v])=>
    (k[0]==='w'?'Полив':'Подкормка')+(v?' · '+[v.date,v.fertilizer,v.note].filter(Boolean).join(' · '):' удалено'))
  return [body.title,deleted?'В корзине':'',body.notes,...(body.careSchedule?body.careSchedule.map(n=>n.label+' · '+n.date+(n.days?' · интервал '+n.days+' дн.':'')):[body.reminder,body.reminderText]),
    body.imageChanged?'Обновлено изображение':'',...care].filter(Boolean).join(' · ')
}
export function versionLabel(v){
  return ({create:'Создание',delete:'В корзину',restore:'Восстановление',patch:'Изменение'})[v.body.action]
}
export function cachedRpc(rpc){
  let cache=new Map()
  return async(action,args)=>{
    if(action!=='read'||args.p_task)return rpc(action,args)
    const previous=cache
    const p_known=Object.fromEntries([...previous].map(([id,row])=>[id,row.version]))
    const rows=await rpc(action,{...args,p_known})
    const full=rows.map(row=>{
      if(row.body)return row
      const old=previous.get(row.id)
      if(!old||old.version!==row.version)throw Error('limit')
      return {...old,server_now:row.server_now}
    })
    cache=new Map(full.map(row=>[row.id,row]))
    return full
  }
}
