(async function () {
  'use strict';
  const authURL=document.currentScript?.src;
  const modules=["dal.js?v=4","personal.js?v=2","connections.js?v=1","app.js?v=3","habits.js?v=8","planner.js?v=14","finance.js?v=16","plant-art.js?v=1","plants.js?v=5","settings.js?v=23","menu.js?v=4","analytics.js?v=3","home.js?v=20"];
  const root=document.querySelector('#login').attachShadow({mode:'open'});
  root.innerHTML=`<style>*{box-sizing:border-box;-webkit-tap-highlight-color:transparent}
:host{font:400 16px Manrope,sans-serif;color:var(--text);background:var(--bg);line-height:normal;margin:0;min-height:100vh;min-height:100svh;display:flex;flex-direction:column;align-items:center;padding:max(30px,env(safe-area-inset-top)) 7vw max(22px,env(safe-area-inset-bottom))}
header{font-size:20px;letter-spacing:.28em;text-indent:.28em;font-weight:530}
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
input{border:1px solid var(--line);background:var(--surface-hi);box-shadow:none;border-radius:14px;height:52px}.mark{box-shadow:none;border:1px solid var(--line);border-radius:24px}#submit{background:var(--text);color:var(--bg);border-radius:15px;box-shadow:none}</style><header>MODO</header><main>
<div class="mark"><svg width="38" height="38" viewBox="0 0 40 40"><path d="M5 18 18 6q2-2 4 0l13 12M9 15v16q0 3 3 3h16q3 0 3-3V15"/><circle cx="20" cy="21" r="3.5"/><path d="M20 25v4"/></svg></div>
<h1 id="title">Вход в MODO</h1>
<form novalidate autocomplete="off">
<div id="address"><label for="mail">Электронная почта</label><input id="mail" type="email" autocomplete="username" autocapitalize="none" placeholder="name@example.com" required>
</div><div id="pass"><label for="secret">Пароль</label><div class="box"><input id="secret" type="password" autocomplete="current-password" placeholder="Введите пароль" required><button type="button" id="eye" aria-label="Показать пароль"><svg width="22" height="22" viewBox="0 0 24 24"><path d="M2 12Q12-3 22 12Q12 27 2 12Z"/><circle cx="12" cy="12" r="3"/><path id="slash" d="M3 3L21 21" visibility="hidden"/></svg></button></div></div>
<div hidden id="again"><label for="confirm">Повторите пароль</label><input type="password" id="confirm" autocomplete="new-password"></div><div hidden id="codeBlock"><label for="otp">Код из письма</label>
<input id="otp" type="text" inputmode="numeric" autocomplete="one-time-code" spellcheck="false" placeholder="Введите код" maxlength="16"></div>
<p role="status" id="msg"></p>
<button id="submit"><span id="action">Войти</span><svg width="21" height="21" viewBox="0 0 24 24"><path d="M4 12h16m-7-7 7 7-7 7"/></svg></button>
<button type="button" id="mode">Забыли пароль?</button><button id="invite" type="button" style="display:block;margin:0 auto;font-size:14px">У меня есть приглашение</button></form></main><footer>Доступ только по приглашению</footer>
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
      state.textContent=diagnostic?stage+' · '+(e?.message||'остановлено'):'Автономный запуск не подтверждён. Откройте MODO повторно с интернетом.';
    }finally{if(diagnostic)navigator.serviceWorker?.removeEventListener('message',report)}
  }
  const fragment=new URLSearchParams(location.hash.slice(1));
  if(fragment.has('access_token')||fragment.has('error')||fragment.has('error_code')){
    history.replaceState(null,'',location.pathname);
  }
  async function api(path, body, token, method=body?'POST':'GET'){
    const headers={apikey,'Content-Type':'application/json'};
    if(token) headers.Authorization='Bearer '+token;
    const res=await fetch(endpoint+path,{method,headers,body:body?JSON.stringify(body):undefined,
      cache:'no-store',referrerPolicy:'no-referrer',signal:AbortSignal.timeout(18000)});
    if(!res.ok) throw Object.assign(new Error('Auth'),{status:res.status});
    return res.status===204?null:res.json();
  }
  function reveal(on){
    password.type=on?'text':'password';
    by('eye').setAttribute('aria-label',on?'Скрыть пароль':'Показать пароль');
    by('slash').setAttribute('visibility',on?'visible':'hidden');
  }
  function screen(next,hint=''){
    mode=next;
    const change=next==='change', reset=next==='reset', code=next==='recovery'||next==='invite';
    by('codeBlock').hidden=!code;
    by('invite').hidden=next!=='login';
    by('otp').value='';
    by('title').textContent=code?(next==='invite'?'Приглашение':'Проверьте почту'):change?'Создайте пароль':reset?'Восстановление пароля':'Вход в MODO';
    by('action').textContent=code?'Подтвердить код':change?'Сохранить пароль':reset?'Получить код':'Войти';
    by('mode').textContent=next==='login'?'Забыли пароль?':'Вернуться ко входу';
    by('address').hidden=change;
    by('again').hidden=!change;
    by('pass').hidden=reset||code;
    password.autocomplete=change?'new-password':'current-password';
    password.value=by('confirm').value='';
    reveal(false);
    message.textContent=hint;
  }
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
    const next={...session,verifiedAt:Date.now(),email:user.email||''};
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
    const session={uid:user.id,access:tokens.access_token,refresh:tokens.refresh_token,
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
    document.getElementById('account-name').textContent=user.email;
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
      return data;
    }
    const trashRoot=document.getElementById('modo-trash')
    if(trashRoot)trashRoot.emptyBin=items=>plannerRpc('empty_trash',{p_items:items})
    for(const src of modules){
      if(stopped)return;
      if(src.startsWith('finance.js')&&financeMode!=='local'){
        try{
          const {mount}=await import('./pilot/ui.js?v=17');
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
          const {mount}=await import('./pilot/ui.js?v=17');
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
          const {mount}=await import('./pilot/ui.js?v=17');
          const {cachedRpc}=await import('./plant-model.js?v=1');
          const growth=await import('./growth.js?v=2');
          if(stopped)return;
          const rpc=cachedRpc((action,body)=>plannerRpc(action,body,'growth'));
          window.ModoGrowth=await mount(user.id,rpc,growth);
          await growth.init(window.ModoGrowth);
        }catch{
          document.querySelector('#screen-growth .subtitle').textContent='Раздел недоступен. Обновите страницу.';
          document.querySelector('#grow-add').disabled=true;
        }
      }
      if(src.startsWith('analytics.js')){
        try{
          const {mount}=await import('./pilot/ui.js?v=17');
          const {cachedRpc}=await import('./plant-model.js?v=1');
          const library=await import('./library.js?v=4');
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
          const {mount}=await import('./pilot/ui.js?v=17');
          const {cachedRpc}=await import('./plant-model.js?v=1');
          const calendar=await import('./calendar.js?v=3');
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
          const {mount}=await import('./pilot/ui.js?v=17');
          const model=await import('./plant-model.js?v=1');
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
          const {mount}=await import('./pilot/ui.js?v=17');
          if(stopped)return;
          const tools=await import('./task-tools.js?v=3');
          window.ModoPlanner=await mount(user.id,plannerRpc);
          const planner=window.ModoPlanner;
          planner.tools=tools;
          const seatKey='modo.seat.'+user.id;
          planner.seat=Number(localStorage.getItem(seatKey))||0;
          const refreshSeat=()=>plannerRpc('seat',{}).then(n=>{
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
        document.body.textContent='Не удалось загрузить MODO. Обновите страницу.';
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
  const draftKey='modo.recovery.v1';
  function clearDraft(){
    pending=null;
    try{sessionStorage.removeItem(draftKey)}catch{}
  }
  function beginChange(token,user){
    pending=token;
    email.value=user.email;
    screen('change','Для '+user.email+' · не менее 8 символов');
  }
  function remember(token){
    try{sessionStorage.setItem(draftKey,JSON.stringify({token,until:Date.now()+900000}))}catch{}
  }
  function savedDraft(){
    try{const d=JSON.parse(sessionStorage.getItem(draftKey));return d?.until>Date.now()?d.token:null}catch{return null}
  }
  by('invite').onclick=()=>{
    clearDraft();
    screen('invite','Укажите почту и код из приглашения MODO.');
  };
  by('mode').onclick=()=>{
    clearDraft();
    sessionStorage.removeItem('modo.codeEmail');
    if(mode==='login') screen('reset','Укажите почту, с которой вы входите в MODO.');
    else screen('login');
  };
  function errorText(e){
    if(e.status===429)return 'Слишком много попыток. Попробуйте позже.';
    if(e.status>=500)return 'Сервис временно недоступен. Попробуйте позже.';
    if(!e.status)return 'Проверьте подключение и доступ браузера к хранилищу.';
    if(mode==='change')return 'Не удалось сохранить пароль. Проверьте срок действия ссылки и выберите другой пароль.';
    if(mode==='recovery'||mode==='invite')return 'Код не подошёл или истёк. Проверьте адрес и последнее письмо.';
    if(mode==='reset')return 'Не удалось отправить письмо. Попробуйте позже.';
    return 'Проверьте почту и пароль. Для первого входа нужен код из приглашения.';
  }
  root.querySelector('form').onsubmit=async event=>{
    event.preventDefault();
    if(by('submit').disabled)return;
    const address=email.value.trim();
    if(mode!=='change'&&!email.validity.valid){message.textContent='Проверьте адрес электронной почты.';email.focus();return}
    if(['login','change'].includes(mode)&&!password.value){message.textContent='Введите пароль.';password.focus();return}
    if(mode==='change'&&password.value.length<8){message.textContent='Используйте не менее 8 символов.';return}
    if(mode==='change'&&password.value!==by('confirm').value){message.textContent='Пароли не совпадают.';return}
    busy(true);message.textContent='Подождите…';
    try{
      if(mode==='reset'){
        await api('/recover',{email:address});
        screen('recovery','Введите код из нового письма MODO. Никому его не сообщайте.');
        try{sessionStorage.setItem('modo.codeEmail',address)}catch{}
      }else if(mode==='recovery'||mode==='invite'){
        const token=by('otp').value.replace(/\s/g,'');
        if(!/^\d{6,10}$/.test(token)){message.textContent='Введите все цифры кода из письма.';return}
        const result=await api('/verify',{email:address,token,type:mode});
        by('otp').value='';
        if(!result.access_token||!result.user?.email||result.user.email.toLowerCase()!==address.toLowerCase()){
          message.textContent='Проверьте адрес электронной почты.';return;
        }
        try{sessionStorage.removeItem('modo.codeEmail')}catch{}
        remember(result.access_token);
        beginChange(result.access_token,result.user);
      }else if(mode==='change'){
        await api('/user',{password:password.value},pending,'PUT');
        try{await api('/logout?scope=local',{},pending)}catch{}
        clearDraft();localStorage.removeItem(key);
        screen('login','Пароль сохранён. Войдите с новым паролем.');
      }else{
        const data=await api('/token?grant_type=password',{email:address,password:password.value});
        password.value='';
        persist(data,data.user);
        await openApp(data.user);
      }
    }catch(e){message.textContent=errorText(e)}
    finally{busy(false)}
  };
  busy(true);
  try{
    const incoming=fragment.get('access_token');
    const draft=savedDraft();
    if(incoming||draft){
      if(incoming&&!['invite','recovery'].includes(fragment.get('type')))throw {status:400};
      pending=incoming||draft;
      if(incoming)remember(pending);
      const user=await api('/user',null,pending);
      beginChange(pending,user);
    }else if(fragment.has('error')||fragment.has('error_code')){
      screen('reset','Эта ссылка больше не работает. Запросите код на свою почту.');
    }else{
      const lastAddress=sessionStorage.getItem('modo.codeEmail');
      if(lastAddress&&!read()?.refresh){
        email.value=lastAddress;
        screen('recovery','Введите код из последнего письма MODO.');
        return;
      }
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
          user={id:saved.uid,email:saved.email||''};
        }
        if(read()?.uid!==user.id)return location.reload();
        await openApp(user);
      });
    }
  }catch(e){
    if(pending&&[400,401,403].includes(e.status)){
      clearDraft();screen('reset','Ссылка больше не действует. Запросите новое письмо.');
    }else if(pending){
      screen('reset','Не удалось проверить ссылку. Обновите страницу или запросите новое письмо.');
    }else screen('login',errorText(e));
  }finally{busy(false)}
})();
