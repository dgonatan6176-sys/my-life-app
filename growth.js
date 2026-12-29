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
export async function init(repo,shelfRpc){
  const out=by('content'),dialog=by('dialog'),filter=by('select'),query=by('query'),scope=by('scope')
  let rows=[],kind='diary',month=today().slice(0,7),day='',calendar=false,ticket=0,limit=20
  const screen=out.closest('.screen'),heading=screen.querySelector('h1'),storage=window.ModoData.adapters.localStorage()
  const shelfKey=k=>['order','turns','lights'].includes(k)||/^book\.\d{10,16}$/.test(k)
  const local=(k,fallback)=>{try{return JSON.parse(storage.get('studio.'+k))??fallback}catch{return fallback}}
  const known={},memory=new Map()
  const get=(k,fallback)=>memory.has(k)?structuredClone(memory.get(k)):local(k,fallback)
  const notice=el('small','card-text')
  notice.setAttribute('role','status');notice.hidden=true
  screen.querySelector('.grow-tools').after(notice)
  let running=false,repeat=false,needsRender=false
  function cache(k,v){
    try{storage.set('studio.'+k,JSON.stringify(v));memory.delete(k)}
    catch{memory.set(k,structuredClone(v));throw Error('quota')}
  }
  function put(k,v){
    try{
      if(shelfKey(k)){
        const jobs=local('queue',{}),prior=get(k,k==='order'?[]:{})
        const job={token:crypto.randomUUID()}
        if(k==='order')job.remove=[...new Set([...(jobs[k]?.remove||[]),...prior.filter(id=>!v.includes(id))])].filter(id=>!v.includes(id))
        if(k==='turns')job.keys=[...new Set([...(jobs[k]?.keys||[]),...Object.keys(v).filter(id=>prior[id]!==v[id])])]
        jobs[k]=job
        cache(k,v);cache('queue',jobs);delete known[k];syncShelf()
      }else cache(k,v)
      return true
    }catch{alert('Недостаточно места для сохранения. Освободи место и повтори.');return false}
  }
  async function syncShelf(){
    if(!shelfRpc)return
    if(running){repeat=true;return}
    running=true
    try{
      if(!local('imported',false)){
        const jobs=local('queue',{})
        for(const key of storage.keys()){
          if(!key.startsWith('studio.'))continue
          const k=key.slice(7)
          if(shelfKey(k)&&!jobs[k]&&local(k,null)!==null)jobs[k]={token:crypto.randomUUID(),import:true}
        }
        cache('queue',jobs);cache('imported',true)
      }
      const jobs=Object.entries(local('queue',{}))
      if(jobs.length){
        notice.classList.add('shelf-saving');notice.hidden=false;notice.textContent='Синхронизация полки…'
        let next=0
        async function send(){
          while(next<jobs.length){
            const [k,job]=jobs[next++]
            let value=get(k,null)
            if(k==='turns'&&job.keys)value=Object.fromEntries(job.keys.map(id=>[id,value[id]]))
            await shelfRpc('write',{p_key:k,p_value:value,p_import:!!job.import,p_removed:job.remove||[]})
            const remaining=local('queue',{})
            if(remaining[k]?.token===job.token){delete remaining[k];cache('queue',remaining)}
            delete known[k]
          }
        }
        const sent=await Promise.allSettled([send(),send(),send()])
        if(sent.some(x=>x.status==='rejected'))throw Error('pending')
      }
      const updates=await shelfRpc('read',{p_known:known})
      for(const {k,v,rev} of updates){
        if(!shelfKey(k)||local('queue',{})[k])continue
        if(JSON.stringify(get(k,null))!==JSON.stringify(v)){
          try{cache(k,v)}catch{}
          needsRender=true
        }
        known[k]=rev
      }
      notice.hidden=true
      if(needsRender&&!dialog.open&&!arrange){needsRender=false;render()}
    }catch{
      notice.classList.remove('shelf-saving');notice.hidden=false;notice.textContent='Полка не синхронизирована. Повторим при подключении.'
    }finally{running=false;if(repeat){repeat=false;syncShelf()}}
  }
  const colors=['#365b50','#9b503d','#6c565d','#87612e','#425042','#635471','#aa674e','#433b36']
  const media={paper:'Бумажная',digital:'Электронная',audio:'Аудиокнига'}
  const meta=r=>get('book.'+r.createdAt,{format:'paper',color:colors[Math.abs(Number(r.createdAt)||0)%colors.length]})
  const namesOfSports=()=>get('sports',[])
  let landing=true,arrange=false,picked=''
  const legacyFace=get('face',false)
  const nav=button('Дневник',()=>landing?go('diary'):front(),'studio-nav')
  heading.parentElement.append(nav)
  function go(type){by('tabs').querySelector('[value="'+type+'"]').click()}
  function front(){landing=true;arrange=false;picked='';reset();screen.scrollTop=0}
  function woodWall(){
    if(screen.style.getPropertyValue('--timber'))return
    const canvas=el('canvas'),w=canvas.width=720,h=canvas.height=1080
    const ctx=canvas.getContext('2d'),pixels=ctx.createImageData(w,h)
    let seed=18277
    function rand(){seed=(Math.imul(1664525,seed)+1013904223)>>>0;return seed/4294967296}
    for(let plank=0;plank<4;plank++){
      const grain=Array.from({length:512},()=>rand()-.5)
      const knotX=36+rand()*108,knotY=180+rand()*720
      const tone=[0,-9,5,-4][plank]
      for(let y=0;y<h;y++){
        const angle=y*2*Math.PI/h,wave=4*Math.sin(angle+plank)+1.3*Math.sin(3*angle)+.4*Math.cos(8*angle)
        for(let x=0;x<180;x++){
          const i=(y*w+180*plank+x)*4,u=x-knotX,v=(y-knotY)*.41,r=Math.sqrt(u*u+v*v)
          const bent=x+wave+u*26/(r+4)*Math.exp(-r/38)+.25*rand()
          const ring=.5+.5*Math.sin(bent*.42+2*Math.sin(.08*bent)+plank)
          const seam=x===0?-94:x===1?-53:x===2?-16:x===178?15:x===179?-40:0
          const light=tone+seam+grain[Math.floor(2*bent)&511]*11+grain[Math.floor(.47*bent)&511]*9+rand()*10-5-11*ring**5+4*Math.cos(.09*bent)+3*Math.sin(angle*4+x*.04)-Math.exp(-r/11)*(44+19*Math.cos(r*1.45))
          pixels.data[i]=202+light;pixels.data[i+1]=161+light;pixels.data[i+2]=122+light*.88;pixels.data[i+3]=255
        }
      }
    }
    ctx.putImageData(pixels,0,0)
    screen.style.setProperty('--timber','url("'+canvas.toDataURL('image/jpeg',.88)+'")')
  }
  function chrome(){
    if(!landing&&kind==='book')woodWall()
    screen.classList.toggle('folio-open',!landing&&kind==='book')
    by('tabs').hidden=true
    scope.parentElement.querySelector('.book-tools')?.remove()
    scope.parentElement.hidden=landing
    by('add').hidden=landing
    heading.textContent=landing?'Саморазвитие':({book:'Книги',workout:'Тренировки',diary:'Дневник'})[kind]
    nav.textContent=landing?'Дневник':'‹ Назад'
  }
  function minutes(){return sum(rows.filter(r=>r.kind==='workout'&&r.date===today()),'minutes')}
  function dial(){
    const goal=get('goal',45),n=minutes(),ratio=Math.min(n/goal,1)
    const ring=el('div','studio-ring')
    ring.innerHTML='<svg viewBox="0 0 200 200" aria-hidden="true"><circle cx="100" cy="100" r="84" stroke="#ffffff24"/><circle class="studio-fill" cx="100" cy="100" r="84" stroke="#d5ecab" pathLength="100" stroke-dasharray="100" stroke-dashoffset="'+(100-ratio*100)+'"/></svg>'
    const value=el('div');value.append(el('strong','',n),el('span','','из '+goal+' мин'))
    ring.append(value);return ring
  }
  // Source rectangle in shelf-objects.png and display width on the shelf.
  const art={
 "Журавлики":[0,0,1024,1536,62],
 "Ваза": [
  14,
  0,
  237,
  248,
  81
 ],
 "Свеча": [
  286,
  39,
  182,
  200,
  49
 ],
 "Часы": [
  502,
  50,
  248,
  192,
  71
 ],
 "Ёлка": [
  777,
  0,
  209,
  249,
  92
 ],
 "Подарки": [
  1020,
  22,
  222,
  226,
  69
 ],
 "Кактус": [
  44,
  262,
  165,
  240,
  46
 ],
 "Папоротник": [
  227,
  258,
  274,
  243,
  87
 ],
 "Тюльпаны": [
  503,
  254,
  242,
  248,
  82
 ],
 "Кот": [
  749,
  305,
  266,
  181,
  86
 ],
 "Сова": [
  1052,
  258,
  148,
  243,
  45
 ],
 "Глобус": [
  29,
  504,
  198,
  241,
  69
 ],
 "Луна": [
  287,
  509,
  183,
  236,
  55
 ],
 "Лампа": [
  527,
  503,
  196,
  241,
  74
 ],
 "Кофе": [
  753,
  551,
  230,
  167,
  57
 ],
 "Фотоаппарат": [
  1004,
  537,
  250,
  176,
  68
 ],
 "Песочные часы": [
  61,
  753,
  129,
  237,
  38
 ],
 "Пейзаж": [
  254,
  764,
  242,
  211,
  78
 ],
 "Скрипка": [
  553,
  748,
  147,
  244,
  56
 ],
 "Кристаллы": [
  759,
  766,
  230,
  214,
  58
 ],
 "Флакон": [
  1039,
  749,
  180,
  241,
  42
 ],
 "Снеговик": [
  26,
  996,
  210,
  249,
  66
 ],
 "Снежный шар": [
  266,
  1001,
  209,
  241,
  65
 ],
 "Венок": [
  490,
  995,
  256,
  251,
  79
 ],
 "Пряничный домик": [
  750,
  1005,
  241,
  229,
  79
 ],
 "Олень": [
  1037,
  994,
  193,
  248,
  68
 ]
}
  const festive=new Set(["Ёлка","Подарки","Снеговик","Снежный шар","Венок","Пряничный домик","Олень"])
  function decor(name){
    const [x,y,w,h,size]=art[name]
    const n=el('span','studio-object'),item=el('span','shelf-miniature')
    n.style.setProperty('--mini-width',size+'px')
    item.style.aspectRatio=w+' / '+h
    if(name==='Журавлики'){
      n.classList.add('paper-mobile')
      n.append(item)
      return n
    }
    const feet={'Ваза':1,'Свеча':10,'Часы':2,'Ёлка':2,'Подарки':2,'Кактус':1,'Папоротник':4,'Тюльпаны':3,'Кот':6,'Сова':3,'Глобус':2,'Луна':3,'Лампа':3,'Кофе':3,'Фотоаппарат':4,'Песочные часы':4,'Пейзаж':8,'Скрипка':4,'Кристаллы':7,'Флакон':4,'Снеговик':4,'Снежный шар':5,'Венок':8,'Пряничный домик':5,'Олень':5}
    n.style.setProperty('--foot',((feet[name]||0)*size/w).toFixed(2)+'px')
    item.style.backgroundSize=(125400/w)+'% '+(125400/h)+'%'
    item.style.backgroundPosition=(100*x/(1254-w))+'% '+(100*y/(1254-h))+'%'
    if(name==='Свеча')item.classList.add('candle-lit')
    if(name==='Кофе')item.classList.add('cup-steam')
    n.append(item)
    return n
  }
  function fitBook(node,url,title){
    const img=photo(url,title)
    img.onload=()=>{node.style.aspectRatio=img.naturalWidth+' / '+img.naturalHeight}
    node.classList.add('photo-book');node.append(img)
  }
  function cover(r,wide){
    const m=meta(r),node=el('span',wide?'studio-cover':'studio-spine')
    node.style.backgroundColor=m.color
    const url=wide?r.image?.[0]:m.spine
    if(url)fitBook(node,url,r.title)
    else node.append(el('span','',r.title))
    return node
  }
  function dashboard(){
    const books=rows.filter(r=>r.kind==='book'),wrap=el('div','studio-hub')
    const library=button('',()=>go('book'),'studio-door studio-library'),gym=button('',()=>go('workout'),'studio-door studio-gym')
    const sample=el('span','studio-sample')
    const demo=['Поэзия','Сад','Искусство','Проза','Атлас'].map((title,i)=>({title,createdAt:i,image:[]}))
    for(const r of (books.length?books:demo).slice(0,5))sample.append(cover(r,false))
    sample.append(decor('Ваза'))
    library.append(el('b','','Книги'),el('small','',books.length?'На полке · '+books.length+'   /   Читаю · '+books.filter(r=>r.status==='reading').length:'Собрать свою полку'),sample)
    gym.append(el('b','','Тренировки'),el('small','','Сегодня · '+Math.round(minutes()/get('goal',45)*100)+'% цели'),dial())
    for(const b of [library,gym]){
      const arrow=el('span','studio-arrow')
      arrow.innerHTML='<svg width="22" height="22" viewBox="0 0 24 24" aria-hidden="true"><path d="M5 19L18 6M6.5 6H18v11.5" fill="none" stroke="currentColor" stroke-width="1.9" stroke-linecap="round" stroke-linejoin="round"/></svg>'
      b.append(arrow)
    }
    wrap.append(library,gym);out.append(wrap)
  }
  function configure(){
    head('Моя активность')
    const form=el('form','grow-form'),goal=el('input','field'),sportsList=el('textarea','field')
    goal.type='number';goal.min=1;goal.max=1440;goal.required=true;goal.value=get('goal',45)
    sportsList.rows=6;sportsList.placeholder='Пилатес\nБег\nПлавание';sportsList.value=namesOfSports().join('\n')
    for(const [title,node] of [['Цель на день, мин',goal],['Мои тренировки · по одной в строке',sportsList]]){
      const label=el('label','grow-field',title);label.append(node);form.append(label)
    }
    form.append(el('small','card-text','Настройки сохраняются на этом устройстве.'),el('button','btn btn-primary','Сохранить'))
    form.onsubmit=e=>{e.preventDefault();const values=[...new Set(sportsList.value.split('\n').map(t=>t.trim()).filter(Boolean))]
      if(values.some(t=>t.length>150))return alert('Сократи название до 150 символов.')
      if(put('goal',Number(goal.value))&&put('sports',values)){close();reset()}}
    dialog.append(form)
  }
  function activity(){
    const panel=el('div','studio-activity'),copy=el('div')
    copy.append(el('small','','АКТИВНОСТЬ СЕГОДНЯ'),el('strong','',minutes()>=get('goal',45)?'Цель достигнута':'Ещё '+(get('goal',45)-minutes())+' мин'),button('Цель и виды',configure,'studio-config'))
    panel.append(copy,dial());out.append(panel)
    const row=el('div','studio-actions')
    for(const name of namesOfSports())row.append(button('+ '+name,()=>editor('workout',null,name)))
    if(!row.children.length)row.append(button('＋ Мои виды тренировок',configure))
    out.append(row,button('Добавить тренировку',()=>editor('workout'),'btn btn-primary'))
  }
  let rackObserver
  function shelf(books){
    const controls=el('div','studio-actions')
    const all=rows.filter(r=>r.kind==='book')
    const order=get('order',[]).filter(id=>id.startsWith('orn:')||all.some(b=>b.id===id))
    for(const r of all)if(!order.includes(r.id))order.push(r.id)
    const rack=el('div','studio-rack')
    rack.classList.toggle('fairy',get('lights',true))
    const save=()=>{put('order',order);picked='';render()}
    controls.append(button(arrange?'Готово':'Расставить',()=>{arrange=!arrange;picked='';render()}),button('＋ Декор',()=>{
      head('На полку')
      const tabs=el('div','orn-tabs'),opts=el('div','studio-actions orn-grid')
      const on=get('lights',true)
      const toggle=button(on?'Выключить гирлянды':'Включить гирлянды',()=>{put('lights',!on);close();render()},'btn btn-secondary')
      function group(winter){
        opts.replaceChildren()
        for(const [i,b] of [...tabs.children].entries())b.setAttribute('aria-pressed',String(!!i===winter))
        for(const name of Object.keys(art)){
          if(festive.has(name)!==winter)continue
          const b=button(name,()=>{order.push('orn:'+name+':'+Date.now());close();save()},'studio-orn')
          b.prepend(decor(name));opts.append(b)
        }
        opts.scrollTop=0;dialog.scrollTop=0
      }
      tabs.append(button('Для дома · 19',()=>group(false)),button('Новый год · 7',()=>group(true)))
      dialog.append(tabs,opts,toggle);group(false)

    }))
    controls.classList.add('book-tools')
    scope.parentElement.append(controls)
    const frame=el('div','cabinet-frame')
    frame.setAttribute('aria-hidden','true')
    frame.append(el('div','cabinet-interior'))
    rack.append(frame)
    const turns=get('turns',{})
    const wide=r=>turns[r.id]??(legacyFace||!!(r.image?.[0]&&!meta(r).spine))
    rack.dataset.edit=String(arrange)
    // The shelf RPC merges boolean flags individually, including each book's orientation.
    const poses=['left','right','flat']
    const pose=id=>{
      const saved=poses.find(p=>turns['pose:'+p+':'+id])||'up'
      // Older layouts may contain a tilt on a face-out book.
      if((saved==='left'||saved==='right')&&map.has(id)&&wide(map.get(id)))return 'up'
      return saved
    }
    const map=new Map(books.map(r=>[r.id,r])),tiles=new Map()
    const bar=el('div','placement'),motion=new Map()
    const reduced=matchMedia('(prefers-reduced-motion: reduce)')
    if(arrange)out.append(bar)
    function paint(tile,r){
      tile.replaceChildren(cover(r,pose(r.id)!=='flat'&&wide(r)))
    }
    function tools(){
      bar.replaceChildren()
      for(const [id,t] of tiles)t.classList.toggle('picked',id===picked)
      const r=map.get(picked)
      if(!r){
        bar.append(el('small','card-text',picked?'Выбери предмет для обмена':'Перетащи предмет или выбери книгу для настройки'))
        if(picked)bar.append(button('Убрать декор',()=>{order.splice(order.indexOf(picked),1);save()}))
        return
      }
      const set=p=>{
        for(const key of poses)turns['pose:'+key+':'+picked]=key===p
        put('turns',turns)
        animate(()=>{paint(tiles.get(picked),r);layout()})
        tools()
      }
      const pos=pose(picked)
      const face=button(pos==='flat'?'Обложкой':wide(r)?'Корешком':'Обложкой',()=>{
        turns[picked]=pos==='flat'||!wide(r)
        set('up')
      })
      bar.append(face)
      for(const [key,label] of [['left','Влево'],['up','Ровно'],['right','Вправо'],['flat','Лёжа']]){
        if(pos!=='flat'&&wide(r)&&(key==='left'||key==='right'))continue
        const b=button(label,()=>set(key))
        b.setAttribute('aria-pressed',String(pos===key))
        bar.append(b)
      }
      const hint=pos==='flat'?'Соседние лежащие книги собираются в стопку до 5 штук.':
        wide(r)?'Чтобы наклонить книгу, поверни её корешком.':
        pos!=='up'&&!tiles.get(picked).closest('.book-pair')?'Для наклона поставь рядом вертикальную книгу.':'Выбери второй предмет для обмена местами.'
      bar.append(el('small','card-text',hint))
    }
    function rects(){
      return new Map([...tiles].map(([id,t])=>[id,t.getBoundingClientRect()]))
    }
    function animate(change,from=rects()){
      for(const a of motion.values())a.cancel()
      motion.clear()
      change()
      if(reduced.matches)return
      const after=rects()
      for(const [id,t] of tiles){
        const a=from.get(id),b=after.get(id)
        const x=a.left-b.left,y=a.bottom-b.bottom
        if(Math.abs(x)+Math.abs(y)<.5)continue
        motion.set(id,t.animate([{translate:x+'px '+y+'px'},{translate:'0px 0px'}],
          {duration:255,easing:'cubic-bezier(.2,.8,.25,1)'}))
      }
    }
    for(const id of order){
      const r=map.get(id),name=id.split(':')[1]
      if(!r&&!Object.hasOwn(art,name))continue
      const tile=button('',()=>{
        if(!arrange&&r)return show(r)
        if(!arrange){arrange=true;picked=id;render();return}
        if(!picked||picked===id){picked=picked?'':id;tools();return}
        const a=order.indexOf(picked),b=order.indexOf(id)
        if(a>=0){order[a]=id;order[b]=picked;picked='';tools();animate(layout);put('order',order)}
      },'studio-tile')
      tile.setAttribute('aria-label',r?r.title:name)
      if(r)paint(tile,r)
      else tile.append(decor(name))
      if(!r&&name==='Журавлики')tile.classList.add('hanging')
      tile.dataset.key=id
      tile.style.setProperty('--book-h',(118+Array.from(id).reduce((a,b)=>a+b.charCodeAt(0),0)%20)+'px')
      tiles.set(id,tile)
    }
    const gap=el('span','shelf-break')
    gap.setAttribute('aria-hidden','true')
    function hang(){
      gap.remove()
      const first=rack.querySelector('.hanging:not(.drag-copy)')
      if(first&&first.offsetTop===0){
        gap.style.height=!first.previousElementSibling?.matches('.studio-tile:not(.drag-copy),.book-pair,.book-pile')?'170px':'0'
        first.before(gap)
      }
    }
    function layout(){
      const ids=order.filter(id=>tiles.has(id))
      const items=document.createDocumentFragment()
      let pile
      for(const t of tiles.values())t.removeAttribute('data-pose')
      for(let i=0;i<ids.length;i++){
        const id=ids[i],t=tiles.get(id),next=ids[i+1]
        if(map.has(id)&&pose(id)==='flat'){
          if(!pile||pile.childElementCount===5){pile=el('div','book-pile');items.append(pile)}
          t.dataset.pose='flat';pile.append(t);continue
        }
        pile=null
        const right=pose(id)==='right'&&pose(next)==='up'
        const left=pose(id)==='up'&&pose(next)==='left'
        if(map.has(id)&&map.has(next)&&(left||right)){
          const pair=el('div','book-pair')
          const other=tiles.get(next)
          ;(left?other:t).dataset.pose=left?'left':'right'
          pair.append(t,other);items.append(pair);i++
          if(right&&map.has(ids[i+1])&&pose(ids[i+1])==='left'&&!wide(map.get(next))){
            const last=tiles.get(ids[++i]);last.dataset.pose='left';pair.append(last)
          }
        }else items.append(t)
      }
      rack.querySelectorAll('.book-pair,.book-pile').forEach(n=>n.remove())
      rack.insertBefore(items,rack.querySelector('.drag-copy'));hang()
    }
    out.append(rack)
    layout()
    if(arrange)tools()
    if(!books.length)rack.append(button(all.length?'Сбросить фильтры':'＋ Первая книга',()=>all.length?reset():editor('book'),'studio-first'))
    if(rack.querySelector('.hanging')){
      rackObserver=new ResizeObserver(hang)
      for(const child of tiles.values())rackObserver.observe(child)
      rackObserver.observe(rack)
    }
    if(!arrange)return
    let drag,raf=0
    rack.onpointerdown=e=>{
      const t=e.target.closest('.studio-tile')
      if(!t||!e.isPrimary||e.button!==0||drag)return
      t.setPointerCapture(e.pointerId)
      drag={t,id:t.dataset.key,p:e.pointerId,x:e.clientX,y:e.clientY,start:order.slice()}
    }
    function move(){
      raf=0
      const d=drag
      if(!d?.copy||!rack.isConnected)return
      const box=rack.getBoundingClientRect()
      const x=d.cx-box.left,y=d.cy-box.top
      d.copy.style.transform='translate3d('+(x-d.dx)+'px,'+(y-d.dy)+'px,0)'
      // Hit-test fixed slots so a moving neighbour cannot trigger a second swap.
      let nearest=d.index,best=Infinity
      for(const slot of d.slots){
        const score=Math.hypot(x-slot.x,y-slot.y)
        if(score<best){best=score;nearest=slot.index}
      }
      if(nearest!==d.index&&best<150){
        d.index=nearest
        order.splice(0,order.length,...d.start)
        order.splice(order.indexOf(d.id),1);order.splice(nearest,0,d.id)
        animate(layout)
      }
      const bounds=screen.getBoundingClientRect()
      const speed=Math.max(-12,Math.min(12,(d.cy-Math.min(innerHeight,bounds.bottom)+76)/4))
      const up=Math.min(0,Math.max(-12,(d.cy-Math.max(0,bounds.top)-80)/4))
      const old=screen.scrollTop
      screen.scrollTop+=up||Math.max(0,speed)
      if(old!==screen.scrollTop)raf=requestAnimationFrame(move)
    }
    rack.onpointermove=e=>{
      const d=drag
      if(!d||d.p!==e.pointerId)return
      if(!d.copy){
        if(Math.hypot(e.clientX-d.x,e.clientY-d.y)<6)return
        rack.setPointerCapture(d.p)
        const box=rack.getBoundingClientRect(),slots=rects(),r=slots.get(d.id)
        d.dx=d.x-r.left;d.dy=d.y-r.top
        d.index=order.indexOf(d.id)
        d.slots=[...slots].map(([id,b])=>({index:order.indexOf(id),x:b.left+b.width/2-box.left,y:b.top+b.height/2-box.top}))
        d.copy=d.t.cloneNode(true)
        d.copy.classList.remove('picked')
        d.copy.classList.add('drag-copy')
        d.copy.setAttribute('aria-hidden','true');d.copy.tabIndex=-1
        d.copy.style.width=r.width+'px'
        rack.append(d.copy)
        d.t.classList.add('place-holder')
        picked='';tools()
      }
      d.cx=e.clientX;d.cy=e.clientY
      if(!raf)raf=requestAnimationFrame(move)
    }
    function finish(e){
      const d=drag
      if(!d||d.p!==e.pointerId)return
      if(!d.copy){drag=null;return}
      cancelAnimationFrame(raf)
      const commit=e.type==='pointerup'&&e.clientX>=0&&e.clientX<=innerWidth&&e.clientY>=0&&e.clientY<=innerHeight
      if(commit){d.cx=e.clientX;d.cy=e.clientY;move();cancelAnimationFrame(raf)}
      raf=0;drag=null
      const from=rects()
      from.set(d.id,d.copy.getBoundingClientRect())
      d.copy.remove();d.t.classList.remove('place-holder')
      if(!commit)order.splice(0,order.length,...d.start)
      animate(layout,from)
      if(commit&&order.some((id,i)=>id!==d.start[i]))put('order',order)
    }
    rack.onpointerup=rack.onpointercancel=finish
    rack.onlostpointercapture=e=>{if(e.target===rack||!drag?.copy)finish(e)}
  }
  function rectify(src,quad,dest,height,widthScale=1){
    const [[x,y],[a,b],[c,d],[e,f]]=quad
    const dist=(i,j)=>Math.hypot(quad[i][0]-quad[j][0],quad[i][1]-quad[j][1])
    const ratio=(dist(0,1)+dist(2,3))/(dist(1,2)+dist(3,0))
    const w=dest.width=Math.max(1,Math.round(height*ratio*widthScale)),h=dest.height=height
    const ctx=dest.getContext('2d'),out=ctx.createImageData(w,h)
    const det=(a-c)*(f-d)-(e-c)*(b-d),dx=x-a+c-e,dy=y-b+d-f
    const g=(dx*(f-d)-dy*(e-c))/det,k=((a-c)*dy-(b-d)*dx)/det
    const W=src.width,H=src.height,p=src.data
    for(let j=0,i=0;j<h;j++){
      const v=(j+.5)/h
      for(let l=0;l<w;l++,i+=4){
        const u=(l+.5)/w,t=1+g*u+k*v
        const X=Math.max(0,Math.min(W-1.001,(x+(a*(1+g)-x)*u+(e*(1+k)-x)*v)/t-.5))
        const Y=Math.max(0,Math.min(H-1.001,(y+(b*(1+g)-y)*u+(f*(1+k)-y)*v)/t-.5))
        const m=4*((Y|0)*W+(X|0)),n=m+W*4,r=X%1,s=Y%1
        for(let z=0;z<3;z++)out.data[i+z]=(1-s)*((1-r)*p[m+z]+r*p[m+4+z])+s*((1-r)*p[n+z]+r*p[n+4+z])
        out.data[i+3]=255
      }
    }
  ctx.putImageData(out,0,0)
  }
  async function framePhoto(file,spine){
    const url=typeof file==='string'?file:URL.createObjectURL(file),img=new Image()
    try{img.src=url;await img.decode()}finally{if(typeof file!=='string')URL.revokeObjectURL(url)}
    const d=el('dialog','folio-frame'),base=el('canvas'),stage=el('canvas'),sample=el('canvas'),lens=el('canvas')
    const ctx=base.getContext('2d',{willReadFrequently:true}),view=stage.getContext('2d')
    const box=el('div','crop-box'),bar=el('div','crop-bar'),result=el('div','crop-result')
    const hint=el('span','','Так будет выглядеть '+(spine?'корешок':'обложка'))
    const adjust=el('label','book-width','Ширина'),slider=el('input'),percent=el('span','','100%')
    slider.type='range';slider.min=60;slider.max=150;slider.value=100
    slider.oninput=()=>{percent.textContent=slider.value+'%';paint()}
    adjust.append(slider,percent)
    let W,H,q,src,angle=0,active=-1,raf=0
    function init(){
      slider.value=100;percent.textContent="100%"
      const scale=Math.min(1,2000/Math.max(img.naturalWidth,img.naturalHeight))
      const w=Math.round(img.naturalWidth*scale),h=Math.round(img.naturalHeight*scale)
      W=base.width=angle%2?h:w;H=base.height=angle%2?w:h
      if(Math.min(W,H)<2)throw Error('size')
      ctx.fillStyle='#fff';ctx.fillRect(0,0,W,H)
      ctx.translate(W/2,H/2);ctx.rotate(angle*Math.PI/2);ctx.drawImage(img,-w/2,-h/2,w,h)
      src=ctx.getImageData(0,0,W,H)
      stage.width=W;stage.height=H
      const dw=Math.min(W,H*(spine ? .19:.68)),dh=Math.min(H,dw/(spine ? .19:.68))
      const x=(W-dw)/2,y=(H-dh)/2
      q=typeof file==='string'&&angle===0?[[0,0],[W,0],[W,H],[0,H]]:[[x,y],[W-x,y],[W-x,H-y],[x,H-y]]
      paint()
    }
    function paint(){
      const unit=W/(stage.clientWidth||320)
      view.drawImage(base,0,0)
      view.beginPath();view.rect(0,0,W,H);view.moveTo(...q[0]);q.slice(1).forEach(p=>view.lineTo(...p));view.closePath()
      view.fillStyle='#100d09aa';view.fill('evenodd')
      view.strokeStyle='#e6ffac';view.lineWidth=2*unit;view.stroke()
      q.forEach(([x,y],i)=>{
        view.beginPath();view.arc(x,y,(i===active?9:7)*unit,0,Math.PI*2)
        view.fillStyle='#fff';view.fill();view.strokeStyle='#245545';view.stroke()
      })
      rectify(src,q,sample,168,+slider.value/100)
    }
    function point(e){
      const b=stage.getBoundingClientRect()
      return [(e.clientX-b.left)*W/b.width,(e.clientY-b.top)*H/b.height]
    }
    let origin,offset,pointer
    box.onpointerdown=e=>{
      if(!e.isPrimary)return
      const [x,y]=point(e),dist=q.map(([a,b])=>Math.hypot(a-x,b-y))
      active=dist.indexOf(Math.min(...dist))
      pointer=e.pointerId;box.setPointerCapture(pointer)
      origin=q.map(p=>p.slice())
      offset=[q[active][0]-x,q[active][1]-y]
      if(Math.min(...dist)>22*W/stage.clientWidth){
        active=-2;offset=[x,y]
      }
      box.onpointermove(e)
    }
    box.onpointermove=e=>{
      if(active===-1||pointer!==e.pointerId)return
      const [x,y]=point(e),clamp=(n,l,r)=>Math.max(l,Math.min(r,n))
      if(active===-2){
        const xs=origin.map(p=>p[0]),ys=origin.map(p=>p[1])
        const dx=clamp(x-offset[0],-Math.min(...xs),W-Math.max(...xs)),dy=clamp(y-offset[1],-Math.min(...ys),H-Math.max(...ys))
        q=origin.map(([a,b])=>[a+dx,b+dy])
      }else{
        const a=clamp(x+offset[0],0,W),b=clamp(y+offset[1],0,H)
        const next=q.slice();next[active]=[a,b]
        if(next.every(([u,v],i)=>{
          const [j,k]=next[(i+1)%4],[l,m]=next[(i+2)%4]
          return (j-u)*(m-v)-(k-v)*(l-u)>W*H*.00008
        })&&Math.hypot(...next[0].map((n,i)=>n-next[1][i]))+Math.hypot(...next[2].map((n,i)=>n-next[3][i]))<2*(Math.hypot(...next[0].map((n,i)=>n-next[3][i]))+Math.hypot(...next[1].map((n,i)=>n-next[2][i]))))q=next
        lens.hidden=false;lens.style.left=a<W/2?'auto':'0';lens.style.right=a<W/2?'0':'auto'
        const lc=lens.getContext('2d'),size=W/stage.clientWidth*40
        lc.fillStyle='#413e38';lc.fillRect(0,0,160,160);lc.drawImage(base,a-size/2,b-size/2,size,size,0,0,160,160)
        lc.fillStyle='#dfff80';lc.fillRect(79,0,2,160);lc.fillRect(0,79,160,2)
      }
      cancelAnimationFrame(raf);raf=requestAnimationFrame(paint)
    }
    box.onlostpointercapture=()=>{active=-1;lens.hidden=true;paint()}
    lens.width=lens.height=160;lens.hidden=true
    box.append(stage,lens);result.append(sample,hint)
    bar.append(button('Всё фото',()=>{if(W<=H*2){q=[[0,0],[W,0],[W,H],[0,H]];paint()}else alert('Сначала поверни фото вертикально.')}),button('Повернуть',()=>{angle=(angle+1)%4;init()}),button('Сбросить',()=>{angle=0;init()}),button('Отмена',()=>d.close()))
    d.append(el('strong','',spine?'Корешок':'Обложка'),el('p','','Совмести четыре точки с углами. Потяни за середину, чтобы сдвинуть рамку.'),box,result,adjust,bar,button('Использовать фото',()=>d.close('ok'),'btn btn-primary'))
    init();document.body.append(d)
    try{await new Promise(resolve=>{d.onclose=resolve;d.showModal();paint()})}
    finally{cancelAnimationFrame(raf);d.remove()}
    if(d.returnValue!=='ok')return null
    const output=el('canvas')
    rectify(src,q,output,spine?800:1000,+slider.value/100)
    return resize(await new Promise(resolve=>output.toBlob(resolve,'image/png')))
  }
  function bookDesign(form,old,controls){
    const m=old?meta(old):{format:'paper',color:colors[0]}
    const format=el('select','field'),swatches=el('div','studio-actions'),line=el('label','grow-field','Формат')
    options(format,Object.entries(media));format.value=m.format;line.append(format)
    const preview=el('div','studio-actions'),upload=el('input')
    upload.type='file';upload.accept='image/*';upload.hidden=true
    const refresh=()=>{preview.replaceChildren();const spine=el('span','studio-spine');spine.style.background=m.color
      if(m.spine)fitBook(spine,m.spine,'Корешок');else spine.append(el('span','',controls.title.value||'Название книги'))
      preview.append(spine,swatches)
      if(m.spine)preview.append(button('Выровнять корешок',async()=>{try{const data=await framePhoto(m.spine,true);if(data){m.spine=data;refresh()}}catch{alert('Не удалось обработать корешок.')}}))}
    for(const [i,color] of colors.entries()){
      const b=button('',()=>{m.color=color;delete m.spine;refresh()},'studio-swatch')
      b.style.background=color;b.setAttribute('aria-label','Цвет корешка '+(i+1));swatches.append(b)
    }
    controls.title.addEventListener('input',refresh)
    upload.onchange=async()=>{if(!upload.files[0])return;try{const result=await framePhoto(upload.files[0],true);upload.value='';if(result){m.spine=result;refresh()}}catch{alert('Не удалось открыть изображение.')}}
    form.append(line,el('small','card-text','Корешок · выбери цвет или фото, на котором видны все четыре угла'),preview,upload,button('Фото корешка',()=>upload.click(),'btn btn-secondary'))
    refresh()
    return {format,save:stamp=>put('book.'+stamp,{...m,format:format.value})}
  }
  const types=()=>[...new Set([...namesOfSports(),...rows.filter(r=>r.kind==='workout'&&(!r.scope||scope.value==='all'||r.scope===scope.value)).map(r=>r.title)])]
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
    if(r.kind==='book')dialog.append(el('p','card-text',media[meta(r).format]),cover(r,true))
    dialog.append(el('p','card-text',human(r.date)))
    if(r.kind!=='book')for(const url of r.image)dialog.append(photo(url,r.kind==='book'?'Обложка':'Фотография'))
    if(r.notes)dialog.append(el('p','grow-text',r.notes))
    for(const k of fields[r.kind])if(r[k])dialog.append(el('p','grow-text',r.kind==='book'&&meta(r).format==='audio'&&['page','total'].includes(k)?(k==='page'?'Прослушано':'Длительность')+' · '+r[k]+' мин':line(k,r[k])))
    const message=el('p','field-error')
    const remove=button('В корзину',async()=>{
      if(!confirm('Переместить запись в корзину?'+(r.scope==='shared'?' Она исчезнет у обоих участников.':'')))return
      try{await repo.save(r,true);close()}catch{message.textContent='Запись изменилась. Открой её заново.'}
    },'btn btn-secondary')
    const actions=el('div','sheet-actions')
    actions.append(remove,button('Изменить',()=>editor(r.kind,r),'btn btn-primary'))
    dialog.append(actions,message,repo.history(r,close))
  }
  function editor(type,old,preset){
    let design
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
    }else void 0
    if(type!=='goal'){
      const title=field('title',type==='book'?'Название книги':type==='workout'?'Вид тренировки':'Заголовок · необязательно')
      title.required=type!=='diary'
      if(type==='workout'){
        if(preset)title.value=preset
        const quick=el('div','studio-actions')
        for(const name of namesOfSports())quick.append(button(name,()=>{title.value=name}))
        form.append(quick)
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
      design=bookDesign(form,old,controls)
      const status=field('status','Статус','select',Object.entries(statuses),'reading')
      const total=number('total',1,99999999,true),page=number('page',0,99999999,true)
      if(!old)page.value='0'
      const units=()=>{const audio=design.format.value==='audio'
        total.parentNode.firstChild.nodeValue=audio?'Длительность, мин':'Всего страниц'
        page.parentNode.firstChild.nodeValue=audio?'Прослушано, мин':'Текущая страница'}
      design.format.onchange=units;units()
      function syncPage(){
        page.readOnly=['done','planned'].includes(status.value)
        if(page.readOnly)page.value=status.value==='done'?total.value:'0'
      }
      status.onchange=total.oninput=syncPage;syncPage()
      field('notes','Заметки','textarea')
    }else if(type==='goal'){
      form.append(el('p','card-text','Учитываются все книги. Для страниц суммируется текущий прогресс каждой книги.'))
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
          if(type==='book'){
            const edit=button('',async()=>{try{const data=await framePhoto(url,false);if(data){images[i]=data;previews()}}catch{alert('Не удалось обработать обложку.')}},'crop-edit')
            edit.append(photo(url,'Обложка'),el('span','','Выровнять обложку'))
            strip.append(edit,button('Заменить',()=>picker.click()),button('Убрать',()=>{images.splice(i,1);previews()}))
            return
          }
          tile.setAttribute('aria-label','Убрать фото '+(i+1))
          tile.append(photo(url,''),el('span','','×'));strip.append(tile)
        })
        add.hidden=images.length>=max
      }
      picker.onchange=async()=>{
        const files=[...picker.files];picker.value=''
        if(type!=='book'&&images.length+files.length>max){error.textContent='Можно добавить ещё фото · '+(max-images.length);return}
        error.textContent='Обработка фото…';submit.disabled=add.disabled=busy=true
        try{
          for(const file of files){const image=type==='book'?await framePhoto(file,false):await resize(file);if(image){if(type==='book')images[0]=image;else images.push(image)}}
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
        if(design){
          design.save(data.createdAt)
          if(old&&images[0]&&old.image?.[0]!==images[0])put('turns',{...get('turns',{}),[old.id]:true,['pose:left:'+old.id]:false,['pose:right:'+old.id]:false})
        }
        if(type==='workout'&&!namesOfSports().includes(data.title))put('sports',[...namesOfSports(),data.title])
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
    body.append(el('small','',meta+(r.image.length>1?' · Фото '+r.image.length:'')),el('span','card-title',r.title))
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
    rackObserver?.disconnect()
    out.replaceChildren()
    chrome()
    if(landing)return dashboard()
    if(kind==='workout')activity()
    const active=rows.filter(r=>scope.value==='all'||scope.value===r.scope)
    const relevant=active.filter(r=>r.kind===kind)
    const searched=relevant.filter(r=>matches(r,query.value,filter.value))
    if(kind==='book')shelf(searched)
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
    for(const [label,value] of stats(kind,list.map(r=>kind==='book'&&meta(r).format==='audio'?{...r,page:0}:r))){
      const stat=el('span','')
      stat.append(el('strong','',value),el('small','',label))
      counters.append(stat)
    }
    out.append(counters)
    if(kind==='book'){
      for(const goal of active.filter(r=>r.kind==='goal')){
        const box=button('',()=>show(goal),'glass-card grow-goal')
        box.append(el('small','','Цель'))
        const books=relevant.filter(b=>b.scope===goal.scope)
        for(const [k,value] of [['books',books.filter(b=>b.status==='done').length],['pages',sum(books.filter(r=>meta(r).format!=='audio'),'page')]]){
          if(+goal[k])box.append(el('span','',labels[k]+' · '+value+' из '+goal[k]),progress(value,+goal[k]))
        }
        out.append(box)
      }
    }
    if(kind==='book')return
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
    landing=false;arrange=false;picked='';screen.scrollTop=0
    screen.querySelector('.module-more').open=false
    kind=current.value
    if(kind==='book')syncShelf()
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
  syncShelf()
  window.addEventListener('online',syncShelf)
  document.addEventListener('visibilitychange',()=>{if(!document.hidden)syncShelf()})
  window.addEventListener('storage',e=>{if(e.key?.includes('.studio.')){for(const k in known)delete known[k];needsRender=true}})
  setInterval(()=>{if(!document.hidden&&(!screen.hidden||Object.keys(local('queue',{})).length))syncShelf()},15000)
  by('add').disabled=false
  window.addEventListener('modo-growth-change',load)
  document.querySelector('[data-tab="growth"]').addEventListener('click',()=>{front();load();syncShelf()})
}
