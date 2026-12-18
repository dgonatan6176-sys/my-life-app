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
    return list;
  }

  // Only presentation preferences use this account-scoped key.
  const layoutKey = 'home.layout.v1';
  const storage = window.ModoData.adapters?.localStorage();
  const modes = {full:'Обычно', small:'Компактно', hide:'Скрыть'};
  function defaults() {
    return sectionList().map(({name,title}) => ({name,title,mode:'full'}));
  }
  function readLayout() {
    const remaining = new Map(defaults().map(item => [item.name,item]));
    const ordered = [];
    try {
      const saved = JSON.parse(storage?.get(layoutKey) || "[]");
      if (Array.isArray(saved)) for (const row of saved) {
        const item = remaining.get(row?.name);
        if (!item || !Object.keys(modes).includes(row.mode)) continue;
        ordered.push({...item,mode:row.mode});
        remaining.delete(item.name);
      }
    } catch { return defaults(); }
    return ordered.concat([...remaining.values()]);
  }
  let layout = readLayout();
  const editor = document.getElementById('home-editor');
  const rows = document.getElementById('home-layout');
  const message = document.getElementById('home-feedback');
  let draft;
  function paintEditor() {
    rows.replaceChildren();
    message.textContent = '';
    draft.forEach((item,index) => {
      const row = el('div','layout-row');
      const label = el('label','',item.title);
      const select = el('select','field field-select');
      select.id = label.htmlFor = 'size-' + item.name;
      for (const [value,name] of Object.entries(modes)) select.add(new Option(name,value));
      select.value = item.mode;
      select.onchange = () => {item.mode=select.value;message.textContent='';};
      row.append(label,select);
      for (const delta of [-1,1]) {
        const next = index + delta;
        const arrow = el('button','',delta < 0 ? '↑' : '↓');
        arrow.type = 'button';
        arrow.disabled = !draft[next];
        arrow.setAttribute('aria-label',item.title + (delta < 0 ? ' выше' : ' ниже'));
        arrow.onclick = () => {
          [draft[next],draft[index]] = [item,draft[next]];
          paintEditor();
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

    loadSection('profile').then(function (result) {
      if (id !== renderId) {
        return;
      }
      var name = result.status !== 'read-error' && result.value && typeof result.value.name === 'string' ? result.value.name : '';
      titleEl.textContent = greeting(now.getHours()) + (name ? ', ' + name : '');
    });

    sections.forEach(function (section, index) {
      loadSection(section.name).then(function (result) {
        if (id !== renderId) {
          return;
        }
        var card;
        try {
          if (result.status === 'lossy') {
            card = section.note('Данные прочитаны частично. Проверьте раздел.');
          } else if (result.status === 'ok' || result.status === 'absent') {
            card = section.build(result, today);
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

  render();
})();
