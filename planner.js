(function () {
  'use strict';

  var STORAGE_KEY = 'mylife.planner.v1';
  var TITLE_MAX = 80;
  var NOTES_MAX = 500;

  var MONTHS_SHORT = ['янв', 'фев', 'мар', 'апр', 'мая', 'июн', 'июл', 'авг', 'сен', 'окт', 'ноя', 'дек'];
  var FILTERS = [
    { id: 'all', label: 'Все' },
    { id: 'active', label: 'Активные' },
    { id: 'done', label: 'Выполненные' }
  ];

  var CATEGORIES = ['Работа', 'Дом', 'Растения', 'Принтер', 'Приложение', 'Прочее'];
  var DEFAULT_CATEGORY = 'Прочее';

  var ICON_CHECK = '<svg viewBox="0 0 24 24" aria-hidden="true"><path d="m6.5 12.5 3.6 3.6 7.4-8"/></svg>';
  var ICON_CLOSE = '<svg viewBox="0 0 24 24" aria-hidden="true"><path d="M6.5 6.5l11 11M17.5 6.5l-11 11"/></svg>';

  var listEl = document.getElementById('tasks-list');
  var filterEl = document.getElementById('tasks-filter');
  var addBtn = document.getElementById('task-add');
  var sheetEl = document.getElementById('sheet');
  var panelEl = document.getElementById('sheet-panel');

  if (!listEl || !filterEl || !addBtn || !sheetEl || !panelEl) {
    return;
  }

  var guard = { active: false, problem: '', count: 0, unlocked: false };
  var tasks = load();
  var filter = 'all';
  var catFilter = 'all';
  var catEl = document.createElement('div');
  catEl.className = 'chips';
  catEl.setAttribute('role', 'group');
  catEl.setAttribute('aria-label', 'Фильтр по категориям');
  filterEl.parentNode.insertBefore(catEl, filterEl.nextSibling);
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
    var date = new Date(+parts[0], +parts[1] - 1, +parts[2]);
    return dateKey(date) === value;
  }

  function addDays(key, delta) {
    var parts = key.split('-');
    var date = new Date(+parts[0], +parts[1] - 1, +parts[2], 12, 0, 0, 0);
    date.setDate(date.getDate() + delta);
    return dateKey(date);
  }

  // «Сегодня», «Завтра», «Вчера» или «5 дек» (с годом, если год не текущий)
  function formatDue(key) {
    var today = dateKey(new Date());
    if (key === today) {
      return 'Сегодня';
    }
    if (key === addDays(today, 1)) {
      return 'Завтра';
    }
    if (key === addDays(today, -1)) {
      return 'Вчера';
    }
    var parts = key.split('-');
    var text = +parts[2] + ' ' + MONTHS_SHORT[+parts[1] - 1];
    if (parts[0] !== today.slice(0, 4)) {
      text += ' ' + parts[0];
    }
    return text;
  }

  function isOverdue(task) {
    return !task.done && !!task.due && task.due < dateKey(new Date());
  }

  function normCategory(value) {
    return CATEGORIES.indexOf(value) !== -1 ? value : DEFAULT_CATEGORY;
  }

  /* ---------- Хранение ---------- */

  function normalize(item) {
    if (!(item && typeof item.id === 'string' && typeof item.title === 'string')) {
      return null;
    }
    return {
      id: item.id,
      title: item.title,
      notes: typeof item.notes === 'string' ? item.notes : '',
      category: normCategory(item.category),
      due: isValidKey(item.due) ? item.due : '',
      done: item.done === true,
      doneAt: typeof item.doneAt === 'number' ? item.doneAt : 0,
      createdAt: typeof item.createdAt === 'number' ? item.createdAt : 0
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
      if (!sameData(item, norm, ['notes', 'category', 'due', 'done', 'doneAt', 'createdAt'])) {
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
    var text = JSON.stringify(tasks);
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
    tasks = load();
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
    return JSON.stringify(tasks);
  }

  function restore(snap) {
    tasks = JSON.parse(snap);
  }

  function newId() {
    return Date.now().toString(36) + Math.random().toString(36).slice(2, 8);
  }

  function getTask(id) {
    for (var i = 0; i < tasks.length; i++) {
      if (tasks[i].id === id) {
        return tasks[i];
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

  /* ---------- Сортировка и фильтры ---------- */

  // Невыполненные сверху (ближайший срок первым, без срока в конце), выполненные внизу
  function compareTasks(a, b) {
    if (a.done !== b.done) {
      return a.done ? 1 : -1;
    }
    if (a.done) {
      return b.doneAt - a.doneAt;
    }
    if (a.due !== b.due) {
      if (!a.due) {
        return 1;
      }
      if (!b.due) {
        return -1;
      }
      return a.due < b.due ? -1 : 1;
    }
    return a.createdAt - b.createdAt;
  }

  function visibleTasks() {
    return tasks
      .filter(function (task) {
        if (catFilter !== 'all' && task.category !== catFilter) {
          return false;
        }
        if (filter === 'active') {
          return !task.done;
        }
        if (filter === 'done') {
          return task.done;
        }
        return true;
      })
      .sort(compareTasks);
  }

  function renderFilter() {
    filterEl.textContent = '';
    FILTERS.forEach(function (item) {
      var btn = el('button', 'segment-btn' + (filter === item.id ? ' is-active' : ''), item.label);
      btn.type = 'button';
      btn.setAttribute('aria-pressed', filter === item.id ? 'true' : 'false');
      btn.addEventListener('click', function () {
        filter = item.id;
        render();
      });
      filterEl.appendChild(btn);
    });
  }

  function renderCategories() {
    catEl.textContent = '';
    ['all'].concat(CATEGORIES).forEach(function (name) {
      var btn = el('button', 'chip' + (catFilter === name ? ' is-active' : ''), name === 'all' ? 'Все категории' : name);
      btn.type = 'button';
      btn.setAttribute('aria-pressed', catFilter === name ? 'true' : 'false');
      btn.addEventListener('click', function () {
        catFilter = name;
        render();
      });
      catEl.appendChild(btn);
    });
  }

  /* ---------- Список ---------- */

  function toggleDone(id) {
    var task = getTask(id);
    if (!task) {
      return;
    }
    var snap = snapshot();
    task.done = !task.done;
    task.doneAt = task.done ? Date.now() : 0;
    if (!persist()) {
      restore(snap); // отметка не сохранилась: возвращаем прежнее состояние, сообщение покажет render()
    }
    render();
  }

  function dueLabel(task) {
    if (!task.due) {
      return 'Без срока';
    }
    return (isOverdue(task) ? 'Просрочено · ' : '') + formatDue(task.due);
  }

  function buildRow(task) {
    var row = el('div', 'habit-row task-row' + (task.done ? ' is-done' : '') + (isOverdue(task) ? ' is-overdue' : ''));

    var check = el('button', 'habit-check' + (task.done ? ' is-done' : ''));
    check.type = 'button';
    check.innerHTML = ICON_CHECK;
    check.setAttribute('aria-pressed', task.done ? 'true' : 'false');
    check.setAttribute('aria-label', (task.done ? 'Вернуть в активные: ' : 'Отметить выполненной: ') + task.title);
    check.addEventListener('click', function () {
      toggleDone(task.id);
    });

    var info = el('button', 'task-info');
    info.type = 'button';
    info.setAttribute('aria-label', 'Открыть задачу: ' + task.title);
    info.appendChild(el('span', 'task-title', task.title));
    var meta = el('span', 'task-meta');
    meta.appendChild(el('span', 'task-cat', task.category));
    meta.appendChild(el('span', 'task-due', dueLabel(task)));
    info.appendChild(meta);
    info.addEventListener('click', function () {
      openDetails(task.id);
    });

    row.appendChild(check);
    row.appendChild(info);
    return row;
  }

  function emptyText() {
    if (tasks.length === 0) {
      return ['Пока нет задач', 'Нажмите кнопку «плюс» вверху, чтобы добавить первую.'];
    }
    if (catFilter !== 'all') {
      return ['Нет задач в категории «' + catFilter + '»', 'Выберите другой фильтр или добавьте задачу.'];
    }
    if (filter === 'done') {
      return ['Нет выполненных задач', 'Отмеченные задачи появятся здесь.'];
    }
    return ['Все задачи выполнены', 'Активных задач сейчас нет.'];
  }

  function render() {
    renderFilter();
    renderCategories();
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

    var items = visibleTasks();
    if (items.length === 0) {
      var text = emptyText();
      var empty = el('div', 'glass-card');
      empty.appendChild(el('p', 'card-title', text[0]));
      empty.appendChild(el('p', 'card-text', text[1]));
      listEl.appendChild(empty);
      return;
    }

    var today = dateKey(new Date());
    var lastGroup;
    items.forEach(function (task) {
      var group = task.done ? 'Выполненные' : !task.due ? 'Без срока' :
        task.due < today ? 'Просрочено' : task.due === today ? 'Сегодня' :
        task.due === addDays(today, 1) ? 'Завтра' : 'Позже';
      if (lastGroup !== group) listEl.appendChild(el('h2', 'day-group', group));
      lastGroup = group;
      listEl.appendChild(buildRow(task));
    });
  }

  /* ---------- Окно (общее с модулем «Привычки») ----------
     Закрытие по нажатию на фон и клавише Escape обрабатывает habits.js. */

  function openSheet() {
    sheetEl.hidden = false;
  }

  function closeSheet() {
    sheetEl.hidden = true;
    panelEl.textContent = '';
  }

  function buildSheetHeader(title, subtitle, subClass) {
    var head = el('div', 'sheet-head');
    var texts = el('div', 'sheet-head-text');
    texts.appendChild(el('h2', 'sheet-title', title));
    if (subtitle) {
      texts.appendChild(el('p', 'sheet-sub' + (subClass ? ' ' + subClass : ''), subtitle));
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

  function openEditor(id) {
    var task = id ? getTask(id) : null;
    if (id && !task) {
      return;
    }

    panelEl.textContent = '';
    panelEl.appendChild(buildSheetHeader(task ? 'Редактировать задачу' : 'Новая задача'));

    var form = el('form', 'sheet-form');
    form.noValidate = true;

    var title = el('input', 'field');
    title.type = 'text';
    title.maxLength = TITLE_MAX;
    title.placeholder = 'Название задачи';
    title.value = task ? task.title : '';
    title.autocomplete = 'off';
    title.setAttribute('autocapitalize', 'sentences');
    title.setAttribute('enterkeyhint', 'done');
    title.setAttribute('aria-label', 'Название задачи');

    var error = el('p', 'field-error', 'Введите название');
    error.hidden = true;
    var saveError = el('p', 'field-error', SAVE_ERROR);
    saveError.hidden = true;
    saveError.setAttribute('role', 'alert');

    var notes = el('textarea', 'field field-area');
    notes.maxLength = NOTES_MAX;
    notes.placeholder = 'Заметки (необязательно)';
    notes.value = task ? task.notes : '';
    notes.rows = 3;
    notes.setAttribute('aria-label', 'Заметки');

    var dueLabelEl = el('label', 'field-label', 'Срок выполнения');
    var dueRow = el('div', 'due-row');
    var due = el('input', 'field field-date');
    due.type = 'date';
    due.value = task ? task.due : '';
    due.setAttribute('aria-label', 'Срок выполнения');
    var clear = makeButton('Убрать', 'btn btn-secondary due-clear', function () {
      due.value = '';
    });
    dueRow.appendChild(due);
    dueRow.appendChild(clear);

    var catLabel = el('label', 'field-label', 'Категория');
    var cat = el('select', 'field field-select');
    cat.setAttribute('aria-label', 'Категория');
    CATEGORIES.forEach(function (name) {
      var option = el('option', '', name);
      option.value = name;
      cat.appendChild(option);
    });
    cat.value = task ? task.category : DEFAULT_CATEGORY;

    var actions = el('div', 'sheet-actions');
    actions.appendChild(makeButton('Отмена', 'btn btn-secondary', closeSheet));
    var submit = el('button', 'btn btn-primary', task ? 'Сохранить' : 'Добавить');
    submit.type = 'submit';
    actions.appendChild(submit);

    title.addEventListener('input', function () {
      error.hidden = true;
      saveError.hidden = true;
    });

    form.addEventListener('submit', function (event) {
      event.preventDefault();
      var name = title.value.trim();
      if (!name) {
        error.hidden = false;
        title.focus();
        return;
      }
      var dueValue = isValidKey(due.value) ? due.value : '';
      var snap = snapshot();
      if (task) {
        // после отката объекты в памяти заменяются, поэтому задачу берём по id заново
        var current = getTask(task.id);
        if (!current) {
          closeSheet();
          return;
        }
        current.title = name;
        current.notes = notes.value.trim();
        current.due = dueValue;
        current.category = normCategory(cat.value);
      } else {
        tasks.push({
          id: newId(),
          title: name,
          notes: notes.value.trim(),
          category: normCategory(cat.value),
          due: dueValue,
          done: false,
          doneAt: 0,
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

    form.appendChild(title);
    form.appendChild(error);
    form.appendChild(saveError);
    form.appendChild(notes);
    form.appendChild(dueLabelEl);
    form.appendChild(dueRow);
    form.appendChild(catLabel);
    form.appendChild(cat);
    form.appendChild(actions);
    panelEl.appendChild(form);

    openSheet();
    title.focus();
  }

  /* ---------- Просмотр задачи ---------- */

  function renderDetailActions(box, task, confirming) {
    box.textContent = '';

    if (confirming) {
      box.appendChild(el('p', 'confirm-text', 'Удалить задачу? Это действие нельзя отменить.'));
      var confirmRow = el('div', 'sheet-actions');
      confirmRow.appendChild(makeButton('Отмена', 'btn btn-secondary', function () {
        renderDetailActions(box, task, false);
      }));
      confirmRow.appendChild(makeButton('Удалить', 'btn btn-danger', function () {
        var snap = snapshot();
        tasks = tasks.filter(function (item) {
          return item.id !== task.id;
        });
        if (!persist()) {
          restore(snap); // удаление не сохранилось: задача остаётся, сообщение покажет render()
        }
        render();
        closeSheet();
      }));
      box.appendChild(confirmRow);
      return;
    }

    var toggle = makeButton(
      task.done ? 'Вернуть в активные' : 'Отметить выполненной',
      'btn ' + (task.done ? 'btn-secondary' : 'btn-primary') + ' btn-wide',
      function () {
        toggleDone(task.id);
        closeSheet();
      }
    );
    box.appendChild(toggle);

    var row = el('div', 'sheet-actions');
    row.appendChild(makeButton('Редактировать', 'btn btn-secondary', function () {
      openEditor(task.id);
    }));
    row.appendChild(makeButton('Удалить', 'btn btn-danger-soft', function () {
      renderDetailActions(box, task, true);
    }));
    box.appendChild(row);
  }

  function openDetails(id) {
    var task = getTask(id);
    if (!task) {
      return;
    }

    panelEl.textContent = '';
    var status = task.done ? 'Выполнено' : dueLabel(task);
    var statusClass = isOverdue(task) ? 'is-overdue' : '';
    var subtitle = task.done && task.due ? 'Выполнено · срок: ' + formatDue(task.due) : status;
    panelEl.appendChild(buildSheetHeader(task.title, subtitle, statusClass));

    var catRow = el('p', 'task-meta');
    catRow.appendChild(el('span', 'task-cat', task.category));
    panelEl.appendChild(catRow);

    if (task.notes) {
      panelEl.appendChild(el('p', 'task-notes', task.notes));
    } else {
      panelEl.appendChild(el('p', 'task-notes is-empty', 'Заметок нет'));
    }

    var box = el('div', 'menu-actions');
    renderDetailActions(box, task, false);
    panelEl.appendChild(box);

    openSheet();
  }

  /* ---------- Подключение событий ---------- */

  addBtn.addEventListener('click', function () {
    openEditor(null);
  });

  // При возвращении в приложение (например, наутро) обновляем «Сегодня» и «Просрочено»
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
