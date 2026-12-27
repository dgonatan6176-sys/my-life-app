(function(){
  'use strict'
  const by=id=>document.getElementById(id)
  const store=window.ModoData.adapters.localStorage()
  const media=window.matchMedia('(prefers-color-scheme: dark)')
  const themeKey='appearance.v1',menuKey='drawer.hidden.v1'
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
  window.addEventListener('storage',()=>{applyTheme();applyMenu()})
})()
