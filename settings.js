(function () {
  'use strict';

  var APP_ID = 'my-life-app';
  var APP_NAME = 'MODO';
  var APP_VERSION = '1.3.0';
  var FORMAT_VERSION = 2; // формат, в котором приложение создаёт копию; читаются форматы 1 и 2
  var SCHEMA_VERSION = 1; // версия схемы записей каждого раздела

  var KEY_HABITS = 'mylife.habits.v1';
  var KEY_PLANNER = 'mylife.planner.v1';
  var KEY_FINANCE = 'mylife.finance.v1';
  var KEY_PROFILE = 'mylife.profile.v1';
  var KEY_PLANTS = 'mylife.plants.v1';

  var NAME_MAX = 40;
  var MAX_FILE = 5 * 1024 * 1024; // больше, чем помещается в память браузера для данных сайта
  var MAX_ITEMS = 50000;
  var MAX_KOP = 99999999999;
  var FLASH_KEY = 'mylife.flash'; // только sessionStorage: короткое сообщение после импорта

  var MONTHS_SHORT = ['янв', 'фев', 'мар', 'апр', 'мая', 'июн', 'июл', 'авг', 'сен', 'окт', 'ноя', 'дек'];

  var ICON_CLOSE = '<svg viewBox="0 0 24 24" aria-hidden="true"><path d="M6.5 6.5l11 11M17.5 6.5l-11 11"/></svg>';
  var ICON_PERSON = '<svg viewBox="0 0 24 24" aria-hidden="true"><circle cx="12" cy="8.5" r="3.6"/><path d="M4.8 20c.6-3.6 3.4-5.6 7.2-5.6s6.6 2 7.2 5.6"/></svg>';

  var profileEl = document.getElementById('set-profile');
  var backupEl = document.getElementById('set-backup');
  var aboutEl = document.getElementById('set-about');
  var fileInput = document.getElementById('import-file');
  var sheetEl = document.getElementById('sheet');
  var panelEl = document.getElementById('sheet-panel');

  if (!profileEl || !backupEl || !aboutEl || !fileInput || !sheetEl || !panelEl) {
    return;
  }

  /* ---------- Проверка данных ----------
     Для каждого раздела данных есть функция проверки. Она возвращает «чистые» данные
     и заполняет список ошибок. При экспорте ошибки игнорируются (так же, как это делают
     сами модули при чтении), а при импорте любая ошибка отменяет весь импорт.
     Новый модуль в будущем нужно добавить в REGISTRY: тогда он попадёт и в экспорт, и в импорт. */

  function isObj(v) {
    return v !== null && typeof v === 'object' && !Array.isArray(v);
  }

  function isNum(v) {
    return typeof v === 'number' && isFinite(v);
  }

  function isText(v, max) {
    return typeof v === 'string' && v.length <= max;
  }

  function pad(n) {
    return n < 10 ? '0' + n : '' + n;
  }

  function dateKey(date) {
    return date.getFullYear() + '-' + pad(date.getMonth() + 1) + '-' + pad(date.getDate());
  }

  function isDateKey(v) {
    if (typeof v !== 'string' || !/^\d{4}-\d{2}-\d{2}$/.test(v)) {
      return false;
    }
    var p = v.split('-');
    return dateKey(new Date(+p[0], +p[1] - 1, +p[2])) === v;
  }

  function short(value) {
    var s = String(value);
    return s.length > 24 ? s.slice(0, 24) + '…' : s;
  }

  // Необязательное поле: нет значения -> запасное; неверное -> ошибка и запасное значение
  function opt(ctx, at, value, test, fallback, msg) {
    if (value === undefined) {
      return fallback;
    }
    if (test(value)) {
      return value;
    }
    ctx.errors.push(at + msg);
    return fallback;
  }

  // Обязательное поле: неверное или отсутствующее -> ошибка и запасное значение
  function req(ctx, at, value, test, fallback, msg) {
    if (test(value)) {
      return value;
    }
    ctx.errors.push(at + msg);
    return fallback;
  }

  function checkList(value, label, ctx, itemCheck) {
    var out = [];
    if (!Array.isArray(value)) {
      ctx.errors.push(label + ': ожидался список');
      return out;
    }
    if (value.length > MAX_ITEMS) {
      ctx.errors.push(label + ': слишком много записей (' + value.length + ')');
      return out;
    }
    var seen = Object.create(null);
    value.forEach(function (item, i) {
      var at = label + ', запись ' + (i + 1) + ': ';
      if (!isObj(item)) {
        ctx.errors.push(at + 'неверный формат');
        return;
      }
      if (!isText(item.id, 100) || !item.id) {
        ctx.errors.push(at + 'нет идентификатора');
        return;
      }
      if (seen[item.id]) {
        ctx.errors.push(at + 'повторяющийся идентификатор');
        return;
      }
      seen[item.id] = true;
      var record = itemCheck(item, at, ctx);
      if (record) {
        out.push(record);
      }
    });
    return out;
  }

  function checkHabits(value, ctx) {
    return checkList(value, 'Привычки', ctx, function (item, at) {
      if (!isText(item.name, 200) || !item.name.trim()) {
        ctx.errors.push(at + 'нет названия');
        return null;
      }
      var done = {};
      var rawDone = opt(ctx, at, item.done, isObj, {}, 'неверный формат отметок');
      Object.keys(rawDone).forEach(function (key) {
        if (isDateKey(key) && rawDone[key] === true) {
          done[key] = true;
        } else {
          ctx.errors.push(at + 'неверная отметка «' + short(key) + '»');
        }
      });
      return {
        id: item.id,
        name: item.name,
        createdAt: opt(ctx, at, item.createdAt, isNum, 0, 'неверная дата создания'),
        done: done
      };
    });
  }

  function checkPlanner(value, ctx) {
    return checkList(value, 'Планер', ctx, function (item, at) {
      if (!isText(item.title, 500) || !item.title.trim()) {
        ctx.errors.push(at + 'нет названия');
        return null;
      }
      return {
        id: item.id,
        title: item.title,
        notes: opt(ctx, at, item.notes, function (v) { return isText(v, 5000); }, '', 'неверные заметки'),
        category: ['Работа', 'Дом', 'Растения', 'Принтер', 'Приложение', 'Прочее'].indexOf(item.category) !== -1 ? item.category : 'Прочее',
        due: opt(ctx, at, item.due, function (v) { return v === '' || isDateKey(v); }, '', 'неверный срок'),
        done: opt(ctx, at, item.done, function (v) { return typeof v === 'boolean'; }, false, 'неверная отметка выполнения'),
        doneAt: opt(ctx, at, item.doneAt, isNum, 0, 'неверная дата выполнения'),
        createdAt: opt(ctx, at, item.createdAt, isNum, 0, 'неверная дата создания')
      };
    });
  }

  function checkFinance(value, ctx) {
    return checkList(value, 'Финансы', ctx, function (item, at) {
      if (item.type !== 'income' && item.type !== 'expense') {
        ctx.errors.push(at + 'неверный тип операции');
        return null;
      }
      if (!isNum(item.amount) || item.amount % 1 !== 0 || !(item.amount > 0) || item.amount > MAX_KOP) {
        ctx.errors.push(at + 'неверная сумма');
        return null;
      }
      var createdAt = opt(ctx, at, item.createdAt, isNum, 0, 'неверная дата создания');
      var fallbackDate = dateKey(createdAt ? new Date(createdAt) : new Date());
      return {
        id: item.id,
        type: item.type,
        amount: item.amount,
        category: req(ctx, at, item.category, function (v) { return isText(v, 200) && v.length > 0; }, 'Прочее', 'нет категории'),
        date: req(ctx, at, item.date, isDateKey, fallbackDate, 'неверная дата'),
        notes: opt(ctx, at, item.notes, function (v) { return isText(v, 5000); }, '', 'неверные заметки'),
        createdAt: createdAt
      };
    });
  }

  var PHOTO_RE = /^data:image\/jpeg;base64,[A-Za-z0-9+\/=]+$/;
  var PHOTO_MAX = 210000;
  var DEFAULT_PLANT_IMAGE = { kind: 'lib', id: 'g-leaf', auto: true };

  function checkPlantImage(value, at, ctx) {
    if (value === undefined) {
      return { kind: 'lib', id: DEFAULT_PLANT_IMAGE.id, auto: true };
    }
    if (isObj(value) && value.kind === 'photo' && typeof value.data === 'string' && value.data.length <= PHOTO_MAX && PHOTO_RE.test(value.data)) {
      return { kind: 'photo', data: value.data };
    }
    if (isObj(value) && value.kind === 'lib' && typeof value.id === 'string' && /^[a-z0-9:_-]{1,40}$/.test(value.id)) {
      return { kind: 'lib', id: value.id, auto: value.auto === true };
    }
    ctx.errors.push(at + 'неверное изображение');
    return { kind: 'lib', id: DEFAULT_PLANT_IMAGE.id, auto: true };
  }

  function checkCare(value, label, ctx, withFertilizer) {
    if (value === undefined) {
      return [];
    }
    return checkList(value, label, ctx, function (item, at) {
      var rec = {
        id: item.id,
        date: req(ctx, at, item.date, isDateKey, '', 'неверная дата'),
        note: opt(ctx, at, item.note, function (v) { return isText(v, 500); }, '', 'неверная заметка'),
        createdAt: opt(ctx, at, item.createdAt, isNum, 0, 'неверная дата создания')
      };
      if (withFertilizer) {
        rec.fertilizer = opt(ctx, at, item.fertilizer, function (v) { return isText(v, 60); }, '', 'неверное название удобрения');
      }
      return rec.date ? rec : null;
    });
  }

  function checkPlants(value, ctx) {
    return checkList(value, 'Растения', ctx, function (item, at) {
      if (!isText(item.name, 60) || !item.name.trim()) {
        ctx.errors.push(at + 'нет названия');
        return null;
      }
      return {
        id: item.id,
        name: item.name.trim(),
        notes: opt(ctx, at, item.notes, function (v) { return isText(v, 2000); }, '', 'неверные заметки'),
        image: checkPlantImage(item.image, at, ctx),
        createdAt: opt(ctx, at, item.createdAt, isNum, 0, 'неверная дата создания'),
        waterings: checkCare(item.waterings, at + 'поливы', ctx, false),
        feedings: checkCare(item.feedings, at + 'подкормки', ctx, true)
      };
    });
  }

  function checkProfile(value, ctx) {
    if (value === undefined || value === null) {
      return { name: '' };
    }
    if (!isObj(value)) {
      ctx.errors.push('Профиль: неверный формат');
      return { name: '' };
    }
    var name = opt(ctx, 'Профиль: ', value.name, function (v) { return isText(v, NAME_MAX); }, '', 'имя длиннее ' + NAME_MAX + ' символов или неверного типа');
    return { name: String(name).trim() };
  }

  var REGISTRY = [
    { key: KEY_HABITS, label: 'Привычки', check: checkHabits, empty: function () { return []; } },
    { key: KEY_PLANNER, label: 'Планер', check: checkPlanner, empty: function () { return []; } },
    { key: KEY_FINANCE, label: 'Финансы', check: checkFinance, empty: function () { return []; } },
    { key: KEY_PROFILE, label: 'Профиль', check: checkProfile, empty: function () { return { name: '' }; } },
    // Необязательный раздел: в копиях, сделанных до модуля «Растения», его нет
    { key: KEY_PLANTS, label: 'Растения', check: checkPlants, empty: function () { return []; }, optional: true }
  ];

  /* ---------- Чтение и запись хранилища ---------- */

  function readRaw(key) {
    try {
      return localStorage.getItem(key);
    } catch (e) {
      return null;
    }
  }

  function writeJson(key, value) {
    try {
      localStorage.setItem(key, JSON.stringify(value));
      return true;
    } catch (e) {
      return false;
    }
  }

  // Текущие данные приложения в «чистом» виде: { ключ: значение }
  function readCurrentData() {
    var data = {};
    REGISTRY.forEach(function (section) {
      var raw = readRaw(section.key);
      var value;
      if (raw === null) {
        value = section.empty();
      } else {
        try {
          value = JSON.parse(raw);
        } catch (e) {
          value = section.empty();
        }
      }
      data[section.key] = section.check(value, { errors: [] });
    });
    return data;
  }

  function summarize(data) {
    var habits = data[KEY_HABITS] || [];
    var marks = 0;
    habits.forEach(function (h) {
      marks += Object.keys(h.done).length;
    });
    return {
      habits: habits.length,
      marks: marks,
      tasks: (data[KEY_PLANNER] || []).length,
      ops: (data[KEY_FINANCE] || []).length,
      name: data[KEY_PROFILE] ? data[KEY_PROFILE].name : '',
      plants: (data[KEY_PLANTS] || []).length,
      waterings: (data[KEY_PLANTS] || []).reduce(function (sum, p) { return sum + p.waterings.length; }, 0),
      feedings: (data[KEY_PLANTS] || []).reduce(function (sum, p) { return sum + p.feedings.length; }, 0)
    };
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

  function countsText(s) {
    return s.habits + ' ' + plural(s.habits, 'привычка', 'привычки', 'привычек') +
      ' (отметок: ' + s.marks + '), ' +
      s.tasks + ' ' + plural(s.tasks, 'задача', 'задачи', 'задач') + ', ' +
      s.ops + ' ' + plural(s.ops, 'операция', 'операции', 'операций') +
      (s.plants > 0 ? ', ' + s.plants + ' ' + plural(s.plants, 'растение', 'растения', 'растений') : '');
  }

  function formatStamp(iso) {
    var d = new Date(iso);
    if (typeof iso !== 'string' || isNaN(d.getTime())) {
      return '';
    }
    return d.getDate() + ' ' + MONTHS_SHORT[d.getMonth()] + ' ' + d.getFullYear() + ', ' + pad(d.getHours()) + ':' + pad(d.getMinutes());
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

  /* ---------- Профиль ---------- */

  function loadName() {
    return readCurrentData()[KEY_PROFILE].name;
  }

  function renderProfile() {
    profileEl.textContent = '';
    profileEl.appendChild(el('p', 'card-title', 'Мой профиль'));

    var head = el('div', 'profile-head');
    var avatar = el('div', 'avatar');
    var texts = el('div', 'profile-texts');
    var nameEl = el('p', 'profile-name');
    texts.appendChild(nameEl);
    texts.appendChild(el('p', 'profile-sub', 'Хранится только на этом iPhone'));
    head.appendChild(avatar);
    head.appendChild(texts);
    profileEl.appendChild(head);

    function showName(name) {
      if (name) {
        nameEl.textContent = name;
        nameEl.classList.remove('is-empty');
        avatar.textContent = Array.from(name)[0].toUpperCase();
      } else {
        nameEl.textContent = 'Имя не указано';
        nameEl.classList.add('is-empty');
        avatar.innerHTML = ICON_PERSON;
      }
    }

    var form = el('form', 'set-form');
    form.noValidate = true;
    var label = el('label', 'field-label', 'Ваше имя');
    label.setAttribute('for', 'profile-name-input');
    var input = el('input', 'field');
    input.id = 'profile-name-input';
    input.type = 'text';
    input.maxLength = NAME_MAX;
    input.placeholder = 'Как к вам обращаться';
    input.autocomplete = 'off';
    input.setAttribute('autocapitalize', 'words');
    input.setAttribute('enterkeyhint', 'done');
    var status = el('p', 'set-status');
    status.setAttribute('role', 'status');
    var submit = el('button', 'btn btn-primary set-save', 'Сохранить имя');
    submit.type = 'submit';

    var current = loadName();
    input.value = current;
    showName(current);

    input.addEventListener('input', function () {
      status.textContent = '';
      status.className = 'set-status';
    });

    form.addEventListener('submit', function (event) {
      event.preventDefault();
      var value = input.value.replace(/\s+/g, ' ').trim();
      if (writeJson(KEY_PROFILE, { name: value })) {
        input.value = value;
        showName(value);
        status.textContent = value ? 'Имя сохранено' : 'Имя удалено';
        status.className = 'set-status is-ok';
      } else {
        status.textContent = 'Не удалось сохранить: браузер не разрешает хранить данные';
        status.className = 'set-status is-error';
      }
      input.blur();
    });

    form.appendChild(label);
    form.appendChild(input);
    form.appendChild(status);
    form.appendChild(submit);
    profileEl.appendChild(form);
  }

  /* ---------- Резервная копия: экспорт ---------- */

  var backupStatusEl = null;
  var backupCountsEl = null;

  function setBackupStatus(text, kind) {
    if (!backupStatusEl) {
      return;
    }
    backupStatusEl.textContent = text || '';
    backupStatusEl.className = 'set-status' + (kind ? ' is-' + kind : '');
  }

  function refreshCounts() {
    if (backupCountsEl) {
      backupCountsEl.textContent = 'Сейчас в приложении: ' + countsText(summarize(readCurrentData())) + '.';
    }
  }

  /* ---------- Контрольная сумма CRC-32 ----------
     Нужна, чтобы заметить случайное повреждение файла (обрезан, символ заменён). Это не защита
     от намеренной подмены. Считается по тексту JSON-разделов «sections» и «attachments»,
     один раз собранному заново после разбора, поэтому пробелы и переносы строк в файле не важны. */

  var crcTable = null;

  function utf8Bytes(text) {
    if (typeof TextEncoder === 'function') {
      return new TextEncoder().encode(text);
    }
    var raw = unescape(encodeURIComponent(text));
    var out = [];
    for (var i = 0; i < raw.length; i += 1) {
      out.push(raw.charCodeAt(i));
    }
    return out;
  }

  function crc32(text) {
    if (!crcTable) {
      crcTable = [];
      for (var n = 0; n < 256; n += 1) {
        var c = n;
        for (var k = 0; k < 8; k += 1) {
          c = (c & 1) ? (0xedb88320 ^ (c >>> 1)) : (c >>> 1);
        }
        crcTable[n] = c >>> 0;
      }
    }
    var bytes = utf8Bytes(text);
    var crc = 0xffffffff;
    for (var i = 0; i < bytes.length; i += 1) {
      crc = crcTable[(crc ^ bytes[i]) & 0xff] ^ (crc >>> 8);
    }
    return (crc ^ 0xffffffff) >>> 0;
  }

  function crcHex(value) {
    var hex = value.toString(16);
    while (hex.length < 8) {
      hex = '0' + hex;
    }
    return hex;
  }

  function integrityText(sections, attachments) {
    return JSON.stringify(JSON.parse(JSON.stringify({ sections: sections, attachments: attachments })));
  }

  function countOf(value) {
    return Array.isArray(value) ? value.length : 1;
  }

  function buildBackup() {
    var data = readCurrentData();
    var sections = {};
    REGISTRY.forEach(function (section) {
      sections[section.key] = { schema: SCHEMA_VERSION, count: countOf(data[section.key]), data: data[section.key] };
    });
    var attachments = [];
    return {
      app: APP_ID,
      formatVersion: FORMAT_VERSION,
      appVersion: APP_VERSION,
      exportedAt: new Date().toISOString(),
      sections: sections,
      attachments: attachments,
      integrity: { algorithm: 'crc32', value: crcHex(crc32(integrityText(sections, attachments))) }
    };
  }

  function downloadFile(json, name) {
    var blob = new Blob([json], { type: 'application/json' });
    var url = URL.createObjectURL(blob);
    var link = document.createElement('a');
    link.href = url;
    link.download = name;
    link.style.display = 'none';
    document.body.appendChild(link);
    link.click();
    document.body.removeChild(link);
    setTimeout(function () {
      URL.revokeObjectURL(url);
    }, 60000);
    setBackupStatus('Файл «' + name + '» подготовлен. Если он открылся в браузере, нажмите «Поделиться» и выберите «Сохранить в Файлы».', 'ok');
  }

  function exportBackup() {
    var backup;
    var json;
    var name = 'my-life-backup-' + dateKey(new Date()) + '.json';
    try {
      backup = buildBackup();
      json = JSON.stringify(backup, null, 2);
    } catch (e) {
      setBackupStatus('Не удалось подготовить файл.', 'error');
      return;
    }

    // Сначала пробуем системное меню «Поделиться» (на iPhone оттуда можно сохранить в «Файлы»).
    // Вызов должен идти сразу после нажатия кнопки, поэтому здесь нет ожидания.
    var file = null;
    try {
      file = new File([json], name, { type: 'application/json' });
    } catch (e) {
      file = null;
    }
    if (file && navigator.share && navigator.canShare) {
      var canShare = false;
      try {
        canShare = navigator.canShare({ files: [file] });
      } catch (e) {
        canShare = false;
      }
      if (canShare) {
        navigator.share({ files: [file] }).then(function () {
          setBackupStatus('Резервная копия готова.', 'ok');
        }, function (error) {
          if (error && error.name === 'AbortError') {
            setBackupStatus('Сохранение отменено.', '');
          } else {
            downloadFile(json, name);
          }
        });
        return;
      }
    }
    downloadFile(json, name);
  }

  /* ---------- Резервная копия: импорт ---------- */

  function sectionLabel(key) {
    for (var i = 0; i < REGISTRY.length; i += 1) {
      if (REGISTRY[i].key === key) {
        return REGISTRY[i].label;
      }
    }
    return short(key);
  }

  // Формат 2: проверяет вложения, контрольную сумму, схемы и количество записей.
  // Возвращает данные в виде { ключ: значение } или null (ошибки добавлены в result.errors).
  function readSectionsV2(json, result) {
    if (!isObj(json.sections)) {
      result.errors.push('В файле нет раздела с данными.');
      return null;
    }
    if (!Array.isArray(json.attachments)) {
      result.errors.push('В файле неверный список вложений.');
      return null;
    }
    if (json.attachments.length > 0) {
      result.errors.push('В файле есть вложения, которые эта версия приложения не поддерживает. Обновите приложение и повторите попытку.');
      return null;
    }
    var integrity = json.integrity;
    if (!isObj(integrity) || integrity.algorithm !== 'crc32' || typeof integrity.value !== 'string' || !/^[0-9a-f]{8}$/.test(integrity.value)) {
      result.errors.push('В файле нет корректной контрольной суммы.');
      return null;
    }
    if (crcHex(crc32(integrityText(json.sections, json.attachments))) !== integrity.value) {
      result.errors.push('Контрольная сумма не совпадает: файл повреждён или изменён.');
      return null;
    }
    var data = {};
    Object.keys(json.sections).forEach(function (key) {
      var entry = json.sections[key];
      var label = sectionLabel(key);
      if (!isObj(entry) || !Object.prototype.hasOwnProperty.call(entry, 'data')) {
        result.errors.push('Раздел «' + label + '»: неверный формат.');
        return;
      }
      if (entry.schema !== SCHEMA_VERSION) {
        result.errors.push('Раздел «' + label + '»: неподдерживаемая версия схемы. Возможно, файл создан более новой версией приложения.');
        return;
      }
      if (typeof entry.count !== 'number' || entry.count !== countOf(entry.data)) {
        result.errors.push('Раздел «' + label + '»: число записей в файле не совпадает с указанным (' + short(String(entry.count)) + ', найдено ' + countOf(entry.data) + ').');
        return;
      }
      data[key] = entry.data;
    });
    return result.errors.length > 0 ? null : data;
  }

  function parseBackup(text) {
    var result = { ok: false, errors: [], data: null, exportedAt: '', missing: [], format: 0, checked: false };

    if (text.charCodeAt(0) === 0xfeff) {
      text = text.slice(1);
    }
    var json;
    try {
      json = JSON.parse(text);
    } catch (e) {
      result.errors.push('Файл не является корректным JSON-файлом.');
      return result;
    }
    if (!isObj(json) || json.app !== APP_ID) {
      result.errors.push('Это не резервная копия приложения «' + APP_NAME + '».');
      return result;
    }
    if (json.formatVersion !== 1 && json.formatVersion !== FORMAT_VERSION) {
      if (isNum(json.formatVersion) && json.formatVersion > FORMAT_VERSION) {
        result.errors.push('Файл создан более новой версией приложения. Обновите приложение и повторите попытку.');
      } else {
        result.errors.push('Неподдерживаемая версия формата файла.');
      }
      return result;
    }
    var rawData;
    if (json.formatVersion === 1) {
      if (!isObj(json.data)) {
        result.errors.push('В файле нет раздела с данными.');
        return result;
      }
      rawData = json.data;
    } else {
      rawData = readSectionsV2(json, result);
      if (!rawData) {
        return result;
      }
      result.checked = true;
    }
    result.format = json.formatVersion;

    var ctx = { errors: [] };
    var clean = {};
    var known = {};
    REGISTRY.forEach(function (section) {
      known[section.key] = true;
      if (!Object.prototype.hasOwnProperty.call(rawData, section.key)) {
        if (section.optional) {
          result.missing.push(section.label);
          return;
        }
        ctx.errors.push('В файле нет раздела «' + section.label + '».');
        return;
      }
      clean[section.key] = section.check(rawData[section.key], ctx);
    });
    Object.keys(rawData).forEach(function (key) {
      if (!known[key]) {
        ctx.errors.push('Неизвестный раздел данных «' + short(key) + '». Возможно, файл создан более новой версией приложения.');
      }
    });

    if (ctx.errors.length > 0) {
      result.errors = ctx.errors;
      return result;
    }
    result.ok = true;
    result.data = clean;
    result.exportedAt = formatStamp(json.exportedAt);
    return result;
  }

  // Записывает все разделы или, если что-то пошло не так, возвращает всё как было
  function applyImport(clean) {
    var previous = {};
    try {
      REGISTRY.forEach(function (section) {
        previous[section.key] = localStorage.getItem(section.key);
      });
      REGISTRY.forEach(function (section) {
        // Раздел, которого нет в файле (старая копия), не трогаем: текущие данные остаются
        if (Object.prototype.hasOwnProperty.call(clean, section.key)) {
          localStorage.setItem(section.key, JSON.stringify(clean[section.key]));
        }
      });
      return true;
    } catch (e) {
      REGISTRY.forEach(function (section) {
        try {
          if (!Object.prototype.hasOwnProperty.call(previous, section.key)) {
            return;
          }
          if (previous[section.key] === null) {
            localStorage.removeItem(section.key);
          } else {
            localStorage.setItem(section.key, previous[section.key]);
          }
        } catch (e2) {
          /* ничего больше сделать нельзя */
        }
      });
      return false;
    }
  }

  function showImportError(errors) {
    panelEl.textContent = '';
    panelEl.appendChild(buildSheetHeader('Файл не подходит', 'Данные в приложении не изменены.'));

    var list = el('ul', 'err-list');
    errors.slice(0, 6).forEach(function (message) {
      list.appendChild(el('li', '', message));
    });
    if (errors.length > 6) {
      list.appendChild(el('li', '', 'и ещё ошибок: ' + (errors.length - 6)));
    }
    panelEl.appendChild(list);

    var actions = el('div', 'sheet-actions');
    actions.appendChild(makeButton('Закрыть', 'btn btn-secondary', closeSheet));
    panelEl.appendChild(actions);
    openSheet();
  }

  function cmpRow(label, now, incoming, isHead) {
    var row = el('div', 'cmp-row' + (isHead ? ' is-head' : ''));
    row.appendChild(el('span', 'cmp-label', label));
    row.appendChild(el('span', 'cmp-now', String(now)));
    row.appendChild(el('span', 'cmp-new', String(incoming)));
    return row;
  }

  function showImportConfirm(parsed) {
    var now = summarize(readCurrentData());
    var incoming = summarize(parsed.data);

    panelEl.textContent = '';
    panelEl.appendChild(buildSheetHeader('Заменить данные?', parsed.exportedAt ? 'Копия от ' + parsed.exportedAt : 'Файл проверен'));

    var table = el('div', 'cmp');
    table.appendChild(cmpRow('', 'Сейчас', 'В файле', true));
    table.appendChild(cmpRow('Привычки', now.habits, incoming.habits));
    table.appendChild(cmpRow('Отметки', now.marks, incoming.marks));
    table.appendChild(cmpRow('Задачи', now.tasks, incoming.tasks));
    table.appendChild(cmpRow('Операции', now.ops, incoming.ops));
    if (now.plants > 0 || incoming.plants > 0) {
      table.appendChild(cmpRow('Растения', now.plants, parsed.missing.length ? '—' : incoming.plants));
    }
    table.appendChild(cmpRow('Имя', now.name || '—', incoming.name || '—'));
    panelEl.appendChild(table);

    if (parsed.missing.length > 0) {
      panelEl.appendChild(el('p', 'sheet-sub', 'В файле нет раздела «Растения» (копия сделана в старой версии). Ваши текущие растения останутся без изменений.'));
    }

    panelEl.appendChild(el('p', 'warn-text',
      'Все текущие данные на этом iPhone будут заменены данными из файла. Отменить это нельзя. ' +
      'Если сомневаетесь, сначала сохраните копию текущих данных.'));

    var actions = el('div', 'sheet-actions');
    actions.appendChild(makeButton('Отмена', 'btn btn-secondary', closeSheet));
    actions.appendChild(makeButton('Заменить', 'btn btn-danger', function () {
      if (!applyImport(parsed.data)) {
        showImportError(['Не удалось записать данные: в памяти браузера не хватает места или запись запрещена. Ваши прежние данные восстановлены.']);
        return;
      }
      try {
        sessionStorage.setItem(FLASH_KEY, 'Данные импортированы: ' + countsText(incoming) + '.');
      } catch (e) {
        /* сообщение после перезагрузки не покажем, данные уже записаны */
      }
      // Перезагрузка страницы заново читает данные во всех модулях
      window.location.reload();
    }));
    panelEl.appendChild(actions);
    openSheet();
  }

  // Стабильная запись значения (ключи по алфавиту) для сравнения данных
  function stable(value) {
    if (Array.isArray(value)) {
      return '[' + value.map(stable).join(',') + ']';
    }
    if (isObj(value)) {
      return '{' + Object.keys(value).sort().map(function (k) {
        return JSON.stringify(k) + ':' + stable(value[k]);
      }).join(',') + '}';
    }
    return JSON.stringify(value);
  }

  // Только показывает результат проверки файла. Ничего не записывает.
  function showVerifyResult(parsed) {
    var current = readCurrentData();
    var now = summarize(current);
    var incoming = summarize(parsed.data);
    var same = true;
    Object.keys(parsed.data).forEach(function (key) {
      if (stable(parsed.data[key]) !== stable(current[key])) {
        same = false;
      }
    });

    panelEl.textContent = '';
    panelEl.appendChild(buildSheetHeader('Копия в порядке', parsed.exportedAt ? 'Копия от ' + parsed.exportedAt : 'Файл проверен'));

    var rows = el('div', 'info-rows');
    rows.appendChild(infoRow('Формат', 'версия ' + parsed.format));
    rows.appendChild(infoRow('Целостность', parsed.checked ? 'контрольная сумма совпала' : 'в старом формате суммы нет, проверена структура'));
    rows.appendChild(infoRow('С текущими данными', same ? 'совпадает' : 'отличается'));
    panelEl.appendChild(rows);

    var table = el('div', 'cmp');
    table.appendChild(cmpRow('', 'Сейчас', 'В файле', true));
    table.appendChild(cmpRow('Привычки', now.habits, incoming.habits));
    table.appendChild(cmpRow('Отметки', now.marks, incoming.marks));
    table.appendChild(cmpRow('Задачи', now.tasks, incoming.tasks));
    table.appendChild(cmpRow('Операции', now.ops, incoming.ops));
    table.appendChild(cmpRow('Растения', now.plants, parsed.missing.length ? '—' : incoming.plants));
    table.appendChild(cmpRow('Имя', now.name || '—', incoming.name || '—'));
    panelEl.appendChild(table);

    if (parsed.missing.length > 0) {
      panelEl.appendChild(el('p', 'sheet-sub', 'В файле нет раздела «Растения» (копия сделана в старой версии), он не сравнивался.'));
    }
    panelEl.appendChild(el('p', 'sheet-sub', 'Данные в приложении не изменены.'));

    var actions = el('div', 'sheet-actions');
    actions.appendChild(makeButton('Закрыть', 'btn btn-secondary', closeSheet));
    panelEl.appendChild(actions);
    openSheet();
  }

  var verifyOnly = false; // true, если файл выбран кнопкой «Проверить копию»

  function handleFile(file) {
    if (!file) {
      return;
    }
    if (file.size > MAX_FILE) {
      showImportError(['Файл слишком большой (больше 5 МБ). Это не похоже на резервную копию приложения.']);
      return;
    }
    var reader = new FileReader();
    reader.onerror = function () {
      showImportError(['Не удалось прочитать файл.']);
    };
    reader.onload = function () {
      var parsed = parseBackup(String(reader.result));
      if (parsed.ok && verifyOnly) {
        showVerifyResult(parsed);
      } else if (parsed.ok) {
        showImportConfirm(parsed);
      } else {
        showImportError(parsed.errors);
      }
    };
    reader.readAsText(file);
  }

  fileInput.addEventListener('change', function () {
    var file = fileInput.files && fileInput.files[0];
    fileInput.value = '';
    handleFile(file);
  });

  function renderBackup() {
    backupEl.textContent = '';
    backupEl.appendChild(el('p', 'card-title', 'Резервная копия'));
    backupEl.appendChild(el('p', 'card-text', 'Все привычки, отметки, задачи, операции и имя сохраняются в один файл. Его можно сохранить в «Файлы» и позже вернуть в приложение.'));
    backupCountsEl = el('p', 'set-counts');
    backupEl.appendChild(backupCountsEl);

    var actions = el('div', 'set-actions');
    actions.appendChild(makeButton('Экспортировать данные', 'btn btn-primary', exportBackup));
    actions.appendChild(makeButton('Импортировать из файла', 'btn btn-secondary', function () {
      verifyOnly = false;
      fileInput.click();
    }));
    actions.appendChild(makeButton('Проверить копию', 'btn btn-secondary', function () {
      verifyOnly = true;
      fileInput.click();
    }));
    backupEl.appendChild(actions);

    backupStatusEl = el('p', 'set-status');
    backupStatusEl.setAttribute('role', 'status');
    backupEl.appendChild(backupStatusEl);
    refreshCounts();
  }

  /* ---------- Информация ---------- */

  function infoRow(label, value) {
    var row = el('div', 'info-row');
    row.appendChild(el('span', '', label));
    row.appendChild(el('span', 'info-value', value));
    return row;
  }

  function renderAbout() {
    aboutEl.textContent = '';
    aboutEl.appendChild(el('p', 'card-title', 'О приложении'));
    var rows = el('div', 'info-rows');
    rows.appendChild(infoRow('Название', APP_NAME));
    rows.appendChild(infoRow('Версия', APP_VERSION));
    aboutEl.appendChild(rows);
    aboutEl.appendChild(el('p', 'card-text',
      'Все данные хранятся только на этом iPhone, в памяти браузера. Приложение ничего не отправляет в интернет и не требует регистрации. ' +
      'Данные пропадут, если очистить данные сайтов Safari или удалить иконку приложения с экрана «Домой», поэтому периодически делайте резервную копию.'));
  }

  /* ---------- Запуск ---------- */

  renderProfile();
  renderBackup();
  renderAbout();

  // Счётчики в блоке копии обновляем при открытии раздела
  var settingsTab = document.querySelector('.tab[data-tab="settings"]');
  if (settingsTab) {
    settingsTab.addEventListener('click', refreshCounts);
  }
  document.addEventListener('visibilitychange', function () {
    if (!document.hidden) {
      refreshCounts();
    }
  });

  // Сообщение об успешном импорте после перезагрузки страницы
  var flash = null;
  try {
    flash = sessionStorage.getItem(FLASH_KEY);
    if (flash !== null) {
      sessionStorage.removeItem(FLASH_KEY);
    }
  } catch (e) {
    flash = null;
  }
  if (flash) {
    if (settingsTab) {
      settingsTab.click();
    }
    setBackupStatus(flash, 'ok');
  }
})();
