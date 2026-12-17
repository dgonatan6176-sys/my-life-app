export const growth=true
const names={diary:'Запись',book:'Книга',goal:'Цель чтения',workout:'Тренировка'}
const statuses={planned:'В планах',reading:'Читаю',paused:'На паузе',done:'Прочитано'}
const mood=['Тяжело','Грустно','Спокойно','Хорошо','Отлично']
const labels={mood:'Настроение',health:'Самочувствие',energy:'Энергия',events:'События',reflection:'Рефлексия',author:'Автор',page:'Текущая страница',total:'Всего страниц',pages:'Страниц',books:'Книг',minutes:'Минут',km:'Километры',steps:'Шаги',sets:'Подходы',reps:'Повторения',kg:'Вес, кг',load:'Нагрузка'}
const fields={diary:['mood','health','energy','events','reflection'],book:['author','status','page','total'],goal:['books','pages'],workout:['minutes','km','steps','sets','reps','kg','load']}
const sports=['Ходьба','Бег','Силовая','Йога','Плавание','Велосипед']
const by=id=>document.getElementById('grow-'+id)
const key=d=>[d.getFullYear(),String(d.getMonth()+1).padStart(2,'0'),String(d.getDate()).padStart(2,'0')].join('-')
const today=()=>key(new Date())
const human=date=>date?new Date(date+'T12:00:00').toLocaleDateString('ru-RU',{day:'numeric',month:'short',year:'numeric'}):''
const scopeText=r=>r.scope==='shared'?'Общее':'Личное'
const sum=(list,field)=>list.reduce((v,r)=>v+Number(r[field]||0),0)
export const short=r=>[names[r.kind],r.title,human(r.date)].filter(Boolean).join(' · ')
export const versionLabel=v=>({create:'Создание',delete:'В корзину',restore:'Восстановление',patch:'Изменение'})[v.body.action]
function line(k,v){
  if(k==='status')return statuses[v]
  if(k==='mood')return mood[Number(v)-1]
  if(['km','kg','minutes','steps','sets','reps'].includes(k))return Number(v).toLocaleString('ru-RU',{maximumFractionDigits:3})+' '+({km:'км',kg:'кг',minutes:'мин',steps:'шаг.',sets:'подх.',reps:'повт.'})[k]
  return labels[k]+' · '+v+(['health','energy','load'].includes(k)?'/5':'')
}
export const describe=r=>[short(r),r.notes,...(fields[r.kind]||[]).filter(k=>r[k]).map(k=>line(k,r[k])),r.action==='patch'&&r.imageChanged?'Обновлены фото':''].filter(Boolean).join(' · ')
export function stats(kind,list){
  if(kind==='diary'){
    const rated=list.filter(r=>r.mood)
    return [['Записи',list.length],['Дни',new Set(list.map(r=>r.date)).size],['Настроение',rated.length?(sum(rated,'mood')/rated.length).toLocaleString('ru-RU',{maximumFractionDigits:1})+'/5':'—']]
  }
  if(kind==='book')return [['Книги',list.length],['Прочитано',list.filter(r=>r.status==='done').length],['Страницы',sum(list,'page')]]
  return [['Занятия',list.length],['Минуты',sum(list,'minutes')],['Км',sum(list,'km').toLocaleString('ru-RU',{maximumFractionDigits:3})]]
}
export function matches(r,q,filter){
  if(filter && (r.kind==='diary'?r.mood:r.kind==='book'?r.status:r.title)!==filter)return false
  return !q||[r.title,r.notes,r.author,r.events,r.reflection,r.date].join(' ').toLowerCase().includes(q.trim().toLowerCase())
}
function el(tag,cls='',text){
  const n=document.createElement(tag)
  n.className=cls
  if(text!==undefined)n.textContent=text
  return n
}
function button(text,fn,cls='chip'){
  const n=el('button',cls,text)
  n.type='button';n.onclick=fn
  return n
}
function options(select,values){
  select.replaceChildren()
  for(const [k,v] of values)select.add(new Option(v,k))
}
function photo(url,alt){
  const img=el('img','grow-thumb')
  img.src=url;img.loading='lazy';img.alt=alt
  return img
}
async function resize(file){
  const url=URL.createObjectURL(file)
  try{
    const img=new Image()
    img.src=url;await img.decode()
    const canvas=el('canvas'),scale=Math.min(1,1080/Math.max(img.naturalWidth,img.naturalHeight))
    for(const factor of [1,.75,.5,.3]){
      canvas.width=Math.max(1,Math.round(img.naturalWidth*scale*factor))
      canvas.height=Math.max(1,Math.round(img.naturalHeight*scale*factor))
      const ctx=canvas.getContext('2d')
      ctx.fillStyle='white';ctx.fillRect(0,0,canvas.width,canvas.height);ctx.drawImage(img,0,0,canvas.width,canvas.height)
      const data=canvas.toDataURL('image/jpeg',.78)
      if(data.startsWith('data:image/jpeg;base64,/9j/')&&data.length<=210000)return data
    }
    throw Error('size')
  }finally{URL.revokeObjectURL(url)}
}
function progress(value,total){
  const p=el('progress')
  p.max=total;p.value=Math.min(value,total)
  return p
}
export async function init(repo){
  const out=by('content'),dialog=by('dialog'),filter=by('select'),query=by('query'),scope=by('scope')
  let rows=[],kind='diary',month=today().slice(0,7),day='',calendar=false,ticket=0,limit=20
  const types=()=>[...new Set([...sports,...rows.filter(r=>r.kind==='workout'&&(!r.scope||scope.value==='all'||r.scope===scope.value)).map(r=>r.title)])]
  const close=()=>dialog.close()
  function head(title){
    const row=el('div','grow-between'),h=el('h2','card-title',title)
    h.id='grow-heading'
    const x=button('×',close,'grow-x');x.setAttribute('aria-label','Закрыть')
    row.append(h,x);dialog.replaceChildren(row)
    if(!dialog.open)dialog.showModal()
    dialog.scrollTop=0
  }
  function show(r){
    head(r.title)
    dialog.append(el('p','card-text',human(r.date)+' · '+scopeText(r)))
    for(const url of r.image)dialog.append(photo(url,r.kind==='book'?'Обложка':'Фотография'))
    if(r.notes)dialog.append(el('p','grow-text',r.notes))
    for(const k of fields[r.kind])if(r[k])dialog.append(el('p','grow-text',line(k,r[k])))
    const message=el('p','field-error')
    const remove=button('В корзину',async()=>{
      if(!confirm('Переместить запись в корзину?'+(r.scope==='shared'?' Она исчезнет у обоих участников.':'')))return
      try{await repo.save(r,true);close()}catch{message.textContent='Запись изменилась. Открой её заново.'}
    },'btn btn-secondary')
    const actions=el('div','sheet-actions')
    actions.append(remove,button('Изменить',()=>editor(r.kind,r),'btn btn-primary'))
    dialog.append(actions,message,repo.history(r,close))
  }
  function editor(type,old){
    head(names[type])
    const form=el('form','grow-form'),controls={},images=[...(old?.image||[])]
    const error=el('p','field-error');error.role='alert'
    function field(k,label,tag='input',values=null,value=''){
      const input=el(tag,'field'+(values?' field-select':''))
      const wrap=el('label','grow-field',label)
      input.name=k;controls[k]=input
      if(values)options(input,values)
      if(tag==='textarea'){input.rows=k==='notes'?5:3;input.maxLength=k==='notes'?20000:4000}
      if(tag==='input')input.maxLength=k==='title'?150:200
      input.value=old?.[k]??value
      wrap.append(input);form.append(wrap)
      return input
    }
    if(!old){
      const access=field('scope','Доступ','select',[['private','Личное · только я'],['shared','Общее · для семьи']],'private')
      const warning=el('p','grow-warning','Оба участника смогут читать, менять и удалять запись. История будет общей.'+(['diary','book'].includes(type)?' Фотографии увидят оба участника.':''))
      warning.hidden=true
      access.onchange=()=>{warning.hidden=access.value!=='shared'}
      form.append(warning)
    }else form.append(el('span','card-text',scopeText(old)))
    if(type!=='goal'){
      const title=field('title',type==='book'?'Название книги':type==='workout'?'Вид тренировки':'Заголовок · необязательно')
      title.required=type!=='diary'
      if(type==='workout'){
        const data=el('datalist');data.id='grow-types'
        for(const t of types())data.append(new Option(t,t))
        title.setAttribute('list',data.id);title.placeholder='Выбери или введи свой вид';form.append(data)
      }
    }
    if(['diary','workout'].includes(type)){
      const date=field('date','Дата','input',null,today())
      date.type='date';date.required=true;date.max=today();date.min='0001-01-01'
    }
    const number=(k,min=0,max=99999999,required=false)=>{
      const input=field(k,labels[k])
      input.type='number';input.inputMode=['km','kg'].includes(k)?'decimal':'numeric'
      input.min=min;input.max=max;input.step=input.inputMode==='decimal'?'.001':'1';input.required=required
      return input
    }
    function scale(k){
      field(k,labels[k],'select',[['','Не указано'],...mood.map((v,i)=>[String(i+1),k==='mood'?i+1+' · '+v:String(i+1)+' / 5'])])
    }
    if(type==='diary'){
      field('notes','Что хочется записать?','textarea')
      scale('mood');scale('health');scale('energy')
      field('events','События','textarea');field('reflection','Рефлексия','textarea')
    }else if(type==='book'){
      field('author','Автор')
      const status=field('status','Статус','select',Object.entries(statuses),'reading')
      const total=number('total',1,99999999,true),page=number('page',0,99999999,true)
      if(!old)page.value='0'
      function syncPage(){
        page.readOnly=['done','planned'].includes(status.value)
        if(page.readOnly)page.value=status.value==='done'?total.value:'0'
      }
      status.onchange=total.oninput=syncPage;syncPage()
      field('notes','Заметки','textarea')
    }else if(type==='goal'){
      form.append(el('p','card-text','Учитываются все книги выбранного доступа. Для страниц суммируется текущий прогресс каждой книги.'))
      number('books');number('pages')
    }else{
      number('minutes',1,1440,true)
      field('notes','Упражнения и заметки','textarea')
      for(const k of ['km','steps','sets','reps','kg'])number(k,0,['km','kg'].includes(k)?999999:99999999)
      scale('load')
    }
    const submit=el('button','btn btn-primary','Сохранить')
    submit.type='submit'
    let busy=false
    if(type==='diary'||type==='book'){
      const max=type==='book'?1:4
      const picker=el('input');picker.type='file';picker.accept='image/*';picker.multiple=max>1;picker.hidden=true
      const add=button(max===1?'Добавить обложку':'Добавить фото · до 4',()=>picker.click(),'btn btn-secondary')
      const strip=el('div','grow-gallery')
      function previews(){
        strip.replaceChildren()
        images.forEach((url,i)=>{
          const tile=button('',()=>{images.splice(i,1);previews()},'grow-tile')
          tile.setAttribute('aria-label','Убрать фото '+(i+1))
          tile.append(photo(url,''),el('span','','×'));strip.append(tile)
        })
        add.hidden=images.length>=max
      }
      picker.onchange=async()=>{
        const files=[...picker.files];picker.value=''
        if(images.length+files.length>max){error.textContent='Можно добавить ещё фото · '+(max-images.length);return}
        error.textContent='Обработка фото…';submit.disabled=add.disabled=busy=true
        try{
          for(const file of files)images.push(await resize(file))
          error.textContent=''
        }catch{error.textContent='Не удалось прочитать фото. Попробуй другое изображение.'}
        finally{submit.disabled=add.disabled=busy=false;previews()}
      }
      previews();form.append(strip,add,picker)
    }
    form.append(error,submit)
    form.onsubmit=async e=>{
      e.preventDefault()
      if(busy)return
      const data={kind:type,createdAt:old?.createdAt??Date.now(),date:old?.date||today(),notes:'',scope:old?.scope,image:images}
      if(old){data.id=old.id;data.rev=old.rev}
      for(const [k,input] of Object.entries(controls))data[k]=input.type==='number'&&input.value!==''?String(input.valueAsNumber):input.value.trim()
      function fail(text){error.textContent=text}
      if(type==='diary'){
        if(!data.title&&!data.notes&&!images.length&&!fields.diary.some(k=>data[k]))return fail('Добавь текст, фото или оценку дня.')
        data.title=data.title||'Запись в дневнике'
      }else if(type==='goal'){
        data.title='Цель чтения'
        if(!+data.books&&!+data.pages)return fail('Укажи цель по книгам или страницам.')
      }else if(!data.title)return fail('Введи название.')
      if(type==='book'&&+data.page>+data.total)return fail('Текущая страница больше объёма книги.')
      if(type==='book'&&data.page===data.total)data.status='done'
      busy=submit.disabled=true
      try{
        await repo.save(data,false)
        close()
        if(scope.value!=='all')scope.value=data.scope
        reset()
      }catch{fail('Не удалось сохранить. Проверь место на устройстве и актуальность записи.')}
      finally{busy=submit.disabled=false}
    }
    dialog.append(form)
  }
  function calendarView(list){
    const box=el('div','glass-card grow-calendar')
    const top=el('div','grow-between')
    function step(n){
      const d=new Date(month+'-01T12:00:00')
      d.setMonth(d.getMonth()+n)
      month=key(d).slice(0,7);day='';render()
    }
    const next=button('›',()=>step(1),'month-step'),prev=button('‹',()=>step(-1),'month-step')
    next.disabled=month>=today().slice(0,7)
    next.setAttribute('aria-label','Следующий месяц');prev.setAttribute('aria-label','Предыдущий месяц')
    const first=new Date(month+'-01T12:00:00')
    top.append(prev,el('span','',first.toLocaleDateString('ru-RU',{month:'long',year:'numeric'})),next)
    box.append(top)
    const grid=el('div','grow-grid'),counts=new Map()
    for(const r of list)counts.set(r.date,(counts.get(r.date)||0)+1)
    for(const d of ['Пн','Вт','Ср','Чт','Пт','Сб','Вс'])grid.append(el('span','',d))
    for(let i=0;i<(first.getDay()+6)%7;i++)grid.append(el('span'))
    for(let d=first;key(d).startsWith(month+'-');d.setDate(d.getDate()+1)){
      const date=key(d)
      const cell=button(d.getDate(),()=>{day=day===date?'':date;limit=20;render()},'')
      cell.disabled=date>today()
      cell.setAttribute('aria-label',human(date)+' · записей '+(counts.get(date)||0))
      cell.setAttribute('aria-pressed',String(day===date))
      if(counts.has(date))cell.classList.add('has-entry')
      grid.append(cell)
    }
    box.append(grid);return box
  }
  function card(r){
    const tile=button('',()=>show(r),'glass-card grow-item')
    if(r.image.length)tile.append(photo(r.image[0],r.title))
    const body=el('span','grow-body')
    const meta=kind==='book'?statuses[r.status]:human(r.date)
    body.append(el('small','',meta+' · '+scopeText(r)+(r.image.length>1?' · Фото '+r.image.length:'')),el('span','card-title',r.title))
    if(kind==='book'){
      if(r.author)body.append(el('span','card-text',r.author))
      body.append(progress(+r.page,+r.total),el('small','',r.page+' из '+r.total+' стр.'))
    }else{
      const metaFields=kind==='diary'?['mood','energy']:['minutes','km','steps']
      const lineText=metaFields.filter(k=>r[k]).map(k=>line(k,r[k])).join(' · ')
      if(lineText)body.append(el('small','grow-accent',lineText))
      if(r.notes||r.events||r.reflection)body.append(el('span','grow-preview',r.notes||r.events||r.reflection))
    }
    tile.append(body);return tile
  }
  function render(){
    out.replaceChildren()
    const active=rows.filter(r=>scope.value==='all'||scope.value===r.scope)
    const relevant=active.filter(r=>r.kind===kind)
    const searched=relevant.filter(r=>matches(r,query.value,filter.value))
    let list=searched
    if(calendar){
      out.append(calendarView(searched))
      list=searched.filter(r=>day?r.date===day:r.date.startsWith(month))
    }
    const top=el('div','grow-between')
    const title=calendar?(day?human(day):'За месяц'):query.value||filter.value?'По фильтру':'За всё время'
    top.append(el('span','card-text',title))
    if(kind==='diary')top.append(button(calendar?'Лента':'Календарь',()=>{calendar=!calendar;day='';limit=20;render()},'grow-link'))
    if(kind==='book')top.append(button('+ Цель',()=>editor('goal'),'grow-link'))
    out.append(top)
    const counters=el('div','glass-card grow-stats')
    for(const [label,value] of stats(kind,list)){
      const stat=el('span','')
      stat.append(el('strong','',value),el('small','',label))
      counters.append(stat)
    }
    out.append(counters)
    if(kind==='book'){
      for(const goal of active.filter(r=>r.kind==='goal')){
        const box=button('',()=>show(goal),'glass-card grow-goal')
        box.append(el('small','','Цель · '+scopeText(goal)))
        const books=relevant.filter(b=>b.scope===goal.scope)
        for(const [k,value] of [['books',books.filter(b=>b.status==='done').length],['pages',sum(books,'page')]]){
          if(+goal[k])box.append(el('span','',labels[k]+' · '+value+' из '+goal[k]),progress(value,+goal[k]))
        }
        out.append(box)
      }
    }
    if(!list.length){
      const empty=el('div','grow-empty')
      empty.append(el('p','card-text',relevant.length?'По выбранным условиям записей нет.':({diary:'Здесь появятся записи о твоих днях.',book:'Добавь первую книгу на полку.',workout:'Здесь появится история тренировок.'})[kind]))
      out.append(empty)
    }
    for(const r of list.slice(0,limit))out.append(card(r))
    if(list.length>limit)out.append(button('Показать ещё',()=>{limit+=20;render()},'btn btn-secondary'))
  }
  function refreshOptions(){
    const selected=filter.value
    const values=kind==='book'?Object.entries(statuses):kind==='workout'?types().map(v=>[v,v]):mood.map((v,i)=>[String(i+1),v])
    options(filter,[['',({diary:'Любое настроение',book:'Все статусы',workout:'Все виды'})[kind]],...values])
    if(values.some(([k])=>k===selected))filter.value=selected
  }
  async function load(){
    const id=++ticket
    const result=await repo.view()
    if(ticket!==id)return
    rows=result.items.sort((a,b)=>b.date.localeCompare(a.date)||b.createdAt-a.createdAt)
    refreshOptions();render()
  }
  function reset(){
    query.value='';filter.value='';limit=20;day='';month=today().slice(0,7);calendar=false
    by('search').hidden=true;by('filter').setAttribute('aria-expanded','false')
    by('filter').textContent='Фильтры';refreshOptions();render()
  }
  by('tabs').onclick=e=>{
    const current=e.target.closest('button')
    if(!current)return
    kind=current.value
    for(const node of by('tabs').children){
      node.classList.toggle('is-active',node===current)
      node.setAttribute('aria-pressed',String(node===current))
    }
    by('add').setAttribute('aria-label','Добавить · '+names[kind])
    reset()
  }
  by('filter').onclick=()=>{
    by('search').hidden=!by('search').hidden
    by('filter').setAttribute('aria-expanded',String(!by('search').hidden))
  }
  function search(){
    by('filter').textContent=query.value||filter.value?'Фильтры •':'Фильтры'
    limit=20;render()
  }
  query.oninput=filter.onchange=search
  by('reset').onclick=reset
  scope.onchange=()=>{refreshOptions();search()}
  by('add').onclick=()=>editor(kind)
  repo.openLinked=async id=>{
    await load()
    const record=rows.find(r=>r.id===id)
    if(!record)return
    by('tabs').querySelector('[value="'+(record.kind==='goal'?'book':record.kind)+'"]').click()
    scope.value=record.scope
    reset()
    show(record)
  }
  await load()
  by('add').disabled=false
  window.addEventListener('modo-growth-change',load)
  document.querySelector('[data-tab="growth"]').addEventListener('click',load)
}
