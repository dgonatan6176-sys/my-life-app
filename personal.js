(function(){
  'use strict'
  const by=id=>document.getElementById(id)
  const store=window.ModoData.adapters.localStorage()
  const media=window.matchMedia('(prefers-color-scheme: dark)')
  const themeKey='appearance.v1',menuKey='drawer.hidden.v1',photoKey='profile.picture.v1'
  const items=Array.from(document.querySelectorAll('#drawer .drawer-item'))
  const themeButtons=Array.from(by('appearance').querySelectorAll('button'))
  const choices=new Map()
  const get=k=>{try{return store.get(k)}catch{return null}}
  function write(k,v,feedback){
    try{
      if(v===null)store.remove(k);else store.set(k,v)
      if(get(k)!==v)throw Error()
      feedback.textContent=''
      return true
    }catch{
      feedback.textContent='Не удалось сохранить. Проверьте свободное место на устройстве.'
      return false
    }
  }
  function applyTheme(){
    const raw=get(themeKey)
    const theme=['light','dark','system'].includes(raw)?raw:'light'
    const dark=theme==='dark'||theme==='system'&&media.matches
    document.documentElement.dataset.theme=dark?'dark':'light'
    document.querySelector('meta[name="theme-color"]').content=dark?'#242220':'#f6f1eb'
    for(const b of themeButtons)b.setAttribute('aria-pressed',String(b.value===theme))
  }
  for(const b of themeButtons)b.onclick=()=>{
    if(write(themeKey,b.value,by('personal-status')))applyTheme()
  }
  if(media.addEventListener)media.addEventListener('change',applyTheme)
  else media.addListener(applyTheme)
  applyTheme()

  const create=(tag,cls,text)=>{
    const n=document.createElement(tag);n.className=cls
    if(text)n.textContent=text
    return n
  }
  function applyMenu(){
    let hidden=[]
    try{const a=JSON.parse(get(menuKey));if(Array.isArray(a))hidden=a}catch{}
    let count=0
    for(const item of items){
      item.hidden=hidden.includes(item.dataset.tab)
      choices.get(item.dataset.tab).checked=!item.hidden
      if(!item.hidden)count++
    }
    by('visible-total').textContent=count+' из '+items.length
    by('drawer-empty').hidden=count>0
    by('show-modules').disabled=count===items.length
  }
  for(const item of items){
    const label=create('label','visibility-row',item.getAttribute('aria-label'))
    const input=create('input','visibility-check')
    input.type='checkbox'
    choices.set(item.dataset.tab,input)
    label.append(input);by('visible-list').append(label)
    input.onchange=()=>{
      const hidden=items.filter(x=>!choices.get(x.dataset.tab).checked).map(x=>x.dataset.tab)
      write(menuKey,JSON.stringify(hidden),by('personal-status'))
      applyMenu()
    }
  }
  by('show-modules').onclick=()=>{write(menuKey,null,by('personal-status'));applyMenu()}
  applyMenu()
  by('drawer-profile').onclick=()=>{
    document.querySelector('.tabbar [data-tab="settings"]').click()
    by('profile-group').open=true
    by('screen-settings').scrollTop=0
    by('set-profile').setAttribute('tabindex','-1')
    by('set-profile').focus({preventScroll:true})
  }

  async function resize(file){
    if(!file.type.startsWith('image/')||file.size>25*1024*1024)throw Error()
    const img=new Image()
    const url=URL.createObjectURL(file)
    try{
      img.src=url;await img.decode()
      const w=img.naturalWidth,h=img.naturalHeight,d=Math.min(w,h)
      if(!d)throw Error()
      const canvas=document.createElement('canvas')
      canvas.width=canvas.height=Math.min(d,320)
      const c=canvas.getContext('2d')
      c.fillStyle='#f6f1eb';c.fillRect(0,0,canvas.width,canvas.height)
      c.drawImage(img,(w-d)/2,(h-d)/2,d,d,0,0,canvas.width,canvas.height)
      const src=canvas.toDataURL('image/jpeg',0.86)
      if(!src.startsWith('data:image/jpeg;base64,'))throw Error()
      return src
    }finally{URL.revokeObjectURL(url)}
  }
  let redraw=()=>{}
  window.ModoPersonal={profile(avatar,container,initialName,showName){
    const row=create('div','photo-tools')
    const choose=create('button','chip'),remove=create('button','chip','Убрать фото')
    const picker=create('input','');picker.type='file';picker.accept='image/*';picker.hidden=true
    choose.type=remove.type='button'
    const status=create('p','card-text');status.setAttribute('role','status')
    row.append(choose,remove,picker);container.append(row,status)
    let name=initialName
    redraw=()=>{
      const photo=get(photoKey)
      const valid=!!photo&&/^data:image\/jpeg;base64,[a-zA-Z0-9+/=]+$/.test(photo)
      choose.textContent=valid?'Изменить фото':'Добавить фото'
      remove.hidden=!valid
      by('drawer-name').textContent=name||'Мой профиль'
      showName(name)
      const badge=by('drawer-avatar')
      badge.textContent=Array.from(name||'М')[0].toUpperCase()
      if(valid)for(const node of [avatar,badge]){
        const img=create('img','profile-photo');img.alt='';img.src=photo;node.replaceChildren(img)
      }
    }
    choose.onclick=()=>picker.click()
    remove.onclick=()=>{if(write(photoKey,null,status))redraw()}
    picker.onchange=async()=>{
      const file=picker.files[0];picker.value=''
      if(!file)return
      choose.disabled=remove.disabled=true
      status.textContent='Подготовка фото…'
      try{
        const data=await resize(file)
        if(write(photoKey,data,status))redraw()
      }catch{status.textContent='Не удалось открыть фото. Выберите JPEG или PNG до 25 МБ.'}
      finally{choose.disabled=remove.disabled=false}
    }
    redraw()
    return value=>{name=value;redraw()}
  }}
  window.addEventListener('storage',()=>{applyTheme();applyMenu();redraw()})
})()
