(function () {
  'use strict';

  // Данные карточек читаются через view(), настройки вида хранятся отдельно.
  var NBSP = ' ';
  var UPCOMING_DAYS = 7;
  var MAX_ROWS = 3;

  var WEEKDAYS = ['Воскресенье', 'Понедельник', 'Вторник', 'Среда', 'Четверг', 'Пятница', 'Суббота'];
  var MONTHS_GEN = ['января', 'февраля', 'марта', 'апреля', 'мая', 'июня', 'июля', 'августа', 'сентября', 'октября', 'ноября', 'декабря'];
  var MONTHS = ['Январь', 'Февраль', 'Март', 'Апрель', 'Май', 'Июнь', 'Июль', 'Август', 'Сентябрь', 'Октябрь', 'Ноябрь', 'Декабрь'];
  var MONTHS_SHORT = ['янв', 'фев', 'мар', 'апр', 'мая', 'июн', 'июл', 'авг', 'сен', 'окт', 'ноя', 'дек'];

  var ICON_CHEVRON = '<svg viewBox="0 0 24 24" aria-hidden="true"><path d="m9.5 6 6 6-6 6"/></svg>';

  var dateEl = document.getElementById('home-date');
  var titleEl = document.getElementById('home-title');
  var cardsEl = document.getElementById('home-cards');

  if (!dateEl || !titleEl || !cardsEl) {
    return;
  }

  /* ---------- Даты ---------- */

  function pad(n) {
    return n < 10 ? '0' + n : '' + n;
  }

  function dateKey(date) {
    return date.getFullYear() + '-' + pad(date.getMonth() + 1) + '-' + pad(date.getDate());
  }

  function addDays(key, delta) {
    var p = key.split('-');
    var date = new Date(+p[0], +p[1] - 1, +p[2], 12, 0, 0, 0);
    date.setDate(date.getDate() + delta);
    return dateKey(date);
  }

  // «Вчера», «Завтра» или «5 дек» (с годом, если год не текущий)
  function formatDue(key, today) {
    if (key === today) {
      return 'Сегодня';
    }
    if (key === addDays(today, 1)) {
      return 'Завтра';
    }
    if (key === addDays(today, -1)) {
      return 'Вчера';
    }
    var p = key.split('-');
    var text = +p[2] + ' ' + MONTHS_SHORT[+p[1] - 1];
    if (p[0] !== today.slice(0, 4)) {
      text += ' ' + p[0];
    }
    return text;
  }

  function greeting(hour) {
    if (hour >= 5 && hour < 12) {
      return 'Доброе утро';
    }
    if (hour >= 12 && hour < 18) {
      return 'Добрый день';
    }
    if (hour >= 18 && hour < 23) {
      return 'Добрый вечер';
    }
    return 'Доброй ночи';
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

  /* ---------- Чтение данных других разделов (только чтение, через слой ModoData) ---------- */

  // Всегда завершается результатом: сбой чтения одного раздела не мешает остальным
  function loadSection(name) {
    return new Promise(function (resolve) {
      resolve(name==='plants' && window.ModoGarden ? window.ModoGarden.view() : name==='finance' && window.ModoFinance ? window.ModoFinance.view() : name==='habits' && window.ModoHabits ? window.ModoHabits.view() : name==='planner' && window.ModoPlanner ? window.ModoPlanner.view() : window.ModoData.view(name));
    }).then(function (result) {
      return result;
    }, function () {
      return { status: 'read-error', items: [], value: { name: '' } };
    });
  }

  /* ---------- Деньги ---------- */

  function formatMoney(kop) {
    var abs = Math.abs(kop);
    var rub = Math.floor(abs / 100);
    var rest = abs % 100;
    var text = String(rub).replace(/\B(?=(\d{3})+(?!\d))/g, NBSP);
    if (rest) {
      text += ',' + pad(rest);
    }
    return text + NBSP + '₽';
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

  // Карточка целиком — кнопка: нажатие открывает соответствующий раздел
  function makeCard(target, title) {
    var card = el('button', 'glass-card home-card');
    card.type = 'button';
    card.setAttribute('data-go', target);
    card.setAttribute('aria-label', 'Открыть раздел «' + title + '»');

    var head = el('span', 'home-card-head');
    head.appendChild(el('span', 'card-title', title));
    var chevron = el('span', 'home-chevron');
    chevron.innerHTML = ICON_CHEVRON;
    head.appendChild(chevron);

    var body = el('span', 'home-card-body');
    card.appendChild(head);
    card.appendChild(body);

    card.addEventListener('click', function () {
      var tab = document.querySelector('.tab[data-tab="' + target + '"]');
      if (tab) {
        tab.click();
      }
    });
    return { root: card, body: body };
  }

  function emptyBlock(title, hint) {
    var box = el('span', 'home-empty');
    box.appendChild(el('span', 'home-empty-title', title));
    box.appendChild(el('span', 'home-empty-hint', hint));
    return box;
  }

  /* ---------- Карточка «Привычки» ---------- */

  function buildHabitsCard(habits, today) {
    var card = makeCard('habits', 'Привычки');
    var model=window.ModoHabits?.model;
    var allCount=habits.length;
    if(model)habits=habits.filter(h=>model.progress(h,today).total);
    var total = habits.length;

    if (total === 0) {
      card.body.appendChild(allCount?emptyBlock('Сегодня выходной','На сегодня привычек нет.'):emptyBlock('Привычек пока нет', 'Добавьте первую в разделе «Привычки».'));
      return card.root;
    }

    var done = habits.filter(function (habit) {
      return model?model.progress(habit,today).complete:!!habit.done[today];
    }).length;
    var pct = Math.round(done / total * 100);

    var main = el('span', 'home-main');
    main.appendChild(el('span', 'home-big', done + ' из ' + total));
    main.appendChild(el('span', 'home-unit', 'выполнено сегодня'));
    card.body.appendChild(main);

    var track = el('span', 'progress');
    if (total <= 10) {
      track.classList.add('segmented');
      track.style.setProperty('--part', (100 / total) + '%');
    }
    track.setAttribute('role', 'progressbar');
    track.setAttribute('aria-label', 'Выполнено привычек сегодня');
    track.setAttribute('aria-valuemin', '0');
    track.setAttribute('aria-valuemax', '100');
    track.setAttribute('aria-valuenow', String(pct));
    var fill = el('span', 'progress-fill' + (done === total ? ' is-complete' : ''));
    fill.style.width = pct + '%';
    track.appendChild(fill);
    card.body.appendChild(track);

    card.body.appendChild(el('span', 'home-caption',
      done === total ? 'Все привычки выполнены' : pct + '% · всего привычек: ' + total));
    return card.root;
  }

  /* ---------- Карточка «Планер» ---------- */

  function byDueThenCreated(a, b) {
    if (a.due !== b.due) {
      return a.due < b.due ? -1 : 1;
    }
    return (a.time||"99:99").localeCompare(b.time||"99:99")||a.createdAt-b.createdAt;
  }

  function buildGroup(label, kind, items, today, showWhen) {
    var group = el('span', 'hp-group');
    group.appendChild(el('span', 'hp-label' + (kind === 'overdue' ? ' is-overdue' : ''), label + ' · ' + items.length));
    items.slice(0, MAX_ROWS).forEach(function (task) {
      var row = el('span', 'hp-item' + (kind === 'overdue' ? ' is-overdue' : ''));
      row.appendChild(el('span', 'hp-title', task.title));
      if(task.time)row.appendChild(el('span','hp-when',task.time));
      if(task.scope==='shared')row.appendChild(el('span','hp-when','Общее'));
      if (showWhen) {
        row.appendChild(el('span', 'hp-when', formatDue(task.due, today)));
      }
      group.appendChild(row);
    });
    if (items.length > MAX_ROWS) {
      group.appendChild(el('span', 'hp-more', 'и ещё ' + (items.length - MAX_ROWS)));
    }
    return group;
  }

  function buildPlannerCard(tasks, today) {
    var card = makeCard('planner', 'Планер');

    // Выполненные задачи среди активных не показываем
    var active = tasks.filter(function (task) {
      return !task.done;
    });

    if (tasks.length === 0) {
      card.body.appendChild(emptyBlock('Задач пока нет', 'Добавьте первую в разделе «Планер».'));
      return card.root;
    }
    if (active.length === 0) {
      card.body.appendChild(emptyBlock('Все задачи выполнены', 'Активных задач сейчас нет.'));
      return card.root;
    }

    var horizon = addDays(today, UPCOMING_DAYS);
    const nowTime=new Date().toTimeString().slice(0,5);
    var overdue = active.filter(function (t) { return t.due && (t.due < today||t.due===today&&t.time&&t.time<nowTime); }).sort(byDueThenCreated);
    var todays = active.filter(function (t) { return t.due === today&&(!t.time||t.time>=nowTime); }).sort(byDueThenCreated);
    var upcoming = active.filter(function (t) { return t.due && t.due > today && t.due <= horizon; }).sort(byDueThenCreated);

    if (overdue.length) {
      card.body.appendChild(buildGroup('Просрочено', 'overdue', overdue, today, true));
    }
    if (todays.length) {
      card.body.appendChild(buildGroup('Сегодня', 'today', todays, today, false));
    }
    if (upcoming.length) {
      card.body.appendChild(buildGroup('Ближайшие', 'upcoming', upcoming, today, true));
    }
    var undated = active.filter(function(t){return !t.due});
    if (undated.length) {
      card.body.appendChild(buildGroup('Без срока','undated',undated,today,false));
    } else if (!overdue.length && !todays.length && !upcoming.length) {
      card.body.appendChild(emptyBlock('Срочных задач нет', 'Нет задач на сегодня и ближайшие ' + UPCOMING_DAYS + ' дней.'));
    }

    card.body.appendChild(el('span', 'home-caption', 'Активных задач: ' + active.length));
    return card.root;
  }

  /* ---------- Карточка «Финансы» ---------- */

  function buildFinanceCard(ops, today) {
    var card = makeCard('finance', 'Финансы');
    var prefix = today.slice(0, 7);
    var now = new Date();
    var income = 0;
    var expense = 0;
    var days = {};
    var count = 0;

    ops.forEach(function (op) {
      if (op.date.slice(0, 7) !== prefix) {
        return;
      }
      days[op.date] = (days[op.date] || 0) + (op.type === 'income' ? op.amount : -op.amount);
      count += 1;
      if (op.type === 'income') {
        income += op.amount;
      } else {
        expense += op.amount;
      }
    });
    var balance = income - expense;

    card.body.appendChild(el('span', 'home-month', MONTHS[now.getMonth()] + ' ' + now.getFullYear() + ' · баланс'));
    var balanceText = (balance < 0 ? '−' : '') + formatMoney(balance);
    card.body.appendChild(el('span', 'home-big home-balance' + (balance < 0 ? ' is-negative' : '') + (balanceText.length > 13 ? ' is-long' : ''), balanceText));

    if (count) {
      var sums = [0];
      Object.keys(days).sort().forEach(function (day) { sums.push(sums[sums.length-1] + days[day]); });
      var min = Math.min.apply(null, sums);
      var range = Math.max.apply(null, sums) - min || 1;
      var points = sums.map(function (value, i) {
        return (2 + 96 * i / (sums.length-1)) + ',' + (29 - 26 * (value-min)/range);
      });
      var trend = el('span','balance-trend');
      trend.innerHTML = '<svg viewBox="0 0 100 32" role="img" aria-label="Баланс по дням операций"><polyline points="' + points.join(' ') + '" fill="none" stroke="currentColor" stroke-width="2" stroke-linejoin="round"/></svg>';
      card.body.appendChild(trend);
    }
    var pair = el('span', 'fin-pair');
    [['Доходы', income, 'income'], ['Расходы', expense, 'expense']].forEach(function (item) {
      var stat = el('span', 'fin-stat');
      stat.appendChild(el('span', 'fin-stat-label', item[0]));
      var text = formatMoney(item[1]);
      stat.appendChild(el('span', 'fin-stat-value is-' + item[2] + (text.length > 11 ? ' is-long' : ''), text));
      pair.appendChild(stat);
    });
    card.body.appendChild(pair);

    if (count === 0) {
      card.body.appendChild(el('span', 'home-caption', 'В этом месяце операций пока нет'));
    } else {
      card.body.appendChild(el('span', 'home-caption', 'Операций в этом месяце: ' + count));
    }
    return card.root;
  }

  /* ---------- Виджет «Растения» ----------
     Список и картинки берутся через интерфейс модуля «Растения» (только чтение).
     Статус «Полита» значит лишь одно: сегодня есть запись о поливе. */

  function goToTab(target) {
    var tab = document.querySelector('.tab[data-tab="' + target + '"]');
    if (tab) {
      tab.click();
    }
  }

  function buildPlantsFrame() {
    var card = el('div', 'glass-card home-plants');
    card.setAttribute('data-widget', 'plants');

    var head = el('button', 'hpl-head');
    head.type = 'button';
    head.setAttribute('data-go', 'plants');
    head.setAttribute('aria-label', 'Открыть раздел «Растения»');
    head.appendChild(el('span', 'card-title', 'Растения'));
    var chevron = el('span', 'home-chevron');
    chevron.innerHTML = ICON_CHEVRON;
    head.appendChild(chevron);
    head.addEventListener('click', function () {
      goToTab('plants');
    });
    card.appendChild(head);
    return card;
  }

  function buildPlantsCard(today, plants) {
    var api = window.ModoPlants;
    var card = buildPlantsFrame();

    if (plants.length === 0) {
      var box = el('div', 'hpl-empty');
      box.appendChild(emptyBlock('Растений пока нет', 'Добавьте первое растение, чтобы отмечать полив.'));
      var add = el('button', 'btn btn-secondary', 'Добавить растение');
      add.type = 'button';
      add.setAttribute('data-act', 'add-plant');
      add.addEventListener('click', function () {
        api.openAdd();
      });
      box.appendChild(add);
      card.appendChild(box);
      return card;
    }

    var strip = el('div', 'hpl-strip');
    strip.setAttribute('role', 'list');
    plants.forEach(function (plant) {
      var watered = api.isWateredOn(plant, today);
      var item = el('button', 'hpl-item');
      item.type = 'button';
      item.setAttribute('role', 'listitem');
      item.setAttribute('data-plant-id', plant.id);
      item.setAttribute('aria-label', plant.name + ': ' + (watered ? 'полита' : 'не полита') + ' сегодня. Открыть карточку');
      var thumb = el('span', 'hpl-thumb');
      api.renderImage(thumb, plant);
      item.appendChild(thumb);
      item.appendChild(el('span', 'hpl-name', plant.name));
      item.appendChild(el('span', 'hpl-status' + (watered ? ' is-ok' : ''), watered ? 'Полита' : 'Не полита'));
      if(plant.reminder && plant.reminder<=today){
        item.appendChild(el('span','hpl-status plant-due',plant.reminderText||'Уход'));
        item.setAttribute('aria-label',plant.name+' · '+(plant.reminderText||'Уход'));
      }
      item.addEventListener('click', function () {
        api.openCard(plant.id);
      });
      strip.appendChild(item);
    });
    card.appendChild(strip);
    return card;
  }

  /* ---------- Состояния «загрузка» и «не удалось прочитать» ---------- */

  function noteCard(target, title, message) {
    var card = makeCard(target, title);
    card.body.appendChild(el('span', 'home-caption', message));
    return card.root;
  }

  function plantsNote(message) {
    var card = buildPlantsFrame();
    card.appendChild(el('div', 'home-caption', message));
    return card;
  }

  var SECTION_LOADING = 'Загрузка…';
  var SECTION_FAILED = 'Не удалось прочитать данные этого раздела.';

  /* ---------- Сборка экрана ---------- */

  var renderId = 0;
  var slots = [];

  function visit(name,kind){
    document.querySelector('.tab[data-tab="'+name+'"]')?.click()
    if(kind)document.querySelector('#grow-tabs [value="'+kind+'"]')?.click()
  }
  function actionsCard(){
    const root=el('div','home-actions')
    const buttons=[
      ['Задача','planner','task-add','M5 12l5 5L20 6'],
      ['Событие','calendar','cal-add','M4 6h16v14H4zM8 4v4m8-4v4M4 11h16M9 15h6m-3-3v6'],
      ['Операция','finance','fin-add','M9 20V4h5a5 5 0 0 1 0 10H6m0 3h9'],
      ['Привычка','habits','habit-add','M5 12l4 4L19 6M21 12a9 9 0 1 1-9-9'],
      ['Материал','library','lib-add','M4 4h16v16H4zM8 4v16'],
      ['Растение','plants','plant-add','M5 19Q1 5 21 3Q22 19 5 19L16 8'],
      ['Дневник','growth','grow-add','M5 4h14v16H5zM9 4v16m3-11h4m-4 4h3'],
      ['Тренировка','growth','grow-add','M2 12h20M5 6v12M8 8v8M16 8v8M19 6v12']
    ]
    for(const [label,target,id,path] of buttons){
      const b=el('button','home-action')
      b.type='button';b.setAttribute('aria-label','Добавить · '+label)
      const icon=el('span','home-action-icon')
      icon.innerHTML='<svg viewBox="0 0 24 24" aria-hidden="true"><path d="'+path+'"/></svg>'
      b.append(icon,el('span','',label))
      b.addEventListener('click',()=>{
        visit(target,target==='growth'?(label==='Тренировка'?'workout':'diary'):null)
        if(target==='calendar')window.ModoCalendar?.showDay(dateKey(new Date()))
        document.getElementById(id)?.click()
      })
      root.append(b)
    }
    return root
  }
  function agendaCard(data,today){
    const api=window.ModoCalendar
    const items=api.home.upcoming(data,today,new Date().toTimeString().slice(0,5),window.ModoCategoryName)
    const root=el('section','glass-card home-card home-agenda')
    const head=el('button','home-card-head')
    head.type='button'
    const upcoming=items.filter(x=>x.date===today)
    head.append(el('span','card-title',upcoming.length?'Сегодня':'Ближайшие события'),el('span','home-range','Календарь ›'))
    function jump(day){visit('calendar');api.showDay(day)}
    head.onclick=()=>jump(today);root.append(head)
    if(!items.length)root.append(el('p','home-caption','На ближайшие семь дней событий нет.'))
    for(const e of (upcoming.length?upcoming:items)){
      const row=el('button','agenda-row')
      row.type='button'
      const text=el('span','agenda-copy')
      text.append(el('span','agenda-name',e.title),el('span','agenda-note',[formatDue(e.date,today),
        {planner:'Задача',event:'Событие',reminder:'Напоминание',series:'По расписанию',plants:'Уход'}[e.type],
        e.row.scope==='shared'?'Общее':''].filter(Boolean).join(' · ')))
      row.append(el('span','agenda-mark am-'+e.type),text,el('span','agenda-time',api.home.time(e.timing)))
      row.onclick=()=>jump(e.date)
      root.append(row)
    }
    return root
  }
  function workoutCard(rows,today){
    const w=window.ModoCalendar.home.trainingWeek(rows,today)
    const card=makeCard('growth','Тренировки')
    card.root.addEventListener('click',()=>document.querySelector('#grow-tabs [value="workout"]')?.click())
    const top=el('span','home-training')
    const info=el('span','training-info')
    info.append(el('span','home-big',w.minutes+' мин'),el('span','home-caption','За 7 дней · занятий '+w.sessions))
    const bars=el('span','training-bars')
    const max=Math.max(1,...w.days.map(d=>d.minutes))
    for(const d of w.days){
      const col=el('span','training-column')
      const bar=el('span',d.minutes?'training-bar filled':'training-bar')
      bar.style.height=(d.minutes?Math.max(5,36*d.minutes/max):3)+'px'
      col.setAttribute('aria-label',formatDue(d.date,today)+' · '+d.minutes+' мин')
      col.append(bar,el('span','',String(+d.date.slice(8))))
      bars.append(col)
    }
    top.append(info,bars);card.body.append(top)
    return card.root
  }

  function sectionList() {
    var list = [
      { name: 'habits', title: 'Привычки', note: function (m) { return noteCard('habits', 'Привычки', m); },
        build: function (r, today) { return buildHabitsCard(r.items, today); } },
      { name: 'planner', title: 'Планер', note: function (m) { return noteCard('planner', 'Планер', m); },
        build: function (r, today) { return buildPlannerCard(r.items, today); } },
      { name: 'finance', title: 'Финансы', note: function (m) { return noteCard('finance', 'Финансы', m); },
        build: function (r, today) { return buildFinanceCard(r.items, today); } }
    ];
    if (window.ModoPlants) {
      list.push({ name: 'plants', title: 'Растения', note: plantsNote,
        build: function (r, today) { return buildPlantsCard(today, r.items); } });
    }
    if(window.ModoCalendar?.home){
      list.unshift({name:'quick',title:'Быстрые действия',note:actionsCard,build:actionsCard},
        {name:'agenda',title:'Ближайшие события',note:m=>noteCard('calendar','Ближайшие события',m),build:(r,t)=>agendaCard(r.data,t)})
      if(window.ModoGrowth)list.splice(4,0,{name:'training',title:'Тренировки',note:m=>noteCard('growth','Тренировки',m),build:(r,t)=>workoutCard(r.items,t)})
    }
    // Inline creation is a fallback for layouts without the bottom bar.
    if(window.ModoSolo)list.unshift({name:'day',title:'Неделя и дела',note:()=>board})
    return document.querySelector('.tabbar-inner')?.parentElement ? list.filter(x=>x.name!=='quick') : list;
  }

  // Only presentation preferences use this account-scoped key.
  const layoutKey = 'home.layout.v1';
  const storage = window.ModoData.adapters?.localStorage();
  const tiles=['planner','habits','finance','plants'];
  const modes = {overview:'Сводка',full:'Подробно', small:'Компактно', hide:'Скрыть'};
  function defaults() {
    const order=['day','quick',...tiles,'agenda','training']
    return sectionList().map(({name,title}) => ({name,title,mode:tiles.includes(name)?'overview':'full'})).sort((a,b)=>order.indexOf(a.name)-order.indexOf(b.name));
  }
  function readLayout() {
    const remaining = new Map(defaults().map(item => [item.name,item]));
    const ordered = [];
    try {
      const saved = JSON.parse(storage?.get(layoutKey) || "[]");
      if (!Array.isArray(saved)||!saved.length)return defaults();
      if (Array.isArray(saved)) for (const row of saved) {
        const item = remaining.get(row?.name);
        if (!item || !Object.keys(modes).includes(row.mode)) continue;
        ordered.push({...item,mode:row.mode});
        remaining.delete(item.name);
      }
    } catch { return defaults(); }
    if(remaining.has('quick')){ordered.unshift(remaining.get('quick'));remaining.delete('quick')}
    if(remaining.has('agenda')){ordered.splice(1,0,remaining.get('agenda'));remaining.delete('agenda')}
    if(remaining.has('day')){ordered.unshift(remaining.get('day'));remaining.delete('day')}
    return ordered.concat([...remaining.values()]);
  }
  const dock=document.querySelector('.tabbar-inner')
  if(dock?.parentElement){
    const add=el('dialog','overview-add')
    add.setAttribute('aria-label','Быстрое добавление')
    const close=el('button','chip','Закрыть')
    close.type='button';close.onclick=()=>add.close()
    const actions=actionsCard()
    actions.addEventListener('click',e=>{if(e.target.closest('button'))add.close()},true)
    const header=el('div','create-header');header.append(el('h2','card-title','Добавить'),close);add.append(header,actions)
    dock.parentElement.after(add)
    for(const [key,label,path] of [
      ['planner','Планер','M4 6l2 2 4-5M4 16l2 2 4-5M13 6h7M13 16h7'],
      ['add','Добавить','M12 4v16M4 12h16'],
      ['calendar','Календарь','M3 5h18v16H3zM7 3v4M17 3v4M3 10h18'],
      ['more','Ещё','M4 4h6v6H4zM14 4h6v6h-6zM4 14h6v6H4zM14 14h6v6h-6z']]){
      const b=el('button','dock-link')
      b.type='button';b.dataset.dest=key;b.setAttribute('aria-label',label)
      b.innerHTML='<svg viewBox="0 0 24 24" aria-hidden="true"><path d="'+path+'"/></svg>'
      if(key!=='add')b.append(el('span','',label))
      b.onclick=()=>key==='add'?add.showModal():key==='more'?document.getElementById('menu-open').click():visit(key)
      dock.append(b)
    }
    for(const key of ['plants','settings']){
      const original=dock.querySelector('[data-tab="'+key+'"]')
      const shortcut=el('button','dock-extra',original.textContent.trim())
      shortcut.setAttribute('aria-label',original.getAttribute('aria-label'));shortcut.tabIndex=-1;shortcut.type='button';shortcut.onclick=()=>original.click()
      shortcut.prepend(original.querySelector('svg').cloneNode(true))
      document.querySelector('.drawer-list').append(shortcut)
    }
  }
  let layout = readLayout();
  const editor = document.getElementById('home-editor');
  const rows = document.getElementById('home-layout');
  const message = document.getElementById('home-feedback');
  let draft;
  function moveModule(from,to){
    if(from===to)return
    draft.splice(to,0,draft.splice(from,1)[0])
    paintEditor()
    rows.children[to].scrollIntoView({block:'nearest'})
  }
  function gripFor(index,row){
    const grip=el('span','module-grip','⠿')
    grip.setAttribute('aria-hidden','true')
    grip.onpointerdown=e=>{
      if(!e.isPrimary||e.button!==0)return
      grip.setPointerCapture(e.pointerId)
      let target=index
      row.classList.add('moving')
      function clear(){rows.children[target].classList.remove('before','after')}
      grip.onpointermove=p=>{
        const box=rows.getBoundingClientRect()
        if(p.clientY<box.top+36)rows.scrollTop-=14
        if(p.clientY>box.bottom-36)rows.scrollTop+=14
        clear()
        target=[...rows.children].findIndex(child=>child.getBoundingClientRect().bottom>p.clientY)
        if(target<0)target=draft.length-1
        if(target!==index)rows.children[target].classList.add(target<index?'before':'after')
      }
      grip.onlostpointercapture=()=>{
        clear()
        row.classList.remove('moving')
        grip.onpointermove=grip.onpointerup=null
      }
      grip.onpointerup=()=>moveModule(index,target)
    }
    return grip
  }
  function paintEditor() {
    rows.replaceChildren();
    message.textContent = '';
    draft.forEach((item,index) => {
      const row = el('div','layout-row');
      const label = el('label','',item.title);
      const select = el('select','field field-select');
      select.id = label.htmlFor = 'size-' + item.name;
      for (const [value,name] of Object.entries(modes)) if((value!=='overview'||tiles.includes(item.name))&&(item.name!=='day'||value!=='small')) select.add(new Option(name,value));
      select.value = item.mode;
      select.onchange = () => {item.mode=select.value;message.textContent='';};
      row.append(gripFor(index,row),label,select);
      row.setAttribute('data-hidden',String(item.mode==='hide'))
      select.addEventListener('change',()=>row.setAttribute('data-hidden',String(select.value==='hide')))
      for (const delta of [-1,1]) {
        const next = index + delta;
        const arrow = el('button','',delta < 0 ? '↑' : '↓');
        arrow.type = 'button';
        arrow.disabled = !draft[next];
        arrow.setAttribute('aria-label',item.title + (delta < 0 ? ' выше' : ' ниже'));
        arrow.onclick = () => {
          moveModule(index,next);
          const buttons = rows.children[next].querySelectorAll('button');
          const target = buttons[delta < 0 ? 0 : 1];
          (target.disabled ? rows.children[next].querySelector('select') : target).focus();
        };
        row.append(arrow);
      }
      rows.append(row);
    });
  }
  document.getElementById('home-adjust').onclick = () => {
    draft = layout.map(item => ({...item}));
    paintEditor();
    editor.showModal();
    rows.scrollTop=0;
  };
  document.getElementById('home-default').onclick = () => { draft=defaults(); paintEditor(); };
  document.getElementById('home-cancel').onclick = () => editor.close();
  document.getElementById('home-save').onclick = () => {
    const data = JSON.stringify(draft.map(({name,mode}) => ({name,mode})));
    try {
      storage.set(layoutKey,data);
      if (storage.get(layoutKey)!==data) throw Error();
    } catch {
      message.textContent = 'Не удалось сохранить. Проверьте свободное место на устройстве.';
      return;
    }
    layout = draft;
    cardsEl.replaceChildren();
    slots = [];
    editor.close();
    render();
  };

  function overview(section,items,today){
    const b=el('button','glass-card overview-tile')
    b.type='button'
    b.setAttribute('data-module',section.name)
    b.onclick=()=>visit(section.name)
    let value,note
    switch(section.name){
      case 'planner': {
        const active=items.filter(x=>!x.done)
        value=active.filter(x=>x.due===today).length
        const next=active.filter(x=>x.due).sort(byDueThenCreated)[0]||active[0]
        note='На сегодня · всего '+active.length
        if(next&&!window.ModoSolo)b.title=next.title
        break
      }
      case 'habits': {
        const p=items.map(x=>window.ModoHabits?.model?.progress(x,today)||{total:1,complete:x.done?.[today]}).filter(x=>x.total)
        value=p.length?p.filter(x=>x.complete).length+' из '+p.length:'—'
        note=p.length?'Выполнено':'Нет на сегодня'
        break
      }
      case 'finance':
        value=formatMoney(items.filter(x=>x.date.slice(0,7)===today.slice(0,7)&&x.type!=='income').reduce((sum,x)=>sum+x.amount,0))
        note='Расходы за месяц'
        break
      case 'plants':value=items.length;note='В коллекции';break
      default:throw Error('unknown tile')
    }
    const paths={
      planner:'M4 6l2 2 4-5M4 16l2 2 4-5M13 6h7M13 16h7',
      habits:'M20 12a8 8 0 1 1-8-8M9 11l3 3 9-10',
      finance:'M4 6h15v14H4zM4 6l12-3v3M20 11h-6v4h6z',
      plants:'M12 21v-8C4 13 4 5 4 5s8 0 8 8c0-9 9-10 9-10s0 10-9 10'
    }
    const caption=el('span','module-caption')
    caption.innerHTML='<svg viewBox="0 0 24 24" aria-hidden="true"><path d="'+paths[section.name]+'"/></svg>'
    caption.append(el('span','',section.title))
    b.append(caption,el('strong','',String(value)),el('small','',note))
    if(b.title)b.append(el('span','tile-next',b.title))
    return b
  }

  const board=document.getElementById('dayboard')
  const finder=document.getElementById('find-all')
  const sources=[
   ['planner','Планер','ModoPlanner'],['habits','Привычки','ModoHabits'],['finance','Финансы','ModoFinance'],
   ['calendar','Календарь','ModoCalendar'],['plants','Растения','ModoGarden'],['library','Библиотека','ModoLibrary'],
   ['growth','Саморазвитие','ModoGrowth'],['analytics','Аналитика'],['settings','Настройки']]
  function openEntry(name,row){
    visit(name)
    const api=window[sources.find(s=>s[0]===name)?.[2]]
    if(!row)return
    if(name==='plants')window.ModoPlants?.openCard(row.id)
    else if(api?.openLinked)Promise.resolve(api.openLinked(row.id)).catch(()=>{})
  }
  if(window.ModoSolo&&finder){
    const modal=el('dialog','solo-search')
    const input=el('input','field')
    input.type='search';input.placeholder='Найти запись или раздел';input.setAttribute('aria-label','Поиск')
    const done=el('button','chip','Закрыть');done.onclick=()=>modal.close()
    const controls=el('div','solo-controls');controls.append(input,done)
    const results=el('div','solo-results')
    modal.setAttribute('aria-label','Поиск по Cup');modal.append(controls,results);document.body.append(modal)
    let data=[],seq=0
    function display(){
      const query=input.value.trim().toLowerCase()
      results.replaceChildren()
      for(const [name,label,row,detail] of data.filter(x=>!query?!x[2]:(x[1]+' '+x[3]).toLowerCase().includes(query)).slice(0,60)){
        const item=el('button','solo-hit')
        item.append(el('span','',label),el('small','',row?sources.find(s=>s[0]===name)[1]:'›'))
        item.onclick=()=>{modal.close();openEntry(name,row)}
        results.append(item)
      }
      if(!results.childElementCount)results.append(el('p','card-text','Совпадений нет'))
    }
    input.oninput=display
    modal.onclose=()=>{seq++;data=[];input.value='';results.replaceChildren()}
    finder.onclick=async()=>{
      const id=++seq
      data=sources.map(([n,l])=>[n,l,null,'']);display();modal.showModal();input.focus()
      const entries=await Promise.all(sources.map(async([n,l,k])=>{
        try{
          const view=await window[k]?.view()
          return (view?.items||[]).map(r=>[n,r.title||r.name||(n==='finance'?formatMoney(r.amount)+' · '+r.date:r.notes?.slice(0,70)||l),r,[r.notes,r.category,r.date,r.due,r.tags].join(' ')])
        }catch{return []}
      }))
      if(id===seq){data.push(...entries.flat());display()}
    }
  }
  async function paintDay(today,read,id){
    const [tasks,habits]=await Promise.all([read('planner'),read('habits')])
    if(renderId!==id)return
    const week=el('div','solo-week')
    for(let i=0;i<7;i++){
      const day=addDays(today,i), date=new Date(day+'T12:00:00')
      const button=el('button','')
      button.setAttribute('aria-label',date.toLocaleDateString('ru-RU',{weekday:'long',day:'numeric',month:'long'}))
      if(!i)button.setAttribute('aria-current','date')
      button.append(el('small','',date.toLocaleDateString('ru-RU',{weekday:'short'})),el('span','',String(date.getDate())))
      button.onclick=()=>{visit('calendar');window.ModoCalendar?.showDay(day)}
      week.append(button)
    }
    const focus=el('section','solo-focus')
    const active=(tasks.items||[]).filter(x=>!x.done&&(!x.due||x.due<=today)).sort((a,b)=>(a.due||'9999').localeCompare(b.due||'9999'))
    const routines=(habits.items||[]).filter(x=>{const p=window.ModoHabits?.model?.progress(x,today);return p?.total&&!p.complete})
    const agenda=[...active.filter(x=>x.due),...routines,...active.filter(x=>!x.due)]
    const heading=el('div','solo-controls')
    const go=el('button','','Все задачи ›');go.onclick=()=>visit('planner')
    heading.append(el('h2','','На очереди'),go);focus.append(heading)
    for(const row of agenda.slice(0,3)){
      const h=routines.includes(row)
      const btn=el('button','solo-hit')
      btn.append(el('span','',row.title||row.name),el('small','',h?'Привычка':row.due?(row.due<today?'Просрочено':row.time||'Сегодня'):'Без срока'))
      btn.onclick=()=>openEntry(h?'habits':'planner',row)
      focus.append(btn)
    }
    if(!agenda.length)focus.append(el('p','card-text',tasks.status==='ok'&&habits.status==='ok'?'На сегодня всё. Новое дело можно добавить через плюс.':'Загружаем дела…'))
    board.replaceChildren(week,focus)
  }
  function putSlot(index, node) {
    var old = slots[index];
    slots[index] = node;
    if (old && old.parentNode === cardsEl) {
      cardsEl.replaceChild(node, old);
    } else {
      cardsEl.appendChild(node);
    }
  }

  function render() {
    var now = new Date();
    var today = dateKey(now);
    var id = renderId + 1;
    renderId = id;
    const available = sectionList();
    const sections = layout.filter(item => item.mode !== 'hide')
      .map(item => ({...available.find(section => section.name === item.name),mode:item.mode}));
    if (!sections.length) cardsEl.replaceChildren(el('p','card-text','Все карточки скрыты. Вернуть их можно в настройках главной.'));


    dateEl.textContent = WEEKDAYS[now.getDay()] + ', ' + now.getDate() + ' ' + MONTHS_GEN[now.getMonth()];

    // При первом показе (или если набор карточек изменился) сразу показываем нейтральные карточки «Загрузка…»;
    // при обновлении прежние карточки остаются на месте, пока не придут новые данные
    if (slots.length !== sections.length) {
      cardsEl.textContent = '';
      slots = [];
      titleEl.textContent = greeting(now.getHours());
      sections.forEach(function (section, index) {
        putSlot(index, section.note(SECTION_LOADING));
      });
    }

    const reads=new Map()
    function read(name){
      if(!reads.has(name))reads.set(name,loadSection(name))
      return reads.get(name)
    }
    async function sectionData(name){
      if(name==='quick')return {status:'ok'}
      if(name==='training')return window.ModoGrowth.view()
      if(name!=='agenda')return read(name)
      const [calendar,planner,plants]=await Promise.all([window.ModoCalendar.view(),read('planner'),read('plants')])
      if([calendar,planner,plants].some(x=>!['ok','absent'].includes(x.status)))throw Error('incomplete')
      return {status:'ok',data:{calendar:calendar.items,planner:planner.items||[],plants:plants.items||[],series:window.ModoFinance?.calendarSeries?.()||[]}}
    }
    if(window.ModoSolo&&board&&sections.some(s=>s.name==='day'))paintDay(today,read,id)
    const summary=document.getElementById('home-progress')
    if(summary)summary.hidden=true
    if(summary&&(window.ModoSolo||!sections.some(s=>s.name==='planner'&&s.mode==='overview'))&&window.ModoCalendar?.home){
      read('planner').then(planner=>{
        if(id!==renderId)return
        const ok=[planner].every(x=>['ok','absent'].includes(x.status))
        const p=ok?window.ModoCalendar.home.dayProgress(planner.items||[],today):null
        summary.hidden=!p?.total
        if(!p?.total)return
        summary.textContent='Задачи · '+p.done+' из '+p.total
        summary.style.setProperty('--today',Math.round(100*p.done/p.total)+'%')
      })
    }
    titleEl.textContent = window.ModoSolo?'Сегодня':greeting(now.getHours());

    sections.forEach(function (section, index) {
      if(section.name==='day')return
      sectionData(section.name).catch(()=>({status:"read-error"})).then(function (result) {
        if (id !== renderId) {
          return;
        }
        var card;
        try {
          if (result.status === 'lossy') {
            card = section.note('Данные прочитаны частично. Проверьте раздел.');
          } else if (result.status === 'ok' || result.status === 'absent') {
            card = section.mode==='overview'?overview(section,result.items||[],today):section.build(result, today);
          } else {
            card = section.note(SECTION_FAILED);
          }
        } catch (e) {
          card = section.note(SECTION_FAILED);
        }
        if (sections[index].mode === 'small' && ['ok','absent'].includes(result.status)) {
          card.classList.add('home-small');
        }
        putSlot(index, card);
      });
    });
  }

  /* ---------- Обновление ---------- */

  // Данные меняются в других разделах, поэтому пересобираем Главную при каждом возврате на неё
  var homeTab = document.querySelector('.tab[data-tab="home"]');
  if (homeTab) {
    homeTab.addEventListener('click', render);
  }
  document.addEventListener('visibilitychange', function () {
    if (!document.hidden) {
      render();
    }
  });
  window.addEventListener('pageshow', render);
  window.addEventListener('modo-planner-change', render);
  window.addEventListener('modo-habits-change', render);
  window.addEventListener('modo-plants-change', render);
  window.addEventListener('modo-plants-day', render);
  window.addEventListener('modo-finance-change', render);
  for(const name of ['calendar','growth','series','category-labels'])window.addEventListener('modo-'+name+(name==='category-labels'?'':'-change'),render)
  if(window.ModoCalendar?.home)setInterval(()=>{
    if(!document.hidden&&!document.getElementById('screen-home').hidden&&!cardsEl.contains(document.activeElement))render()
  },60000)

  render();
})();
