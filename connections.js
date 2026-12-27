(function(){
 'use strict'
 const modules={
   planner:['Задача','ModoPlanner'],library:['Библиотека','ModoLibrary'],
   calendar:['Календарь','ModoCalendar'],habits:['Привычка','ModoHabits'],
   plants:['Растение','ModoGarden'],finance:['Операция','ModoFinance'],growth:['Саморазвитие','ModoGrowth']
 }
 const ids=row=>new Set(Array.isArray(row.links)?row.links:row.links?row.links.split(','):[])
 const allowed=(from,to)=>to.scope==='shared'||from.scope==='private'&&to.scope==='private'
 const separate=(name,type)=>(name==='calendar'&&type==='habits')||(name==='habits'&&type==='calendar')
 function resolve(name,row,data){
   const key=name+':'+row.id
   const outgoing=ids(row),results=[]
   for(const ref of outgoing)if(separate(name,ref.split(":")[0]))outgoing.delete(ref)
   for(const [type,items] of Object.entries(data)){
     if(separate(name,type)||!Object.hasOwn(modules,type))continue
     for(const other of items){
       if(other.deleted||other.deleted_at||other.conflict||other.rejected)continue
       const ref=type+':'+other.id
       if(key===ref)continue
       const direct=outgoing.has(ref)&&allowed(row,other)
       const back=ids(other).has(key)&&allowed(other,row)
       if(!direct&&!back)continue
       outgoing.delete(ref)
       const title=type==='finance'?[other.date,window.ModoCategoryName?.(other.category)||other.category, (other.amount/100).toLocaleString('ru-RU')+' ₽'].join(' · '):other.title||other.name||other.date||modules[type][0]
       results.push({type,ref,id:other.id,title,scope:other.scope,direct,back})
     }
   }
   return {results,missing:outgoing.size}
 }
 async function read(type){
   const result=await window[modules[type][1]]?.view()
   if(result?.status!=='ok')throw Error('offline')
   return result.items
 }
 async function inspect(name,id){
   const row=(await read(name)).find(x=>x.id===id)
   if(!row)throw Error('gone')
   const needed=new Set(['library','planner'])
   for(const ref of ids(row)){
     const type=ref.split(':')[0]
     if(!separate(name,type)&&Object.hasOwn(modules,type))needed.add(type)
   }
   needed.delete(name)
   const data={}
   let failed=false
   await Promise.all([...needed].map(async k=>{
     try{data[k]=await read(k)}catch{failed=true}
   }))
   const found=resolve(name,row,data)
   found.results.sort((a,b)=>a.type.localeCompare(b.type)||a.title.localeCompare(b.title,'ru'))
   const candidates=[]
   for(const type of ['planner','library']){
     for(const source of data[type]||[]){
       if(allowed(source,row)&&!found.results.some(x=>x.ref===type+':'+source.id)&&ids(source).size<(type==='planner'?10:300))
         candidates.push({type,id:source.id,scope:source.scope,title:source.title})
     }
   }
   return {...found,failed,row,candidates}
 }
 function node(tag,cls,text){
   const n=document.createElement(tag);n.className=cls
   if(text)n.textContent=text
   return n
 }
 function panel(name,record,close,history){
   const wrap=node('div','record-footer')
   const area=node('details','record-links')
   const heading=node('summary','card-title')
   const caption=node('span','','Связи')
   heading.append(caption)
   const list=node('div','related-list'),buttons=node('div','related-actions')
   const pick=node('select','field field-select')
   pick.setAttribute('aria-label','Связать с существующей записью')
   pick.hidden=true
   const status=node('p','card-text');status.setAttribute('role','status')
   area.append(heading,list,status,pick,buttons);wrap.append(area,history)
   let request=0
   const key=name+':'+record.id
   function action(label,fn,cls='chip'){
     const b=node('button',cls,label);b.type='button'
     b.onclick=async()=>{
       b.disabled=true
       try{await fn()}catch{status.textContent='Запись недоступна. Закройте и откройте карточку заново.'}
       finally{b.disabled=false}
     }
     return b
   }
   async function navigate(type,ref,editId){
     const target=window[modules[type][1]]
     const open=ref?(type==='plants'?window.ModoPlants?.openCard:target?.openLinked):target?.createLinked
     if(!open)throw Error('not ready')
     const fresh=await inspect(name,record.id)
     if(!wrap.isConnected||!area.open)return
     const item=ref&&fresh.results.find(x=>x.ref===ref)
     if(ref&&!item){await update();return}
     if(editId&&!fresh.candidates.some(x=>x.type===type&&x.id===editId)){await update();return}
     const tab=document.querySelector('.tab[data-tab="'+type+'"]')
     if(!tab)throw Error('missing module')
     close()
     tab.click()
     await open(item?item.id:{ref:key,scope:fresh.row.scope,editId})
   }
   for(const type of ['planner','library']){
     if(name===type)continue
     buttons.append(action(type==='planner'?'+ Задача':'+ Материал',()=>navigate(type)))
   }
   async function update(){
     const ticket=++request
     try{
       const state=await inspect(name,record.id)
       if(ticket!==request||!wrap.isConnected)return
       const {results,missing,failed}=state
       caption.textContent='Связи'+(results.length?' · '+results.length:'')
       pick.replaceChildren(new Option('Связать с существующей записью',''))
       for(const [i,c] of state.candidates.entries())pick.add(new Option([modules[c.type][0],c.title].join(' · '),String(i)))
       pick.hidden=!state.candidates.length
       pick.onchange=async()=>{
         if(pick.value==='')return
         const c=state.candidates[Number(pick.value)]
         pick.value='';pick.disabled=true
         try{await navigate(c.type,null,c.id)}catch{status.textContent='Запись недоступна.'}finally{pick.disabled=false}
       }
       list.replaceChildren()
       status.textContent=failed?'Часть разделов недоступна.':missing?'Недоступных связей · '+missing:results.length?'':'Связанных записей пока нет.'
       for(const item of results){
         const b=action('',()=>navigate(item.type,item.ref),'related-open')
         const meta=[modules[item.type][0]]
         if(item.back&&!item.direct)meta.push('Ссылается сюда')
         b.append(node('small','',meta.join(' · ')),node('span','',item.title))
         list.append(b)
       }
     }catch{
       if(ticket!==request)return
       pick.hidden=true;list.replaceChildren();status.textContent='Не удалось загрузить связи.'
     }
   }
   area.ontoggle=()=>{if(area.open)return update()}
   queueMicrotask(update)
   return wrap
 }
 window.ModoLinks={panel,resolve}
})()
