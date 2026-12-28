(async function () {
  'use strict';
  const authURL=document.currentScript?.src;
  const modules=["dal.js?v=4","personal.js?v=3","connections.js?v=4","app.js?v=6","habits.js?v=9","planner.js?v=15","finance.js?v=20","plant-art.js?v=1","plants.js?v=11","settings.js?v=24","menu.js?v=5","analytics.js?v=3","home.js?v=23"];
  const root=document.querySelector('#login').attachShadow({mode:'open'});
  root.innerHTML=`<style>*{box-sizing:border-box;-webkit-tap-highlight-color:transparent}
:host{font:400 16px Manrope,sans-serif;color:var(--text);background:var(--bg);line-height:normal;margin:0;min-height:100vh;min-height:100svh;display:flex;flex-direction:column;align-items:center;padding:max(30px,env(safe-area-inset-top)) 7vw max(22px,env(safe-area-inset-bottom))}
header{font-size:20px;color:var(--sage);letter-spacing:-.03em;font-weight:530}
main{width:min(100%,360px);margin:auto;padding:40px 0 24px}
.mark{display:grid;place-items:center;margin:0 auto 26px;width:78px;height:78px;border-radius:50%;background:var(--grad-up);border:var(--edge);box-shadow:var(--sh-up)}
svg{fill:none;stroke:currentColor;stroke-width:1.55;stroke-linecap:round;stroke-linejoin:round}
h1{text-align:center;font-weight:520;letter-spacing:-.04em;font-size:30px;margin:0 0 32px}
label{display:block;font-size:14px;font-weight:500;margin:21px 0 9px 12px}
input,button{line-height:normal;font:inherit;color:inherit;border:0;background:none}
input{width:100%;height:56px;padding:0 19px;border-radius:20px;box-shadow:var(--sh-in);background:var(--grad-in);font-size:16px}
input::placeholder{color:#79726b;opacity:1}
input:focus{outline:1px solid #857c74}
button{cursor:pointer;min-height:44px;font-weight:500}
button:focus-visible{outline:2px solid var(--accent)}
.box{position:relative}
#secret{padding-right:55px}
#eye{position:absolute;right:5px;top:4px;width:48px;height:48px;display:grid;place-items:center;color:var(--text-secondary)}
#submit{margin-top:32px;width:100%;height:57px;border-radius:22px;background:var(--grad-up);box-shadow:var(--sh-up);border:var(--edge);font-size:18px;display:flex;align-items:center;justify-content:center;position:relative}
#submit svg{position:absolute;right:20px}
#submit:active{box-shadow:var(--sh-in);background:var(--grad-in)}
#mode{display:block;margin:14px auto 0;color:var(--text-secondary);font-size:14px}
footer,p{text-align:center;font-size:14px;color:var(--text-secondary);line-height:1.55}
footer{font-size:13px}p{margin:14px 0 0}p:empty,[hidden]{display:none!important}
@media(max-height:690px){main{padding:22px 0 12px}.mark{width:58px;height:58px;margin-bottom:12px}h1{margin-bottom:18px;font-size:26px}label{margin-top:14px}#submit{margin-top:22px}}
input{border:1px solid var(--line);background:var(--surface-hi);box-shadow:none;border-radius:14px;height:52px}.mark{box-shadow:none;border:1px solid var(--line);border-radius:24px}#submit{background:var(--text);color:var(--bg);border-radius:15px;box-shadow:none}#submit{background:var(--sage);color:var(--ink-on-sage)}input:focus{outline:2px solid var(--clay)}@media(prefers-reduced-motion:no-preference){@keyframes auth-in{from{opacity:0;translate:0 42px}}main{animation:auth-in .65s ease-out}button{transition:scale .15s}button:active{scale:.97}#msg:not(:empty){animation:auth-in .18s ease-out}}@media(prefers-reduced-motion:reduce){*{animation:none!important;transition:none!important}}</style><header>Cup</header><main>
<div class="mark"><img src="icon-192.png?cup=mosaic1" width="78" height="78" style="border-radius:22px" alt=""></div>
<h1 id="title">Вход в Cup</h1>
<form novalidate autocomplete="off">
<div id="address"><label for="mail">Логин</label><input id="mail" type="text" autocomplete="username" autocapitalize="none" spellcheck="false" placeholder="Ваш логин" maxlength="32" required>
</div><div id="pass"><label for="secret">Пароль</label><div class="box"><input id="secret" type="password" autocomplete="current-password" placeholder="Введите пароль" required><button type="button" id="eye" aria-label="Показать пароль"><svg width="22" height="22" viewBox="0 0 24 24"><path d="M2 12Q12-3 22 12Q12 27 2 12Z"/><circle cx="12" cy="12" r="3"/><path id="slash" d="M3 3L21 21" visibility="hidden"/></svg></button></div></div>
<p role="status" id="msg"></p>
<button id="submit"><span id="action">Войти</span><svg width="21" height="21" viewBox="0 0 24 24"><path d="M4 12h16m-7-7 7 7-7 7"/></svg></button>
</form></main><footer>При первом входе выберите логин и введите действующий пароль Cup.</footer>
`;
  const by=id=>root.getElementById(id);
  const endpoint='https://npnuaogzekglcefjsksl.supabase.co/auth/v1';
  const apikey='sb_publishable_xuIDas7X7SCz0_kah_b5pA_FU1rB1lG';
  const key='modo.auth.v1', password=by('secret'), email=by('mail'), message=by('msg');
  let live, mode='login', pending, active, timer, stopped=false;
  const offlineLimit=24*60*60*1000;
  let reconnect=false;
  function canResume(session,now=Date.now()){
    const age=now-session?.verifiedAt;
    return !!(session?.uid&&session.access&&session.refresh&&Number.isFinite(session.until)&&
      Number.isFinite(session.verifiedAt)&&age>=0&&age<offlineLimit);
  }
  function temporary(error){
    return !error.status && (error.name==='TypeError'||error.name==='TimeoutError'||error.name==='NetworkError');
  }
  function connection(offline){
    reconnect=offline;
    const note=document.getElementById('connection-note');
    if(note)note.hidden=!offline;
  }
  async function prepareOffline(state=document.getElementById('offline-state'),diagnostic=false){
    let stage='Регистрация';
    const report=e=>{
      if(e.data?.modoInstallError)stage='Файл '+e.data.modoInstallError;
    };
    try{
      if(!navigator.serviceWorker)throw Error('unsupported');
      if(diagnostic)navigator.serviceWorker.addEventListener('message',report);
      const registration=await navigator.serviceWorker.register('./sw.js',{updateViaCache:'none'})
        .catch(async e=>{const old=await navigator.serviceWorker.getRegistration('./');if(!old)throw e;return old});
      stage='Установка';
      const worker=registration.installing||registration.waiting||registration.active;
      if(!worker)throw Error('missing');
      if(worker.state!=='activated'){
        await new Promise((ok,no)=>{
          const end=setTimeout(no,45000);
          worker.onstatechange=()=>{
            if(worker.state==='activated'){clearTimeout(end);ok()}
            if(worker.state==='redundant'){clearTimeout(end);no()}
          };
        });
      }
      stage='Проверка кеша';
      const channel=new MessageChannel();
      const ready=await new Promise((ok,no)=>{
        const end=setTimeout(no,5000);
        channel.port1.onmessage=e=>{clearTimeout(end);ok(e.data);channel.port1.close()};
        worker.postMessage('modo-ready',[channel.port2]);
      });
      if(!ready.complete||!authURL||ready.authURL!==authURL)throw Error('incomplete');
      state.textContent=diagnostic?'Файлы для запуска без сети готовы. Для первого входа нужен интернет.':
        'Готово к работе без сети · доступ до 24 часов с последней проверки входа. После выхода потребуется интернет.';
    }catch(e){
      state.textContent=diagnostic?stage+' · '+(e?.message||'остановлено'):'Автономный запуск не подтверждён. Откройте Cup повторно с интернетом.';
    }finally{if(diagnostic)navigator.serviceWorker?.removeEventListener('message',report)}
  }
  const fragment=new URLSearchParams(location.hash.slice(1));
  if(fragment.has('access_token')||fragment.has('error')||fragment.has('error_code')){
    history.replaceState(null,'',location.pathname);
  }
  async function api(path, body, token, method=body?'POST':'GET'){
    const headers={apikey,'Content-Type':'application/json'};
    if(token) headers.Authorization='Bearer '+token;
    const res=await fetch(path.startsWith("@")?endpoint.replace("/auth/v1",path.slice(1)):endpoint+path,{method,headers,body:body?JSON.stringify(body):undefined,
      cache:'no-store',referrerPolicy:'no-referrer',signal:AbortSignal.timeout(18000)});
    if(!res.ok) throw Object.assign(new Error('Auth'),{status:res.status});
    return res.status===204?null:res.json();
  }
  function reveal(on){
    password.type=on?'text':'password';
    by('eye').setAttribute('aria-label',on?'Скрыть пароль':'Показать пароль');
    by('slash').setAttribute('visibility',on?'visible':'hidden');
  }
  function screen(next,hint=''){password.value='';reveal(false);message.textContent=hint}
  function busy(on){
    root.querySelectorAll('input,button').forEach(el=>el.disabled=on);
  }
  function read(){
    const raw=localStorage.getItem(key);
    try{return JSON.parse(raw)}catch{return null}
  }
  function lock(fn){
    return navigator.locks?navigator.locks.request(key,fn):fn();
  }
  function closeApp(){
    stopped=true;
    live?.stop();
    clearTimeout(timer);
    document.body.replaceChildren();
    location.reload();
  }
  function watch(session){
    active=session;
    live?.update();
    clearTimeout(timer);
    const wait=reconnect?30000:Math.max(10000,session.until-Date.now()-60000);
    timer=setTimeout(check,Math.min(wait,Math.max(1000,session.verifiedAt+offlineLimit-Date.now())));
  }
  function verified(session,user){
    const next={...session,verifiedAt:Date.now(),solo:session.solo||false};
    localStorage.setItem(key,JSON.stringify(next));
    connection(false);
    watch(next);
  }
  async function check(){
    if(stopped)return;
    await lock(async()=>{
      if(stopped)return;
      const saved=read();
      if(!saved||saved.uid!==active.uid)return closeApp();
      if(navigator.onLine===false){
        if(!canResume(saved))return closeApp();
        connection(true);return watch(saved);
      }
      if(!reconnect&&saved.until>Date.now()+60000&&canResume(saved))return watch(saved);
      try{
        if(saved.until>Date.now()+60000){
          const user=await api('/user',null,saved.access);
          if(stopped||read()?.refresh!==saved.refresh)return;
          if(user.id!==saved.uid)throw {status:401};
          verified(saved,user);return;
        }
        const fresh=await api('/token?grant_type=refresh_token',{refresh_token:saved.refresh});
        if(stopped||read()?.refresh!==saved.refresh)return;
        if(fresh.user?.id!==saved.uid)throw {status:401};
        persist(fresh,fresh.user);
      }catch(e){
        if([400,401,403].includes(e.status)){
          if(read()?.refresh===saved.refresh)localStorage.removeItem(key);
          closeApp();
        }else if(!canResume(saved))closeApp();
        else {connection(true);watch(saved)}
      }
    });
  }
  function persist(tokens,user){
    if(!user?.id||!tokens.refresh_token||!tokens.access_token)throw Error('session');
    const session={solo:read()?.uid===user.id&&read()?.solo,soloLogin:read()?.uid===user.id?read()?.soloLogin:null,uid:user.id,access:tokens.access_token,refresh:tokens.refresh_token,
      until:Date.now()+1000*(Number(tokens.expires_in)||3600)};
    verified(session,user);
  }
  async function logout(){
    if((window.ModoCalendar?.hasPending||window.ModoLibrary?.hasPending||window.ModoGrowth?.hasPending||window.ModoGarden?.hasPending||window.ModoPlanner?.hasPending||window.ModoHabits?.hasPending||window.ModoPlans?.hasPending||window.ModoCategories?.hasPending||window.ModoFinance?.hasPending) && !confirm('Есть неотправленные изменения. Они останутся на этом устройстве до повторного входа в тот же аккаунт. Выйти?'))return;
    stopped=true;
    live?.stop();
    clearTimeout(timer);
    const saved=read();
    document.body.textContent='Выходим…';
    if(saved?.uid===active.uid){
      localStorage.removeItem(key);
      try{await api('/logout?scope=local',{},saved.access)}catch{
        sessionStorage.setItem('modo.logoutNotice','Вы вышли на этом устройстве. Сервер не подтвердил завершение сессии.');
      }
    }
    location.reload();
  }
  async function openApp(user){
    const cached=read()
    let profile
    if(reconnect||navigator.onLine===false){
      if(!cached?.solo){screen('login','Для первого запуска новой версии нужен интернет.');return}
      profile={login:cached.soloLogin}
    }else{
      try{profile=await api('@/rest/v1/rpc/modo_solo_profile',{},cached.access)}
      catch(e){
        if([400,401,403].includes(e.status)){localStorage.removeItem(key);screen('login','Этот профиль недоступен. Войдите по логину.');return}
        throw e
      }
      localStorage.setItem(key,JSON.stringify({...cached,solo:true,soloLogin:profile.login}))
    }
    window.ModoSolo=true
    Object.defineProperty(window,'ModoAccount',{value:user.id});
    document.querySelector('#login').remove();
    try{
      const choice=localStorage.getItem('modo.user.'+user.id+'.appearance.v1');
      if(choice==='dark'||(choice==='system'&&matchMedia('(prefers-color-scheme: dark)').matches)){
        document.documentElement.dataset.theme='dark';
        document.querySelector('meta[name="theme-color"]').content='#242220';
      }
    }catch{}
    document.body.append(document.querySelector('#private-app').content.cloneNode(true));
    const account=document.getElementById('account-name')
    const setup=document.getElementById('solo-setup')
    const field=setup.querySelector('input')
    const info=setup.querySelector('p')
    function setLogin(login){
      account.textContent=login?'Логин · '+login:'Выберите логин для входа'
      setup.hidden=!!login
      if(!login)document.querySelector('#solo-intro').hidden=false
    }
    setLogin(profile.login)
    const changes=document.createElement('div')
    changes.style.cssText='display:grid;gap:8px;margin:12px 0'
    changes.innerHTML=`<button class="btn" type="button">Изменить логин</button><button class="btn" type="button">Изменить пароль</button><p role="status" style="margin:0;font-size:14px"></p>`
    setup.after(changes)
    const box=document.createElement('dialog')
    box.id='cup-credentials'
    box.setAttribute('aria-labelledby','cred-title')
    box.innerHTML=`<style>
      #cup-credentials{box-sizing:border-box;position:fixed;inset:0;margin:auto;width:min(420px,94vw);max-height:90dvh;overflow:auto;padding:22px;border:none;border-radius:24px;background:#faf9f5;color:#252720;font:15px/1.45 Manrope,sans-serif}
      #cup-credentials::backdrop{background:#191c1866;backdrop-filter:blur(5px)}
      #cup-credentials form{display:grid;gap:14px;margin:0}
      #cup-credentials h2{font-size:22px;font-weight:600;margin:0}
      #cup-credentials label{display:grid;gap:5px;font-size:14px}
      #cup-credentials input{box-sizing:border-box;min-width:0;width:100%;font:inherit;font-size:16px;background:white;color:#252720;border:1px solid #dbdbd4;border-radius:12px;padding:12px}
      #cup-credentials button{padding:13px;border:0;border-radius:14px;font:inherit;color:inherit;background:#eaeae5}
      #cup-credentials button[type=submit]{background:#292b27;color:white}
      #cup-credentials [hidden],#cup-credentials output:empty{display:none}
      #cup-credentials small{color:#595b55}
      #cup-credentials output{font-size:14px;color:#833a26}
    </style><form>
      <h2 id="cred-title"></h2><small></small>
      <input type="text" name="username" autocomplete="username" hidden readonly>
      <label>Текущий пароль<input name="current" autocomplete="current-password" type="password" required></label>
      <label>Новый логин<input name="alias" autocomplete="off" autocapitalize="none" spellcheck="false" maxlength="32" required></label>
      <label>Новый пароль<input name="next" autocomplete="new-password" type="password" required minlength="12" maxlength="128"></label>
      <label>Повторите новый пароль<input name="repeat" autocomplete="new-password" type="password" required maxlength="128"></label>
      <output role="alert"></output>
      <div style="display:grid;grid-template-columns:1fr 1fr;gap:10px"><button type="button">Отмена</button><button type="submit">Сохранить</button></div>
    </form>`
    document.body.append(box)
    const form=box.querySelector('form'), inputs=form.elements,notice=box.querySelector('output')
    let changingPassword=false,saving=false
    function showChange(pass){
      changingPassword=pass
      changes.lastElementChild.textContent=''
      form.reset()
      notice.textContent=''
      inputs.username.value=profile.login
      box.querySelector('h2').textContent=pass?'Изменить пароль':'Изменить логин'
      box.querySelector('small').textContent=pass?'От 12 до 128 символов. После смены пароля на других устройствах может потребоваться новый вход.':'От 3 до 32 букв, цифр, дефисов или подчёркиваний. Пароль останется прежним.'
      for(const input of [inputs.alias,inputs.next,inputs.repeat]){
        input.disabled=input.parentElement.hidden=input===inputs.alias?pass:!pass
      }
      box.showModal()
      inputs.current.focus()
    }
    changes.children[0].onclick=()=>showChange(false)
    changes.children[1].onclick=()=>showChange(true)
    box.querySelector('button').onclick=()=>box.close()
    box.oncancel=e=>{if(saving)e.preventDefault()}
    box.onclose=()=>form.reset()
    form.onsubmit=async e=>{
      e.preventDefault()
      if(saving)return
      const login=inputs.alias.value.trim(),current=inputs.current.value,next=inputs.next.value
      if(!navigator.onLine){notice.textContent='Подключитесь к интернету.';return}
      if(!changingPassword&&!validLogin(login)){notice.textContent='Проверьте длину и символы логина.';return}
      if(!changingPassword&&login===profile.login){notice.textContent='Введите другой логин.';return}
      if(changingPassword&&next.length<12){notice.textContent='Нужно хотя бы 12 символов.';return}
      if(changingPassword&&next!==inputs.repeat.value){notice.textContent='Новые пароли не совпадают.';return}
      if(changingPassword&&next===current){notice.textContent='Новый пароль должен отличаться от текущего.';return}
      saving=true
      notice.textContent='Проверяем текущий пароль…'
      const enabled=[...form.querySelectorAll('button,input:enabled')]
      enabled.forEach(x=>x.disabled=true)
      let phase='profile'
      try{
        await lock(async()=>{
          const saved=read()
          if(stopped||saved?.uid!==user.id)throw Error('session')
          const actual=await api('@/rest/v1/rpc/modo_solo_profile',{},saved.access)
          phase='verify'
          const fresh=await api('@/functions/v1/modo-login',{login:actual.login,password:current})
          let keep=false
          try{
            if(fresh.user?.id!==user.id||stopped||read()?.uid!==user.id)throw Error('session')
            phase='save'
            notice.textContent='Сохраняем…'
            if(changingPassword){
              await api('/user',{password:next,current_password:current},fresh.access_token,'PUT')
              if(stopped||read()?.uid!==user.id)return
              persist(fresh,fresh.user)
              keep=true
            }else{
              await api('@/rest/v1/rpc/modo_change_login',{p_login:login},fresh.access_token)
            }
            if(stopped||read()?.uid!==user.id)return
            profile.login=changingPassword?actual.login:login
            setLogin(profile.login)
            if(actual.mode==='read')account.append(' · Только чтение')
            localStorage.setItem(key,JSON.stringify({...read(),soloLogin:profile.login}))
            box.close()
            changes.lastElementChild.textContent=changingPassword?'Пароль изменён.':'Логин изменён. При следующем входе используйте новый логин.'
          }finally{
            if(!keep&&fresh.access_token)api('/logout?scope=local',{},fresh.access_token).catch(()=>{})
          }
        })
      }catch(err){
        notice.textContent=err.status===429?'Слишком много попыток. Попробуйте позже.':
          phase==='verify'&&err.status===401?'Проверьте текущий пароль.':
          err.status===409?'Этот логин уже занят. Выберите другой.':
          err.status===422?'Сервер отклонил пароль. Попробуйте другой.':
          [401,403].includes(err.status)?'Войдите заново и повторите попытку.':
          'Не удалось подтвердить изменение. Проверьте подключение и обновите страницу.'
      }finally{
        saving=false
        enabled.forEach(x=>x.disabled=false)
        inputs.current.value=inputs.next.value=inputs.repeat.value=''
      }
    }
    if(profile.admin){
      import("./admin.js?v=1").then(({mountAdmin})=>mountAdmin(account,api,read)).catch(()=>{
        account.append(' · Панель недоступна. Обновите страницу.')
      })
    }else if(profile.mode==='read')account.append(' · Только чтение')
    document.getElementById('solo-intro').onclick=()=>{
      document.querySelector('.tab[data-tab=settings]').click()
      document.getElementById('account-group').open=true
      field.focus()
    }
    setup.onsubmit=async e=>{
      e.preventDefault()
      const name=field.value.trim()
      if(!validLogin(name)){info.textContent='От 3 до 32 букв, цифр, дефисов или подчёркиваний.';return}
      if(!confirm('Сохранить логин «'+name+'» для всех устройств? Пароль останется прежним.'))return
      try{
        const result=await api('@/rest/v1/rpc/modo_solo_profile',{p_login:name},read().access)
        if(read()?.uid!==user.id)return
        localStorage.setItem(key,JSON.stringify({...read(),solo:true,soloLogin:result.login}))
        setLogin(result.login);document.getElementById('solo-intro').hidden=true
      }catch{info.textContent='Логин не сохранён. Проверьте подключение и обновите страницу.'}
    };
    document.getElementById('sign-out').onclick=logout;
    connection(reconnect||navigator.onLine===false);
    prepareOffline();
    window.addEventListener('storage',event=>{
      if(event.key===key||event.key===null){
        if(read()?.uid!==user.id)closeApp();
        else check();
      }
    });
    window.addEventListener('pageshow',e=>{if(e.persisted)closeApp()});
    document.addEventListener('visibilitychange',()=>{if(!document.hidden)check()});
    window.addEventListener('offline',()=>{connection(true);check()});
    window.addEventListener('online',()=>check().then(()=>{if(!stopped&&!reconnect){window.ModoPlanner?.sync?.();window.ModoHabits?.sync?.();window.ModoPlans?.sync?.();window.ModoCategories?.sync?.();window.ModoFinance?.sync?.();window.ModoGarden?.sync?.();window.ModoGrowth?.sync?.();window.ModoLibrary?.sync?.();window.ModoCalendar?.sync?.()}}));
    const plantMode=new URLSearchParams(location.search).get('plants');
    const plannerMode=new URLSearchParams(location.search).get('planner');
    const financeMode=new URLSearchParams(location.search).get('finance');
    const habitMode=new URLSearchParams(location.search).get('habits');
    async function plannerRpc(action,body,kind='pilot'){
      if(navigator.onLine===false)throw Error('offline');
      if(reconnect||read()?.until<=Date.now()+10000)await check();
      if(reconnect)throw Error('offline');
      const session=read();
      if(stopped||session?.uid!==user.id||!session.access)throw Error('session');
      const headers={apikey,Authorization:'Bearer '+session.access,'Content-Type':'application/json'};
      if(profile.mode==='read'&&!['read','seat'].includes(action))throw Error('forbidden')
      if(action==='write'&&body.p_shared)throw Error('forbidden')
      if(action==='read')headers.Prefer='count=exact';
      const res=await fetch(endpoint.replace('/auth/v1','/rest/v1/rpc/modo_'+kind+'_')+action,{
        method:'POST',headers,body:JSON.stringify(body),cache:'no-store',signal:AbortSignal.timeout(15000)
      });
      if(stopped||read()?.uid!==user.id)throw Error('session');
      const data=await res.json();
      if(!res.ok)throw Error(res.status===401?'session':data.message||'rpc');
      if(action==='read'){
        const total=res.headers.get('content-range')?.split('/')[1];
        if(!Array.isArray(data)||String(data.length)!==total)throw Error('limit');
      }
      if(action==='read'&&body.p_task===null)return data.filter(r=>!r.household)
      return data;
    }
    window.ModoAllocationSync={readonly:profile?.mode==='read',call:(action,body)=>plannerRpc(action,body,'allocations')};
    const trashRoot=document.getElementById('modo-trash')
    if(trashRoot)trashRoot.emptyBin=items=>plannerRpc('empty_trash',{p_items:items})
    for(const src of modules){
      if(stopped)return;
      if(src.startsWith('finance.js')&&financeMode!=='local'){
        try{
          const {mount}=await import('./pilot/ui.js?v=19');
          if(stopped)return;
          window.ModoCategories=await mount(user.id,(action,body)=>plannerRpc(action,body,'categories'),null,false,true);
          window.ModoPlans=await mount(user.id,(action,body)=>plannerRpc(action,body,'plans'),null,false,'plans');
          window.ModoSeries=(action,body)=>plannerRpc(action,body,'series');
          window.ModoFinance=await mount(user.id,(action,body)=>plannerRpc(action,body,'finance'),null,true);
        }catch{
          document.querySelector('#fin-list').textContent='Не удалось открыть облачные операции. Обновите страницу или откройте локальный список.';
          document.querySelector('#fin-add').disabled=true;
          window.ModoFinance={view:async()=>({status:'read-error',items:[]})};
          continue;
        }
      }
      if(src.startsWith('habits.js')&&habitMode!=='local'){
        try{
          const {mount}=await import('./pilot/ui.js?v=19');
          const model=await import('./habit-model.js?v=1');
          if(stopped)return;
          window.ModoHabits=await mount(user.id,(action,body)=>plannerRpc(action,body,'habits'),model);
          window.ModoHabits.model=model;
        }catch{
          document.querySelector('#habits-list').textContent='Не удалось открыть облачные привычки. Обновите страницу или откройте локальный список.';
          document.querySelector('#habit-add').disabled=true;
          window.ModoHabits={view:async()=>({status:'read-error',items:[]})};
          continue;
        }
      }
      if(src.startsWith('analytics.js')){
        try{
          const {mount}=await import('./pilot/ui.js?v=19');
          const {cachedRpc}=await import('./plant-model.js?v=2');
          const growth=await import('./growth.js?v=14');
          if(stopped)return;
          const rpc=cachedRpc((action,body)=>plannerRpc(action,body,'growth'));
          window.ModoGrowth=await mount(user.id,rpc,growth);
          await growth.init(window.ModoGrowth,(action,body)=>plannerRpc(action,body,'shelf'));
        }catch{
          document.querySelector('#screen-growth .subtitle').textContent='Раздел недоступен. Обновите страницу.';
          document.querySelector('#grow-add').disabled=true;
        }
      }
      if(src.startsWith('analytics.js')){
        try{
          const {mount}=await import('./pilot/ui.js?v=19');
          const {cachedRpc}=await import('./plant-model.js?v=2');
          const library=await import('./library.js?v=5');
          if(stopped)return;
          const rpc=cachedRpc((action,body)=>plannerRpc(action,body,'library'));
          window.ModoLibrary=await mount(user.id,rpc,library);
          await library.init(window.ModoLibrary);
        }catch{
          document.querySelector('#screen-library .subtitle').textContent='Раздел недоступен. Обновите страницу.';
          document.querySelector('#lib-add').disabled=true;
        }
      }
      if(src.startsWith('analytics.js')){
        try{
          const {mount}=await import('./pilot/ui.js?v=19');
          const {cachedRpc}=await import('./plant-model.js?v=2');
          const calendar=await import('./calendar.js?v=6');
          if(stopped)return;
          const rpc=cachedRpc((action,body)=>plannerRpc(action,body,'calendar'));
          window.ModoCalendar=await mount(user.id,rpc,calendar);
          await calendar.init(window.ModoCalendar);
        }catch{
          document.querySelector('#screen-calendar .subtitle').textContent='Раздел недоступен. Обновите страницу.';
          document.querySelector('#cal-add').disabled=true;
        }
      }
      if(src.startsWith('plants.js')){
        const local=plantMode==='local';
        const link=document.querySelector('#plant-switch');
        if(local){
          link.href='?plants=cloud';link.textContent='К облачным растениям';
          document.querySelector('#screen-plants .subtitle').textContent='Только на этом устройстве';
        }
        try{
          const {mount}=await import('./pilot/ui.js?v=19');
          const model=await import('./plant-model.js?v=2');
          if(stopped)return;
          const rpc=model.cachedRpc((action,body)=>plannerRpc(action,body,'plants'));
          if(local)window.ModoPlantCopy={rpc,model};
          else window.ModoGarden=await mount(user.id,rpc,model);
        }catch{
          if(!local){
            document.querySelector('#plants-list').textContent='Не удалось открыть хранилище. Локальные растения доступны через меню.';
            document.querySelector('#plant-add').disabled=true;
            window.ModoGarden={view:async()=>({status:'read-error',items:[]})};
            continue;
          }
        }
      }
      if(src.startsWith('planner.js') && plannerMode!=='local'){
        try{
          const {mount}=await import('./pilot/ui.js?v=19');
          if(stopped)return;
          const tools=await import('./task-tools.js?v=4');
          window.ModoPlanner=await mount(user.id,plannerRpc);
          const planner=window.ModoPlanner;
          planner.tools=tools;
          const seatKey='modo.seat.'+user.id;
          planner.seat=Number(localStorage.getItem(seatKey))||0;
          const refreshSeat=()=>Promise.resolve(1).then(n=>{
            if(stopped||![1,2].includes(n))return;
            planner.seat=n;localStorage.setItem(seatKey,String(n));
            window.dispatchEvent(new Event('modo-planner-change'));
          }).catch(()=>{});
          refreshSeat();window.addEventListener('online',refreshSeat);
        }catch{
          document.querySelector('#tasks-list').textContent='Хранилище недоступно. Обновите страницу или откройте локальные задачи.';
          document.querySelector('#task-add').disabled=true;
          window.ModoPlanner={view:async()=>({status:'read-error',items:[]})};
          continue;
        }
      }
      try{
        await new Promise((resolve,reject)=>{
          const script=document.createElement('script');
          script.src=src;script.onload=resolve;script.onerror=reject;
          document.body.append(script);
        });
      }catch{
        document.body.textContent='Не удалось загрузить Cup. Обновите страницу.';
        return;
      }
    }
    if(!stopped){window.ModoPlanner?.sync?.();window.ModoHabits?.sync?.();window.ModoPlans?.sync?.();window.ModoCategories?.sync?.();window.ModoFinance?.sync?.();window.ModoGarden?.sync?.();window.ModoGrowth?.sync?.();window.ModoLibrary?.sync?.();window.ModoCalendar?.sync?.()}
    if(!stopped&&window.WebSocket){
      import('./live.js?v=1').then(({startLive})=>{
        if(!stopped)live=startLive(user.id,endpoint,apikey,()=>stopped||reconnect?null:read());
      }).catch(()=>{}); // Normal polling remains available.
    }
    if(['local','cloud'].includes(plantMode))document.querySelector('[data-tab="plants"]').click();
    if(financeMode==='local'){
      const link=document.querySelector('#finance-switch');
      link.href='?finance=cloud';link.textContent='К облачным операциям';
      document.querySelector('#screen-finance .subtitle').textContent='Только на этом устройстве';
    }
    if(['local','cloud'].includes(financeMode))document.querySelector('[data-tab="finance"]').click();
    if(habitMode==='local'){
      const link=document.querySelector('#habit-switch');
      link.href='?habits=cloud';link.textContent='К облачным привычкам';
      document.querySelector('#screen-habits .subtitle').textContent='Только на этом устройстве';
    }
    if(habitMode==='local'||habitMode==='cloud')document.querySelector('[data-tab="habits"]').click();
    if(plannerMode==='local'){
      const link=document.querySelector('#planner-switch');
      link.href='?planner=cloud';
      link.textContent='К облачным задачам';
      document.querySelector('#screen-planner .subtitle').textContent='Только на этом устройстве';
    }
    if(plannerMode==='cloud'||plannerMode==='local'||location.hash==='#planner')
      document.querySelector('[data-tab="planner"]').click();
  }
  by('eye').onclick=()=>reveal(password.type==='password');
  function validLogin(value){return /^[-_а-яёa-z0-9]{3,32}$/iu.test(value)}
  function errorText(e){return e.status===429?'Слишком много попыток. Попробуйте позже.':e.status===401?'Проверьте логин и пароль.':'Не удалось подключиться. Повторите попытку.'}
  root.querySelector('form').onsubmit=async e=>{
    e.preventDefault()
    const login=email.value.trim()
    if(!validLogin(login)){message.textContent='Логин — от 3 до 32 букв, цифр, дефисов или подчёркиваний.';return}
    if(!password.value){message.textContent='Введите пароль.';return}
    busy(true)
    try{
      const data=await api('@/functions/v1/modo-login',{login,password:password.value})
      password.value=''
      persist(data,data.user)
      await openApp(data.user)
    }catch(err){message.textContent=errorText(err)}
    finally{busy(false)}
  }
  busy(true)
  try{
      const notice=sessionStorage.getItem('modo.logoutNotice');
      sessionStorage.removeItem('modo.logoutNotice');
      screen('login',notice||'');
      await lock(async()=>{
        const saved=read();
        if(!saved?.refresh){
          if(new URLSearchParams(location.search).get('offline')==='check'){
            const note=root.querySelector('footer');
            note.textContent='Проверяем файлы интерфейса…';
            prepareOffline(note,true);
          }else if(navigator.onLine===false)message.textContent='Для входа нужен интернет.';
          return;
        }
        message.textContent='Проверяем вход…';
        let user;
        try{
          if(navigator.onLine===false)throw new TypeError('offline');
          if(saved.until>Date.now()+60000) {
            user=await api('/user',null,saved.access);
            if(user.id!==saved.uid)throw {status:401};
            verified(saved,user);
          }else{
            const fresh=await api('/token?grant_type=refresh_token',{refresh_token:saved.refresh});
            user=fresh.user;
            if(user?.id!==saved.uid)throw {status:401};
            if(read()?.refresh!==saved.refresh)return location.reload();
            persist(fresh,user);
          }
        }catch(e){
          if([400,401,403].includes(e.status)){
            localStorage.removeItem(key);screen('login','Войдите снова.');return;
          }
          if(!temporary(e))throw e;
          if(!canResume(saved)){
            screen('login','Для входа подключитесь к интернету. Сохранённые задачи останутся на устройстве.');
            return;
          }
          connection(true);
          watch(saved);
          user={id:saved.uid};
        }
        if(read()?.uid!==user.id)return location.reload();
        await openApp(user);
      });

  }catch(e){screen('login',errorText(e))}finally{busy(false)}
})();