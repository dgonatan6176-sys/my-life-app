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
  const screen=out.closest('.screen'),heading=screen.querySelector('h1'),storage=window.ModoData.adapters.localStorage()
  const get=(key,fallback)=>{try{return JSON.parse(storage.get('studio.'+key))??fallback}catch{return fallback}}
  function put(k,v){try{storage.set('studio.'+k,JSON.stringify(v));return true}catch{alert('На устройстве недостаточно места. Настройки не сохранены.');return false}}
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
  const art={
  "Ваза": "<path d=\"M35 58Q45 33 30 5M35 58Q14 25 14 18M36 56Q55 30 52 12\" fill=\"none\" stroke=\"#455031\" stroke-width=\"1.4\"/><g transform=\"translate(35 8) rotate(52)\"><path d=\"M0 0Q-9 -4 0 -15Q8 -7 0 0\" fill=\"url(#@leaf)\"/><path d=\"M0 0L0 -12\" stroke=\"#bcc48a\" stroke-width=\".6\"/></g><g transform=\"translate(43.948462546120645 11.8) rotate(-54)\"><path d=\"M0 0Q-9 -4 0 -15Q8 -7 0 0\" fill=\"url(#@leaf)\"/><path d=\"M0 0L0 -12\" stroke=\"#bcc48a\" stroke-width=\".6\"/></g><g transform=\"translate(23.075707956398425 15.6) rotate(52)\"><path d=\"M0 0Q-9 -4 0 -15Q8 -7 0 0\" fill=\"url(#@leaf)\"/><path d=\"M0 0L0 -12\" stroke=\"#bcc48a\" stroke-width=\".6\"/></g><g transform=\"translate(41.941277172658396 19.4) rotate(-54)\"><path d=\"M0 0Q-9 -4 0 -15Q8 -7 0 0\" fill=\"url(#@leaf)\"/><path d=\"M0 0L0 -12\" stroke=\"#bcc48a\" stroke-width=\".6\"/></g><g transform=\"translate(37.67467896920297 23.2) rotate(52)\"><path d=\"M0 0Q-9 -4 0 -15Q8 -7 0 0\" fill=\"url(#@leaf)\"/><path d=\"M0 0L0 -12\" stroke=\"#bcc48a\" stroke-width=\".6\"/></g><g transform=\"translate(24.494573903738857 27) rotate(-54)\"><path d=\"M0 0Q-9 -4 0 -15Q8 -7 0 0\" fill=\"url(#@leaf)\"/><path d=\"M0 0L0 -12\" stroke=\"#bcc48a\" stroke-width=\".6\"/></g><g transform=\"translate(46.32434803332925 30.799999999999997) rotate(52)\"><path d=\"M0 0Q-9 -4 0 -15Q8 -7 0 0\" fill=\"url(#@leaf)\"/><path d=\"M0 0L0 -12\" stroke=\"#bcc48a\" stroke-width=\".6\"/></g><g transform=\"translate(30.41514299379193 34.599999999999994) rotate(-54)\"><path d=\"M0 0Q-9 -4 0 -15Q8 -7 0 0\" fill=\"url(#@leaf)\"/><path d=\"M0 0L0 -12\" stroke=\"#bcc48a\" stroke-width=\".6\"/></g><g transform=\"translate(29.78521253513724 38.4) rotate(52)\"><path d=\"M0 0Q-9 -4 0 -15Q8 -7 0 0\" fill=\"url(#@leaf)\"/><path d=\"M0 0L0 -12\" stroke=\"#bcc48a\" stroke-width=\".6\"/></g><g transform=\"translate(46.5338326940254 42.199999999999996) rotate(-54)\"><path d=\"M0 0Q-9 -4 0 -15Q8 -7 0 0\" fill=\"url(#@leaf)\"/><path d=\"M0 0L0 -12\" stroke=\"#bcc48a\" stroke-width=\".6\"/></g><g transform=\"translate(24.84535514989795 46) rotate(52)\"><path d=\"M0 0Q-9 -4 0 -15Q8 -7 0 0\" fill=\"url(#@leaf)\"/><path d=\"M0 0L0 -12\" stroke=\"#bcc48a\" stroke-width=\".6\"/></g><circle cx=\"18\" cy=\"30\" r=\"3\" fill=\"url(#@red)\"/><circle cx=\"17\" cy=\"29\" r=\".9\" fill=\"#fff5ce\"/><circle cx=\"23\" cy=\"32\" r=\"3\" fill=\"url(#@red)\"/><circle cx=\"22\" cy=\"31\" r=\".9\" fill=\"#fff5ce\"/><circle cx=\"46\" cy=\"20\" r=\"3\" fill=\"url(#@red)\"/><circle cx=\"45\" cy=\"19\" r=\".9\" fill=\"#fff5ce\"/><path fill=\"url(#@clay)\" d=\"M26 48h18v10C44 67 69 71 53 96Q51 100 35 100T17 96C1 71 26 67 26 58Z\"/><ellipse cx=\"35\" cy=\"48\" rx=\"10\" ry=\"2\" fill=\"url(#@gold)\"/><path d=\"M13 80Q35 87 57 80M13 84Q35 91 57 84\" stroke=\"#ffe2ac\" opacity=\".76\" fill=\"none\"/>",
  "Свеча": "<ellipse cx=\"35\" cy=\"95\" rx=\"29\" ry=\"5\" fill=\"url(#@gold)\"/><rect x=\"17\" y=\"50\" width=\"36\" height=\"45\" rx=\"5\" fill=\"url(#@wax)\"/><ellipse cx=\"35\" cy=\"51\" rx=\"18\" ry=\"4\" fill=\"#ffe5a3\"/><path d=\"M35 52l-1 -10\" stroke=\"#423128\" stroke-width=\"2\"/><g class=\"flame\"><circle cx=\"35\" cy=\"39\" r=\"34\" fill=\"url(#@glow)\"/><path d=\"M34 47Q23 43 36 23C33 31 49 44 34 47\" fill=\"#ffab39\"/><path d=\"M35 47Q29 43 35 34Q42 44 35 47\" fill=\"#fffbd2\"/></g><rect x=\"17\" y=\"73\" width=\"36\" height=\"10\" fill=\"url(#@red)\"/><path d=\"M35 70l2 6 5 2-5 2-2 6-2-6-5-2 5-2Z\" fill=\"#ffda86\"/>",
  "Часы": "<rect x=\"4\" y=\"89\" width=\"62\" height=\"11\" rx=\"3\" fill=\"url(#@oak)\"/><circle cx=\"35\" cy=\"61\" r=\"33\" fill=\"url(#@oak)\"/><circle cx=\"35\" cy=\"61\" r=\"28\" fill=\"url(#@gold)\"/><circle cx=\"35\" cy=\"61\" r=\"24\" fill=\"#ffedc6\"/><path d=\"M35 39v5\" stroke=\"#633d24\" stroke-width=\"1.4\" transform=\"rotate(0 35 61)\"/><path d=\"M35 39v3\" stroke=\"#633d24\" stroke-width=\"1.4\" transform=\"rotate(30 35 61)\"/><path d=\"M35 39v3\" stroke=\"#633d24\" stroke-width=\"1.4\" transform=\"rotate(60 35 61)\"/><path d=\"M35 39v5\" stroke=\"#633d24\" stroke-width=\"1.4\" transform=\"rotate(90 35 61)\"/><path d=\"M35 39v3\" stroke=\"#633d24\" stroke-width=\"1.4\" transform=\"rotate(120 35 61)\"/><path d=\"M35 39v3\" stroke=\"#633d24\" stroke-width=\"1.4\" transform=\"rotate(150 35 61)\"/><path d=\"M35 39v5\" stroke=\"#633d24\" stroke-width=\"1.4\" transform=\"rotate(180 35 61)\"/><path d=\"M35 39v3\" stroke=\"#633d24\" stroke-width=\"1.4\" transform=\"rotate(210 35 61)\"/><path d=\"M35 39v3\" stroke=\"#633d24\" stroke-width=\"1.4\" transform=\"rotate(240 35 61)\"/><path d=\"M35 39v5\" stroke=\"#633d24\" stroke-width=\"1.4\" transform=\"rotate(270 35 61)\"/><path d=\"M35 39v3\" stroke=\"#633d24\" stroke-width=\"1.4\" transform=\"rotate(300 35 61)\"/><path d=\"M35 39v3\" stroke=\"#633d24\" stroke-width=\"1.4\" transform=\"rotate(330 35 61)\"/><path d=\"M24 53L35 61 50 49\" fill=\"none\" stroke=\"#3b2519\" stroke-width=\"3\" stroke-linecap=\"round\"/><circle cx=\"35\" cy=\"61\" r=\"3\" fill=\"#b56c2a\"/>",
  "Ёлка": "<rect x=\"24\" y=\"80\" width=\"22\" height=\"20\" rx=\"3\" fill=\"url(#@gold)\"/><path d=\"M35 45Q18 68 3 83Q35 96 67 83Q52 68 35 45\" fill=\"url(#@pine)\"/><path d=\"M35 27Q23 50 13 65Q35 78 57 65Q47 50 35 27\" fill=\"url(#@pine)\"/><path d=\"M35 9Q28 32 23 47Q35 60 47 47Q42 32 35 9\" fill=\"url(#@pine)\"/><path d=\"M26 31Q34 38 44 33M18 55Q35 62 52 49M10 76Q36 86 58 70\" fill=\"none\" stroke=\"#edc07a\" stroke-width=\"1.4\"/><path d=\"M35 0l3 7 8 1-6 5 2 8-7-5-7 5 2-8-6-5 8-1Z\" fill=\"url(#@gold)\"/><circle cx=\"32\" cy=\"29\" r=\"3.5\" fill=\"url(#@red)\"/><circle cx=\"31\" cy=\"28\" r=\".9\" fill=\"#fff5ce\"/><circle cx=\"42\" cy=\"47\" r=\"3.5\" fill=\"url(#@red)\"/><circle cx=\"41\" cy=\"46\" r=\".9\" fill=\"#fff5ce\"/><circle cx=\"25\" cy=\"52\" r=\"3.5\" fill=\"url(#@red)\"/><circle cx=\"24\" cy=\"51\" r=\".9\" fill=\"#fff5ce\"/><circle cx=\"35\" cy=\"70\" r=\"3.5\" fill=\"url(#@red)\"/><circle cx=\"34\" cy=\"69\" r=\".9\" fill=\"#fff5ce\"/><circle cx=\"17\" cy=\"78\" r=\"3.5\" fill=\"url(#@red)\"/><circle cx=\"16\" cy=\"77\" r=\".9\" fill=\"#fff5ce\"/><circle cx=\"52\" cy=\"73\" r=\"3.5\" fill=\"url(#@red)\"/><circle cx=\"51\" cy=\"72\" r=\".9\" fill=\"#fff5ce\"/>",
  "Подарки": "<g transform=\"translate(6 65)\"><rect width=\"43\" height=\"35\" rx=\"2\" fill=\"url(#@red)\"/><rect x=\"-1\" width=\"45\" height=\"7\" fill=\"url(#@red)\" stroke=\"#38160d\" stroke-opacity=\".4\"/><g transform=\"translate(21.5 0)\"><rect x=\"-3\" width=\"6\" height=\"35\" fill=\"url(#@gold)\"/><path d=\"M0 0C-22 0 -12 -18 0 0C22 0 12 -18 0 0\" fill=\"none\" stroke=\"#e3ae56\" stroke-width=\"3\"/></g></g><g transform=\"translate(36 74)\"><rect width=\"32\" height=\"26\" rx=\"2\" fill=\"url(#@pine)\"/><rect x=\"-1\" width=\"34\" height=\"7\" fill=\"url(#@pine)\" stroke=\"#38160d\" stroke-opacity=\".4\"/><g transform=\"translate(16 0)\"><rect x=\"-3\" width=\"6\" height=\"26\" fill=\"url(#@gold)\"/><path d=\"M0 0C-22 0 -12 -18 0 0C22 0 12 -18 0 0\" fill=\"none\" stroke=\"#e3ae56\" stroke-width=\"3\"/></g></g><g transform=\"translate(12 43)\"><rect width=\"30\" height=\"22\" rx=\"2\" fill=\"url(#@pine)\"/><rect x=\"-1\" width=\"32\" height=\"7\" fill=\"url(#@pine)\" stroke=\"#38160d\" stroke-opacity=\".4\"/><g transform=\"translate(15 0)\"><rect x=\"-3\" width=\"6\" height=\"22\" fill=\"url(#@gold)\"/><path d=\"M0 0C-22 0 -12 -18 0 0C22 0 12 -18 0 0\" fill=\"none\" stroke=\"#e3ae56\" stroke-width=\"3\"/></g></g>"
}
  Object.assign(art,{
  "Кактус": "<path d=\"M14 68H56L51 98Q35 102 19 98Z\" fill=\"url(#@clay)\" /><rect x=\"11\" y=\"65\" width=\"48\" height=\"8\" rx=\"2\" fill=\"url(#@gold)\"/><ellipse cx=\"35\" cy=\"65\" rx=\"23\" ry=\"3\" fill=\"#40271a\"/><path d=\"M35 64V23M35 48Q14 52 14 31M35 56Q56 58 56 39\" fill=\"none\" stroke=\"url(#@leaf)\" stroke-width=\"12\" stroke-linecap=\"round\"/><path d=\"M33 61V25\" fill=\"none\" stroke=\"#aec383\" stroke-width=\"1\" stroke-linecap=\"round\"/><path d=\"M28 26l-3 -2M42 25l3 -2\" fill=\"none\" stroke=\"#f7d69c\" stroke-width=\"1\" stroke-linecap=\"round\"/><path d=\"M28 32l-3 -2M42 31l3 -2\" fill=\"none\" stroke=\"#f7d69c\" stroke-width=\"1\" stroke-linecap=\"round\"/><path d=\"M28 38l-3 -2M42 37l3 -2\" fill=\"none\" stroke=\"#f7d69c\" stroke-width=\"1\" stroke-linecap=\"round\"/><path d=\"M28 44l-3 -2M42 43l3 -2\" fill=\"none\" stroke=\"#f7d69c\" stroke-width=\"1\" stroke-linecap=\"round\"/><path d=\"M28 50l-3 -2M42 49l3 -2\" fill=\"none\" stroke=\"#f7d69c\" stroke-width=\"1\" stroke-linecap=\"round\"/><path d=\"M28 56l-3 -2M42 55l3 -2\" fill=\"none\" stroke=\"#f7d69c\" stroke-width=\"1\" stroke-linecap=\"round\"/><g transform=\"rotate(0 35 16)\"><ellipse cx=\"35\" cy=\"11\" rx=\"3\" ry=\"5\" fill=\"url(#@red)\"/></g><g transform=\"rotate(72 35 16)\"><ellipse cx=\"35\" cy=\"11\" rx=\"3\" ry=\"5\" fill=\"url(#@red)\"/></g><g transform=\"rotate(144 35 16)\"><ellipse cx=\"35\" cy=\"11\" rx=\"3\" ry=\"5\" fill=\"url(#@red)\"/></g><g transform=\"rotate(216 35 16)\"><ellipse cx=\"35\" cy=\"11\" rx=\"3\" ry=\"5\" fill=\"url(#@red)\"/></g><g transform=\"rotate(288 35 16)\"><ellipse cx=\"35\" cy=\"11\" rx=\"3\" ry=\"5\" fill=\"url(#@red)\"/></g><ellipse cx=\"35\" cy=\"16\" rx=\"3\" ry=\"3\" fill=\"url(#@gold)\"/>",
  "Папоротник": "<path d=\"M14 68H56L51 98Q35 102 19 98Z\" fill=\"url(#@clay)\" /><rect x=\"11\" y=\"65\" width=\"48\" height=\"8\" rx=\"2\" fill=\"url(#@gold)\"/><ellipse cx=\"35\" cy=\"65\" rx=\"23\" ry=\"3\" fill=\"#40271a\"/><g transform=\"translate(35 68) rotate(-76) scale(0.52)\"><path d=\"M0 0Q-5 -39 0 -60\" fill=\"none\" stroke=\"#43522d\" stroke-width=\"2\" stroke-linecap=\"round\"/><g transform=\"translate(-2 -8) scale(1)\"><path d=\"M0 0Q-12 0 -13 -12Q-3 -11 0 0Q5 -13 14 -12Q10 -1 0 0\" fill=\"url(#@leaf)\" /></g><g transform=\"translate(-2 -15) scale(0.92)\"><path d=\"M0 0Q-12 0 -13 -12Q-3 -11 0 0Q5 -13 14 -12Q10 -1 0 0\" fill=\"url(#@leaf)\" /></g><g transform=\"translate(-2 -22) scale(0.84)\"><path d=\"M0 0Q-12 0 -13 -12Q-3 -11 0 0Q5 -13 14 -12Q10 -1 0 0\" fill=\"url(#@leaf)\" /></g><g transform=\"translate(-2 -29) scale(0.76)\"><path d=\"M0 0Q-12 0 -13 -12Q-3 -11 0 0Q5 -13 14 -12Q10 -1 0 0\" fill=\"url(#@leaf)\" /></g><g transform=\"translate(-2 -36) scale(0.6799999999999999)\"><path d=\"M0 0Q-12 0 -13 -12Q-3 -11 0 0Q5 -13 14 -12Q10 -1 0 0\" fill=\"url(#@leaf)\" /></g><g transform=\"translate(-2 -43) scale(0.6)\"><path d=\"M0 0Q-12 0 -13 -12Q-3 -11 0 0Q5 -13 14 -12Q10 -1 0 0\" fill=\"url(#@leaf)\" /></g><g transform=\"translate(-2 -50) scale(0.52)\"><path d=\"M0 0Q-12 0 -13 -12Q-3 -11 0 0Q5 -13 14 -12Q10 -1 0 0\" fill=\"url(#@leaf)\" /></g></g><g transform=\"translate(35 68) rotate(-57) scale(0.64)\"><path d=\"M0 0Q-5 -39 0 -60\" fill=\"none\" stroke=\"#43522d\" stroke-width=\"2\" stroke-linecap=\"round\"/><g transform=\"translate(-2 -8) scale(1)\"><path d=\"M0 0Q-12 0 -13 -12Q-3 -11 0 0Q5 -13 14 -12Q10 -1 0 0\" fill=\"url(#@leaf)\" /></g><g transform=\"translate(-2 -15) scale(0.92)\"><path d=\"M0 0Q-12 0 -13 -12Q-3 -11 0 0Q5 -13 14 -12Q10 -1 0 0\" fill=\"url(#@leaf)\" /></g><g transform=\"translate(-2 -22) scale(0.84)\"><path d=\"M0 0Q-12 0 -13 -12Q-3 -11 0 0Q5 -13 14 -12Q10 -1 0 0\" fill=\"url(#@leaf)\" /></g><g transform=\"translate(-2 -29) scale(0.76)\"><path d=\"M0 0Q-12 0 -13 -12Q-3 -11 0 0Q5 -13 14 -12Q10 -1 0 0\" fill=\"url(#@leaf)\" /></g><g transform=\"translate(-2 -36) scale(0.6799999999999999)\"><path d=\"M0 0Q-12 0 -13 -12Q-3 -11 0 0Q5 -13 14 -12Q10 -1 0 0\" fill=\"url(#@leaf)\" /></g><g transform=\"translate(-2 -43) scale(0.6)\"><path d=\"M0 0Q-12 0 -13 -12Q-3 -11 0 0Q5 -13 14 -12Q10 -1 0 0\" fill=\"url(#@leaf)\" /></g><g transform=\"translate(-2 -50) scale(0.52)\"><path d=\"M0 0Q-12 0 -13 -12Q-3 -11 0 0Q5 -13 14 -12Q10 -1 0 0\" fill=\"url(#@leaf)\" /></g></g><g transform=\"translate(35 68) rotate(-38) scale(0.76)\"><path d=\"M0 0Q-5 -39 0 -60\" fill=\"none\" stroke=\"#43522d\" stroke-width=\"2\" stroke-linecap=\"round\"/><g transform=\"translate(-2 -8) scale(1)\"><path d=\"M0 0Q-12 0 -13 -12Q-3 -11 0 0Q5 -13 14 -12Q10 -1 0 0\" fill=\"url(#@leaf)\" /></g><g transform=\"translate(-2 -15) scale(0.92)\"><path d=\"M0 0Q-12 0 -13 -12Q-3 -11 0 0Q5 -13 14 -12Q10 -1 0 0\" fill=\"url(#@leaf)\" /></g><g transform=\"translate(-2 -22) scale(0.84)\"><path d=\"M0 0Q-12 0 -13 -12Q-3 -11 0 0Q5 -13 14 -12Q10 -1 0 0\" fill=\"url(#@leaf)\" /></g><g transform=\"translate(-2 -29) scale(0.76)\"><path d=\"M0 0Q-12 0 -13 -12Q-3 -11 0 0Q5 -13 14 -12Q10 -1 0 0\" fill=\"url(#@leaf)\" /></g><g transform=\"translate(-2 -36) scale(0.6799999999999999)\"><path d=\"M0 0Q-12 0 -13 -12Q-3 -11 0 0Q5 -13 14 -12Q10 -1 0 0\" fill=\"url(#@leaf)\" /></g><g transform=\"translate(-2 -43) scale(0.6)\"><path d=\"M0 0Q-12 0 -13 -12Q-3 -11 0 0Q5 -13 14 -12Q10 -1 0 0\" fill=\"url(#@leaf)\" /></g><g transform=\"translate(-2 -50) scale(0.52)\"><path d=\"M0 0Q-12 0 -13 -12Q-3 -11 0 0Q5 -13 14 -12Q10 -1 0 0\" fill=\"url(#@leaf)\" /></g></g><g transform=\"translate(35 68) rotate(-19) scale(0.88)\"><path d=\"M0 0Q-5 -39 0 -60\" fill=\"none\" stroke=\"#43522d\" stroke-width=\"2\" stroke-linecap=\"round\"/><g transform=\"translate(-2 -8) scale(1)\"><path d=\"M0 0Q-12 0 -13 -12Q-3 -11 0 0Q5 -13 14 -12Q10 -1 0 0\" fill=\"url(#@leaf)\" /></g><g transform=\"translate(-2 -15) scale(0.92)\"><path d=\"M0 0Q-12 0 -13 -12Q-3 -11 0 0Q5 -13 14 -12Q10 -1 0 0\" fill=\"url(#@leaf)\" /></g><g transform=\"translate(-2 -22) scale(0.84)\"><path d=\"M0 0Q-12 0 -13 -12Q-3 -11 0 0Q5 -13 14 -12Q10 -1 0 0\" fill=\"url(#@leaf)\" /></g><g transform=\"translate(-2 -29) scale(0.76)\"><path d=\"M0 0Q-12 0 -13 -12Q-3 -11 0 0Q5 -13 14 -12Q10 -1 0 0\" fill=\"url(#@leaf)\" /></g><g transform=\"translate(-2 -36) scale(0.6799999999999999)\"><path d=\"M0 0Q-12 0 -13 -12Q-3 -11 0 0Q5 -13 14 -12Q10 -1 0 0\" fill=\"url(#@leaf)\" /></g><g transform=\"translate(-2 -43) scale(0.6)\"><path d=\"M0 0Q-12 0 -13 -12Q-3 -11 0 0Q5 -13 14 -12Q10 -1 0 0\" fill=\"url(#@leaf)\" /></g><g transform=\"translate(-2 -50) scale(0.52)\"><path d=\"M0 0Q-12 0 -13 -12Q-3 -11 0 0Q5 -13 14 -12Q10 -1 0 0\" fill=\"url(#@leaf)\" /></g></g><g transform=\"translate(35 68) rotate(0) scale(1)\"><path d=\"M0 0Q-5 -39 0 -60\" fill=\"none\" stroke=\"#43522d\" stroke-width=\"2\" stroke-linecap=\"round\"/><g transform=\"translate(-2 -8) scale(1)\"><path d=\"M0 0Q-12 0 -13 -12Q-3 -11 0 0Q5 -13 14 -12Q10 -1 0 0\" fill=\"url(#@leaf)\" /></g><g transform=\"translate(-2 -15) scale(0.92)\"><path d=\"M0 0Q-12 0 -13 -12Q-3 -11 0 0Q5 -13 14 -12Q10 -1 0 0\" fill=\"url(#@leaf)\" /></g><g transform=\"translate(-2 -22) scale(0.84)\"><path d=\"M0 0Q-12 0 -13 -12Q-3 -11 0 0Q5 -13 14 -12Q10 -1 0 0\" fill=\"url(#@leaf)\" /></g><g transform=\"translate(-2 -29) scale(0.76)\"><path d=\"M0 0Q-12 0 -13 -12Q-3 -11 0 0Q5 -13 14 -12Q10 -1 0 0\" fill=\"url(#@leaf)\" /></g><g transform=\"translate(-2 -36) scale(0.6799999999999999)\"><path d=\"M0 0Q-12 0 -13 -12Q-3 -11 0 0Q5 -13 14 -12Q10 -1 0 0\" fill=\"url(#@leaf)\" /></g><g transform=\"translate(-2 -43) scale(0.6)\"><path d=\"M0 0Q-12 0 -13 -12Q-3 -11 0 0Q5 -13 14 -12Q10 -1 0 0\" fill=\"url(#@leaf)\" /></g><g transform=\"translate(-2 -50) scale(0.52)\"><path d=\"M0 0Q-12 0 -13 -12Q-3 -11 0 0Q5 -13 14 -12Q10 -1 0 0\" fill=\"url(#@leaf)\" /></g></g><g transform=\"translate(35 68) rotate(19) scale(0.88)\"><path d=\"M0 0Q-5 -39 0 -60\" fill=\"none\" stroke=\"#43522d\" stroke-width=\"2\" stroke-linecap=\"round\"/><g transform=\"translate(-2 -8) scale(1)\"><path d=\"M0 0Q-12 0 -13 -12Q-3 -11 0 0Q5 -13 14 -12Q10 -1 0 0\" fill=\"url(#@leaf)\" /></g><g transform=\"translate(-2 -15) scale(0.92)\"><path d=\"M0 0Q-12 0 -13 -12Q-3 -11 0 0Q5 -13 14 -12Q10 -1 0 0\" fill=\"url(#@leaf)\" /></g><g transform=\"translate(-2 -22) scale(0.84)\"><path d=\"M0 0Q-12 0 -13 -12Q-3 -11 0 0Q5 -13 14 -12Q10 -1 0 0\" fill=\"url(#@leaf)\" /></g><g transform=\"translate(-2 -29) scale(0.76)\"><path d=\"M0 0Q-12 0 -13 -12Q-3 -11 0 0Q5 -13 14 -12Q10 -1 0 0\" fill=\"url(#@leaf)\" /></g><g transform=\"translate(-2 -36) scale(0.6799999999999999)\"><path d=\"M0 0Q-12 0 -13 -12Q-3 -11 0 0Q5 -13 14 -12Q10 -1 0 0\" fill=\"url(#@leaf)\" /></g><g transform=\"translate(-2 -43) scale(0.6)\"><path d=\"M0 0Q-12 0 -13 -12Q-3 -11 0 0Q5 -13 14 -12Q10 -1 0 0\" fill=\"url(#@leaf)\" /></g><g transform=\"translate(-2 -50) scale(0.52)\"><path d=\"M0 0Q-12 0 -13 -12Q-3 -11 0 0Q5 -13 14 -12Q10 -1 0 0\" fill=\"url(#@leaf)\" /></g></g><g transform=\"translate(35 68) rotate(38) scale(0.76)\"><path d=\"M0 0Q-5 -39 0 -60\" fill=\"none\" stroke=\"#43522d\" stroke-width=\"2\" stroke-linecap=\"round\"/><g transform=\"translate(-2 -8) scale(1)\"><path d=\"M0 0Q-12 0 -13 -12Q-3 -11 0 0Q5 -13 14 -12Q10 -1 0 0\" fill=\"url(#@leaf)\" /></g><g transform=\"translate(-2 -15) scale(0.92)\"><path d=\"M0 0Q-12 0 -13 -12Q-3 -11 0 0Q5 -13 14 -12Q10 -1 0 0\" fill=\"url(#@leaf)\" /></g><g transform=\"translate(-2 -22) scale(0.84)\"><path d=\"M0 0Q-12 0 -13 -12Q-3 -11 0 0Q5 -13 14 -12Q10 -1 0 0\" fill=\"url(#@leaf)\" /></g><g transform=\"translate(-2 -29) scale(0.76)\"><path d=\"M0 0Q-12 0 -13 -12Q-3 -11 0 0Q5 -13 14 -12Q10 -1 0 0\" fill=\"url(#@leaf)\" /></g><g transform=\"translate(-2 -36) scale(0.6799999999999999)\"><path d=\"M0 0Q-12 0 -13 -12Q-3 -11 0 0Q5 -13 14 -12Q10 -1 0 0\" fill=\"url(#@leaf)\" /></g><g transform=\"translate(-2 -43) scale(0.6)\"><path d=\"M0 0Q-12 0 -13 -12Q-3 -11 0 0Q5 -13 14 -12Q10 -1 0 0\" fill=\"url(#@leaf)\" /></g><g transform=\"translate(-2 -50) scale(0.52)\"><path d=\"M0 0Q-12 0 -13 -12Q-3 -11 0 0Q5 -13 14 -12Q10 -1 0 0\" fill=\"url(#@leaf)\" /></g></g><g transform=\"translate(35 68) rotate(57) scale(0.64)\"><path d=\"M0 0Q-5 -39 0 -60\" fill=\"none\" stroke=\"#43522d\" stroke-width=\"2\" stroke-linecap=\"round\"/><g transform=\"translate(-2 -8) scale(1)\"><path d=\"M0 0Q-12 0 -13 -12Q-3 -11 0 0Q5 -13 14 -12Q10 -1 0 0\" fill=\"url(#@leaf)\" /></g><g transform=\"translate(-2 -15) scale(0.92)\"><path d=\"M0 0Q-12 0 -13 -12Q-3 -11 0 0Q5 -13 14 -12Q10 -1 0 0\" fill=\"url(#@leaf)\" /></g><g transform=\"translate(-2 -22) scale(0.84)\"><path d=\"M0 0Q-12 0 -13 -12Q-3 -11 0 0Q5 -13 14 -12Q10 -1 0 0\" fill=\"url(#@leaf)\" /></g><g transform=\"translate(-2 -29) scale(0.76)\"><path d=\"M0 0Q-12 0 -13 -12Q-3 -11 0 0Q5 -13 14 -12Q10 -1 0 0\" fill=\"url(#@leaf)\" /></g><g transform=\"translate(-2 -36) scale(0.6799999999999999)\"><path d=\"M0 0Q-12 0 -13 -12Q-3 -11 0 0Q5 -13 14 -12Q10 -1 0 0\" fill=\"url(#@leaf)\" /></g><g transform=\"translate(-2 -43) scale(0.6)\"><path d=\"M0 0Q-12 0 -13 -12Q-3 -11 0 0Q5 -13 14 -12Q10 -1 0 0\" fill=\"url(#@leaf)\" /></g><g transform=\"translate(-2 -50) scale(0.52)\"><path d=\"M0 0Q-12 0 -13 -12Q-3 -11 0 0Q5 -13 14 -12Q10 -1 0 0\" fill=\"url(#@leaf)\" /></g></g><g transform=\"translate(35 68) rotate(76) scale(0.52)\"><path d=\"M0 0Q-5 -39 0 -60\" fill=\"none\" stroke=\"#43522d\" stroke-width=\"2\" stroke-linecap=\"round\"/><g transform=\"translate(-2 -8) scale(1)\"><path d=\"M0 0Q-12 0 -13 -12Q-3 -11 0 0Q5 -13 14 -12Q10 -1 0 0\" fill=\"url(#@leaf)\" /></g><g transform=\"translate(-2 -15) scale(0.92)\"><path d=\"M0 0Q-12 0 -13 -12Q-3 -11 0 0Q5 -13 14 -12Q10 -1 0 0\" fill=\"url(#@leaf)\" /></g><g transform=\"translate(-2 -22) scale(0.84)\"><path d=\"M0 0Q-12 0 -13 -12Q-3 -11 0 0Q5 -13 14 -12Q10 -1 0 0\" fill=\"url(#@leaf)\" /></g><g transform=\"translate(-2 -29) scale(0.76)\"><path d=\"M0 0Q-12 0 -13 -12Q-3 -11 0 0Q5 -13 14 -12Q10 -1 0 0\" fill=\"url(#@leaf)\" /></g><g transform=\"translate(-2 -36) scale(0.6799999999999999)\"><path d=\"M0 0Q-12 0 -13 -12Q-3 -11 0 0Q5 -13 14 -12Q10 -1 0 0\" fill=\"url(#@leaf)\" /></g><g transform=\"translate(-2 -43) scale(0.6)\"><path d=\"M0 0Q-12 0 -13 -12Q-3 -11 0 0Q5 -13 14 -12Q10 -1 0 0\" fill=\"url(#@leaf)\" /></g><g transform=\"translate(-2 -50) scale(0.52)\"><path d=\"M0 0Q-12 0 -13 -12Q-3 -11 0 0Q5 -13 14 -12Q10 -1 0 0\" fill=\"url(#@leaf)\" /></g></g>",
  "Тюльпаны": "<g transform=\"translate(35 64) rotate(-26)\"><path d=\"M0 0V-39\" fill=\"none\" stroke=\"#46603a\" stroke-width=\"2\" stroke-linecap=\"round\"/><path d=\"M-8 -45L-3 -41L0 -48L4 -41L8 -45Q10 -24 0 -25Q-10 -24 -8 -45\" fill=\"url(#@red)\" /></g><g transform=\"translate(35 64) rotate(-13)\"><path d=\"M0 0V-39\" fill=\"none\" stroke=\"#46603a\" stroke-width=\"2\" stroke-linecap=\"round\"/><path d=\"M-8 -45L-3 -41L0 -48L4 -41L8 -45Q10 -24 0 -25Q-10 -24 -8 -45\" fill=\"url(#@gold)\" /></g><g transform=\"translate(35 64) rotate(0)\"><path d=\"M0 0V-39\" fill=\"none\" stroke=\"#46603a\" stroke-width=\"2\" stroke-linecap=\"round\"/><path d=\"M-8 -45L-3 -41L0 -48L4 -41L8 -45Q10 -24 0 -25Q-10 -24 -8 -45\" fill=\"url(#@red)\" /></g><g transform=\"translate(35 64) rotate(13)\"><path d=\"M0 0V-39\" fill=\"none\" stroke=\"#46603a\" stroke-width=\"2\" stroke-linecap=\"round\"/><path d=\"M-8 -45L-3 -41L0 -48L4 -41L8 -45Q10 -24 0 -25Q-10 -24 -8 -45\" fill=\"url(#@gold)\" /></g><g transform=\"translate(35 64) rotate(26)\"><path d=\"M0 0V-39\" fill=\"none\" stroke=\"#46603a\" stroke-width=\"2\" stroke-linecap=\"round\"/><path d=\"M-8 -45L-3 -41L0 -48L4 -41L8 -45Q10 -24 0 -25Q-10 -24 -8 -45\" fill=\"url(#@red)\" /></g><path d=\"M24 55H46Q39 64 50 73Q60 85 49 99H21Q10 85 20 73Q31 64 24 55\" fill=\"url(#@glass)\" /><rect x=\"23\" y=\"54\" width=\"24\" height=\"4\" rx=\"2\" fill=\"url(#@gold)\"/><path d=\"M21 88Q20 80 26 76\" fill=\"none\" stroke=\"#98c3bf\" stroke-width=\"2\" stroke-linecap=\"round\"/>",
  "Кот": "<path d=\"M42 94Q67 95 61 73Q58 67 55 72\" fill=\"none\" stroke=\"url(#@oak)\" stroke-width=\"7\" stroke-linecap=\"round\"/><ellipse cx=\"33\" cy=\"76\" rx=\"20\" ry=\"23\" fill=\"url(#@oak)\"/><path d=\"M12 51L14 26L26 37H40L53 25L55 51Q54 67 33 67Q12 67 12 51\" fill=\"url(#@oak)\" /><ellipse cx=\"33\" cy=\"81\" rx=\"10\" ry=\"14\" fill=\"url(#@wax)\"/><ellipse cx=\"23\" cy=\"96\" rx=\"9\" ry=\"4\" fill=\"url(#@wax)\"/><ellipse cx=\"43\" cy=\"96\" rx=\"9\" ry=\"4\" fill=\"url(#@wax)\"/><path d=\"M19 49q4 5 8 0M39 49q4 5 8 0\" fill=\"none\" stroke=\"#261810\" stroke-width=\"2\" stroke-linecap=\"round\"/><ellipse cx=\"33\" cy=\"55\" rx=\"3\" ry=\"2\" fill=\"#eab098\"/><path d=\"M24 56l-16 -2M24 59L9 62M42 56l16 -2M42 59l15 3\" fill=\"none\" stroke=\"#fff3d9\" stroke-width=\"0.9\" stroke-linecap=\"round\"/>",
  "Сова": "<rect x=\"10\" y=\"92\" width=\"50\" height=\"8\" rx=\"2\" fill=\"url(#@oak)\"/><rect x=\"13\" y=\"90\" width=\"44\" height=\"4\" rx=\"2\" fill=\"url(#@gold)\"/><ellipse cx=\"35\" cy=\"63\" rx=\"25\" ry=\"30\" fill=\"url(#@oak)\"/><ellipse cx=\"35\" cy=\"72\" rx=\"15\" ry=\"19\" fill=\"url(#@wax)\"/><path d=\"M11 51L7 29L35 42L63 29L59 51\" fill=\"url(#@oak)\" /><ellipse cx=\"24\" cy=\"51\" rx=\"12\" ry=\"12\" fill=\"url(#@gold)\"/><ellipse cx=\"24\" cy=\"51\" rx=\"9\" ry=\"9\" fill=\"#32211b\"/><ellipse cx=\"22\" cy=\"48\" rx=\"3\" ry=\"3\" fill=\"#fff\"/><ellipse cx=\"46\" cy=\"51\" rx=\"12\" ry=\"12\" fill=\"url(#@gold)\"/><ellipse cx=\"46\" cy=\"51\" rx=\"9\" ry=\"9\" fill=\"#32211b\"/><ellipse cx=\"44\" cy=\"48\" rx=\"3\" ry=\"3\" fill=\"#fff\"/><path d=\"M31 61H39L35 68Z\" fill=\"url(#@gold)\" /><path d=\"M27 71q4 5 8 0q4 5 8 0\" fill=\"none\" stroke=\"#b68752\" stroke-width=\"1.5\" stroke-linecap=\"round\"/><path d=\"M27 76q4 5 8 0q4 5 8 0\" fill=\"none\" stroke=\"#b68752\" stroke-width=\"1.5\" stroke-linecap=\"round\"/><path d=\"M27 81q4 5 8 0q4 5 8 0\" fill=\"none\" stroke=\"#b68752\" stroke-width=\"1.5\" stroke-linecap=\"round\"/>",
  "Глобус": "<rect x=\"10\" y=\"92\" width=\"50\" height=\"8\" rx=\"2\" fill=\"url(#@oak)\"/><rect x=\"13\" y=\"90\" width=\"44\" height=\"4\" rx=\"2\" fill=\"url(#@gold)\"/><rect x=\"32\" y=\"64\" width=\"6\" height=\"28\" rx=\"2\" fill=\"url(#@gold)\"/><ellipse cx=\"35\" cy=\"46\" rx=\"31\" ry=\"31\" fill=\"url(#@gold)\"/><ellipse cx=\"35\" cy=\"46\" rx=\"28\" ry=\"28\" fill=\"url(#@glass)\"/><path d=\"M14 31L25 23L35 28L30 37L23 39L24 46L17 42ZM23 46L37 51L29 66L25 57ZM39 32L51 27L61 40L48 43L44 56L38 47L42 41L35 38Z\" fill=\"url(#@gold)\" /><path d=\"M20 14Q68 44 51 79M8 56Q40 55 60 33\" fill=\"none\" stroke=\"#f9df9f\" stroke-width=\"1.4\" stroke-linecap=\"round\"/>",
  "Луна": "<rect x=\"10\" y=\"92\" width=\"50\" height=\"8\" rx=\"2\" fill=\"url(#@oak)\"/><rect x=\"13\" y=\"90\" width=\"44\" height=\"4\" rx=\"2\" fill=\"url(#@gold)\"/><rect x=\"32\" y=\"62\" width=\"6\" height=\"29\" rx=\"2\" fill=\"url(#@gold)\"/><path d=\"M46 15C-5 3 -6 85 53 69Q64 64 66 55C22 72 13 26 46 15\" fill=\"url(#@gold)\" /><g transform=\"translate(46 38) scale(1)\"><path d=\"M0 -10L3 -3L10 -3L5 2L6 9L0 5L-6 9L-5 2L-10 -3L-3 -3Z\" fill=\"url(#@gold)\" /></g><g transform=\"translate(59 23) scale(0.52)\"><path d=\"M0 -10L3 -3L10 -3L5 2L6 9L0 5L-6 9L-5 2L-10 -3L-3 -3Z\" fill=\"url(#@gold)\" /></g>",
  "Лампа": "<rect x=\"10\" y=\"92\" width=\"50\" height=\"8\" rx=\"2\" fill=\"url(#@oak)\"/><rect x=\"13\" y=\"90\" width=\"44\" height=\"4\" rx=\"2\" fill=\"url(#@gold)\"/><rect x=\"32\" y=\"42\" width=\"6\" height=\"49\" rx=\"2\" fill=\"url(#@gold)\"/><ellipse cx=\"35\" cy=\"54\" rx=\"34\" ry=\"34\" fill=\"url(#@glow)\"/><path d=\"M51 46V67\" fill=\"none\" stroke=\"url(#@oak)\" stroke-width=\"1\" stroke-linecap=\"round\"/><ellipse cx=\"51\" cy=\"68\" rx=\"2\" ry=\"2\" fill=\"url(#@gold)\"/><path d=\"M17 20H53L66 54H4Z\" fill=\"url(#@wax)\" /><rect x=\"4\" y=\"52\" width=\"62\" height=\"4\" rx=\"2\" fill=\"url(#@gold)\"/><rect x=\"17\" y=\"18\" width=\"36\" height=\"4\" rx=\"2\" fill=\"url(#@gold)\"/><path d=\"M22 22L13 51\" fill=\"none\" stroke=\"#c99764\" stroke-width=\"0.8\" stroke-linecap=\"round\"/><path d=\"M28 22L24 51\" fill=\"none\" stroke=\"#c99764\" stroke-width=\"0.8\" stroke-linecap=\"round\"/><path d=\"M34 22L35 51\" fill=\"none\" stroke=\"#c99764\" stroke-width=\"0.8\" stroke-linecap=\"round\"/><path d=\"M40 22L46 51\" fill=\"none\" stroke=\"#c99764\" stroke-width=\"0.8\" stroke-linecap=\"round\"/><path d=\"M46 22L57 51\" fill=\"none\" stroke=\"#c99764\" stroke-width=\"0.8\" stroke-linecap=\"round\"/>",
  "Кофе": "<ellipse cx=\"35\" cy=\"95\" rx=\"33\" ry=\"5\" fill=\"url(#@wax)\"/><path d=\"M48 64C73 52 68 85 48 84\" fill=\"none\" stroke=\"url(#@gold)\" stroke-width=\"5\" stroke-linecap=\"round\"/><path d=\"M7 57H53Q55 96 30 96Q7 96 7 57\" fill=\"url(#@glass)\" /><ellipse cx=\"30\" cy=\"57\" rx=\"23\" ry=\"5\" fill=\"url(#@gold)\"/><ellipse cx=\"30\" cy=\"57\" rx=\"20\" ry=\"3\" fill=\"#452719\"/><path d=\"M30 84C6 66 26 63 30 72C36 63 53 68 30 84\" fill=\"url(#@wax)\" /><g class=\"coffee-steam\"><path d=\"M24 47C14 35 32 33 25 21M36 46C29 37 43 35 39 26\" fill=\"none\" stroke=\"#fff4d9\" stroke-width=\"2\" stroke-linecap=\"round\"/></g>",
  "Фотоаппарат": "<rect x=\"3\" y=\"54\" width=\"64\" height=\"46\" rx=\"6\" fill=\"url(#@glass)\"/><rect x=\"17\" y=\"46\" width=\"28\" height=\"14\" rx=\"2\" fill=\"url(#@oak)\"/><rect x=\"8\" y=\"49\" width=\"8\" height=\"6\" rx=\"2\" fill=\"url(#@gold)\"/><rect x=\"3\" y=\"57\" width=\"64\" height=\"10\" rx=\"2\" fill=\"url(#@gold)\"/><ellipse cx=\"34\" cy=\"78\" rx=\"19\" ry=\"19\" fill=\"#221e1c\"/><ellipse cx=\"34\" cy=\"78\" rx=\"16\" ry=\"16\" fill=\"url(#@gold)\"/><ellipse cx=\"34\" cy=\"78\" rx=\"13\" ry=\"13\" fill=\"url(#@glass)\"/><ellipse cx=\"34\" cy=\"78\" rx=\"8\" ry=\"8\" fill=\"#142128\"/><ellipse cx=\"30\" cy=\"74\" rx=\"3\" ry=\"3\" fill=\"#a7dfde\"/><rect x=\"50\" y=\"59\" width=\"10\" height=\"6\" rx=\"2\" fill=\"url(#@wax)\"/>",
  "Песочные часы": "<rect x=\"10\" y=\"92\" width=\"50\" height=\"8\" rx=\"2\" fill=\"url(#@oak)\"/><rect x=\"13\" y=\"90\" width=\"44\" height=\"4\" rx=\"2\" fill=\"url(#@gold)\"/><rect x=\"9\" y=\"17\" width=\"52\" height=\"7\" rx=\"2\" fill=\"url(#@oak)\"/><rect x=\"12\" y=\"23\" width=\"46\" height=\"3\" rx=\"2\" fill=\"url(#@gold)\"/><path d=\"M15 26V90M55 26V90\" fill=\"none\" stroke=\"url(#@gold)\" stroke-width=\"4\" stroke-linecap=\"round\"/><path d=\"M20 26H50C50 57 38 53 37 58C37 62 50 64 50 90H20C20 64 33 62 33 58C32 53 20 57 20 26\" fill=\"url(#@glass)\" /><path d=\"M23 39H47L35 58ZM21 88L35 74L49 88Z\" fill=\"url(#@gold)\" /><path d=\"M35 56V76\" fill=\"none\" stroke=\"#ffda81\" stroke-width=\"1\" stroke-linecap=\"round\"/>",
  "Пейзаж": "<rect x=\"3\" y=\"21\" width=\"64\" height=\"79\" rx=\"2\" fill=\"url(#@oak)\"/><rect x=\"7\" y=\"25\" width=\"56\" height=\"71\" rx=\"2\" fill=\"url(#@gold)\"/><rect x=\"10\" y=\"28\" width=\"50\" height=\"65\" rx=\"2\" fill=\"url(#@wax)\"/><rect x=\"14\" y=\"32\" width=\"42\" height=\"57\" rx=\"2\" fill=\"#efcfa9\"/><ellipse cx=\"40\" cy=\"45\" rx=\"8\" ry=\"8\" fill=\"url(#@clay)\"/><path d=\"M14 69L28 47L44 67L56 55V89H14Z\" fill=\"url(#@leaf)\" /><path d=\"M14 83L44 58L56 71V89H14Z\" fill=\"url(#@pine)\" /><path d=\"M22 56L28 47L35 56L29 53L26 56Z\" fill=\"#fff7e1\" />",
  "Скрипка": "<rect x=\"10\" y=\"92\" width=\"50\" height=\"8\" rx=\"2\" fill=\"url(#@oak)\"/><rect x=\"13\" y=\"90\" width=\"44\" height=\"4\" rx=\"2\" fill=\"url(#@gold)\"/><g transform=\"rotate(12 35 53)\"><rect x=\"32\" y=\"9\" width=\"6\" height=\"54\" rx=\"2\" fill=\"url(#@oak)\"/><ellipse cx=\"35\" cy=\"10\" rx=\"5\" ry=\"7\" fill=\"url(#@oak)\"/><path d=\"M27 16h16M27 22h16\" fill=\"none\" stroke=\"url(#@oak)\" stroke-width=\"3\" stroke-linecap=\"round\"/><path d=\"M35 39C21 34 15 48 24 54Q27 63 18 66C8 83 22 94 35 91C48 94 62 83 52 66Q43 63 46 54C55 48 49 34 35 39\" fill=\"url(#@clay)\" /><rect x=\"32\" y=\"23\" width=\"6\" height=\"37\" rx=\"2\" fill=\"#371e15\"/><path d=\"M30 75H40L37 90H33Z\" fill=\"#2a1713\" /><path d=\"M34 21V77M36 21V77\" fill=\"none\" stroke=\"#f5d59e\" stroke-width=\"0.7\" stroke-linecap=\"round\"/><path d=\"M24 65l3 -8M43 65l3 -8\" fill=\"none\" stroke=\"#372319\" stroke-width=\"2\" stroke-linecap=\"round\"/></g>",
  "Кристаллы": "<rect x=\"10\" y=\"92\" width=\"50\" height=\"8\" rx=\"2\" fill=\"url(#@oak)\"/><rect x=\"13\" y=\"90\" width=\"44\" height=\"4\" rx=\"2\" fill=\"url(#@gold)\"/><g transform=\"rotate(0 35 90) translate(0 0) scale(1 1)\"><path d=\"M22 90V36L35 12L48 36V90Z\" fill=\"url(#@glass)\" /><path d=\"M22 36L35 12L30 39V90H22Z\" fill=\"#90bcae\" /><path d=\"M30 39L35 12L48 36Z\" fill=\"#c5e3d3\" /><path d=\"M30 39V89\" fill=\"none\" stroke=\"#e8ffe9\" stroke-width=\"1\" stroke-linecap=\"round\"/></g><g transform=\"rotate(-22 35 90) translate(0 27) scale(1 0.7)\"><path d=\"M22 90V36L35 12L48 36V90Z\" fill=\"url(#@glass)\" /><path d=\"M22 36L35 12L30 39V90H22Z\" fill=\"#90bcae\" /><path d=\"M30 39L35 12L48 36Z\" fill=\"#c5e3d3\" /><path d=\"M30 39V89\" fill=\"none\" stroke=\"#e8ffe9\" stroke-width=\"1\" stroke-linecap=\"round\"/></g><g transform=\"rotate(22 35 90) translate(0 32) scale(1 0.65)\"><path d=\"M22 90V36L35 12L48 36V90Z\" fill=\"url(#@glass)\" /><path d=\"M22 36L35 12L30 39V90H22Z\" fill=\"#90bcae\" /><path d=\"M30 39L35 12L48 36Z\" fill=\"#c5e3d3\" /><path d=\"M30 39V89\" fill=\"none\" stroke=\"#e8ffe9\" stroke-width=\"1\" stroke-linecap=\"round\"/></g><g transform=\"translate(51 20) scale(0.6)\"><path d=\"M0 -10L3 -3L10 -3L5 2L6 9L0 5L-6 9L-5 2L-10 -3L-3 -3Z\" fill=\"url(#@gold)\" /></g>",
  "Флакон": "<rect x=\"25\" y=\"25\" width=\"20\" height=\"14\" rx=\"5\" fill=\"url(#@gold)\"/><rect x=\"29\" y=\"38\" width=\"12\" height=\"15\" rx=\"2\" fill=\"url(#@glass)\"/><path d=\"M27 47H43Q63 52 60 92L53 99H17L10 92Q7 52 27 47\" fill=\"url(#@red)\" /><rect x=\"25\" y=\"43\" width=\"20\" height=\"7\" rx=\"2\" fill=\"url(#@gold)\"/><rect x=\"17\" y=\"62\" width=\"36\" height=\"25\" rx=\"2\" fill=\"url(#@wax)\"/><g transform=\"translate(35 74) scale(0.85)\"><path d=\"M0 -10L3 -3L10 -3L5 2L6 9L0 5L-6 9L-5 2L-10 -3L-3 -3Z\" fill=\"url(#@gold)\" /></g><path d=\"M15 61Q17 54 23 53\" fill=\"none\" stroke=\"#ffe2ce\" stroke-width=\"2\" stroke-linecap=\"round\"/>",
  "Снеговик": "<ellipse cx=\"35\" cy=\"77\" rx=\"25\" ry=\"23\" fill=\"url(#@wax)\"/><ellipse cx=\"35\" cy=\"42\" rx=\"18\" ry=\"17\" fill=\"url(#@wax)\"/><rect x=\"13\" y=\"24\" width=\"44\" height=\"6\" rx=\"2\" fill=\"url(#@glass)\"/><rect x=\"21\" y=\"5\" width=\"28\" height=\"21\" rx=\"2\" fill=\"url(#@glass)\"/><rect x=\"21\" y=\"19\" width=\"28\" height=\"5\" rx=\"2\" fill=\"url(#@red)\"/><ellipse cx=\"28\" cy=\"39\" rx=\"2\" ry=\"2\" fill=\"#231918\"/><ellipse cx=\"42\" cy=\"39\" rx=\"2\" ry=\"2\" fill=\"#231918\"/><path d=\"M34 42L49 46L34 47Z\" fill=\"url(#@clay)\" /><rect x=\"15\" y=\"54\" width=\"40\" height=\"8\" rx=\"4\" fill=\"url(#@red)\"/><rect x=\"42\" y=\"59\" width=\"8\" height=\"19\" rx=\"2\" fill=\"url(#@red)\"/><ellipse cx=\"32\" cy=\"69\" rx=\"2.4\" ry=\"2.4\" fill=\"url(#@oak)\"/><ellipse cx=\"32\" cy=\"78\" rx=\"2.4\" ry=\"2.4\" fill=\"url(#@oak)\"/><ellipse cx=\"32\" cy=\"87\" rx=\"2.4\" ry=\"2.4\" fill=\"url(#@oak)\"/>",
  "Снежный шар": "<ellipse cx=\"35\" cy=\"52\" rx=\"33\" ry=\"33\" fill=\"url(#@glass)\"/><path d=\"M6 67Q40 53 64 67Q35 101 6 67\" fill=\"url(#@wax)\" /><path d=\"M17 49L33 36L49 49V67H17Z\" fill=\"url(#@clay)\" /><path d=\"M14 50L33 34L52 50\" fill=\"none\" stroke=\"#fffaf0\" stroke-width=\"4\" stroke-linecap=\"round\"/><rect x=\"23\" y=\"51\" width=\"8\" height=\"10\" rx=\"2\" fill=\"url(#@gold)\"/><rect x=\"36\" y=\"51\" width=\"8\" height=\"16\" rx=\"2\" fill=\"url(#@oak)\"/><path d=\"M17 48Q19 37 28 35\" fill=\"none\" stroke=\"#fff6d8\" stroke-width=\"2\" stroke-linecap=\"round\"/><ellipse cx=\"12\" cy=\"31\" rx=\"1.3\" ry=\"1.3\" fill=\"#fffbea\"/><ellipse cx=\"25\" cy=\"48\" rx=\"1.3\" ry=\"1.3\" fill=\"#fffbea\"/><ellipse cx=\"38\" cy=\"65\" rx=\"1.3\" ry=\"1.3\" fill=\"#fffbea\"/><ellipse cx=\"51\" cy=\"46\" rx=\"1.3\" ry=\"1.3\" fill=\"#fffbea\"/><ellipse cx=\"18\" cy=\"63\" rx=\"1.3\" ry=\"1.3\" fill=\"#fffbea\"/><ellipse cx=\"31\" cy=\"44\" rx=\"1.3\" ry=\"1.3\" fill=\"#fffbea\"/><ellipse cx=\"44\" cy=\"61\" rx=\"1.3\" ry=\"1.3\" fill=\"#fffbea\"/><ellipse cx=\"57\" cy=\"42\" rx=\"1.3\" ry=\"1.3\" fill=\"#fffbea\"/><ellipse cx=\"24\" cy=\"59\" rx=\"1.3\" ry=\"1.3\" fill=\"#fffbea\"/><ellipse cx=\"37\" cy=\"40\" rx=\"1.3\" ry=\"1.3\" fill=\"#fffbea\"/><ellipse cx=\"50\" cy=\"57\" rx=\"1.3\" ry=\"1.3\" fill=\"#fffbea\"/><ellipse cx=\"17\" cy=\"38\" rx=\"1.3\" ry=\"1.3\" fill=\"#fffbea\"/><ellipse cx=\"30\" cy=\"55\" rx=\"1.3\" ry=\"1.3\" fill=\"#fffbea\"/><ellipse cx=\"43\" cy=\"36\" rx=\"1.3\" ry=\"1.3\" fill=\"#fffbea\"/><path d=\"M15 79H55L62 98H8Z\" fill=\"url(#@oak)\" /><rect x=\"7\" y=\"96\" width=\"56\" height=\"4\" rx=\"2\" fill=\"url(#@gold)\"/><g transform=\"translate(35 89) scale(0.65)\"><path d=\"M0 -10L3 -3L10 -3L5 2L6 9L0 5L-6 9L-5 2L-10 -3L-3 -3Z\" fill=\"url(#@gold)\" /></g>",
  "Венок": "<rect x=\"10\" y=\"92\" width=\"50\" height=\"8\" rx=\"2\" fill=\"url(#@oak)\"/><rect x=\"13\" y=\"90\" width=\"44\" height=\"4\" rx=\"2\" fill=\"url(#@gold)\"/><rect x=\"32\" y=\"68\" width=\"6\" height=\"24\" rx=\"2\" fill=\"url(#@gold)\"/><g transform=\"rotate(0 35 49)\"><ellipse cx=\"35\" cy=\"24\" rx=\"10\" ry=\"6\" fill=\"url(#@pine)\"/><path d=\"M29 27L20 17L37 21Z\" fill=\"url(#@leaf)\" /><ellipse cx=\"35\" cy=\"24\" rx=\"3.5\" ry=\"3.5\" fill=\"url(#@red)\"/><ellipse cx=\"34\" cy=\"23\" rx=\"1\" ry=\"1\" fill=\"#fff\"/></g><g transform=\"rotate(15 35 49)\"><ellipse cx=\"35\" cy=\"24\" rx=\"10\" ry=\"6\" fill=\"url(#@pine)\"/><path d=\"M29 27L20 17L37 21Z\" fill=\"url(#@leaf)\" /></g><g transform=\"rotate(30 35 49)\"><ellipse cx=\"35\" cy=\"24\" rx=\"10\" ry=\"6\" fill=\"url(#@pine)\"/><path d=\"M29 27L20 17L37 21Z\" fill=\"url(#@leaf)\" /></g><g transform=\"rotate(45 35 49)\"><ellipse cx=\"35\" cy=\"24\" rx=\"10\" ry=\"6\" fill=\"url(#@pine)\"/><path d=\"M29 27L20 17L37 21Z\" fill=\"url(#@leaf)\" /><ellipse cx=\"35\" cy=\"24\" rx=\"3.5\" ry=\"3.5\" fill=\"url(#@red)\"/><ellipse cx=\"34\" cy=\"23\" rx=\"1\" ry=\"1\" fill=\"#fff\"/></g><g transform=\"rotate(60 35 49)\"><ellipse cx=\"35\" cy=\"24\" rx=\"10\" ry=\"6\" fill=\"url(#@pine)\"/><path d=\"M29 27L20 17L37 21Z\" fill=\"url(#@leaf)\" /></g><g transform=\"rotate(75 35 49)\"><ellipse cx=\"35\" cy=\"24\" rx=\"10\" ry=\"6\" fill=\"url(#@pine)\"/><path d=\"M29 27L20 17L37 21Z\" fill=\"url(#@leaf)\" /></g><g transform=\"rotate(90 35 49)\"><ellipse cx=\"35\" cy=\"24\" rx=\"10\" ry=\"6\" fill=\"url(#@pine)\"/><path d=\"M29 27L20 17L37 21Z\" fill=\"url(#@leaf)\" /><ellipse cx=\"35\" cy=\"24\" rx=\"3.5\" ry=\"3.5\" fill=\"url(#@red)\"/><ellipse cx=\"34\" cy=\"23\" rx=\"1\" ry=\"1\" fill=\"#fff\"/></g><g transform=\"rotate(105 35 49)\"><ellipse cx=\"35\" cy=\"24\" rx=\"10\" ry=\"6\" fill=\"url(#@pine)\"/><path d=\"M29 27L20 17L37 21Z\" fill=\"url(#@leaf)\" /></g><g transform=\"rotate(120 35 49)\"><ellipse cx=\"35\" cy=\"24\" rx=\"10\" ry=\"6\" fill=\"url(#@pine)\"/><path d=\"M29 27L20 17L37 21Z\" fill=\"url(#@leaf)\" /></g><g transform=\"rotate(135 35 49)\"><ellipse cx=\"35\" cy=\"24\" rx=\"10\" ry=\"6\" fill=\"url(#@pine)\"/><path d=\"M29 27L20 17L37 21Z\" fill=\"url(#@leaf)\" /><ellipse cx=\"35\" cy=\"24\" rx=\"3.5\" ry=\"3.5\" fill=\"url(#@red)\"/><ellipse cx=\"34\" cy=\"23\" rx=\"1\" ry=\"1\" fill=\"#fff\"/></g><g transform=\"rotate(150 35 49)\"><ellipse cx=\"35\" cy=\"24\" rx=\"10\" ry=\"6\" fill=\"url(#@pine)\"/><path d=\"M29 27L20 17L37 21Z\" fill=\"url(#@leaf)\" /></g><g transform=\"rotate(165 35 49)\"><ellipse cx=\"35\" cy=\"24\" rx=\"10\" ry=\"6\" fill=\"url(#@pine)\"/><path d=\"M29 27L20 17L37 21Z\" fill=\"url(#@leaf)\" /></g><g transform=\"rotate(180 35 49)\"><ellipse cx=\"35\" cy=\"24\" rx=\"10\" ry=\"6\" fill=\"url(#@pine)\"/><path d=\"M29 27L20 17L37 21Z\" fill=\"url(#@leaf)\" /><ellipse cx=\"35\" cy=\"24\" rx=\"3.5\" ry=\"3.5\" fill=\"url(#@red)\"/><ellipse cx=\"34\" cy=\"23\" rx=\"1\" ry=\"1\" fill=\"#fff\"/></g><g transform=\"rotate(195 35 49)\"><ellipse cx=\"35\" cy=\"24\" rx=\"10\" ry=\"6\" fill=\"url(#@pine)\"/><path d=\"M29 27L20 17L37 21Z\" fill=\"url(#@leaf)\" /></g><g transform=\"rotate(210 35 49)\"><ellipse cx=\"35\" cy=\"24\" rx=\"10\" ry=\"6\" fill=\"url(#@pine)\"/><path d=\"M29 27L20 17L37 21Z\" fill=\"url(#@leaf)\" /></g><g transform=\"rotate(225 35 49)\"><ellipse cx=\"35\" cy=\"24\" rx=\"10\" ry=\"6\" fill=\"url(#@pine)\"/><path d=\"M29 27L20 17L37 21Z\" fill=\"url(#@leaf)\" /><ellipse cx=\"35\" cy=\"24\" rx=\"3.5\" ry=\"3.5\" fill=\"url(#@red)\"/><ellipse cx=\"34\" cy=\"23\" rx=\"1\" ry=\"1\" fill=\"#fff\"/></g><g transform=\"rotate(240 35 49)\"><ellipse cx=\"35\" cy=\"24\" rx=\"10\" ry=\"6\" fill=\"url(#@pine)\"/><path d=\"M29 27L20 17L37 21Z\" fill=\"url(#@leaf)\" /></g><g transform=\"rotate(255 35 49)\"><ellipse cx=\"35\" cy=\"24\" rx=\"10\" ry=\"6\" fill=\"url(#@pine)\"/><path d=\"M29 27L20 17L37 21Z\" fill=\"url(#@leaf)\" /></g><g transform=\"rotate(270 35 49)\"><ellipse cx=\"35\" cy=\"24\" rx=\"10\" ry=\"6\" fill=\"url(#@pine)\"/><path d=\"M29 27L20 17L37 21Z\" fill=\"url(#@leaf)\" /><ellipse cx=\"35\" cy=\"24\" rx=\"3.5\" ry=\"3.5\" fill=\"url(#@red)\"/><ellipse cx=\"34\" cy=\"23\" rx=\"1\" ry=\"1\" fill=\"#fff\"/></g><g transform=\"rotate(285 35 49)\"><ellipse cx=\"35\" cy=\"24\" rx=\"10\" ry=\"6\" fill=\"url(#@pine)\"/><path d=\"M29 27L20 17L37 21Z\" fill=\"url(#@leaf)\" /></g><g transform=\"rotate(300 35 49)\"><ellipse cx=\"35\" cy=\"24\" rx=\"10\" ry=\"6\" fill=\"url(#@pine)\"/><path d=\"M29 27L20 17L37 21Z\" fill=\"url(#@leaf)\" /></g><g transform=\"rotate(315 35 49)\"><ellipse cx=\"35\" cy=\"24\" rx=\"10\" ry=\"6\" fill=\"url(#@pine)\"/><path d=\"M29 27L20 17L37 21Z\" fill=\"url(#@leaf)\" /><ellipse cx=\"35\" cy=\"24\" rx=\"3.5\" ry=\"3.5\" fill=\"url(#@red)\"/><ellipse cx=\"34\" cy=\"23\" rx=\"1\" ry=\"1\" fill=\"#fff\"/></g><g transform=\"rotate(330 35 49)\"><ellipse cx=\"35\" cy=\"24\" rx=\"10\" ry=\"6\" fill=\"url(#@pine)\"/><path d=\"M29 27L20 17L37 21Z\" fill=\"url(#@leaf)\" /></g><g transform=\"rotate(345 35 49)\"><ellipse cx=\"35\" cy=\"24\" rx=\"10\" ry=\"6\" fill=\"url(#@pine)\"/><path d=\"M29 27L20 17L37 21Z\" fill=\"url(#@leaf)\" /></g><path d=\"M35 71L17 63V80L35 73L53 80V63Z\" fill=\"url(#@red)\" /><ellipse cx=\"35\" cy=\"72\" rx=\"5\" ry=\"5\" fill=\"url(#@gold)\"/>",
  "Пряничный домик": "<rect x=\"10\" y=\"51\" width=\"50\" height=\"49\" rx=\"2\" fill=\"url(#@clay)\"/><rect x=\"47\" y=\"28\" width=\"9\" height=\"22\" rx=\"2\" fill=\"url(#@oak)\"/><path d=\"M2 56L35 21L68 56Z\" fill=\"url(#@oak)\" /><path d=\"M4 56L35 21L66 56\" fill=\"none\" stroke=\"#fff1da\" stroke-width=\"6\" stroke-linecap=\"round\"/><ellipse cx=\"35\" cy=\"43\" rx=\"7\" ry=\"7\" fill=\"url(#@wax)\"/><g transform=\"translate(35 43) scale(0.6)\"><path d=\"M0 -10L3 -3L10 -3L5 2L6 9L0 5L-6 9L-5 2L-10 -3L-3 -3Z\" fill=\"url(#@gold)\" /></g><rect x=\"28\" y=\"75\" width=\"14\" height=\"25\" rx=\"6\" fill=\"url(#@oak)\"/><rect x=\"14\" y=\"65\" width=\"10\" height=\"13\" rx=\"2\" fill=\"url(#@gold)\"/><rect x=\"46\" y=\"65\" width=\"10\" height=\"13\" rx=\"2\" fill=\"url(#@gold)\"/><path d=\"M10 56q5 12 10 0\" fill=\"none\" stroke=\"#fff2de\" stroke-width=\"3\" stroke-linecap=\"round\"/><path d=\"M20 56q5 12 10 0\" fill=\"none\" stroke=\"#fff2de\" stroke-width=\"3\" stroke-linecap=\"round\"/><path d=\"M30 56q5 12 10 0\" fill=\"none\" stroke=\"#fff2de\" stroke-width=\"3\" stroke-linecap=\"round\"/><path d=\"M40 56q5 12 10 0\" fill=\"none\" stroke=\"#fff2de\" stroke-width=\"3\" stroke-linecap=\"round\"/><path d=\"M50 56q5 12 10 0\" fill=\"none\" stroke=\"#fff2de\" stroke-width=\"3\" stroke-linecap=\"round\"/><rect x=\"6\" y=\"96\" width=\"58\" height=\"4\" rx=\"2\" fill=\"url(#@wax)\"/>",
  "Олень": "<path d=\"M25 42L12 29L10 11M12 29L4 23M16 32L21 15M45 42L58 29L60 11M58 29L66 23M54 32L49 15\" fill=\"none\" stroke=\"url(#@oak)\" stroke-width=\"4\" stroke-linecap=\"round\"/><ellipse cx=\"35\" cy=\"78\" rx=\"18\" ry=\"21\" fill=\"url(#@clay)\"/><path d=\"M22 42Q16 31 4 38Q9 52 21 50M48 42Q54 31 66 38Q61 52 49 50\" fill=\"url(#@oak)\" /><ellipse cx=\"35\" cy=\"50\" rx=\"20\" ry=\"19\" fill=\"url(#@clay)\"/><ellipse cx=\"26\" cy=\"47\" rx=\"2.5\" ry=\"2.5\" fill=\"#231611\"/><ellipse cx=\"44\" cy=\"47\" rx=\"2.5\" ry=\"2.5\" fill=\"#231611\"/><ellipse cx=\"35\" cy=\"58\" rx=\"11\" ry=\"8\" fill=\"url(#@wax)\"/><ellipse cx=\"35\" cy=\"55\" rx=\"6\" ry=\"6\" fill=\"url(#@red)\"/><ellipse cx=\"34\" cy=\"54\" rx=\"1\" ry=\"1\" fill=\"#fff\"/><rect x=\"19\" y=\"67\" width=\"32\" height=\"6\" rx=\"2\" fill=\"url(#@pine)\"/><ellipse cx=\"35\" cy=\"74\" rx=\"5\" ry=\"5\" fill=\"url(#@gold)\"/><ellipse cx=\"21\" cy=\"95\" rx=\"9\" ry=\"5\" fill=\"url(#@oak)\"/><ellipse cx=\"49\" cy=\"95\" rx=\"9\" ry=\"5\" fill=\"url(#@oak)\"/>"
})
  const festive=new Set(["Ёлка","Подарки","Снеговик","Снежный шар","Венок","Пряничный домик","Олень"])
  let decorSeq=0
  function decor(name){
    const n=el('span','studio-object'),prefix='deco'+(++decorSeq)+'-'
    n.innerHTML=('<svg viewBox="0 0 70 100" aria-hidden="true"><defs><linearGradient id="@clay"><stop offset="0" stop-color="#693524"/><stop offset="0.2" stop-color="#ae5033"/><stop offset="0.4" stop-color="#e89668"/><stop offset="0.6" stop-color="#cc704b"/><stop offset="0.8" stop-color="#97442d"/><stop offset="1" stop-color="#54291f"/></linearGradient><linearGradient id="@gold"><stop offset="0" stop-color="#714121"/><stop offset="0.25" stop-color="#e2ac54"/><stop offset="0.5" stop-color="#ffe3a0"/><stop offset="0.75" stop-color="#c08031"/><stop offset="1" stop-color="#88522f"/></linearGradient><linearGradient id="@wax"><stop offset="0" stop-color="#b79a75"/><stop offset="0.25" stop-color="#f9e7bc"/><stop offset="0.5" stop-color="#fff4d9"/><stop offset="0.75" stop-color="#ecd0a1"/><stop offset="1" stop-color="#c2986a"/></linearGradient><linearGradient id="@pine"><stop offset="0" stop-color="#17382a"/><stop offset="0.3333333333333333" stop-color="#517455"/><stop offset="0.6666666666666666" stop-color="#284c36"/><stop offset="1" stop-color="#112e27"/></linearGradient><linearGradient id="@leaf"><stop offset="0" stop-color="#254632"/><stop offset="0.5" stop-color="#77945a"/><stop offset="1" stop-color="#436439"/></linearGradient><linearGradient id="@red"><stop offset="0" stop-color="#5d1219"/><stop offset="0.3333333333333333" stop-color="#de4f37"/><stop offset="0.6666666666666666" stop-color="#a52426"/><stop offset="1" stop-color="#61141d"/></linearGradient><linearGradient id="@glass"><stop offset="0" stop-color="#92b8bf"/><stop offset="0.3333333333333333" stop-color="#204654"/><stop offset="0.6666666666666666" stop-color="#0e2835"/><stop offset="1" stop-color="#47636b"/></linearGradient><linearGradient id="@oak"><stop offset="0" stop-color="#341d18"/><stop offset="0.25" stop-color="#925038"/><stop offset="0.5" stop-color="#c6804d"/><stop offset="0.75" stop-color="#633121"/><stop offset="1" stop-color="#371817"/></linearGradient><radialGradient id="@glow"><stop stop-color="#fffbd7"/><stop offset=".32" stop-color="#ffb646" stop-opacity=".67"/><stop offset="1" stop-color="#ff9633" stop-opacity="0"/></radialGradient></defs>'+art[name]+'</svg>').replaceAll('@',prefix)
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
      tabs.append(button('Для дома · 18',()=>group(false)),button('Новый год · 7',()=>group(true)))
      dialog.append(tabs,opts,toggle);group(false)

    }))
    controls.classList.add('book-tools')
    scope.parentElement.append(controls)
    const frame=el('div','cabinet-frame')
    frame.setAttribute('aria-hidden','true')
    rack.append(frame)
    const turns=get('turns',{})
    const wide=r=>turns[r.id]??(legacyFace||!!(r.image?.[0]&&!meta(r).spine))
    rack.dataset.edit=String(arrange)
    const current=books.find(r=>r.id===picked)
    if(arrange){
      if(current)out.append(button(wide(current)?'Повернуть корешком':'Повернуть обложкой',()=>{turns[picked]=!wide(current);put('turns',turns);render()}))
      out.append(el('small','card-text',picked?'Коснись второго предмета, чтобы поменять их местами.':'Перетащи предмет или коснись книги, чтобы её повернуть.'))
      if(picked.startsWith('orn:'))out.append(button('Убрать декор',()=>{order.splice(order.indexOf(picked),1);save()}))
    }
    const map=new Map(books.map(r=>[r.id,r]))
    for(const id of order){
      const r=map.get(id),name=id.split(':')[1]
      if(!r&&!Object.hasOwn(art,name))continue
      const tile=button('',()=>{
        if(!arrange&&r)return show(r)
        if(!arrange)arrange=true
        if(!picked||picked===id){picked=picked?'':id;render();return}
        const a=order.indexOf(picked),b=order.indexOf(id)
        if(a>=0){order[a]=id;order[b]=picked;save()}
      },'studio-tile')
      tile.setAttribute('aria-label',r?r.title:name)
      tile.classList.toggle('picked',picked===id)
      tile.append(r?cover(r,wide(r)):decor(name))
      tile.dataset.key=id
      tile.style.setProperty('--book-h',(118+Array.from(id).reduce((a,b)=>a+b.charCodeAt(0),0)%20)+'px')
      if(arrange){
        let origin,drag=false,target
        tile.onpointerdown=e=>{
          if(!e.isPrimary||e.button!==0)return
          origin=[e.clientX,e.clientY];tile.setPointerCapture(e.pointerId)
        }
        tile.onpointermove=e=>{
          if(!origin||!e.isPrimary)return
          const x=e.clientX-origin[0],y=e.clientY-origin[1]
          if(!drag&&Math.hypot(x,y)<6)return
          drag=true;tile.style.transform='translate('+x+'px,'+y+'px) scale(1.07)';tile.classList.add('flying')
          target?.classList.remove('destination')
          target=document.elementFromPoint(e.clientX,e.clientY)?.closest('.studio-tile')
          target?.classList.add('destination')
        }
        tile.onpointerup=tile.onpointercancel=e=>{
          if(!origin||!e.isPrimary)return
          origin=null
          if(!drag)return
          drag=false;tile.onclick=null
          const dest=order.indexOf(target?.dataset.key)
          if(e.type==='pointerup'&&dest>=0){order.splice(order.indexOf(id),1);order.splice(dest,0,id);save()}
          else render()
        }
      }
      rack.append(tile)
    }
    if(!books.length)rack.append(button(all.length?'Сбросить фильтры':'＋ Первая книга',()=>all.length?reset():editor('book'),'studio-first'))
    out.append(rack)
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
        if(design)design.save(data.createdAt)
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
  document.querySelector('[data-tab="growth"]').addEventListener('click',()=>{front();load()})
}
