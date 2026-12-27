(async function () {
  'use strict';

  var cloud = window.ModoFinance;
  var repo = cloud || window.ModoData.repo('finance');
  var highlightScope;
  var scope = 'all', sequence = 0;
  function scoped() { return scope==='all' ? ops : ops.filter(op=>op.scope===scope); }
  function label(value) { return value==='shared'?'Общее':'Личное'; }
  async function refresh() {
    var ticket=++sequence;
    var result=await cloud.view();
    if(ticket===sequence){ ops=result.items; render(); }
  }
  async function commit(op,remove) {
    try {
      var result=await cloud.save(op,remove);
      sequence++;
      ops=result.items;
      if(!remove && scope!=='all' && op.scope!==scope){
        scope=op.scope;highlightScope();
      }
      if(!remove && !op.rev){
        if(chosenCategory!==op.category)chosenCategory='';
        if(!inPeriod(op)){period='month';chosenMonth=new Date(op.date+'T12:00:00')}
        if(filter!==op.type)filter='all';
      }
      saveFailed=false;
      render();
      closeSheet();
    } catch(error) {
      saveFailed=true;
      lastError=error.message==='stale'?'Операция изменилась. Откройте её заново.':'Не удалось сохранить операцию на устройстве.';
      await refresh();
      return false;
    }
    return true;
  }
  var guard = repo.guard;
  var lastError = '';
  var NOTES_MAX = 300;
  var PAGE_SIZE = 40;
  var MAX_KOP = 99999999999; // 999 999 999,99 руб.
  var NBSP = ' ';

  var MONTHS = [
    'Январь', 'Февраль', 'Март', 'Апрель', 'Май', 'Июнь',
    'Июль', 'Август', 'Сентябрь', 'Октябрь', 'Ноябрь', 'Декабрь'
  ];
  var MONTHS_SHORT = ['янв', 'фев', 'мар', 'апр', 'мая', 'июн', 'июл', 'авг', 'сен', 'окт', 'ноя', 'дек'];

  var CATEGORIES = {
    expense: ['Продукты', 'Транспорт', 'Жильё', 'Кафе и рестораны', 'Здоровье', 'Покупки', 'Развлечения', 'Прочее'],
    income: ['Зарплата', 'Подработка', 'Подарки', 'Проценты', 'Прочее']
  };

  // Цвета категорий расходов для диаграммы
  var CATEGORY_COLORS = {
    'Продукты': '#494540',
    'Транспорт': '#938d87',
    'Жильё': '#cdc6bf',
    'Кафе и рестораны': '#68635e',
    'Здоровье': '#b0a9a2',
    'Покупки': '#302f2e',
    'Развлечения': '#817b76',
    'Прочее': '#ddd8d3'
  };
  var FALLBACK_COLOR = '#aaa39d';

  var FILTERS = [
    { id: 'all', label: 'Все' },
    { id: 'income', label: 'Доходы' },
    { id: 'expense', label: 'Расходы' }
  ];

  var ICON_UP = '<svg viewBox="0 0 24 24" aria-hidden="true"><path d="M12 19V6M6.5 11.5 12 6l5.5 5.5"/></svg>';
  var ICON_DOWN = '<svg viewBox="0 0 24 24" aria-hidden="true"><path d="M12 5v13M6.5 12.5 12 18l5.5-5.5"/></svg>';
  var ICON_CLOSE = '<svg viewBox="0 0 24 24" aria-hidden="true"><path d="M6.5 6.5l11 11M17.5 6.5l-11 11"/></svg>';

  var summaryEl = document.getElementById('fin-summary');
  var chartEl = document.getElementById('fin-chart');
  var filterEl = document.getElementById('fin-filter');
  var listEl = document.getElementById('fin-list');
  var addBtn = document.getElementById('fin-add');
  var sheetEl = document.getElementById('sheet');
  var panelEl = document.getElementById('sheet-panel');

  if (!summaryEl || !chartEl || !filterEl || !listEl || !addBtn || !sheetEl || !panelEl) {
    return;
  }

  var ops = (await repo.read()).items;
  var filter = 'all';
  var shown = PAGE_SIZE;
  var saveFailed = false;

  /* ---------- Даты ---------- */

  function pad(n) {
    return n < 10 ? '0' + n : '' + n;
  }

  function dateKey(date) {
    return date.getFullYear() + '-' + pad(date.getMonth() + 1) + '-' + pad(date.getDate());
  }

  function isValidKey(value) {
    if (typeof value !== 'string' || !/^\d{4}-\d{2}-\d{2}$/.test(value)) {
      return false;
    }
    var parts = value.split('-');
    return dateKey(new Date(+parts[0], +parts[1] - 1, +parts[2])) === value;
  }

  function addDays(key, delta) {
    var parts = key.split('-');
    var date = new Date(+parts[0], +parts[1] - 1, +parts[2], 12, 0, 0, 0);
    date.setDate(date.getDate() + delta);
    return dateKey(date);
  }

  // «Сегодня», «Вчера», «Завтра» или «5 дек» (с годом, если год не текущий)
  function formatDate(key) {
    var today = dateKey(new Date());
    if (key === today) {
      return 'Сегодня';
    }
    if (key === addDays(today, -1)) {
      return 'Вчера';
    }
    if (key === addDays(today, 1)) {
      return 'Завтра';
    }
    var parts = key.split('-');
    var text = +parts[2] + ' ' + MONTHS_SHORT[+parts[1] - 1];
    if (parts[0] !== today.slice(0, 4)) {
      text += ' ' + parts[0];
    }
    return text;
  }

  /* ---------- Деньги ---------- */

  // Суммы хранятся целым числом копеек, чтобы не копились ошибки округления
  function groupDigits(intText) {
    return intText.replace(/\B(?=(\d{3})+(?!\d))/g, NBSP);
  }

  function formatMoney(kop) {
    var abs = Math.abs(kop);
    var rub = Math.floor(abs / 100);
    var rest = abs % 100;
    var text = groupDigits(String(rub));
    if (rest) {
      text += ',' + pad(rest);
    }
    return text + NBSP + '₽';
  }

  function formatSigned(kop, type) {
    if (type === 'income') {
      return '+' + formatMoney(kop);
    }
    return '−' + formatMoney(kop);
  }

  // «1500», «1 500», «349,90», «349.9» -> копейки; иначе null
  function parseAmount(text) {
    var s = String(text).replace(/[\s  ]/g, '').replace(',', '.');
    if (!/^\d{1,9}(\.\d{1,2})?$/.test(s)) {
      return null;
    }
    var parts = s.split('.');
    var kop = parseInt(parts[0], 10) * 100;
    if (parts[1]) {
      kop += parseInt((parts[1] + '0').slice(0, 2), 10);
    }
    if (!(kop > 0) || kop > MAX_KOP) {
      return null;
    }
    return kop;
  }

  function amountForInput(kop) {
    var rub = Math.floor(kop / 100);
    var rest = kop % 100;
    return rest ? rub + ',' + pad(rest) : String(rub);
  }

  /* ---------- Хранение ---------- */

  async function persist() {
    var result = await repo.save(ops);
    saveFailed = !result.ok;
    if (!result.ok) lastError = window.ModoData.failureText(result);
    return result.ok;
  }

  var SAVE_ERROR = 'Не удалось сохранить: в памяти браузера не хватает места или запись запрещена. Последнее изменение отменено, прежние данные сохранены.';

  var GUARD_SAVE_ERROR = 'Изменение не сохранено: данные этого раздела прочитаны не полностью, поэтому запись временно запрещена, чтобы их не потерять. Сохранённые данные не изменены.';

  function saveText() {
    return guard.active ? GUARD_SAVE_ERROR : (lastError || SAVE_ERROR);
  }

  function problemText() {
    if (guard.problem === 'read') {
      return 'Не удалось прочитать сохранённые данные из памяти браузера.';
    }
    if (guard.problem === 'json') {
      return 'Сохранённые данные повреждены и не читаются.';
    }
    if (guard.problem === 'type') {
      return 'Сохранённые данные имеют неожиданный формат.';
    }
    return 'Записей, прочитанных не полностью или не прочитанных: ' + guard.count + '.';
  }

  function goSettings() {
    var tab = document.querySelector('.tab[data-tab="settings"]');
    if (tab) {
      tab.click();
    }
  }

  function unlockGuard() {
    repo.unlock();
    saveFailed = false;
    closeSheet();
    render();
  }

  function openUnlockConfirm() {
    panelEl.textContent = '';
    panelEl.appendChild(buildSheetHeader('Подтвердите снятие защиты'));
    panelEl.appendChild(el('p', 'confirm-text',
      'Защита будет снята только до закрытия или перезагрузки приложения. После этого любое изменение в этом разделе перезапишет сохранённые данные тем, что показано на экране. Непрочитанное будет потеряно, вернуть его будет нельзя.'));
    var actions = el('div', 'sheet-actions');
    actions.appendChild(makeButton('Назад', 'btn btn-secondary', openUnlock));
    actions.appendChild(makeButton('Снять защиту', 'btn btn-danger', unlockGuard));
    panelEl.appendChild(actions);
    openSheet();
  }

  function openUnlock() {
    panelEl.textContent = '';
    panelEl.appendChild(buildSheetHeader('Снять защиту?'));
    panelEl.appendChild(el('p', 'confirm-text',
      problemText() + ' Если снять защиту, следующее изменение заменит сохранённые данные тем, что сейчас показано на экране, а то, что не удалось прочитать, будет потеряно. Данные при этом не восстанавливаются.'));
    panelEl.appendChild(el('p', 'confirm-text',
      'Сначала лучше сохранить аварийную копию: Настройки, раздел «Резервная копия», кнопка «Сохранить аварийную копию».'));
    var actions = el('div', 'sheet-actions');
    actions.appendChild(makeButton('Открыть настройки', 'btn btn-secondary', function () {
      closeSheet();
      goSettings();
    }));
    actions.appendChild(makeButton('Продолжить', 'btn btn-danger-soft', openUnlockConfirm));
    panelEl.appendChild(actions);
    openSheet();
  }

  async function recheck() {
    ops = (await repo.read()).items;
    render();
  }

  function buildGuardNote() {
    var note = el('div', 'glass-card');
    note.setAttribute('data-guard', 'on');
    var title = el('p', 'card-text');
    title.appendChild(el('strong', '', 'Данные прочитаны не полностью'));
    note.appendChild(title);
    note.appendChild(el('p', 'card-text', problemText() + ' Чтобы не потерять их, изменения в этом разделе пока не сохраняются. Данные в памяти браузера не изменены.'));
    var actions = el('div', 'sheet-actions');
    if (guard.problem === 'read') {
      actions.appendChild(makeButton('Прочитать снова', 'btn btn-secondary', recheck));
    }
    actions.appendChild(makeButton('Снять защиту…', 'btn btn-secondary', openUnlock));
    note.appendChild(actions);
    return note;
  }

  // Снимок последнего подтверждённого состояния (перед изменением) и откат к нему
  function snapshot() {
    return repo.snapshot(ops);
  }

  function restore(snap) {
    ops = repo.restore(snap);
  }

  function newId() {
    return Date.now().toString(36) + Math.random().toString(36).slice(2, 8);
  }

  function getOp(id) {
    for (var i = 0; i < ops.length; i++) {
      if (ops[i].id === id) {
        return ops[i];
      }
    }
    return null;
  }

  /* ---------- Вспомогательное для интерфейса ---------- */

  function el(tag, className, text) {
    var node = document.createElement(tag);
    if (className) {
      node.className = className;
    }
    if (text !== undefined) {
      node.textContent = text;
    }
    return node;
  }

  function makeButton(label, className, onClick) {
    var btn = el('button', className, label);
    btn.type = 'button';
    btn.addEventListener('click', onClick);
    return btn;
  }

  /* ---------- Расчёты ---------- */

  var catalog=window.ModoCategories, cats=[], period='month', chosenCategory='', from='', to='', controls;
  var catSeq=0;
  function catKey(c){return '@'+c.id}
  function catName(key,detail){
    if(!catalog||!key.startsWith('@'))return key;
    var c=cats.find(c=>catKey(c)===key);
    if(!c)return 'Категория недоступна';
    return c.title+(c.notes==='archived'?' · архив':'');
  }
  async function refreshCats(){
    var ticket=++catSeq, result=await catalog.view();
    if(ticket!==catSeq)return;
    cats=result.items;
    window.dispatchEvent(new Event('modo-category-labels'));
    render();
  }
  function inPeriod(op){
    if(chosenCategory && op.category!==chosenCategory)return false;
    if(period==='range')return (!from||op.date>=from)&&(!to||op.date<=to);
    if(period==='all')return true;
    return op.date.startsWith(dateKey(monthDate()).slice(0,period==='year'?4:7));
  }
  function pick(title,entries,value,change){
    var select=el('select','field field-select');
    select.setAttribute('aria-label',title);
    entries.forEach(([key,name])=>{var option=el('option','',name);option.value=key;select.appendChild(option)});
    select.value=value;
    select.addEventListener('change',()=>change(select.value));
    return select;
  }
  function resetList(){shown=PAGE_SIZE;render()}
  function drawControls(){
    if(!controls)return;
    controls.textContent='';
    var interval=pick('Период',[['month','Месяц'],['year','Год'],['range','Свои даты'],['all','Всё время']],period,value=>{
      period=value;resetList();
    });
    var keys=Array.from(new Set(scoped().map(op=>op.category))).sort((a,b)=>catName(a,true).localeCompare(catName(b,true),'ru'));
    if(!keys.includes(chosenCategory))chosenCategory='';
    var byCat=pick('Фильтр по категории',[['','Все категории'],...keys.map(key=>[key,catName(key,true)])],chosenCategory,value=>{
      chosenCategory=value;resetList();
    });
    controls.append(interval,byCat);
    if(period==='range'){
      var dates=el('div','');
      dates.style.cssText='display:grid;grid-template-columns:repeat(2,minmax(0,1fr));gap:8px;grid-column:1/-1';
      controls.appendChild(dates);
      ['С','По'].forEach((name,i)=>{
        var input=el('input','field field-date');
        input.type='date';input.value=i?to:from;
        input.setAttribute('aria-label',name);
        if(i&&from)input.min=from;
        if(!i&&to)input.max=to;
        input.addEventListener('change',()=>{
          if(i)to=input.value;else from=input.value;
          resetList();
        });
        input.style.minWidth='0';dates.appendChild(field(name,input));
      });
      if(from&&to&&from>to)controls.appendChild(el('p','field-error','Начало периода позже окончания'));
    }
    if(chosenCategory||period!=='month'||chosenMonth||filter!=='all')
      controls.appendChild(makeButton('Сбросить фильтры','chip',()=>{
        chosenCategory=from=to='';period='month';chosenMonth=null;filter='all';resetList();
      }));
  }
  function manage(kind='expense',area=scope==='shared'?'shared':'private',archived=false){
    panelEl.textContent='';
    panelEl.appendChild(buildSheetHeader('Мои категории'));
    var box=el('div','sheet-form fin-form');
    box.append(pick('Вид операции',[['expense','Расходы'],['income','Доходы']],kind,v=>manage(v,area,archived)));
    if(!window.ModoSolo)box.append(pick('Доступ категории',[['private','Личное'],['shared','Общее']],area,v=>manage(kind,v,archived)));
    
    var msg=el('p','field-error','');msg.setAttribute('role','alert');
    var busy=false;
    async function save(c,title,state){
      if(busy)return;
      title=title.trim().replace(/\s+/g,' ');
      if(!title||title.length>40){msg.textContent='Введите название до 40 символов.';return}
      var same=name=>name.toLowerCase()===title.toLowerCase();
      if(state==='active'&&(CATEGORIES[kind].some(same)||cats.some(x=>x.scope===area&&x.category===kind&&x.id!==c?.id&&x.notes==='active'&&same(x.title)))){
        msg.textContent='Такая категория уже есть.';return;
      }
      busy=true;
      try{
        await catalog.save({...c,scope:area,title,category:kind,notes:state});
        await refreshCats();
        if(box.parentNode===panelEl&&!sheetEl.hidden)manage(kind,area,archived);
      }catch{msg.textContent='Не удалось сохранить. Откройте категории заново.'}
      finally{busy=false}
    }
    function titleField(value){
      var input=el('input','field');input.type='text';input.maxLength=40;
      input.placeholder='Название категории';input.value=value;input.setAttribute('aria-label',value?'Название · '+value:'Новая категория');
      return input;
    }
    if(!archived){
      var fresh=titleField('');
      box.append(fresh,makeButton('Добавить категорию','btn btn-primary',()=>save(null,fresh.value,'active')));
    }
    box.append(msg,makeButton(archived?'К активным категориям':'Архив категорий','chip',()=>manage(kind,area,!archived)));
    var rows=cats.filter(c=>c.scope===area&&c.category===kind&&(c.notes==='archived')===archived);
    if(!rows.length)box.appendChild(el('p','card-text',archived?'Архив пуст':'Здесь появятся ваши категории.'));
    rows.forEach(c=>{
      var title=titleField(c.title), actions=el('div','chips');
      actions.append(makeButton('Сохранить','chip',()=>save(c,title.value,c.notes)),
        makeButton(archived?'Восстановить':'В архив','chip',()=>save(c,archived?title.value:c.title,archived?'active':'archived')));
      box.append(title,actions);
    });
    panelEl.appendChild(box);openSheet();
  }

  var planRepo=window.ModoPlans, plans=[], planSeq=0, planBox, planArchive=false;
  var planMonth=dateKey(new Date()).slice(0,7);
  function planTotal(p){
    var today=dateKey(new Date());
    return ops.reduce((sum,o)=>{
      if(o.scope!==p.scope || (p.category && p.category!==o.category))return sum;
      if(p.type==='budget')return o.type==='expense'&&o.date.slice(0,7)===p.date.slice(0,7)?sum+o.amount:sum;
      if(o.date<p.date||o.date>p.due||o.date>today)return sum;
      if(o.type==='income')return sum+o.amount;
      return p.category?sum:sum-o.amount;
    },0);
  }
  function signedMoney(value){return (value<0?'−':'')+formatMoney(value)}
  async function refreshPlans(){
    var seq=++planSeq,result=await planRepo.view();
    if(seq!==planSeq)return;
    plans=result.items;drawPlans();
  }
  function planCard(p){
    var goal=p.type==='goal', total=planTotal(p), amount=total+p.offset, left=p.amount-amount;
    var pct=amount/p.amount*100;
    var card=el('section','glass-card');
    card.style.cssText='padding:16px;display:grid;gap:9px;overflow-wrap:anywhere';
    var name=p.category?catName(p.category):goal?'Доходы минус расходы':'Все расходы';
    var today=dateKey(new Date());
    var status=left<=0?'Цель достигнута':today>p.due?'Срок прошёл':today<p.date?'Ещё не начата':'Осталось накопить';
    var heading=el('p','card-title',goal?p.notes:name);
    var sub=(goal?name+' · до '+formatDate(p.due):p.date.slice(0,7));
    var value=el('p','card-text',signedMoney(amount)+' из '+formatMoney(p.amount)+' · '+pct.toLocaleString('ru-RU',{maximumFractionDigits:1})+'%');
    var track=el('div',''),fill=el('div','');
    track.style.cssText='height:7px;border-radius:6px;background:rgba(128,120,110,.17);overflow:hidden';
    fill.style.cssText='height:100%;border-radius:inherit;background:currentColor;opacity:.65;width:'+Math.max(0,Math.min(100,pct))+'%';
    track.appendChild(fill);
    var text=goal?status+(left>0?' · '+formatMoney(left):''):(left<0?'Превышение на ':'Осталось ')+formatMoney(left);
    card.append(heading,el('p','card-text',sub),value,track,el('p','card-title',text));
    if(goal&&p.offset)card.appendChild(el('p','card-text','По операциям '+signedMoney(total)+' · поправка '+signedMoney(p.offset)));
    var actions=el('div','chips');
    var feedback=el('p','field-error','');feedback.hidden=true;
    if(!p.archived)actions.appendChild(makeButton('Изменить','chip',()=>planEditor(p.type,p)));
    actions.appendChild(makeButton(p.archived?'Восстановить':'В архив','chip',async function(){
      this.disabled=true;
      try{await savePlan({...p,archived:!p.archived})}
      catch(e){feedback.hidden=false;feedback.textContent=planError(e)}
      finally{this.disabled=false}
    }));
    card.append(actions,feedback);return card;
  }
  function drawPlans(){
    if(!planBox)return;
    planBox.replaceChildren();
    var list=plans.filter(p=>(scope==='all'||scope===p.scope)&&p.archived===planArchive);
    var when=el('div','fin-month');
    function step(n){
      var d=new Date(planMonth+'-01T12:00:00');d.setMonth(d.getMonth()+n);
      planMonth=dateKey(d).slice(0,7);drawPlans();
    }
    var d=new Date(planMonth+'-01T12:00:00');
    var prev=makeButton('‹','month-step',()=>step(-1)),next=makeButton('›','month-step',()=>step(1));
    prev.setAttribute('aria-label','Предыдущий месяц бюджета');next.setAttribute('aria-label','Следующий месяц бюджета');
    when.append(prev,el('strong','',MONTHS[d.getMonth()]+' '+d.getFullYear()),next);
    var top=el('div','chips');
    if(!planArchive)top.append(makeButton('+ Бюджет','chip',()=>planEditor('budget')),makeButton('+ Цель','chip',()=>planEditor('goal')));
    top.appendChild(makeButton(planArchive?'Активные':'Архив','chip',()=>{planArchive=!planArchive;drawPlans()}));
    planBox.append(top,el('p','card-title','Бюджеты'),when);
    var budgets=list.filter(p=>p.type==='budget'&&p.date.startsWith(planMonth)).sort((a,b)=>Number(!!a.category)-Number(!!b.category));
    if(!budgets.length)planBox.appendChild(el('p','card-text',planArchive?'За месяц нет архивных лимитов.':'На этот месяц лимитов нет.'));
    budgets.forEach(p=>planBox.appendChild(planCard(p)));
    planBox.appendChild(el('p','card-title','Цели'));
    var goals=list.filter(p=>p.type==='goal').sort((a,b)=>a.due.localeCompare(b.due));
    if(!goals.length)planBox.appendChild(el('p','card-text',planArchive?'Архив целей пуст.':'Целей пока нет.'));
    goals.forEach(p=>planBox.appendChild(planCard(p)));
  }
  function planError(e){
    return e.message==='duplicate'?'Лимит на этот месяц уже есть. Измените его в списке.':'Не удалось сохранить. Откройте запись заново.';
  }
  async function savePlan(p){
    if(!p.archived&&p.type==='budget'&&plans.some(x=>x.id!==p.id&&!x.archived&&x.type===p.type&&x.date===p.date&&x.scope===p.scope&&x.category===p.category))throw Error('duplicate');
    await planRepo.save(p);
    if(!p.archived){
      planArchive=false;
      if(scope!=='all'&&scope!==p.scope){scope=p.scope;highlightScope()}
      if(p.type==='budget')planMonth=p.date.slice(0,7);
    }
    await refreshPlans();render();
  }
  function planEditor(type,p){
    var goal=type==='goal', area=p?.scope||(scope==='shared'?'shared':'private');
    panelEl.textContent='';
    panelEl.appendChild(buildSheetHeader((p?'Изменить ':'Создать ')+(goal?'цель':'бюджет')));
    var form=el('form','sheet-form fin-form');form.noValidate=true;
    function input(name,value,kind='text'){
      var node=el('input','field');node.type=kind;node.value=value;
      node.setAttribute('aria-label',name);
      if(name.includes('₽'))node.setAttribute('inputmode','decimal');
      form.appendChild(field(name,node));return node;
    }
    var access=pick('Доступ плана',[['private','Личное'],['shared','Общее']],area,v=>{area=v;options('');preview()});
    access.disabled=!!p;
    if(!window.ModoSolo)form.appendChild(field('Доступ',access));
    var hint=el('p','card-text','');form.appendChild(hint);
    var title=goal?input('Название цели',p?.notes||''):null;
    if(goal)title.maxLength=60;
    var amount=input(goal?'Целевая сумма, ₽':'Лимит, ₽',p?amountForInput(p.amount):'');
    var start=input(goal?'Начало':'Месяц бюджета',goal?(p?.date||dateKey(new Date())):(p?.date.slice(0,7)||planMonth),goal?'date':'month');
    if(!goal&&p)start.disabled=true;
    var due=goal?input('Срок',p?.due||'','date'):null;
    var slot=el('div',''),category;
    form.appendChild(slot);
    function options(current){
      hint.hidden=true;
      var kind=goal?'income':'expense';
      var keys=CATEGORIES[kind].concat(cats.filter(c=>c.scope===area&&c.category===kind&&c.notes==='active').map(catKey));
      if(current&&!keys.includes(current))keys.push(current);
      category=pick('Расчёт',[['',goal?'Доходы минус расходы':'Все расходы'],...keys.map(k=>[k,(goal?'Доходы · ':'')+catName(k)])],current,preview);
      category.disabled=!!p&&!goal;
      slot.replaceChildren(field(goal?'Способ расчёта':'Категория расходов',category));
    }
    options(p?.category||'');
    var adjustment=goal?input('Ручная поправка, ₽',amountForInput(Math.abs(p?.offset||0))):null;
    var minus;
    if(goal){
      minus=pick('Направление поправки',[['plus','Прибавить'],['minus','Вычесть']],p?.offset<0?'minus':'plus',preview);
      form.appendChild(minus);
    }
    var info=el('p','card-text','');form.appendChild(info);
    function data(){
      var offset=goal?(!adjustment.value.trim()||/^0+([,.]0{1,2})?$/.test(adjustment.value.trim())?0:parseAmount(adjustment.value)):0;
      return {...p,scope:area,type,notes:goal?title.value.trim():'',amount:parseAmount(amount.value),date:goal?start.value:start.value+'-01',due:goal?due.value:'',category:category.value,offset:offset===null?null:(minus?.value==='minus'?-offset:offset),archived:false};
    }
    function preview(){
      var draft=data();
      info.textContent=goal?'Учитываются операции с даты начала по срок цели включительно, без будущих дат. Поправка сохранится при пересчёте.':'Расходы категории уже входят в расходы месяца.';
      if(goal&&draft.due&&draft.date&&draft.offset!==null)info.textContent+=' Сейчас · '+signedMoney(planTotal(draft)+draft.offset);
    }
    form.addEventListener('input',preview);preview();
    var msg=el('p','field-error','');msg.setAttribute('role','alert');
    var actions=el('div','sheet-actions'),save=el('button','btn btn-primary','Сохранить');save.type='submit';
    actions.append(makeButton('Отмена','btn btn-secondary',closeSheet),save);
    form.append(msg,actions);
    form.addEventListener('submit',async event=>{
      event.preventDefault();if(save.disabled)return;
      var draft=data();
      if(!draft.amount||draft.offset===null){msg.textContent='Проверьте сумму и копейки.';return}
      if(goal&&(!draft.notes||draft.notes.length>60)){msg.textContent='Введите название до 60 символов.';return}
      if(!isValidKey(draft.date)||(goal&&(!isValidKey(draft.due)||draft.date>draft.due))){msg.textContent='Проверьте даты. Срок не может быть раньше начала.';return}
      if(draft.category.startsWith('@')&&draft.category!==p?.category&&!cats.some(c=>catKey(c)===draft.category&&c.scope===area&&c.notes==='active')){msg.textContent='Выберите доступную категорию.';return}
      save.disabled=true;
      try{await savePlan(draft);if(form.parentNode===panelEl)closeSheet()}
      catch(e){msg.textContent=planError(e)}
      finally{save.disabled=false}
    });
    panelEl.appendChild(form);openSheet();
  }
  var chosenMonth = null;
  function setupAllocation(){
    const box=document.getElementById('alloc'),find=q=>box.querySelector(q);
    if(!box?.querySelector||!find('form'))return ()=>{};
    const storage=window.ModoData.adapters.localStorage();
    const source=find('select'),list=find('.af-list'),form=find('form'),input=find('input'),notice=find('small');
    const names=['Цель','Отложено','Оплачено'];
    let month='',rows=[],raw=null,loaded='',lastPeriod='';
    const key=()=>['allocation',month,source.value].join('.');
    function button(label,title,fn,cls=''){
      const b=document.createElement('button');b.type='button';b.className=cls;b.textContent=label;b.setAttribute('aria-label',title);b.onclick=fn;return b;
    }
    const api=window.ModoAllocationSync;
    const status=document.createElement('small');
    status.setAttribute('role','status');notice.after(status);
    const pending=new Set(),running=new Set();
    const validKey=k=>/^allocation\.\d{4}-\d{2}\.(advance|salary|other)$/.test(k);
    function normalize(items){return items.map(({text,state})=>({text,state}))}
    function merge(remote,local){
      const left=remote.slice(),extra=[];
      for(const row of local){
        const i=left.findIndex(x=>x.text===row.text&&x.state===row.state);
        if(i<0)extra.push(row);else left.splice(i,1);
      }
      return remote.concat(extra);
    }
    function schedule(k){
      if(!api||!validKey(k))return;
      pending.add(k);
      if(!running.has(k))void sync(k);
    }
    function report(k,msg){if(k===loaded)status.textContent=msg}
    async function sync(k){
      running.add(k);pending.delete(k);
      const [,month,source]=k.split('.');
      const args={p_month:month+'-01',p_source:source};
      const meta='cloud.'+k;
      try{
        const before=storage.get(k);
        const local=normalize(JSON.parse(before||'[]'));
        const base=JSON.parse(storage.get(meta)||'null');
        const dirty=base?JSON.stringify(local)!==JSON.stringify(base.items):local.length>0;
        if(dirty)report(k,'Сохраняем…');
        const [result]=await api.call('read',args);
        if(storage.get(k)!==before){pending.add(k);return}
        let rev=result?.rev||0, items=normalize(result?.items||[]);
        let combined=false;
        if(dirty&&JSON.stringify(local)!==JSON.stringify(items)){
          if(api.readonly){report(k,'Только чтение. Местная копия сохранена.');return}
          combined=rev!==(base?.rev||0);
          const next=combined?merge(items,local):local;
          if(JSON.stringify(next)!==JSON.stringify(items)){
            rev=await api.call('write',{...args,p_rev:rev,p_items:next});
            items=next;
          }
        }
        const value=JSON.stringify(items);
        if(storage.get(k)!==before){
          if(dirty&&rev&&(JSON.stringify(items)===JSON.stringify(local)))storage.set(meta,JSON.stringify({rev,items}));
          pending.add(k);return;
        }
        if(combined)storage.set('backup.'+k+'.'+Date.now(),before);
        if(before!==null||rev){
          storage.set(k,value);
          storage.set(meta,JSON.stringify({rev,items}));
        }
        if(k===loaded&&raw!==storage.get(k)){
          if(list.querySelector('input')){report(k,'Список изменился на другом устройстве. Заверши правку.');return}
          raw=storage.get(k);rows=items;paint();
        }
        if(combined&&k===loaded)notice.textContent='Списки объединены. Проверь строки с разными статусами.';
        report(k,api.readonly?'Только чтение':'Синхронизировано');
      }catch(err){
        report(k,'Нет синхронизации. Повторим автоматически.');
        if(err.message==='conflict')setTimeout(()=>schedule(k),800);
      }finally{
        running.delete(k);
        if(pending.has(k))schedule(k);
      }
    }
    function resume(){
      if(document.hidden||!api)return;
      schedule(loaded);
      try{
        for(const k of storage.keys().filter(validKey)){
          if(k===loaded)continue;
          const cached=JSON.parse(storage.get('cloud.'+k)||'null');
          if(!cached||JSON.stringify(cached.items)!==storage.get(k))schedule(k);
        }
      }catch{status.textContent='Не удалось проверить локальные списки.'}
    }
    window.addEventListener('online',resume);
    document.addEventListener('visibilitychange',resume);
    setTimeout(resume,1000);
    setInterval(()=>{if(!document.hidden&&(!box.closest('.screen').hidden||status.textContent.startsWith('Нет синхронизации')))resume()},15000);
    if(api?.readonly){form.style.display='none';list.inert=true}
    function commit(next,redraw=true){
      if(api?.readonly)return false;
      try{
        if(loaded!==key()||storage.get(loaded)!==raw){load();notice.textContent='Список изменился. Проверь его и повтори действие.';return false}
        const value=JSON.stringify(next);
        storage.set(loaded,value);raw=value;schedule(loaded);rows=next;notice.textContent='';if(redraw)paint();else find('.af-meter i').style.width=(100*rows.filter(x=>x.state===2).length/rows.length)+'%';return true;
      }catch{notice.textContent='Не удалось сохранить. Проверь свободное место.';return false}
    }
    function paint(){
      list.replaceChildren();
      const paid=rows.filter(r=>r.state===2).length;
      find('.af-meter i').style.width=(rows.length?100*paid/rows.length:0)+'%';
      rows.forEach((r,i)=>{
        const line=document.createElement('div');line.className='af-row';line.dataset.s=r.state;
        const update=patch=>commit(rows.map((x,j)=>i===j?{...x,...patch}:x));
        function edit(){
          const field=document.createElement('input');field.value=r.text;field.maxLength=500;field.setAttribute('aria-label','Изменить строку');
          const save=()=>{if(field.value.trim())update({text:field.value.trim()})};
          field.onkeydown=e=>{if(e.key==='Enter')save();if(e.key==='Escape')paint()};
          const del=button('×','Удалить строку',()=>{if(confirm('Удалить «'+r.text+'»?'))commit(rows.filter((_,j)=>i!==j))});
          line.replaceChildren(field,button('✓','Сохранить строку',save),button('↶','Отменить правку',paint),del);field.focus();
        }
        const toggle=button('',r.text+' · '+names[r.state]+' → '+names[(r.state+1)%3],()=>{
          const state=(r.state+1)%3;
          if(commitStatus()){
            line.dataset.s=dot.dataset.s=state;dot.textContent=state===2?'✓':'';
            toggle.setAttribute('aria-label',r.text+' · '+names[state]+' → '+names[(state+1)%3]);
            if(dot.animate&&!matchMedia('(prefers-reduced-motion: reduce)').matches)dot.animate([{scale:.6},{scale:1.25},{scale:1}],320);
          }
          function commitStatus(){
            const before=r.state;r.state=state;
            if(commit(rows,false))return true;
            r.state=before;return false;
          }
        });
        const dot=document.createElement('i');dot.dataset.s=r.state;dot.textContent=r.state===2?'✓':'';toggle.append(dot);
        line.append(toggle,button(r.text,'Изменить '+r.text,edit,'af-label'),button('✎','Редактировать '+r.text,edit,'af-edit'));list.append(line);
      });
    }
    function load(){
      const d=new Date(month+'-01T12:00:00');
      find('.af-date span').textContent=d.toLocaleDateString('ru-RU',{month:'long',year:'numeric'}).replace(/\s*г\.$/,'');
      loaded=key();notice.textContent='';input.value='';status.textContent='Проверяем обновления…';schedule(loaded);
      try{raw=storage.get(loaded);rows=JSON.parse(raw||'[]');paint()}
      catch{loaded='';list.replaceChildren();notice.textContent='Не удалось открыть список.'}
    }
    source.onchange=load;
    box.querySelectorAll('.af-date button').forEach((b,i)=>b.onclick=()=>{
      const d=new Date(month+'-01T12:00:00');d.setMonth(d.getMonth()+(i?1:-1));month=dateKey(d).slice(0,7);load()
    });
    form.onsubmit=e=>{e.preventDefault();const value=input.value.trim();if(value&&commit([...rows,{text:value,state:0}])){input.value='';input.focus()}};
    window.addEventListener('storage',e=>{if(e.key==='modo.user.'+window.ModoAccount+'.'+loaded&&!list.querySelector('input'))schedule(loaded)});
    return ()=>{const m=dateKey(monthDate()).slice(0,7);if(m!==lastPeriod){month=lastPeriod=m;load()}};
  }
  const syncAllocation=setupAllocation();

  function monthDate() { return chosenMonth || new Date(); }
  function monthButton(step) {
    var button = makeButton(step < 0 ? '‹' : '›', 'month-step', function () {
      var date = monthDate();
      chosenMonth = new Date(date.getFullYear(), date.getMonth() + step*(period==='year'?12:1), 1, 12);
      if (dateKey(chosenMonth).slice(0,7) === dateKey(new Date()).slice(0,7)) chosenMonth = null;
      render();
      summaryEl.querySelectorAll('.month-step')[step < 0 ? 0 : 1].focus({preventScroll:true});
    });
    button.setAttribute('aria-label', (step<0?'Предыдущий ':'Следующий ')+(period==='year'?'год':'месяц'));
    return button;
  }

  function calcStats() {

    var stats = { balance: 0, income: 0, expense: 0, byCategory: Object.create(null) };
    scoped().forEach(function (op) {
      stats.balance += op.type === 'income' ? op.amount : -op.amount;
      if (!inPeriod(op)) {
        return;
      }
      if (op.type === 'income') {
        stats.income += op.amount;
      } else {
        stats.expense += op.amount;
        stats.byCategory[op.category] = (stats.byCategory[op.category] || 0) + op.amount;
      }
    });
    return stats;
  }

  function monthTitle() {
    var now = monthDate();
    if(period==='year')return String(now.getFullYear());
    if(period==='all')return 'Всё время';
    if(period==='range')return [from?'с '+formatDate(from):'',to?'по '+formatDate(to):''].filter(Boolean).join(' ')||'Все даты';
    return MONTHS[now.getMonth()] + ' ' + now.getFullYear();
  }

  /* ---------- Сводка ---------- */

  function buildStat(label, kop, type) {
    var box = el('div', 'fin-stat');
    box.appendChild(el('p', 'fin-stat-label', label));
    var text = formatMoney(kop);
    box.appendChild(el('p', 'fin-stat-value is-' + type + (text.length > 11 ? ' is-long' : ''), text));
    return box;
  }

  function renderSummary(stats) {
    summaryEl.textContent = '';

    summaryEl.appendChild(el('p','fin-label','Баланс'));
    var balanceText = (stats.balance < 0 ? '−' : '') + formatMoney(stats.balance);
    var balance = el('p', 'fin-balance' + (balanceText.length > 13 ? ' is-long' : '') + (stats.balance < 0 ? ' is-negative' : ''), balanceText);
    summaryEl.appendChild(balance);

    var month = el('div', 'fin-month');
    if(period==='month'||period==='year')month.appendChild(monthButton(-1));
    var title = el('strong', '', monthTitle());
    title.setAttribute('aria-live', 'polite');
    month.appendChild(title);
    if(period==='month'||period==='year')month.appendChild(monthButton(1));
    summaryEl.appendChild(month);
    var pair = el('div', 'fin-pair');
    pair.appendChild(buildStat('Доходы', stats.income, 'income'));
    pair.appendChild(buildStat('Расходы', stats.expense, 'expense'));
    summaryEl.appendChild(pair);
    var net=stats.income-stats.expense;
    summaryEl.appendChild(el('p','fin-label','Итог за период · '+(net<0?'−':'')+formatMoney(net)));
  }

  /* ---------- Диаграмма расходов по категориям ---------- */

  function categoryColor(name) {
    if(name.startsWith('@')){
      var tones=['#554c45','#897364','#ac9a8e','#6d6962','#b4ada1','#958a79','#786357'];
      return tones[parseInt(name.slice(1,7),16)%tones.length]||FALLBACK_COLOR;
    }
    return Object.hasOwn(CATEGORY_COLORS,name)?CATEGORY_COLORS[name]:FALLBACK_COLOR;
  }

  function buildDonut(items, total) {
    var NS = 'http://www.w3.org/2000/svg';
    var svg = document.createElementNS(NS, 'svg');
    svg.setAttribute('viewBox', '0 0 42 42');
    svg.setAttribute('class', 'donut');
    svg.setAttribute('role', 'img');
    svg.setAttribute('aria-label', 'Диаграмма расходов по категориям за ' + monthTitle());

    var R = 15.9155; // длина окружности = 100, поэтому проценты можно использовать напрямую

    var track = document.createElementNS(NS, 'circle');
    track.setAttribute('cx', '21');
    track.setAttribute('cy', '21');
    track.setAttribute('r', String(R));
    track.setAttribute('fill', 'none');
    track.setAttribute('stroke', 'rgba(120,120,128,0.12)');
    track.setAttribute('stroke-width', '5');
    svg.appendChild(track);

    var offset = 0;
    items.forEach(function (item) {
      var pct = item.sum / total * 100;
      var gap = items.length > 1 ? 0.8 : 0;
      var len = Math.max(pct - gap, 0.2);
      var arc = document.createElementNS(NS, 'circle');
      arc.setAttribute('cx', '21');
      arc.setAttribute('cy', '21');
      arc.setAttribute('r', String(R));
      arc.setAttribute('fill', 'none');
      arc.setAttribute('stroke', categoryColor(item.name));
      arc.setAttribute('stroke-width', '5');
      arc.setAttribute('stroke-dasharray', len.toFixed(3) + ' ' + (100 - len).toFixed(3));
      arc.setAttribute('stroke-dashoffset', (-offset).toFixed(3));
      arc.setAttribute('transform', 'rotate(-90 21 21)');
      svg.appendChild(arc);
      offset += pct;
    });

    return svg;
  }

  function percentText(sum, total) {
    var pct = sum / total * 100;
    if (pct < 1) {
      return '<1%';
    }
    return Math.round(pct) + '%';
  }

  function renderChart(stats) {
    chartEl.textContent = '';

    chartEl.appendChild(el('p', 'card-title', 'Расходы по категориям'));
    chartEl.appendChild(el('p', 'fin-chart-sub', monthTitle()));

    var items = Object.keys(stats.byCategory).map(function (name) {
      return { name: name, sum: stats.byCategory[name] };
    });
    items.sort(function (a, b) {
      return b.sum - a.sum;
    });

    if (items.length === 0) {
      chartEl.appendChild(el('p', 'card-text', 'За выбранный период расходов нет.'));
      return;
    }

    var wrap = el('div', 'donut-wrap');
    wrap.appendChild(buildDonut(items, stats.expense));
    var center = el('div', 'donut-center');
    center.appendChild(el('span', 'donut-center-label', 'Всего'));
    center.appendChild(el('span', 'donut-center-value' + (formatMoney(stats.expense).length > 11 ? ' is-long' : ''), formatMoney(stats.expense)));
    wrap.appendChild(center);
    chartEl.appendChild(wrap);

    var legend = el('div', 'legend');
    items.forEach(function (item) {
      var row = el('div', 'legend-row');
      var swatch = el('span', 'legend-swatch');
      swatch.style.background = categoryColor(item.name);
      row.appendChild(swatch);
      row.appendChild(el('span', 'legend-name', catName(item.name,true)));
      row.appendChild(el('span', 'legend-sum', formatMoney(item.sum)));
      row.appendChild(el('span', 'legend-pct', percentText(item.sum, stats.expense)));
      legend.appendChild(row);
    });
    chartEl.appendChild(legend);
  }

  /* ---------- Список операций ---------- */

  function renderFilter() {
    filterEl.textContent = '';
    FILTERS.forEach(function (item) {
      var btn = el('button', 'segment-btn' + (filter === item.id ? ' is-active' : ''), item.label);
      btn.type = 'button';
      btn.setAttribute('aria-pressed', filter === item.id ? 'true' : 'false');
      btn.addEventListener('click', function () {
        filter = item.id;
        shown = PAGE_SIZE;
        render();
      });
      filterEl.appendChild(btn);
    });
  }

  function visibleOps() {
    return scoped()
      .filter(function (op) {
        return inPeriod(op) && (filter === 'all' || op.type === filter);
      })
      .sort(function (a, b) {
        if (a.date !== b.date) {
          return a.date < b.date ? 1 : -1;
        }
        return b.createdAt - a.createdAt;
      });
  }

  function buildRow(op) {
    var row = el('div', 'habit-row fin-row');

    var icon = el('span', 'fin-icon is-' + op.type);
    icon.innerHTML = op.type === 'income' ? ICON_DOWN : ICON_UP;
    icon.setAttribute('aria-hidden', 'true');

    var info = el('button', 'task-info');
    info.type = 'button';
    info.setAttribute(
      'aria-label',
      (op.type === 'income' ? 'Доход ' : 'Расход ') + formatMoney(op.amount) + ', ' + catName(op.category) + ', ' + formatDate(op.date)
    );
    info.appendChild(el('span', 'task-title', catName(op.category)));
    var sub = formatDate(op.date) + (op.notes ? ' · ' + op.notes.replace(/\s+/g, ' ') : '');
    info.appendChild(el('span', 'task-due fin-sub', sub));
    info.addEventListener('click', function () {
      openDetails(op.id);
    });

    var amount = el('span', 'fin-amount is-' + op.type, formatSigned(op.amount, op.type));

    row.appendChild(icon);
    row.appendChild(info);
    row.appendChild(amount);
    return row;
  }

  function emptyText() {
    if(scoped().length&&!scoped().some(inPeriod))return ['Нет операций за период','Измените период или категорию.'];
    if (scoped().length === 0) {
      return ['Пока нет операций', 'Нажмите кнопку «плюс» вверху, чтобы добавить первую.'];
    }
    if (filter === 'income') {
      return ['Нет доходов', 'Добавленные доходы появятся здесь.'];
    }
    return ['Нет расходов', 'Добавленные расходы появятся здесь.'];
  }

  function renderList() {
    listEl.textContent = '';

    if (guard.active) {
      listEl.appendChild(buildGuardNote());
    }

    if (saveFailed) {
      var warn = el('div', 'glass-card');
      warn.appendChild(el('p', 'card-title', 'Изменение не сохранено'));
      warn.appendChild(el('p', 'card-text', saveText()));
      listEl.appendChild(warn);
    }

    var items = visibleOps();
    if (items.length === 0) {
      var text = emptyText();
      var empty = el('div', 'glass-card');
      empty.appendChild(el('p', 'card-title', text[0]));
      empty.appendChild(el('p', 'card-text', text[1]));
      listEl.appendChild(empty);
      return;
    }

    items.slice(0, shown).forEach(function (op) {
      listEl.appendChild(buildRow(op));
    });

    if (items.length > shown) {
      listEl.appendChild(makeButton('Показать ещё (' + (items.length - shown) + ')', 'btn btn-secondary fin-more', function () {
        shown += PAGE_SIZE;
        renderList();
      }));
    }
  }

  function render() {
    syncAllocation();
    drawControls();
    drawPlans();
    drawSeries();
    var stats = calcStats();
    renderSummary(stats);
    renderChart(stats);
    renderFilter();
    renderList();
  }

  /* ---------- Окно (общее с другими модулями) ----------
     Закрытие по нажатию на фон и клавише Escape обрабатывает habits.js. */

  function openSheet() {
    sheetEl.hidden = false;
  }

  function closeSheet() {
    sheetEl.hidden = true;
    panelEl.textContent = '';
  }

  function buildSheetHeader(title, subtitle) {
    var head = el('div', 'sheet-head');
    var texts = el('div', 'sheet-head-text');
    texts.appendChild(el('h2', 'sheet-title', title));
    if (subtitle) {
      texts.appendChild(el('p', 'sheet-sub', subtitle));
    }
    head.appendChild(texts);
    var close = el('button', 'icon-btn sheet-close');
    close.type = 'button';
    close.innerHTML = ICON_CLOSE;
    close.setAttribute('aria-label', 'Закрыть');
    close.addEventListener('click', closeSheet);
    head.appendChild(close);
    return head;
  }

  /* ---------- Добавление и редактирование ---------- */

  function field(labelText, control, extra) {
    var block = el('div', 'field-block');
    block.appendChild(el('label', 'field-label', labelText));
    block.appendChild(control);
    if (extra) {
      block.appendChild(extra);
    }
    return block;
  }

  var seriesApi=window.ModoSeries, seriesData=[], seriesSection, seriesTitle, seriesList, seriesNote;
  var seriesBusy=false, seriesTicket=0, seriesDay='', seriesStamp='';
  var periods=[['day','Каждый день'],['week','Каждую неделю'],['month','Каждый месяц'],['year','Каждый год']];
  function drawSeries(){
    if(!seriesSection)return;
    var rows=seriesData.filter(r=>scope==='all'||scope===r.scope);
    var due=rows.filter(r=>r.date<=seriesDay&&!r.paused).length;
    seriesTitle.textContent='По расписанию'+(due?' · ожидают '+due:'');
    seriesList.replaceChildren();
    var controls=el('div','chips');
    controls.append(makeButton('+ Расписание','chip',()=>openEditor(null,null,'create')),
      makeButton('Обновить список','chip',()=>loadSeries()));
    seriesList.append(controls,el('p','card-text','В баланс попадают только подтверждённые операции. Даты по Екатеринбургу.'));
    rows.forEach(r=>{
      var ready=r.date<=seriesDay&&!r.paused;
      var card=el('section','glass-card');
      card.dataset && (card.dataset.schedule=r.id);
      card.style.cssText='display:grid;gap:9px;padding:16px;overflow-wrap:anywhere';
      var freq=periods.find(x=>x[0]===r.freq)[1];
      card.append(el('p','card-title',catName(r.category)+' · '+formatSigned(r.amount,r.type)),
        el('p','card-text',freq+(r.until?' · до '+formatDate(r.until):'')),
        el('p','card-text',(r.paused?'На паузе':ready?'Ждёт подтверждения':'Следующая операция')+' · '+formatDate(r.date)));
      if(r.notes)card.appendChild(el('p','task-notes',r.notes));
      var actions=el('div','chips');
      if(ready){
        card.appendChild(makeButton('Проверить и подтвердить','btn btn-primary',()=>openEditor(null,r,'confirm')));
        actions.appendChild(makeButton('Пропустить','chip',async()=>{
          if(confirm('Пропустить '+formatDate(r.date)+' без записи в баланс?'))await changeSeries('skip',r);
        }));
      }
      actions.append(makeButton('Расписание','chip',()=>openEditor(null,r,'edit')),
        makeButton(r.paused?'Возобновить':'Пауза','chip',()=>changeSeries(r.paused?'resume':'pause',r)));
      card.appendChild(actions);seriesList.appendChild(card);
    });
  }
  function showSeries(data){
    if(!Array.isArray(data?.items)||!isValidKey(data.today))throw Error('invalid');
    seriesSection.hidden=false;
    seriesNote.textContent='';
    var stamp=JSON.stringify(data);
    if(seriesStamp===stamp)return;
    seriesStamp=stamp;seriesDay=data.today;seriesData=data.items;
    window.dispatchEvent(new Event('modo-series-change'));
    if(seriesData.some(r=>!r.paused&&r.date<=seriesDay)&&!seriesTitle.textContent.includes('ожидают'))seriesSection.open=true;
    drawSeries();
  }
  async function loadSeries(){
    if(document.hidden||seriesBusy||window.navigator?.onLine===false)return;
    var ticket=++seriesTicket;
    try{
      var result=await seriesApi('manage',{});
      if(ticket===seriesTicket)showSeries(result);
    }catch{
      if(ticket===seriesTicket)seriesNote.textContent='Расписание не обновилось. Проверьте подключение.';
    }
  }
  async function changeSeries(action,r,body={},error=seriesNote){
    if(seriesBusy)return false;
    seriesBusy=true;seriesTicket++;
    try{
      var data=await seriesApi('manage',{p_id:r.id,p_version:r.version,p_shared:r.scope==='shared',p_action:action,p_body:body});
      showSeries(data);
      if(action==='confirm')cloud.sync();
      return true;
    }catch(e){
      error.hidden=false;
      error.textContent=e.message==='conflict'?'Расписание уже изменилось. Закройте форму и обновите список.':
        e.message==='invalid'?'Проверьте даты, сумму и категорию.':'Нет подтверждения сервера. Обновите расписание перед повтором.';
      return false;
    }finally{seriesBusy=false}
  }
  function openEditor(id,series,mode) {
    var op = series || (id ? getOp(id) : null);
    if (id && !op) {
      return;
    }

    var type = op ? op.type : 'expense';

    panelEl.textContent = '';
    panelEl.appendChild(buildSheetHeader(mode==='confirm'?'Подтверждение операции':mode==='create'?'Новое расписание':mode==='edit'?'Изменить расписание':op ? 'Редактировать операцию' : 'Новая операция'));

    var form = el('form', 'sheet-form fin-form');
    form.noValidate = true;

    // Переключатель «Расход / Доход»
    var typeSwitch = el('div', 'segment');
    typeSwitch.setAttribute('role', 'group');
    typeSwitch.setAttribute('aria-label', 'Тип операции');
    var btnExpense = el('button', 'segment-btn is-expense', 'Расход');
    var btnIncome = el('button', 'segment-btn is-income', 'Доход');
    btnExpense.type = 'button';
    btnIncome.type = 'button';
    typeSwitch.appendChild(btnExpense);
    typeSwitch.appendChild(btnIncome);

    var amount = el('input', 'field');
    amount.type = 'text';
    amount.setAttribute('inputmode', 'decimal');
    amount.autocomplete = 'off';
    amount.placeholder = 'Например, 1500 или 349,90';
    amount.maxLength = 14;
    amount.value = op ? amountForInput(op.amount) : '';
    amount.setAttribute('aria-label', 'Сумма в рублях');
    var amountError = el('p', 'field-error', 'Введите сумму больше нуля, например 1500 или 349,90');
    amountError.hidden = true;

    var category = el('select', 'field field-select');
    category.setAttribute('aria-label', 'Категория');

    var date = el('input', 'field field-date');
    date.type = 'date';
    date.value = op ? op.date : dateKey(new Date());
    date.setAttribute('aria-label', 'Дата');
    var dateError = el('p', 'field-error', 'Укажите дату');
    dateError.hidden = true;

    var notes = el('textarea', 'field field-area');
    notes.maxLength = NOTES_MAX;
    notes.rows = 2;
    notes.placeholder = 'Заметки (необязательно)';
    notes.value = op ? op.notes : '';
    notes.setAttribute('aria-label', 'Заметки');

    function fillCategories(selected) {
      category.textContent = '';
      var list = CATEGORIES[type].slice();
      var area=access?.value||op?.scope||'private';
      cats.filter(c=>c.category===type&&c.scope===area&&c.notes==='active').forEach(c=>list.push(catKey(c)));
      if (selected && list.indexOf(selected) === -1) {
        list.push(selected); // категория, которой нет в списке (например, из старых данных)
      }
      list.forEach(function (name) {
        var option = el('option', '', catName(name));
        option.value = name;
        if(catalog&&name.startsWith('@')&&!cats.some(c=>catKey(c)===name&&c.notes==='active'))option.disabled=true;
        category.appendChild(option);
      });
      category.value = selected && list.indexOf(selected) !== -1 ? selected : list[0];
    }

    function applyType(newType, keepCategory) {
      type = newType;
      btnExpense.classList.toggle('is-active', type === 'expense');
      btnIncome.classList.toggle('is-active', type === 'income');
      btnExpense.setAttribute('aria-pressed', type === 'expense' ? 'true' : 'false');
      btnIncome.setAttribute('aria-pressed', type === 'income' ? 'true' : 'false');
      fillCategories(keepCategory);
    }

    btnExpense.addEventListener('click', function () {
      if (type !== 'expense') {
        applyType('expense', null);
      }
    });
    btnIncome.addEventListener('click', function () {
      if (type !== 'income') {
        applyType('income', null);
      }
    });

    applyType(type, op ? op.category : null);

    var saveError = el('p', 'field-error', SAVE_ERROR);
    saveError.hidden = true;
    saveError.setAttribute('role', 'alert');

    amount.addEventListener('input', function () {
      amountError.hidden = true;
      saveError.hidden = true;
    });
    date.addEventListener('input', function () {
      dateError.hidden = true;
      saveError.hidden = true;
    });

    var actions = el('div', 'sheet-actions');
    actions.appendChild(makeButton('Отмена', 'btn btn-secondary', closeSheet));
    var submit = el('button', 'btn btn-primary', op ? 'Сохранить' : 'Добавить');
    var seriesId;
    if(mode){
      submit.textContent=mode==='confirm'?'Подтвердить':'Сохранить';
      date.disabled=mode==='confirm';
      if(!series)date.value=seriesDay||date.value;
    }
    submit.type = 'submit';
    actions.appendChild(submit);

    form.addEventListener('submit', async function (event) {
      event.preventDefault();
      var kop = parseAmount(amount.value);
      var okDate = isValidKey(date.value);
      amountError.hidden = kop !== null;
      dateError.hidden = okDate;
      if (kop === null) {
        amount.focus();
        return;
      }
      if (!okDate) {
        return;
      }
      if(cloud){
        if(submit.disabled)return;
        if(catalog&&category.value.startsWith('@')&&!(op&&category.value===op.category&&type===op.type)&&
          !cats.some(c=>catKey(c)===category.value&&c.scope===access.value&&c.category===type&&c.notes==='active')){
          saveError.textContent='Категория недоступна. Выберите другую.';saveError.hidden=false;fillCategories(null);return;
        }
        submit.disabled=true;
        if(mode){
          var body={type:type,amount:kop,category:category.value,date:date.value,notes:notes.value.trim()};
          if(mode!=='confirm'){
            body.freq=freq.value;body.until=until.value;
            if(body.until&&(!isValidKey(body.until)||body.until<body.date)){
              saveError.textContent='Укажите окончание не раньше следующей даты.';saveError.hidden=false;submit.disabled=false;return;
            }
          }
          if(!seriesId&&!series)seriesId=crypto.randomUUID();
          var record=series||{id:seriesId,version:0,scope:access.value};
          var saved=await changeSeries(mode,record,body,saveError);
          if(saved){
            if(scope!=='all'&&scope!==record.scope){scope=record.scope;highlightScope();render()}
            seriesSection.open=true;
            if(form.parentNode===panelEl)closeSheet();
          }
          submit.disabled=false;
          return;
        }
        var entry=Object.assign({},op||{scope:access.value,createdAt:Date.now()},
          {type:type,amount:kop,category:category.value,date:date.value,notes:notes.value.trim()});
        if(!await commit(entry,false)){
          submit.disabled=false;
          saveError.textContent=lastError;
          saveError.hidden=false;
        }
        return;
      }
      var snap = snapshot();
      if (op) {
        // после отката объекты в памяти заменяются, поэтому операцию берём по id заново
        var current = getOp(op.id);
        if (!current) {
          closeSheet();
          return;
        }
        current.type = type;
        current.amount = kop;
        current.category = category.value;
        current.date = date.value;
        current.notes = notes.value.trim();
      } else {
        ops.push({
          id: newId(),
          type: type,
          amount: kop,
          category: category.value,
          date: date.value,
          notes: notes.value.trim(),
          createdAt: Date.now()
        });
      }
      if (!(await persist())) {
        restore(snap);
        saveError.textContent = saveText();
        saveError.hidden = false; // окно остаётся открытым: повтор не создаёт дубликатов
        render();
        return;
      }
      render();
      closeSheet();
    });

    if(cloud){
      var access=el('select','field field-select');
      access.setAttribute('aria-label','Доступ');
      ['private','shared'].forEach(function(value){
        var opt=el('option','',label(value));
        opt.value=value;access.appendChild(opt);
      });
      access.value=op?op.scope:'private';
      access.disabled=!!op;
      if(!window.ModoSolo)form.appendChild(field('Доступ',access));
      var hint=el('p','card-text');
      function explain(){hint.hidden=true}
      access.addEventListener('change',()=>{
        explain();
        fillCategories(CATEGORIES[type].includes(category.value)?category.value:null);
      });explain();
      form.appendChild(hint);
    }
    form.appendChild(typeSwitch);
    form.appendChild(field('Сумма, ₽', amount, amountError));
    form.appendChild(field('Категория', category));
    form.appendChild(field(mode==='edit'?'Следующая дата':mode==='create'?'Первая дата':'Дата', date, dateError));
    if(mode&&mode!=='confirm'){
      var freq=pick('Повторять',periods,series?.freq||'month',()=>{});
      var until=el('input','field field-date');until.type='date';until.value=series?.until||'';
      until.setAttribute('aria-label','Окончание');
      form.append(field('Повторять',freq),field('Окончание (необязательно)',until),
        el('p','card-text','Изменения действуют со следующей даты. Подтверждённые операции сохранятся. В коротком месяце используется последний день.'));
    }else if(mode==='confirm'){
      form.appendChild(el('p','card-text','Изменения относятся только к этой операции. Подтверждение добавит запись в баланс Cup.'));
    }
    form.appendChild(field('Заметки', notes));
    form.appendChild(saveError);
    form.appendChild(actions);
    panelEl.appendChild(form);

    openSheet();
    if (!op) {
      amount.focus();
    }
  }

  /* ---------- Просмотр операции ---------- */

  function renderDetailActions(box, op, confirming) {
    box.textContent = '';
    var row = el('div', 'sheet-actions');

    if (confirming) {
      box.appendChild(el('p', 'confirm-text', cloud?'Переместить операцию в корзину на 7 суток?'+(op.scope==='shared'?' Она исчезнет из баланса обоих участников.':''):'Удалить операцию? Это действие нельзя отменить.'));
      row.appendChild(makeButton('Отмена', 'btn btn-secondary', function () {
        renderDetailActions(box, op, false);
      }));
      row.appendChild(makeButton('Удалить', 'btn btn-danger', async function () {
        if(cloud){
          if(this.disabled)return;
          this.disabled=true;
          if(!await commit(op,true)){ this.disabled=false;box.appendChild(el('p','field-error',lastError)); }
          return;
        }
        var snap = snapshot();
        ops = ops.filter(function (item) {
          return item.id !== op.id;
        });
        if (!(await persist())) {
          restore(snap); // удаление не сохранилось: операция остаётся, сообщение покажет render()
        }
        render();
        closeSheet();
      }));
    } else {
      row.appendChild(makeButton('Редактировать', 'btn btn-secondary', function () {
        openEditor(op.id);
      }));
      row.appendChild(makeButton('Удалить', 'btn btn-danger-soft', function () {
        renderDetailActions(box, op, true);
      }));
    }

    box.appendChild(row);
  }

  if(cloud)cloud.openLinked=async id=>{await refresh();openDetails(id)};
  function openDetails(id) {
    var op = getOp(id);
    if (!op) {
      return;
    }

    panelEl.textContent = '';
    var head = buildSheetHeader(formatSigned(op.amount, op.type), (op.type === 'income' ? 'Доход' : 'Расход') + ' · ' + catName(op.category));
    head.querySelector('.sheet-title').classList.add('fin-detail-amount', 'is-' + op.type);
    panelEl.appendChild(head);

    panelEl.appendChild(el('p', 'fin-detail-date', 'Дата: ' + formatDate(op.date)));
    panelEl.appendChild(el('p', 'task-notes' + (op.notes ? '' : ' is-empty'), op.notes || 'Заметок нет'));

    if(cloud){
      void 0;
      panelEl.appendChild(cloud.history(op,closeSheet));
    }
    var box = el('div', 'menu-actions');
    renderDetailActions(box, op, false);
    panelEl.appendChild(box);

    openSheet();
  }

  /* ---------- Подключение событий ---------- */

  if(cloud){
    var group=el('div','segment');
    group.setAttribute('role','group');
    group.setAttribute('aria-label','Доступ к операциям');
    var choices=['all','private','shared'].map(function(value){
      var b=makeButton(value==='all'?'Все':label(value),'segment-btn',function(){
        scope=value;shown=PAGE_SIZE;highlight();render();
      });
      group.appendChild(b);
      return b;
    });
    function highlight(){
      choices.forEach(function(b,i){
        var active=['all','private','shared'][i]===scope;
        b.classList.toggle('is-active',active);
        b.setAttribute('aria-pressed',String(active));
      });
    }
    highlightScope=highlight;highlight();summaryEl.before(group);
    window.addEventListener('modo-finance-change',refresh);
    await refresh();
  }
  controls=el('div','finance-filters');
  controls.style.cssText='display:grid;grid-template-columns:minmax(0,2fr) minmax(0,3fr);gap:8px;margin:12px 0';
  summaryEl.before(controls);
  if(catalog){
    window.ModoCategoryName=catName;
    var tools=document.getElementById('fin-category-tools');
    tools.className='chips';
    tools.closest?.('.screen')?.querySelector('.module-tools')?.prepend(tools);
    tools.appendChild(makeButton('Мои категории','chip',()=>manage()));
    window.addEventListener('modo-categories-change',refreshCats);
    await refreshCats();
  }
  if(planRepo){
    var wrap=document.getElementById('fin-plans');
    wrap.hidden=false;
    var section=el('details','glass-card');
    section.style.cssText='padding:16px;margin:14px 0';
    var heading=el('summary','card-title','Бюджеты и цели');
    heading.style.cursor='pointer';
    planBox=el('div','');
    planBox.style.cssText='display:grid;gap:12px;margin-top:16px;min-width:0';
    section.append(heading,planBox);wrap.appendChild(section);
    window.addEventListener('modo-plans-change',refreshPlans);
    await refreshPlans();
  }
  if(cloud&&seriesApi){
    cloud.calendarSeries=()=>seriesData;
    cloud.openSchedule=id=>{
      scope='all';highlightScope();render();
      seriesSection.open=true;
      const item=Array.from(seriesList.children).find(n=>n.dataset?.schedule===id);
      (item||seriesSection).scrollIntoView({block:'center'});
    };
    seriesSection=el('details','glass-card');
    seriesSection.hidden=true;
    seriesSection.style.cssText='padding:16px;margin:14px 0';
    seriesTitle=el('summary','card-title','По расписанию');seriesTitle.style.cursor='pointer';
    seriesNote=el('p','card-text','');seriesNote.setAttribute('role','status');
    seriesList=el('div','');seriesList.style.cssText='display:grid;gap:12px;margin-top:12px';
    seriesSection.append(seriesTitle,seriesNote,seriesList);
    seriesSection.className='glass-card series-fold';
    document.getElementById('fin-plan-status').before(seriesSection);
    cloud.refreshSeries=loadSeries;
    drawSeries();loadSeries();
    window.addEventListener('online',loadSeries);
    document.addEventListener('visibilitychange',loadSeries);
    setInterval(loadSeries,30000);
  }
  addBtn.addEventListener('click', function () {
    openEditor(null);
  });

  // При возвращении в приложение (например, в новом месяце) обновляем сводку и диаграмму
  document.addEventListener('visibilitychange', function () {
    if (!document.hidden && sheetEl.hidden) {
      render();
    }
  });
  window.addEventListener('pageshow', function () {
    if (sheetEl.hidden) {
      render();
    }
  });

  render();
})();
