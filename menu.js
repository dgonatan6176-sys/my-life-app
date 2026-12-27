(function(){
  'use strict'
  const panel=document.getElementById('drawer')
  const trigger=document.getElementById('menu-open')
  const close=document.getElementById('menu-close')
  function dismiss(){
    if(!panel.open)return
    panel.close()
    trigger.setAttribute('aria-expanded','false')
    document.body.classList.remove('menu-open')
  }
  trigger.onclick=()=>{
    if(panel.open)return
    for(const b of panel.querySelectorAll('button'))b.tabIndex=b.hidden?-1:0
    panel.showModal()
    document.body.classList.add('menu-open')
    trigger.setAttribute('aria-expanded','true')
    panel.scrollTop=0
    close.focus({preventScroll:true})
  }
  panel.addEventListener('cancel',e=>{e.preventDefault();dismiss()})
  panel.addEventListener('click',e=>{
    if(e.target.closest('button'))return dismiss()
    const r=panel.getBoundingClientRect()
    if(e.clientX<r.left||e.clientX>r.right||e.clientY<r.top||e.clientY>r.bottom)dismiss()
  })
  document.querySelector('.tabbar').addEventListener('click',e=>{
    if(e.target.closest('.tab'))dismiss()
  })
})()
