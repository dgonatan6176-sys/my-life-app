(function () {
  'use strict';

  var STORAGE_KEY = 'mylife.finance.v1';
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

  var guard = { active: false, problem: '', count: 0, unlocked: false };
  var ops = load();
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

  function normalize(item) {
    if (!item || typeof item.id !== 'string') {
      return null;
    }
    if (item.type !== 'income' && item.type !== 'expense') {
      return null;
    }
    if (typeof item.amount !== 'number' || item.amount % 1 !== 0 || !(item.amount > 0) || item.amount > MAX_KOP) {
      return null;
    }
    var createdAt = typeof item.createdAt === 'number' ? item.createdAt : 0;
    var date = isValidKey(item.date) ? item.date : dateKey(createdAt ? new Date(createdAt) : new Date());
    return {
      id: item.id,
      type: item.type,
      amount: item.amount,
      category: typeof item.category === 'string' && item.category ? item.category : 'Прочее',
      date: date,
      notes: typeof item.notes === 'string' ? item.notes : '',
      createdAt: createdAt
    };
  }

  /* ---------- Защита данных при чтении ---------- */

  function hasOwn(obj, key) {
    return Object.prototype.hasOwnProperty.call(obj, key);
  }

  // Строгое сравнение прочитанной записи с её нормализованным видом.
  // Отсутствие необязательных полей (список optional) допустимо, любое другое отличие считается потерей.
  function sameData(raw, norm, optional) {
    if (raw === norm) {
      return true;
    }
    var key;
    if (Array.isArray(raw)) {
      if (!Array.isArray(norm) || raw.length !== norm.length) {
        return false;
      }
      for (var i = 0; i < raw.length; i++) {
        if (!sameData(raw[i], norm[i], optional)) {
          return false;
        }
      }
      return true;
    }
    if (raw && norm && typeof raw === 'object' && typeof norm === 'object' && !Array.isArray(norm)) {
      for (key in raw) {
        if (hasOwn(raw, key) && (!hasOwn(norm, key) || !sameData(raw[key], norm[key], optional))) {
          return false;
        }
      }
      for (key in norm) {
        if (hasOwn(norm, key) && !hasOwn(raw, key) && optional.indexOf(key) === -1) {
          return false;
        }
      }
      return true;
    }
    return false;
  }

  // Читает хранилище, ничего в нём не меняя. problem: '' (всё прочитано полностью), 'read', 'json', 'type', 'records'.
  function readStored() {
    var raw = null;
    try {
      raw = localStorage.getItem(STORAGE_KEY);
    } catch (e) {
      return { list: [], problem: 'read', count: 0 };
    }
    if (raw === null || raw === '') {
      return { list: [], problem: '', count: 0 };
    }
    var data;
    try {
      data = JSON.parse(raw);
    } catch (e2) {
      return { list: [], problem: 'json', count: 0 };
    }
    if (!Array.isArray(data)) {
      return { list: [], problem: 'type', count: 0 };
    }
    var list = [];
    var bad = 0;
    data.forEach(function (item) {
      var norm = normalize(item);
      if (!norm) {
        bad += 1;
        return;
      }
      if (!sameData(item, norm, ['category', 'date', 'notes', 'createdAt'])) {
        bad += 1;
      }
      list.push(norm);
    });
    return { list: list, problem: bad > 0 ? 'records' : '', count: bad };
  }

  function applyGuard(result) {
    if (guard.unlocked) {
      guard.active = false;
      return;
    }
    guard.active = result.problem !== '';
    guard.problem = result.problem;
    guard.count = result.count;
  }

  function load() {
    var result = readStored();
    applyGuard(result);
    return result.list;
  }

  // Запись считается удавшейся только после того, как значение прочитано обратно и совпало.
  // Возвращает true/false; при неудаче хранилище остаётся в прежнем состоянии.
  function persist() {
    if (guard.active) {
      return false; // защита данных: запись запрещена, исходные данные не трогаем
    }
    var text = JSON.stringify(ops);
    var previous = null;
    var hadPrevious = false;
    var wrote = false;
    try {
      previous = localStorage.getItem(STORAGE_KEY);
      hadPrevious = true;
    } catch (e0) {
      hadPrevious = false;
    }
    try {
      localStorage.setItem(STORAGE_KEY, text);
      wrote = true;
      if (localStorage.getItem(STORAGE_KEY) !== text) {
        throw new Error('verify');
      }
      saveFailed = false;
      return true;
    } catch (e) {
      if (wrote && hadPrevious) {
        try {
          if (previous === null) {
            localStorage.removeItem(STORAGE_KEY);
          } else {
            localStorage.setItem(STORAGE_KEY, previous);
          }
        } catch (e2) {
          /* вернуть прежнюю строку не удалось: память приложения всё равно откатывается */
        }
      }
      saveFailed = true;
      return false;
    }
  }

  var SAVE_ERROR = 'Не удалось сохранить: в памяти браузера не хватает места или запись запрещена. Последнее изменение отменено, прежние данные сохранены.';

  var GUARD_SAVE_ERROR = 'Изменение не сохранено: данные этого раздела прочитаны не полностью, поэтому запись временно запрещена, чтобы их не потерять. Сохранённые данные не изменены.';

  function saveText() {
    return guard.active ? GUARD_SAVE_ERROR : SAVE_ERROR;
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
    guard.unlocked = true;
    guard.active = false;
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

  function recheck() {
    ops = load();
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
    return JSON.stringify(ops);
  }

  function restore(snap) {
    ops = JSON.parse(snap);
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

  var chosenMonth = null;
  function monthDate() { return chosenMonth || new Date(); }
  function monthButton(step) {
    var button = makeButton(step < 0 ? '‹' : '›', 'month-step', function () {
      var date = monthDate();
      chosenMonth = new Date(date.getFullYear(), date.getMonth() + step, 1, 12);
      if (dateKey(chosenMonth).slice(0,7) === dateKey(new Date()).slice(0,7)) chosenMonth = null;
      render();
      summaryEl.querySelectorAll('.month-step')[step < 0 ? 0 : 1].focus({preventScroll:true});
    });
    button.setAttribute('aria-label', step < 0 ? 'Предыдущий месяц' : 'Следующий месяц');
    return button;
  }

  function calcStats() {
    var monthPrefix = dateKey(monthDate()).slice(0, 7);
    var stats = { balance: 0, income: 0, expense: 0, byCategory: {} };
    ops.forEach(function (op) {
      stats.balance += op.type === 'income' ? op.amount : -op.amount;
      if (op.date.slice(0, 7) !== monthPrefix) {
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

    summaryEl.appendChild(el('p', 'fin-label', 'Общий баланс'));
    var balanceText = (stats.balance < 0 ? '−' : '') + formatMoney(stats.balance);
    var balance = el('p', 'fin-balance' + (balanceText.length > 13 ? ' is-long' : '') + (stats.balance < 0 ? ' is-negative' : ''), balanceText);
    summaryEl.appendChild(balance);

    var month = el('div', 'fin-month');
    month.appendChild(monthButton(-1));
    var title = el('strong', '', monthTitle());
    title.setAttribute('aria-live', 'polite');
    month.appendChild(title);
    month.appendChild(monthButton(1));
    summaryEl.appendChild(month);
    var pair = el('div', 'fin-pair');
    pair.appendChild(buildStat('Доходы', stats.income, 'income'));
    pair.appendChild(buildStat('Расходы', stats.expense, 'expense'));
    summaryEl.appendChild(pair);
  }

  /* ---------- Диаграмма расходов по категориям ---------- */

  function categoryColor(name) {
    return CATEGORY_COLORS[name] || FALLBACK_COLOR;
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
      chartEl.appendChild(el('p', 'card-text', 'В этом месяце расходов пока нет.'));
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
      row.appendChild(el('span', 'legend-name', item.name));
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
    return ops
      .filter(function (op) {
        return filter === 'all' || op.type === filter;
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
      (op.type === 'income' ? 'Доход ' : 'Расход ') + formatMoney(op.amount) + ', ' + op.category + ', ' + formatDate(op.date)
    );
    info.appendChild(el('span', 'task-title', op.category));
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
    if (ops.length === 0) {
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
      warn.appendChild(el('p', 'card-text', SAVE_ERROR));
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

  function openEditor(id) {
    var op = id ? getOp(id) : null;
    if (id && !op) {
      return;
    }

    var type = op ? op.type : 'expense';

    panelEl.textContent = '';
    panelEl.appendChild(buildSheetHeader(op ? 'Редактировать операцию' : 'Новая операция'));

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
      if (selected && list.indexOf(selected) === -1) {
        list.push(selected); // категория, которой нет в списке (например, из старых данных)
      }
      list.forEach(function (name) {
        var option = el('option', '', name);
        option.value = name;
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
    submit.type = 'submit';
    actions.appendChild(submit);

    form.addEventListener('submit', function (event) {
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
      if (!persist()) {
        restore(snap);
        saveError.textContent = saveText();
        saveError.hidden = false; // окно остаётся открытым: повтор не создаёт дубликатов
        render();
        return;
      }
      render();
      closeSheet();
    });

    form.appendChild(typeSwitch);
    form.appendChild(field('Сумма, ₽', amount, amountError));
    form.appendChild(field('Категория', category));
    form.appendChild(field('Дата', date, dateError));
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
      box.appendChild(el('p', 'confirm-text', 'Удалить операцию? Это действие нельзя отменить.'));
      row.appendChild(makeButton('Отмена', 'btn btn-secondary', function () {
        renderDetailActions(box, op, false);
      }));
      row.appendChild(makeButton('Удалить', 'btn btn-danger', function () {
        var snap = snapshot();
        ops = ops.filter(function (item) {
          return item.id !== op.id;
        });
        if (!persist()) {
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

  function openDetails(id) {
    var op = getOp(id);
    if (!op) {
      return;
    }

    panelEl.textContent = '';
    var head = buildSheetHeader(formatSigned(op.amount, op.type), (op.type === 'income' ? 'Доход' : 'Расход') + ' · ' + op.category);
    head.querySelector('.sheet-title').classList.add('fin-detail-amount', 'is-' + op.type);
    panelEl.appendChild(head);

    panelEl.appendChild(el('p', 'fin-detail-date', 'Дата: ' + formatDate(op.date)));
    panelEl.appendChild(el('p', 'task-notes' + (op.notes ? '' : ' is-empty'), op.notes || 'Заметок нет'));

    var box = el('div', 'menu-actions');
    renderDetailActions(box, op, false);
    panelEl.appendChild(box);

    openSheet();
  }

  /* ---------- Подключение событий ---------- */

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
