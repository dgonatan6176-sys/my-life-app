export const library=true
export const kinds={note:'Заметка',idea:'Идея',list:'Список',volume:'Книга',link:'Ссылка',file:'Файл',material:'Материал',guide:'Инструкция'}
const sources={
  calendar:['Календарь','ModoCalendar'],planner:['Планер','ModoPlanner'],habits:['Привычки','ModoHabits'],finance:['Финансы','ModoFinance'],
  plants:['Растения','ModoGarden'],growth:['Саморазвитие','ModoGrowth']
}
const by=id=>document.getElementById('lib-'+id)
const scopeText=r=>r.scope==='shared'?'Общее':'Личное'
const date=n=>new Date(n).toLocaleDateString('ru-RU',{day:'numeric',month:'short',year:'numeric'})
const collator=new Intl.Collator('ru',{numeric:true,sensitivity:'base'})
export const short=r=>[kinds[r.kind],r.title,r.category].filter(Boolean).join(' · ')
export const describe=r=>[short(r),r.author,r.notes,r.url,r.tags?.join(', '),r.imageChanged&&r.action==='patch'?'Вложения изменены':''].filter(Boolean).join(' · ')
export const versionLabel=v=>({create:'Создание',delete:'В корзину',restore:'Восстановление',patch:'Изменение'})[v.body.action]
const unpack=step=>({id:step.slice(0,36),text:step.slice(37)})
export function webURL(value){
  try{
    const url=new URL(value)
    return /^https?:$/i.test(url.protocol)&&!url.username&&!url.password?url.href:''
  }catch{return ''}
}
export function tags(value){
  return [...new Set(value.split(',').map(t=>t.trim().replace(/^#+/,'').toLowerCase()).filter(Boolean))]
}
export function fileName(value){
  try{return decodeURIComponent(value.slice(0,value.indexOf(':'))).replace(/[\\/\u0000-\u001f]/g,'_')}
  catch{return 'Вложение'}
}
const types={pdf:'application/pdf',jpg:'image/jpeg',jpeg:'image/jpeg',png:'image/png',webp:'image/webp',gif:'image/gif',txt:'text/plain',mp3:'audio/mpeg',mp4:'video/mp4'}
function bytes(value){
  const encoded=value.slice(value.indexOf(':')+1)
  return Math.floor(encoded.length*3/4)-(encoded.endsWith('==')?2:encoded.endsWith('=')?1:0)
}
export function asFile(value){
  const name=fileName(value),ext=name.split('.').pop().toLowerCase()
  const type=Object.hasOwn(types,ext)?types[ext]:'application/octet-stream'
  const raw=atob(value.slice(value.indexOf(':')+1))
  const buffer=new Uint8Array(raw.length)
  for(let i=0;i<raw.length;i++)buffer[i]=raw.charCodeAt(i)
  return new File([buffer],name,{type})
}
function encode(file){
  return new Promise((resolve,reject)=>{
    const reader=new FileReader()
    reader.onerror=reject
    reader.onload=()=>resolve(encodeURIComponent(file.name)+':'+reader.result.split(',')[1])
    reader.readAsDataURL(file)
  })
}
export function selectRows(rows,{scope,kind,category,tag,favorite,query,sort}){
  const words=query.trim().toLowerCase().split(/\s+/).filter(Boolean)
  const filtered=rows.filter(r=>{
    if(scope!=='all'&&scope!==r.scope||kind&&kind!==r.kind||category&&category!==r.category||
       tag&&!r.tags.includes(tag)||favorite&&!r.favorite)return false
    if(!words.length)return true
    const text=[r.title,r.author,r.notes,r.category,kinds[r.kind],r.url,...r.tags,...r.steps.map(s=>unpack(s).text),...r.image.map(fileName)].join(' ').toLowerCase()
    return words.every(w=>text.includes(w))
  })
  return filtered.sort((a,b)=>(sort==='kind'?collator.compare(kinds[a.kind],kinds[b.kind]):
    sort==='title'?0:b[sort]-a[sort])||collator.compare(a.title,b.title))
}
function el(tag,cls='',text){
  const node=document.createElement(tag)
  node.className=cls
  if(text!==undefined)node.textContent=text
  return node
}
function button(label,fn,cls='chip'){
  const b=el('button',cls,label)
  b.type='button';b.onclick=fn
  return b
}
function options(control,entries){
  const prev=control.value
  control.replaceChildren()
  for(const [k,v] of entries)control.add(new Option(v,k))
  if(entries.some(([k])=>k===prev))control.value=prev
}
function unique(items){
  return [...new Set(items.filter(Boolean))].sort(collator.compare)
}
export function linkAllowed(scope,row){
  return row.scope==='shared'||scope==='private'&&row.scope==='private'
}
async function targets(scope){
  const result=new Map()
  await Promise.all(Object.entries(sources).map(async([name,[label,api]])=>{
    try{
      const data=await window[api]?.view()
      for(const row of data?.items||[]){
        if(!linkAllowed(scope,row))continue
        const title=name==='finance'?[row.date,window.ModoCategoryName?.(row.category)||row.category,(row.amount/100).toLocaleString('ru-RU')+' ₽'].join(' · '):row.title||row.name
        result.set(name+':'+row.id,label+' · '+title+(row.date&&name==='growth'?' · '+row.date:''))
      }
    }catch{ /* Unavailable modules keep their opaque references. */ }
  }))
  return result
}
export async function init(repo){
  const dialog=by('dialog'),content=by('content'),filters=by('filters')
  let rows=[],scope='all',favorite=false,limit=20,request=0,serial=0
  const files=[]
  function release(){for(const url of files)URL.revokeObjectURL(url);files.length=0}
  dialog.onclose=()=>{if(!dialog.open){release();serial++;dialog.replaceChildren()}}
  function head(title){
    release()
    const top=el('div','lib-head'),heading=el('h2','card-title',title)
    heading.id='lib-heading'
    const close=button('×',()=>dialog.close(),'lib-close')
    close.setAttribute('aria-label','Закрыть')
    top.append(heading,close);dialog.replaceChildren(top)
    if(!dialog.open)dialog.showModal()
    dialog.scrollTop=0
    return ++serial
  }
  function attachment(value){
    const row=el('div','lib-attachment')
    try{
      const file=asFile(value),url=URL.createObjectURL(file)
      files.push(url)
      const link=el('a','',file.name)
      link.href=url;link.rel='noopener noreferrer'
      if(file.type==='application/octet-stream')link.download=file.name
      else link.target='_blank'
      if(file.type.startsWith('image/')){
        const img=el('img');img.alt='';img.src=url;link.prepend(img)
      }
      row.append(link)
      if(navigator.canShare?.({files:[file]})){
        row.append(button('Поделиться',async()=>{
          try{await navigator.share({files:[file]})}
          catch(e){if(e.name!=='AbortError')row.append(el('small','','Не удалось открыть меню обмена.'))}
        }))
      }else if(!link.download){
        const save=el('a','chip','Скачать');save.href=url;save.download=file.name;row.append(save)
      }
    }catch{row.textContent='Не удалось прочитать вложение'}
    return row
  }
  async function save(record,remove=false){
    return repo.save({...record,modified:Date.now()},remove)
  }
  async function show(r){
    const ticket=head(r.title)
    const error=el('p','field-error')
    const info=el('div','lib-info')
    info.append(el('small','',[kinds[r.kind],scopeText(r),r.category].filter(Boolean).join(' · ')))
    function star(){
      const b=button(r.favorite?'★':'☆',async()=>{
        b.disabled=true
        try{
          const data=await save({...r,favorite:!r.favorite})
          r=data.items.find(n=>n.id===r.id)
          b.replaceWith(star())
        }catch{error.textContent='Переоткрой карточку, чтобы обновить данные.';b.disabled=false}
      },'lib-star')
      b.setAttribute('aria-label','Избранное');b.setAttribute('aria-pressed',String(r.favorite))
      return b
    }
    info.append(star());dialog.append(info,error)
    if(r.author)dialog.append(el('p','lib-text',r.author))
    if(r.notes)dialog.append(el('p','lib-text',r.notes))
    if(webURL(r.url)){
      const a=el('a','lib-url',r.url);a.href=webURL(r.url);a.target='_blank';a.rel='noopener noreferrer';dialog.append(a)
    }
    const checks=el('div','lib-checks')
    r.steps.forEach((s,i)=>{
      const {id,text}=unpack(s)
      const label=el('label'),check=el('input')
      check.type='checkbox';check.checked=!!r['tick_'+id]
      label.append(check,el('span','',r.kind==='guide'?(i+1)+'. '+text:text))
      checks.append(label)
      check.onchange=async()=>{
        dialog.inert=true
        try{
          const data=await save({...r,['tick_'+id]:check.checked})
          r=data.items.find(n=>n.id===r.id)
        }catch{check.checked=!check.checked;error.textContent='Не удалось сохранить. Открой карточку заново.'}
        finally{dialog.inert=false}
      }
    })
    dialog.append(checks)
    for(const file of r.image)dialog.append(attachment(file))
    if(r.tags.length)dialog.append(el('p','lib-tags',r.tags.map(t=>'#'+t).join(' ')))
    const refs=el('div','lib-refs')
    dialog.append(refs,el('p','card-text','Изменено · '+date(r.modified)))
    const actions=el('div','sheet-actions')
    actions.append(button('В корзину',async()=>{
      if(!confirm('Переместить материал и вложения в корзину?'+(r.scope==='shared'?' Изменение увидят оба участника.':'')))return
      try{await save(r,true);dialog.close()}catch{error.textContent='Не удалось удалить. Открой запись заново.'}
    },'btn btn-secondary'),button('Изменить',()=>editor(r),'btn btn-primary'))
    dialog.append(actions,repo.history(r,()=>dialog.close()))
    if(window.ModoLinks||!r.links.length)return
    const visible=await targets(r.scope)
    if(ticket!==serial)return
    for(const ref of r.links){
      if(!visible.has(ref)){refs.append(el('small','','Связанная запись недоступна'));continue}
      refs.append(button(visible.get(ref),async()=>{
        const [name,id]=ref.split(':')
        const fresh=await targets(r.scope)
        if(!fresh.has(ref)){error.textContent='Запись недоступна';return}
        dialog.close()
        document.querySelector('[data-tab="'+name+'"]').click()
        if(name==='plants')await window.ModoPlants.openCard(id)
        else await window[sources[name][1]].openLinked(id)
      },'lib-jump'))
    }
  }
  function editor(old,seed){
    const ticket=head(old?'Изменить материал':'Новый материал')
    const form=el('form','lib-form'),message=el('p','field-error')
    message.role='alert'
    function field(name,label,tag='input',max=150){
      const wrap=el('label','lib-field',label)
      const n=el(tag,'field'+(tag==='select'?' field-select':''))
      n.name=name
      if(tag!=='select')n.maxLength=max
      n.value=old?.[name]||''
      wrap.append(n);form.append(wrap)
      return n
    }
    let saved=false
    const fromTask=!old&&seed?.ref?.startsWith('planner:')
    const context=el('p','card-text')
    if(fromTask){
      context.setAttribute('role','status')
      context.style.overflowWrap='anywhere'
      context.textContent='Проверяем связь с задачей…'
      form.append(context)
      const taskId=seed.ref.slice('planner:'.length)
      const back=button('Отмена · вернуться к задаче',()=>dialog.close(),'btn btn-secondary')
      form.append(back)
      dialog.addEventListener('close',async()=>{
        if(saved||dialog.open||!window.ModoPlanner?.openLinked)return
        const tab=document.querySelector('.tab[data-tab="planner"]')
        if(!tab||!document.querySelector('.tab[data-tab="library"].is-active'))return
        tab.click()
        try{await window.ModoPlanner.openLinked(taskId)}catch{ /* Planner remains available. */ }
      },{once:true})
    }
    const kind=field('kind','Тип','select')
    options(kind,Object.entries(kinds));kind.value=old?.kind||(seed?'note':by('kind').value)||'note'
    kind.disabled=!!old
    const access=field('scope','Доступ','select')
    options(access,[['private','Личное · только я'],['shared','Общее · для семьи']])
    access.value=old?.scope||'private';access.disabled=!!old
    const warning=el('p','lib-warning','Оба участника увидят материал, файлы и историю и смогут менять запись.')
    form.append(warning)
    const title=field('title','Название');title.required=true
    const author=field('author','Автор','input',180)
    const url=field('url','Ссылка','input',2048)
    url.placeholder='https://';url.inputMode='url';url.autocapitalize='none'
    const notes=field('notes','Текст','textarea',30000)
    notes.rows=4
    const steps=el('div','lib-steps')
    function addStep(s){
      const row=el('div','lib-info'),input=el('input','field')
      input.maxLength=500;input.placeholder='Текст пункта';input.setAttribute('aria-label','Пункт')
      input.value=s?unpack(s).text:'';input.dataset.key=s?unpack(s).id:crypto.randomUUID()
      const del=button('×',()=>row.remove(),'lib-close')
      del.setAttribute('aria-label','Удалить пункт')
      const up=button('↑',()=>{if(row.previousElementSibling)steps.insertBefore(row,row.previousElementSibling)},'lib-close')
      up.setAttribute('aria-label','Выше')
      row.append(input,up,del);steps.append(row)
      if(!s)input.focus()
    }
    for(const s of old?.steps||[])addStep(s)
    const stepBox=el('div')
    stepBox.append(steps,button('+ Пункт',()=>addStep()))
    form.append(stepBox)
    function adapt(){
      author.parentNode.hidden=kind.value!=='volume'
      stepBox.hidden=!['list','guide'].includes(kind.value)
      if(!stepBox.hidden&&!steps.children.length)addStep()
      url.required=kind.value==='link'
    }
    kind.onchange=adapt;adapt()
    const category=field('category','Категория','input',80),categories=el('datalist')
    categories.id='lib-categories';category.setAttribute('list',categories.id)
    form.append(categories)
    const tag=field('tags','Теги через запятую','input',600)
    tag.value=old?.tags.join(', ')||''
    const fav=el('input');fav.type='checkbox';fav.checked=old?.favorite||false
    const favLabel=el('label','lib-flag','В избранное');favLabel.prepend(fav);form.append(favLabel)
    const attached=[...(old?.image||[])],fileList=el('div'),picker=el('input')
    picker.type='file';picker.multiple=true;picker.hidden=true
    const add=button('Прикрепить файлы',()=>picker.click(),'btn btn-secondary')
    form.append(fileList,picker,add,el('small','card-text','До 4 МБ на все вложения карточки.'))
    const submit=el('button','btn btn-primary','Сохранить')
    submit.type='submit'
    function fileRows(){
      fileList.replaceChildren()
      attached.forEach((value,i)=>{
        const row=el('div','lib-info'),del=button('×',()=>{attached.splice(i,1);fileRows()},'lib-close')
        del.setAttribute('aria-label','Удалить вложение')
        row.append(el('span','',fileName(value)),del);fileList.append(row)
      })
    }
    fileRows()
    picker.onchange=async()=>{
      const batch=[...picker.files];picker.value=''
      const size=attached.reduce((n,f)=>n+bytes(f),0)+batch.reduce((n,f)=>n+f.size,0)
      if(size>4*1024*1024||attached.length+batch.length>50){message.textContent='Допустимо до 50 файлов общим размером до 4 МБ.';return}
      add.disabled=submit.disabled=true
      message.textContent='Подготовка вложений…'
      try{
        const values=await Promise.all(batch.map(encode))
        attached.push(...values);fileRows();message.textContent=''
      }catch{message.textContent='Не удалось прочитать файл.'}
      finally{add.disabled=submit.disabled=false}
    }
    const links=new Set(old?.links||[])
    const linkBox=el('details','quiet-fold'),choices=el('select','field field-select'),linked=el('div')
    if(seed){links.add(seed.ref);linkBox.open=true}
    choices.setAttribute('aria-label','Связать с записью')
    linkBox.append(el('summary','','Связи с модулями'),linked,choices)
    let available=new Map(),seq=0
    function renderLinks(){
      if(fromTask){
        const label=available.get(seed.ref)
        context.textContent=access.value==='shared'&&seed.scope==='private'
          ?'Личная задача не будет связана с общим материалом.'
          :!links.has(seed.ref)?'Связь с задачей убрана.'
          :!label?'Задача недоступна. Проверьте связи перед сохранением.'
          :label+' · '+(access.value==='shared'?'Материал увидят оба участника.':seed.scope==='shared'?'Задача общая. Материал увидите только вы.':'Материал увидите только вы.')
      }
      linked.replaceChildren()
      for(const ref of links){
        const row=el('div','lib-info')
        const del=button('×',()=>{links.delete(ref);renderLinks()},'lib-close')
        del.setAttribute('aria-label','Убрать связь')
        row.append(el('span','',available.get(ref)||'Запись недоступна'),del);linked.append(row)
      }
      const free=[...available].filter(([ref])=>!links.has(ref)).sort((a,b)=>collator.compare(a[1],b[1]))
      options(choices,[['',free.length?'Выбрать запись':'Нет доступных записей'],...free])
      choices.value=''
    }
    choices.onchange=()=>{if(choices.value){links.add(choices.value);renderLinks()}}
    async function refreshAccess(){
      const n=++seq
      warning.hidden=access.value==='private'
      categories.replaceChildren(...unique(rows.filter(r=>r.scope===access.value).map(r=>r.category)).map(c=>new Option(c,c)))
      choices.disabled=true
      const result=await targets(access.value)
      if(n!==seq||serial!==ticket)return
      available=result;choices.disabled=false;renderLinks()
    }
    access.onchange=()=>{
      links.clear();linked.replaceChildren()
      if(seed&&(access.value==='private'||seed.scope==='shared'))links.add(seed.ref)
      refreshAccess()
    }
    linkBox.ontoggle=()=>{if(linkBox.open)refreshAccess()}
    refreshAccess()
    form.append(linkBox,message,submit)
    form.onsubmit=async e=>{
      e.preventDefault()
      if(submit.disabled)return
      const fail=text=>{message.textContent=text;message.scrollIntoView({block:'nearest'})}
      const record={...old,kind:kind.value,scope:access.value,title:title.value.trim(),author:author.parentNode.hidden?'':author.value.trim(),
        notes:notes.value.trim(),url:url.value.trim()?webURL(url.value.trim()):'',category:category.value.trim(),tags:tags(tag.value),
        image:attached.slice(),favorite:fav.checked,createdAt:old?.createdAt??Date.now(),links:[...links],steps:[]}
      if(!record.title)return fail('Укажи название.')
      if((url.value.trim()||kind.value==='link')&&(!record.url||record.url.length>2048))return fail('Укажи корректный адрес с https:// или http://.')
      if(kind.value==='file'&&!attached.length)return fail('Прикрепи файл.')
      if(record.tags.some(t=>t.length>80))return fail('Сократи длинные теги до 80 символов.')
      if(!stepBox.hidden){
        for(const input of steps.querySelectorAll('input')){
          if(input.value.trim())record.steps.push(input.dataset.key+':'+input.value.trim())
        }
        if(!record.steps.length)return fail('Добавь хотя бы один пункт.')
      }
      if(record.steps.length>300||record.links.length>300)return fail('До 300 пунктов и 300 связей на карточку.')
      submit.disabled=true
      try{
        await save(record)
        if(serial===ticket){const previous=scope;saved=true;dialog.close();reset();if(previous!=='all')setScope(record.scope)}
      }catch{fail('Не удалось сохранить. Проверь свободное место и открой запись заново.')}
      finally{submit.disabled=false}
    }
    dialog.append(form)
  }
  function card(r){
    const tile=el('div','glass-card lib-card')
    const main=button('',()=>show(r),'lib-main')
    main.append(el('small','',[kinds[r.kind],r.category,scopeText(r)].filter(Boolean).join(' · ')),el('span','card-title',r.title))
    const preview=r.author||r.notes||r.url||r.steps.map(s=>unpack(s).text).join(' · ')||r.image.map(fileName).join(' · ')
    if(preview)main.append(el('span','lib-preview',preview))
    const meta=[date(r.modified)]
    if(r.steps.length)meta.push('Готово '+r.steps.filter(s=>r['tick_'+unpack(s).id]).length+' из '+r.steps.length)
    if(r.image.length)meta.push('Файлы · '+r.image.length)
    if(r.links.length)meta.push('Связи · '+r.links.length)
    main.append(el('small','',meta.join('   ·   ')))
    if(r.tags.length)main.append(el('span','lib-tags',r.tags.map(t=>'#'+t).join(' ')))
    const star=button(r.favorite?'★':'☆',async()=>{
      star.disabled=true
      try{await save({...r,favorite:!r.favorite})}
      catch{star.disabled=false;star.title='Запись изменилась';await load()}
    },'lib-star')
    star.setAttribute('aria-pressed',String(r.favorite));star.setAttribute('aria-label','Избранное · '+r.title)
    tile.append(main,star);return tile
  }
  function render(){
    const values=Object.fromEntries(['kind','tag','category','sort','query'].map(k=>[k,by(k).value]))
    const result=selectRows(rows,{scope,favorite,...values})
    by('fav').textContent=favorite?'★':'☆'
    by('fav').setAttribute('aria-pressed',String(favorite))
    filters.querySelector('summary').textContent='Фильтры и сортировка'+(values.kind||values.category||values.tag||values.sort!=='modified'?' •':'')
    content.replaceChildren(...result.slice(0,limit).map(card))
    if(!result.length){
      const empty=el('div','glass-card lib-empty')
      empty.append(el('p','card-title',rows.length?'Ничего не найдено':'Здесь пока пусто'))
      empty.append(el('p','card-text',rows.length?'Измени условия поиска или сбрось фильтры.':'Нажми «+», чтобы сохранить заметку, ссылку, список или файл.'))
      if(rows.length)empty.append(button('Сбросить фильтры',reset))
      content.append(empty)
    }
    if(result.length>limit)content.append(button('Показать ещё',()=>{limit+=20;render()},'btn btn-secondary'))
  }
  function setScope(value){
    scope=value;limit=20
    for(const b of by('access').children){
      b.setAttribute('aria-pressed',String(b.value===scope))
      b.classList.toggle('is-active',b.value===scope)
    }
    const visible=rows.filter(r=>scope==='all'||r.scope===scope)
    for(const [k,label,items] of [['category','Категории',visible.map(r=>r.category)],['tag','Все теги',visible.flatMap(r=>r.tags)]]){
      options(by(k),[['',label],...unique(items).map(v=>[v,v])])
    }
    render()
  }
  function reset(){
    for(const k of ['kind','tag','category','query'])by(k).value=''
    favorite=false;by('sort').value='modified';filters.open=false;setScope('all')
  }
  async function load(){
    const n=++request
    const data=await repo.view()
    if(n!==request)return
    rows=data.items;setScope(scope)
  }
  options(by('kind'),[['','Все типы'],...Object.entries(kinds)])
  by('access').onclick=e=>{const b=e.target.closest('button');if(b)setScope(b.value)}
  by('fav').onclick=()=>{favorite=!favorite;render()}
  by('query').oninput=()=>{limit=20;render()}
  for(const k of ['kind','tag','category','sort'])by(k).onchange=()=>{limit=20;render()}
  by('reset').onclick=reset
  repo.createLinked=async seed=>{
    await load()
    const item=seed.editId&&rows.find(r=>r.id===seed.editId)
    if(!seed.editId||item)editor(item||null,seed)
  }
  repo.openLinked=async id=>{await load();const item=rows.find(r=>r.id===id);if(item)await show(item)}
  by('add').onclick=()=>editor()
  await load()
  by('add').disabled=false
  window.addEventListener('modo-library-change',load)
  document.querySelector('[data-tab="library"]').addEventListener('click',load)
}
