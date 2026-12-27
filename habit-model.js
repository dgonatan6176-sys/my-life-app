export const days=['Пн','Вт','Ср','Чт','Пт','Сб','Вс']
export const dateKey=d=>[d.getFullYear(),String(d.getMonth()+1).padStart(2,'0'),String(d.getDate()).padStart(2,'0')].join('-')
export const today=()=>dateKey(new Date())
export function plan(body,key=today()){
  const stamp=Object.keys(body).filter(k=>k[0]==='s'&&k!=='start'&&k.slice(1)<=key).sort().pop()
  return stamp?body[stamp]:body['s'+body.start]
}
export function progress(body,key){
  const [week,n]=plan(body,key).split('/')
  const weekday=new Date(key+'T12:00:00').getDay()||7
  const total=key>=body.start && week.includes(String(weekday))?Number(n):0
  const marks=Array.from({length:total},(_,i)=>!!body['m'+key+'_'+(i+1)])
  const count=marks.filter(Boolean).length
  return {total,count,marks,complete:total>0&&count===total}
}
export function streak(body,key=today()){
  const d=new Date(key+'T12:00:00')
  let value=0
  for(let day=key;day>=body.start;day=dateKey(d)){
    const p=progress(body,day)
    if(p.complete)value++
    else if(day!==key&&p.total)break
    d.setDate(d.getDate()-1)
  }
  return value
}
export function scheduleLabel(body){
  const [week,n]=plan(body).split('/')
  return (week==='1234567'?'Каждый день':[...week].map(i=>days[i-1]).join(', '))+' · '+n+' в день'
}
export function describe(body,deleted){
  const count=Object.keys(body).filter(k=>k.startsWith('m')&&body[k]).length
  return [deleted?'Удалено':'',body.title,scheduleLabel(body),'Отметок за всё время · '+count].filter(Boolean).join(' · ')
}
export function versionLabel(v,prior){
  if(v.deleted_at)return 'Удаление'
  if(prior?.deleted_at)return 'Возврат из корзины'
  if(!prior)return 'Создание'
  return Object.keys(v.body).filter(k=>v.body[k]!==prior.body[k]).map(k=>{
    if(k==='title')return 'Название'
    if(k.startsWith('s'))return 'Расписание с '+k.slice(1)
    return (v.body[k]?'Отметка':'Снята отметка')+' · '+k.slice(1,11)+' · № '+k.split('_')[1]
  }).join(', ')||'Изменение'
}
export function restoreBody(head,previous){
  const body={...head,title:previous.title}
  if(plan(previous)!==plan(head))body['s'+(today()<head.start?head.start:today())]=plan(previous)
  return body
}
