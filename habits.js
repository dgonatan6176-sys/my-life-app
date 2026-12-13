(function () {
  'use strict';

  var STORAGE_KEY = 'mylife.habits.v1';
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

  var guard = { active: false, problem: '', count: 0, unlocked: false };
  var habits = load();
  var saveFailed = false;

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

  function normalize(item) {
    if (!(item && typeof item.id === 'string' && typeof item.name === 'string')) {
      return null;
    }
    return {
      id: item.id,
      name: item.name,
      createdAt: item.createdAt || 0,
      done: item.done && typeof item.done === 'object' ? item.done : {}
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
      if (!sameData(item, norm, ['createdAt', 'done'])) {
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
    var text = JSON.stringify(habits);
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
    habits = load();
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
    return JSON.stringify(habits);
  }

  function restore(snap) {
    habits = JSON.parse(snap);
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

  function toggleToday(id) {
    var habit = getHabit(id);
    if (!habit) {
      return;
    }
    var key = dateKey(new Date());
    var snap = snapshot();
    if (habit.done[key]) {
      delete habit.done[key];
    } else {
      habit.done[key] = true;
    }
    if (!persist()) {
      restore(snap); // отметка не сохранилась: возвращаем прежнее состояние, сообщение покажет render()
    }
    render();
  }

  function buildRow(habit, todayKey) {
    var isDone = !!habit.done[todayKey];
    var row = el('div', 'habit-row' + (isDone ? ' is-done' : ''));

    var check = el('button', 'habit-check' + (isDone ? ' is-done' : ''));
    check.type = 'button';
    check.innerHTML = ICON_CHECK;
    check.setAttribute('aria-pressed', isDone ? 'true' : 'false');
    check.setAttribute(
      'aria-label',
      (isDone ? 'Снять отметку за сегодня: ' : 'Отметить выполнение за сегодня: ') + habit.name
    );
    check.addEventListener('click', function () {
      toggleToday(habit.id);
    });

    var info = el('div', 'habit-info');
    info.appendChild(el('p', 'habit-name', habit.name));
    info.appendChild(el('p', 'habit-streak', streakText(calcStreak(habit))));

    var more = makeIconButton(ICON_DOTS, 'icon-btn habit-more', 'Меню привычки: ' + habit.name, function () {
      openMenu(habit.id);
    });

    var symbol = el('span', 'habit-symbol');
    var path = /вод|пить/i.test(habit.name) ? 'M12 2C9 7 5 11 5 15a7 7 0 0 0 14 0c0-4-4-8-7-13Z' :
      /чит|чтен|книг/i.test(habit.name) ? 'M12 6Q7 3 2 5V20Q7 18 12 21Q17 18 22 20V5Q17 3 12 6V21' :
      /сон|спать/i.test(habit.name) ? 'M20 15A9 9 0 0 1 9 3a9 9 0 1 0 11 12Z' :
      'M2 12H7L10 4L14 20L17 12H22';
    symbol.innerHTML = '<svg aria-hidden="true" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.65" stroke-linejoin="round" stroke-linecap="round"><path d="' + path + '"/></svg>';
    row.appendChild(symbol);
    row.appendChild(info);
    row.appendChild(check);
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
      warn.appendChild(el('p', 'card-text', SAVE_ERROR));
      listEl.appendChild(warn);
    }

    if (habits.length === 0) {
      var empty = el('div', 'glass-card');
      empty.appendChild(el('p', 'card-title', 'Пока нет привычек'));
      empty.appendChild(el('p', 'card-text', 'Нажмите кнопку «плюс» вверху, чтобы добавить первую.'));
      listEl.appendChild(empty);
      return;
    }

    var todayKey = dateKey(new Date());
    var count = habits.filter(function (h) { return h.done[todayKey]; }).length;
    var summary = el('div', 'glass-card day-summary');
    var ring = el('div', 'day-ring', count + ' из ' + habits.length);
    ring.style.setProperty('--pct', 100 * count / habits.length + '%');
    summary.appendChild(ring);
    var caption = el('div', 'day-caption');
    caption.appendChild(el('h2', 'card-title', 'Сегодня'));
    caption.appendChild(el('p', 'card-text', 'Выполнено привычек'));
    summary.appendChild(caption);
    listEl.appendChild(summary);
    habits.forEach(function (habit) {
      listEl.appendChild(buildRow(habit, todayKey));
    });
    var week = el('div', 'glass-card habit-week');
    var date = new Date();
    date.setHours(12,0,0,0);
    date.setDate(date.getDate() - (date.getDay()+6)%7);
    ['Пн','Вт','Ср','Чт','Пт','Сб','Вс'].forEach(function (label) {
      var key = dateKey(date);
      var total = habits.filter(function (h) { return h.done[key]; }).length;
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
    input.value = habit ? habit.name : '';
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

    form.addEventListener('submit', function (event) {
      event.preventDefault();
      var name = input.value.trim();
      if (!name) {
        error.hidden = false;
        input.focus();
        return;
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

    input.addEventListener('input', function () {
      error.hidden = true;
      saveError.hidden = true;
    });

    form.appendChild(input);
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
      var isDone = !!habit.done[key];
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
      box.appendChild(el('p', 'confirm-text', 'Удалить привычку и всю историю отметок? Это действие нельзя отменить.'));
      row.appendChild(makeButton('Отмена', 'btn btn-secondary', function () {
        renderMenuActions(box, habit, false);
      }));
      row.appendChild(makeButton('Удалить', 'btn btn-danger', function () {
        var snap = snapshot();
        habits = habits.filter(function (item) {
          return item.id !== habit.id;
        });
        if (!persist()) {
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

  function openMenu(id) {
    var habit = getHabit(id);
    if (!habit) {
      return;
    }

    panelEl.textContent = '';
    panelEl.appendChild(buildSheetHeader(habit.name, streakText(calcStreak(habit))));
    panelEl.appendChild(buildCalendar(habit));

    var box = el('div', 'menu-actions');
    renderMenuActions(box, habit, false);
    panelEl.appendChild(box);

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
