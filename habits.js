(async function () {
  'use strict';

  var cloud=window.ModoHabits;
  var model=cloud?.model;
  var repo = cloud || window.ModoData.repo('habits');
  var guard = repo.guard;
  var lastError = '';
  var NAME_MAX = 40;

  var MONTHS = [
    'Январь', 'Февраль', 'Март', 'Апрель', 'Май', 'Июнь',
    'Июль', 'Август', 'Сентябрь', 'Октябрь', 'Ноябрь', 'Декабрь'
  ];
  var WEEKDAYS = ['Пн', 'Вт', 'Ср', 'Чт', 'Пт', 'Сб', 'Вс'];

  var ICON_PLUS = '<svg viewBox="0 0 24 24" aria-hidden="true"><path d="M12 5v14M5 12h14"/></svg>';
  var ICON_CHECK = '<svg viewBox="0 0 24 24" aria-hidden="true"><path d="m6.5 12.5 3.6 3.6 7.4-8"/></svg>';
  var ICON_CLOSE = '<svg viewBox="0 0 24 24" aria-hidden="true"><path d="M6.5 6.5l11 11M17.5 6.5l-11 11"/></svg>';
  var ICON_DOTS = '<svg class="dots" viewBox="0 0 24 24" aria-hidden="true"><circle cx="5.5" cy="12" r="1.7"/><circle cx="12" cy="12" r="1.7"/><circle cx="18.5" cy="12" r="1.7"/></svg>';

  var listEl = document.getElementById('habits-list');
  var addBtn = document.getElementById('habit-add');
  var sheetEl = document.getElementById('sheet');
  var panelEl = document.getElementById('sheet-panel');

  if (!listEl || !addBtn || !sheetEl || !panelEl) {
    return;
  }

  var habits = (await repo.read()).items;
  var saveFailed = false;
  var saving=false,filter='all',seq=0;
  var scopeBar;
  if(cloud){
    scopeBar=el('div','segment');
    scopeBar.setAttribute('aria-label','Доступ к привычкам');
    listEl.before(scopeBar);
    ['Все','Личное','Общее'].forEach((label,i)=>{
      const value=['all','private','shared'][i];
      const btn=makeButton(label,'segment-btn',()=>{
        filter=value;
        for(const b of scopeBar.children){
          b.classList.toggle('is-active',b===btn);
          b.setAttribute('aria-pressed',String(b===btn));
        }
        render();
      });
      btn.classList.toggle('is-active',i===0);
      btn.setAttribute('aria-pressed',String(i===0));
      scopeBar.append(btn);
    });
    window.addEventListener('modo-habits-change',refresh);
    let date=model.today();
    setInterval(()=>{if(date!==model.today()){date=model.today();refresh();window.dispatchEvent(new Event('modo-habits-change'))}},30000);
  }
  async function refresh(){
    if(!cloud||saving||!sheetEl.hidden)return;
    const ticket=++seq;
    try{
      const result=await cloud.read();
      if(!saving&&sheetEl.hidden&&ticket===seq){habits=result.items;render()}
    }catch{saveFailed=true;render()}
  }
  function complete(h,key){return cloud?model.progress(h,key).complete:!!h.done[key]}
  async function put(value,remove=false){
    if(saving)return false;
    saving=true;seq++;
    try{
      const result=await cloud.save(value,remove);
      habits=result.items;
      saveFailed=false;
      return true;
    }catch(e){
      saveFailed=true;
      lastError=e.message==='stale'?'Привычка изменилась. Обновите список.':SAVE_ERROR;
      return false;
    }finally{saving=false}
  }

  /* ---------- Даты ---------- */

  function pad(n) {
    return n < 10 ? '0' + n : '' + n;
  }

  // Ключ дня в местном времени: «2026-11-30»
  function dateKey(date) {
    return date.getFullYear() + '-' + pad(date.getMonth() + 1) + '-' + pad(date.getDate());
  }

  function plural(n, one, few, many) {
    var m10 = n % 10;
    var m100 = n % 100;
    if (m10 === 1 && m100 !== 11) {
      return one;
    }
    if (m10 >= 2 && m10 <= 4 && (m100 < 10 || m100 >= 20)) {
      return few;
    }
    return many;
  }

  // Серия: сколько дней подряд выполнена привычка.
  // Если сегодня ещё не отмечено, серия не обрывается: считаем от вчерашнего дня.
  function calcStreak(habit) {
    if(cloud)return model.streak(habit);
    var day = new Date();
    day.setHours(12, 0, 0, 0);
    if (!habit.done[dateKey(day)]) {
      day.setDate(day.getDate() - 1);
    }
    var count = 0;
    while (habit.done[dateKey(day)]) {
      count += 1;
      day.setDate(day.getDate() - 1);
    }
    return count;
  }

  function streakText(count) {
    if (count === 0) {
      return 'Серия не начата';
    }
    return 'Серия: ' + count + ' ' + plural(count, 'день', 'дня', 'дней');
  }

  /* ---------- Хранение ---------- */

  async function persist() {
    var result = await repo.save(habits);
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
    habits = (await repo.read()).items;
    render();
  }

  function buildGuardNote() {
    var note = el('div', 'glass-card habit-note');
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
    return repo.snapshot(habits);
  }

  function restore(snap) {
    habits = repo.restore(snap);
  }

  function newId() {
    return Date.now().toString(36) + Math.random().toString(36).slice(2, 8);
  }

  function getHabit(id) {
    for (var i = 0; i < habits.length; i++) {
      if (habits[i].id === id) {
        return habits[i];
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

  function makeIconButton(icon, className, ariaLabel, onClick) {
    var btn = el('button', className);
    btn.type = 'button';
    btn.innerHTML = icon;
    btn.setAttribute('aria-label', ariaLabel);
    btn.addEventListener('click', onClick);
    return btn;
  }

  /* ---------- Список привычек ---------- */

  async function toggleToday(id,slot) {
    var habit = getHabit(id);
    if (!habit) {
      return;
    }
    var key = dateKey(new Date());
    if(cloud){
      const p=model.progress(habit,key);
      if(saving||!p.total)return;
      const index=slot??(p.complete?p.total-1:p.marks.indexOf(false));
      if(index<0||index>=p.total)return;
      await put({...habit,['m'+key+'_'+(index+1)]:!p.marks[index]});
      render();
      return;
    }
    var snap = snapshot();
    if (habit.done[key]) {
      delete habit.done[key];
    } else {
      habit.done[key] = true;
    }
    if (!(await persist())) {
      restore(snap); // отметка не сохранилась: возвращаем прежнее состояние, сообщение покажет render()
    }
    render();
  }

  function buildRow(habit, todayKey) {
    var isDone = complete(habit,todayKey);
    var row = el('div', 'habit-row' + (isDone ? ' is-done' : ''));

    var check = el('button', 'habit-check' + (isDone ? ' is-done' : ''));
    check.type = 'button';
    check.innerHTML = ICON_CHECK;
    check.setAttribute('aria-pressed', isDone ? 'true' : 'false');
    check.setAttribute(
      'aria-label',
      (isDone ? 'Снять отметку за сегодня: ' : 'Отметить выполнение за сегодня: ') + (cloud?habit.title:habit.name)
    );
    check.addEventListener('click', function () {
      toggleToday(habit.id);
    });

    var info = el('div', 'habit-info');
    info.appendChild(el('p', 'habit-name', (cloud?habit.title:habit.name)));
    info.appendChild(el('p', 'habit-streak', streakText(calcStreak(habit))));

    var more = makeIconButton(ICON_DOTS, 'icon-btn habit-more', 'Меню привычки: ' + (cloud?habit.title:habit.name), function () {
      openMenu(habit.id);
    });

    var symbol = el('span', 'habit-symbol');
    var path = /вод|пить/i.test((cloud?habit.title:habit.name)) ? 'M12 2C9 7 5 11 5 15a7 7 0 0 0 14 0c0-4-4-8-7-13Z' :
      /чит|чтен|книг/i.test((cloud?habit.title:habit.name)) ? 'M12 6Q7 3 2 5V20Q7 18 12 21Q17 18 22 20V5Q17 3 12 6V21' :
      /сон|спать/i.test((cloud?habit.title:habit.name)) ? 'M20 15A9 9 0 0 1 9 3a9 9 0 1 0 11 12Z' :
      'M2 12H7L10 4L14 20L17 12H22';
    symbol.innerHTML = '<svg aria-hidden="true" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.65" stroke-linejoin="round" stroke-linecap="round"><path d="' + path + '"/></svg>';
    row.appendChild(symbol);
    row.appendChild(info);
    if(cloud){
      const p=model.progress(habit,todayKey);
      info.appendChild(el('p','habit-streak',(habit.scope==='shared'?'Общее':'Личное')+' · '+model.scheduleLabel(habit)));
      if(!p.total)info.appendChild(el('p','habit-streak','Сегодня выходной'));
      else if(p.total===1)row.appendChild(check);
      else{
        const marks=el('div','');
        marks.style.cssText='display:flex;flex-wrap:wrap;gap:6px;margin-top:8px';
        p.marks.forEach((done,i)=>{
          const btn=makeButton((done?'✓ ':'')+String(i+1),'chip'+(done?' is-active':''),()=>toggleToday(habit.id,i));
          btn.setAttribute('aria-label',habit.title+' · отметка '+(i+1));
          btn.setAttribute('aria-pressed',String(done));
          btn.style.cssText='min-width:42px;min-height:42px;padding:5px 9px';
          marks.append(btn);
        });
        info.append(marks);
      }
    }else row.appendChild(check);
    row.appendChild(more);
    return row;
  }

  function render() {
    listEl.textContent = '';

    if (guard.active) {
      listEl.appendChild(buildGuardNote());
    }

    if (saveFailed) {
      var warn = el('div', 'glass-card habit-note');
      warn.appendChild(el('p', 'card-title', 'Изменение не сохранено'));
      warn.appendChild(el('p', 'card-text', saveText()));
      listEl.appendChild(warn);
    }

    const visible=cloud&&filter!=='all'?habits.filter(h=>h.scope===filter):habits;
    if (visible.length === 0) {
      var empty = el('div', 'glass-card');
      empty.appendChild(el('p', 'card-title', 'Пока нет привычек'));
      empty.appendChild(el('p', 'card-text', 'Нажмите кнопку «плюс» вверху, чтобы добавить первую.'));
      listEl.appendChild(empty);
      return;
    }

    var todayKey = dateKey(new Date());
    var scheduled=cloud?visible.filter(h=>model.progress(h,todayKey).total):visible;
    var count = scheduled.filter(h=>complete(h,todayKey)).length;
    var summary = el('div', 'glass-card day-summary');
    var ring = el('div', 'day-ring', count + ' из ' + scheduled.length);
    ring.style.setProperty('--pct', 100 * count / Math.max(1,scheduled.length) + '%');
    summary.appendChild(ring);
    var caption = el('div', 'day-caption');
    caption.appendChild(el('h2', 'card-title', 'Сегодня'));
    caption.appendChild(el('p', 'card-text', scheduled.length?'Выполнено привычек':'На сегодня привычек нет'));
    summary.appendChild(caption);
    listEl.appendChild(summary);
    visible.forEach(function (habit) {
      listEl.appendChild(buildRow(habit, todayKey));
    });
    var week = el('div', 'glass-card habit-week');
    var date = new Date();
    date.setHours(12,0,0,0);
    date.setDate(date.getDate() - (date.getDay()+6)%7);
    ['Пн','Вт','Ср','Чт','Пт','Сб','Вс'].forEach(function (label) {
      var key = dateKey(date);
      var total = visible.filter(function (h) { return complete(h,key); }).length;
      var cell = el('div', 'week-cell' + (key === todayKey ? ' current' : '') + (total ? ' marked' : ''));
      cell.appendChild(el('span','',label));
      cell.appendChild(el('strong','',date.getDate()));
      cell.setAttribute('aria-label', date.toLocaleDateString('ru-RU') + ', выполнено: ' + total);
      week.appendChild(cell);
      date.setDate(date.getDate()+1);
    });
    listEl.appendChild(week);
  }

  /* ---------- Окно (шторка) ---------- */

  function openSheet() {
    sheetEl.hidden = false;
  }

  function closeSheet() {
    sheetEl.hidden = true;
    refresh();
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
    head.appendChild(makeIconButton(ICON_CLOSE, 'icon-btn sheet-close', 'Закрыть', closeSheet));
    return head;
  }

  /* ---------- Добавление и редактирование ---------- */

  function openEditor(id) {
    var habit = id ? getHabit(id) : null;
    if (id && !habit) {
      return;
    }

    panelEl.textContent = '';
    panelEl.appendChild(buildSheetHeader(habit ? 'Редактировать привычку' : 'Новая привычка'));

    var form = el('form', 'sheet-form');
    form.noValidate = true;

    var input = el('input', 'field');
    input.type = 'text';
    input.maxLength = NAME_MAX;
    input.placeholder = 'Название привычки';
    input.value = habit ? (cloud?habit.title:habit.name) : '';
    input.autocomplete = 'off';
    input.setAttribute('autocapitalize', 'sentences');
    input.setAttribute('enterkeyhint', 'done');
    input.setAttribute('aria-label', 'Название привычки');

    var error = el('p', 'field-error', 'Введите название');
    error.hidden = true;
    var saveError = el('p', 'field-error', SAVE_ERROR);
    saveError.hidden = true;
    saveError.setAttribute('role', 'alert');

    var actions = el('div', 'sheet-actions');
    actions.appendChild(makeButton('Отмена', 'btn btn-secondary', closeSheet));
    var submit = el('button', 'btn btn-primary', habit ? 'Сохранить' : 'Добавить');
    submit.type = 'submit';
    actions.appendChild(submit);

    const schedule=el('div','');
    const times=el('select','field field-select');
    const access=el('select','field field-select');
    const weekdayButtons=[];
    if(cloud){
      const [days,n]=habit?model.plan(habit).split('/'):['1234567','1'];
      const week=el('div','segment');
      week.style.cssText='display:grid;grid-template-columns:repeat(7,minmax(0,1fr));gap:4px;margin:8px 0 14px';
      WEEKDAYS.forEach((day,i)=>{
        const btn=makeButton(day,'segment-btn',()=>set(!btn.classList.contains('is-active')));
        function set(active){btn.classList.toggle('is-active',active);btn.setAttribute('aria-pressed',String(active))}
        set(days.includes(String(i+1)));
        weekdayButtons.push(btn);week.append(btn);
      });
      times.setAttribute('aria-label','Выполнений в день');
      for(let i=1;i<=12;i++)times.add(new Option(String(i),String(i)));
      times.value=n;
      schedule.append(el('p','field-label','Дни недели'),week,el('p','field-label','Выполнений в день'),times);
      if(!habit){
        access.setAttribute('aria-label','Доступ');
        access.add(new Option('Личное','private'));access.add(new Option('Общее · один прогресс на двоих','shared'));
        schedule.append(el('p','field-label','Доступ'),access);
      }else schedule.append(el('p','card-text','Новое расписание действует с сегодняшнего дня.'));
    }
    form.addEventListener('submit', async function (event) {
      event.preventDefault();
      var name = input.value.trim();
      if (!name) {
        error.hidden = false;
        input.focus();
        return;
      }
      if(cloud){
        if(saving)return;
        const days=weekdayButtons.map((btn,i)=>btn.getAttribute('aria-pressed')==='true'?i+1:'').join('');
        if(!days){saveError.textContent='Выберите хотя бы один день.';saveError.hidden=false;return}
        const plan=days+'/'+times.value;
        const start=model.today();
        const next=habit?{...habit,title:name}:{title:name,start,scope:access.value};
        if(!habit||model.plan(habit)!==plan)next['s'+(next.start>start?next.start:start)]=plan;
        if(!await put(next)){saveError.textContent=saveText();saveError.hidden=false;return}
        if(!habit&&filter!=='all'&&filter!==next.scope)scopeBar.firstChild.click();
        render();closeSheet();return;
      }
      var snap = snapshot();
      if (habit) {
        // после отката объекты в памяти заменяются, поэтому привычку берём по id заново
        var current = getHabit(habit.id);
        if (!current) {
          closeSheet();
          return;
        }
        current.name = name;
      } else {
        habits.push({ id: newId(), name: name, createdAt: Date.now(), done: {} });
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

    input.addEventListener('input', function () {
      error.hidden = true;
      saveError.hidden = true;
    });

    form.appendChild(input);
    if(cloud)form.appendChild(schedule);
    form.appendChild(error);
    form.appendChild(saveError);
    form.appendChild(actions);
    panelEl.appendChild(form);

    openSheet();
    input.focus();
  }

  /* ---------- Меню привычки с календарём ---------- */

  function buildCalendar(habit) {
    var now = new Date();
    var year = now.getFullYear();
    var month = now.getMonth();
    var today = now.getDate();
    var daysInMonth = new Date(year, month + 1, 0).getDate();
    var offset = (new Date(year, month, 1).getDay() + 6) % 7; // неделя начинается с понедельника

    var wrap = el('div', 'cal');
    wrap.appendChild(el('p', 'cal-title', MONTHS[month] + ' ' + year));

    var grid = el('div', 'cal-grid');
    WEEKDAYS.forEach(function (name) {
      grid.appendChild(el('span', 'cal-wd', name));
    });

    for (var i = 0; i < offset; i++) {
      grid.appendChild(el('span', 'cal-day is-empty'));
    }

    var doneCount = 0;
    for (var d = 1; d <= daysInMonth; d++) {
      var key = year + '-' + pad(month + 1) + '-' + pad(d);
      var isDone = complete(habit,key);
      var cls = 'cal-day';
      if (isDone) {
        cls += ' is-done';
        doneCount += 1;
      }
      if (d === today) {
        cls += ' is-today';
      } else if (d > today) {
        cls += ' is-future';
      }
      var cell = el('span', cls, String(d));
      cell.setAttribute('aria-label', d + (isDone ? ', выполнено' : ''));
      grid.appendChild(cell);
    }

    wrap.appendChild(grid);
    wrap.appendChild(el('p', 'cal-summary', 'Выполнено в этом месяце: ' + doneCount));
    return wrap;
  }

  function renderMenuActions(box, habit, confirming) {
    box.textContent = '';
    var row = el('div', 'sheet-actions');

    if (confirming) {
      box.appendChild(el('p', 'confirm-text', cloud?'Переместить привычку и отметки в корзину на 7 дней?':'Удалить привычку и всю историю отметок? Это действие нельзя отменить.'));
      row.appendChild(makeButton('Отмена', 'btn btn-secondary', function () {
        renderMenuActions(box, habit, false);
      }));
      row.appendChild(makeButton('Удалить', 'btn btn-danger', async function () {
        var snap = snapshot();
        if(cloud){
          await put(habit,true);render();closeSheet();return;
        }
        habits = habits.filter(function (item) {
          return item.id !== habit.id;
        });
        if (!(await persist())) {
          restore(snap); // удаление не сохранилось: привычка остаётся, сообщение покажет render()
        }
        render();
        closeSheet();
      }));
    } else {
      row.appendChild(makeButton('Редактировать', 'btn btn-secondary', function () {
        openEditor(habit.id);
      }));
      row.appendChild(makeButton('Удалить', 'btn btn-danger-soft', function () {
        renderMenuActions(box, habit, true);
      }));
    }

    box.appendChild(row);
  }

  if(cloud)cloud.openLinked=async id=>{await refresh();openMenu(id)};
  function openMenu(id) {
    var habit = getHabit(id);
    if (!habit) {
      return;
    }

    panelEl.textContent = '';
    panelEl.appendChild(buildSheetHeader((cloud?habit.title:habit.name), streakText(calcStreak(habit))));
    if(cloud)panelEl.appendChild(el('p','card-text',(habit.scope==='shared'?'Общее':'Личное')+' · '+model.scheduleLabel(habit)));
    panelEl.appendChild(buildCalendar(habit));

    var box = el('div', 'menu-actions');
    renderMenuActions(box, habit, false);
    panelEl.appendChild(box);
    if(cloud)panelEl.appendChild(cloud.history(habit,closeSheet));

    openSheet();
  }

  /* ---------- Подключение событий ---------- */

  addBtn.addEventListener('click', function () {
    openEditor(null);
  });

  // Нажатие на затемнённый фон закрывает окно
  sheetEl.addEventListener('click', function (event) {
    if (event.target === sheetEl) {
      closeSheet();
    }
  });

  document.addEventListener('keydown', function (event) {
    if (event.key === 'Escape' && !sheetEl.hidden) {
      closeSheet();
    }
  });

  // Если приложение открыли заново (например, на следующий день), обновляем даты и серии
  document.addEventListener('visibilitychange', function () {
    if (!document.hidden) {
      render();
    }
  });
  window.addEventListener('pageshow', render);

  render();
})();
