export function mountAdmin(account,api,session){
 const trigger=document.createElement('button')
 trigger.type='button'
 trigger.textContent='Панель администратора'
 trigger.style.cssText='width:100%;padding:14px;border-radius:16px;background:#292b27;color:white;font:inherit'
 account.after(trigger)
 const host=document.createElement('div')
 document.body.append(host)
 const root=host.attachShadow({mode:'closed'})
 root.innerHTML=`<style>
 *{box-sizing:border-box}dialog{background:#f6f5ef;color:#252720;width:min(520px,96vw);padding:22px;border:0;border-radius:26px;max-height:90dvh;font:15px/1.45 Manrope,sans-serif}dialog::backdrop{background:#16181077;backdrop-filter:blur(5px)}
 header,.row{display:flex;align-items:center;gap:10px;justify-content:space-between;flex-wrap:wrap}
 h2,h3,p{margin:0}h2{font-size:23px;font-weight:600}h3{font-size:17px;font-weight:600;margin-bottom:8px}
 section{background:white;border-radius:18px;padding:16px;margin-top:14px}
 small,p{display:block;color:#63665d;font-size:13px;overflow-wrap:anywhere}
 button,input,select{font:inherit;font-size:16px;color:inherit;padding:11px 13px;border:0;border-radius:13px;background:#eeefe9;max-width:100%;min-width:0}
 button{cursor:pointer;font-size:14px}button.primary{background:#282b24;color:white}button:disabled{opacity:.55}input,select{width:100%;margin:4px 0 12px}
 label{font-size:13px}#list button{display:flex;justify-content:space-between;gap:10px;width:100%;margin-top:7px;text-align:left;overflow-wrap:anywhere}span{flex:none}
 #msg{position:sticky;bottom:0;background:#fff2d7;border-radius:12px;padding:10px;margin-top:10px}#msg:empty{display:none}form{margin-top:14px}
 </style><dialog aria-label="Администрирование"><header><h2>Администрирование</h2><button id="close">Закрыть</button></header>
 <small id="status"></small>
 <section><div class="row"><h3>Пользователи</h3><button class="primary" id="new">＋ Добавить</button></div>
 <p>У каждого свой набор записей. Для восстановления доступа выберите пользователя и задайте новый пароль.</p><div id="list"></div>
 <form hidden><h3 id="caption"></h3><label>Логин<input required maxlength="32" autocomplete="off" id="name"></label>
 <label>Права<select id="mode"><option value="edit">Чтение и изменение</option><option value="read">Только чтение</option><option value="blocked">Заблокирован</option></select></label>
 <label id="label">Новый пароль</label><input aria-labelledby="label" autocomplete="new-password" type="password" minlength="12" maxlength="128" id="pass" placeholder="От 12 символов">
 <p>Блокировка ограничивает серверный доступ. Уже загруженные данные могут остаться на устройстве.</p><br>
 <div class="row"><button type="button" id="cancel">Отмена</button><button class="primary" type="submit">Сохранить</button></div></form></section>
 <section><h3>Личные данные владельца</h3><p>Копия записей с сервера в JSON, включая корзину. Без паролей, истории версий и локальных изменений. Храните файл в защищённом месте.</p><br><div class="row"><button id="export">Скачать копию</button><button id="refresh">Проверить сервер</button></div></section>
 <div role="status" id="msg"></div></dialog>`
 const el=id=>root.getElementById(id),dialog=root.querySelector('dialog'),form=root.querySelector('form')
 const call=(p_action,args={})=>api('@/rest/v1/rpc/modo_admin',{p_action,...args},session().access)
 let current,busy=false
 function cancel(){form.reset();form.hidden=true;current=null}
 function edit(a){
 cancel();current=a;form.hidden=false
 el('caption').textContent=a?'Изменить профиль':'Новый пользователь'
 el('name').value=a?.login||''
 el('mode').lastElementChild.disabled=!a
 el('mode').value=a?.access_mode||'edit'
 el('pass').required=!a
 el('label').textContent=a?'Новый пароль · оставьте пустым, чтобы сохранить прежний':'Пароль'
 el('name').focus()
 }
 async function refresh(){
 const data=await call('list')
 el('status').textContent='Сервер доступен · '+new Date(data.time).toLocaleTimeString('ru')
 el('list').replaceChildren()
 if(!data.accounts.length)el('list').textContent='Пока только владелец'
 for(const a of data.accounts){
 const b=document.createElement('button'),s=document.createElement('span')
 b.textContent=a.login
 s.textContent=({edit:'Изменение',read:'Чтение',blocked:'Заблокирован'})[a.access_mode]+' ›'
 b.append(s);b.onclick=()=>edit(a);el('list').append(b)
 }
 }
 async function run(fn){
 if(busy)return
 busy=true;el('msg').textContent='Выполняю…'
 const controls=[...root.querySelectorAll('button,input,select')]
 controls.forEach(b=>b.disabled=true)
 try{el('msg').textContent=await fn()||''}
 catch(e){
 el('status').textContent='Обновите список для проверки'
 el('msg').textContent=({409:'Не удалось добавить. Проверьте уникальность логина.',422:'Сервер отклонил пароль или создание профиля.',403:'Доступ запрещён.',401:'Войдите снова.'})[e.status]||'Запрос не завершён. Проверьте соединение и обновите список перед повтором.'
 }finally{controls.forEach(b=>b.disabled=false);busy=false}
 }
 trigger.onclick=()=>{dialog.showModal();run(refresh)}
 dialog.oncancel=e=>{if(busy)e.preventDefault()}
 dialog.onclose=()=>{cancel();el('list').replaceChildren()}
 el('close').onclick=()=>dialog.close()
 el('cancel').onclick=cancel
 el('new').onclick=()=>edit(null)
 el('refresh').onclick=()=>run(async()=>{cancel();await refresh()})
 form.onsubmit=e=>{
 e.preventDefault()
 const login=el('name').value.trim(),mode=el('mode').value,password=el('pass').value,a=current
 if(!/^[-_а-яёa-z0-9]{3,32}$/iu.test(login)){el('msg').textContent='Логин от 3 до 32 букв, цифр, дефисов или подчёркиваний';return}
 if(a&&(password||mode==='blocked')&&!confirm('Применить изменения для '+a.login+'?'))return
 run(async()=>{
 if(!a||password)await api('@/functions/v1/modo-admin',{action:a?'reset':'create',login,mode,password,uid:a?.uid},session().access)
 el('pass').value=''
 if(a&&a.login!==login)await call('rename',{p_uid:a.uid,p_login:login})
 if(a&&a.access_mode!==mode)await call('mode',{p_uid:a.uid,p_mode:mode})
 cancel();await refresh();return a?'Изменения сохранены':'Пользователь создан'
 })
 }
 el('export').onclick=()=>run(async()=>{
 const data=await call('export')
 const link=document.createElement('a')
 link.href=URL.createObjectURL(new Blob([JSON.stringify(data,null,2)],{type:'application/json'}))
 link.download='MODO-'+data.created.slice(0,10)+'.json';link.click()
 setTimeout(()=>URL.revokeObjectURL(link.href),60000)
 return 'Файл подготовлен'
 })
}