(function () {
  'use strict';

  var APP_ID = 'my-life-app';
  var APP_NAME = 'MODO';
  var APP_VERSION = '1.3.0';
  var FORMAT_VERSION = 2; // формат, в котором приложение создаёт копию; читаются форматы 1 и 2
  var SCHEMA_VERSION = 1; // версия схемы записей каждого раздела

  var dal = window.ModoData;
  var storage = dal.backup;
  var profileRepo = dal.repo('profile');
  function validSection(section, value) {
    var entry = dal.sections.find(function (item) { return item.key === section.key; });
    return !!entry && dal.repo(entry.name).validate(value).ok;
  }

  var KEY_HABITS = dal.keys.habits;
  var KEY_PLANNER = dal.keys.planner;
  var KEY_FINANCE = dal.keys.finance;
  var KEY_PROFILE = dal.keys.profile;
  var KEY_PLANTS = dal.keys.plants;

  var NAME_MAX = 40;
  var MAX_FILE = 5 * 1024 * 1024; // больше, чем помещается в память браузера для данных сайта
  var MAX_ITEMS = 50000;
  var MAX_KOP = 99999999999;
  var FLASH_KEY = 'mylife.flash.' + (window.ModoAccount || ''); // только sessionStorage: короткое сообщение после импорта
  var KEY_IMPORT = 'mylife.import.v1'; // журнал: признак незавершённого импорта (не входит в копию)
  var KEY_META = 'mylife.meta.v1'; // даты последнего экспорта и проверки копии (не входит в копию)
  var EMERGENCY_APP = 'my-life-app-emergency'; // отдельный идентификатор: обычный импорт такой файл отвергает
  /* Состав аварийной копии определён явно: пять разделов данных (REGISTRY: привычки, задачи, финансы,
     профиль, растения вместе с фотографиями и историей, они лежат внутри своих ключей) плюс два служебных
     ключа, журнал импорта и даты копий. Прочие ключи, даже начинающиеся с «mylife.», в файл не попадают:
     в нём только их имена (otherKeys), без значений. */
  var REMIND_DAYS = 7; // через сколько дней без новой копии показывать напоминание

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
      return storage.get(key);
    } catch (e) {
      return null;
    }
  }

  // Отличает «ключа нет» (value === null) от «прочитать не удалось» (ok === false)
  function readRawStrict(key) {
    try {
      return { ok: true, value: storage.get(key), error: '' };
    } catch (e) {
      return { ok: false, value: null, error: (e && e.name) || 'Error' };
    }
  }

  function writeJson(key, value) {
    try {
      var json = JSON.stringify(value);
      storage.set(key, json);
      return storage.get(key) === json;
    } catch (e) {
      return false;
    }
  }

  /* ---------- Служебные ключи: сведения о копиях и журнал импорта ----------
     Ни один из них не входит в REGISTRY, поэтому в резервную копию они не попадают
     и при импорте не затрагиваются. */

  function validIso(v) {
    return typeof v === 'string' && !isNaN(Date.parse(v));
  }

  function readMeta() {
    var meta = { lastExportAt: '', lastVerifyAt: '' };
    var raw = readRaw(KEY_META);
    if (raw === null) {
      return meta;
    }
    try {
      var value = JSON.parse(raw);
      if (isObj(value)) {
        meta.lastExportAt = validIso(value.lastExportAt) ? value.lastExportAt : '';
        meta.lastVerifyAt = validIso(value.lastVerifyAt) ? value.lastVerifyAt : '';
      }
    } catch (e) {
      /* повреждённый служебный ключ считаем пустым */
    }
    return meta;
  }

  // Запоминает дату события. Это справочная информация: если записать не удалось, ничего страшного.
  function touchMeta(field) {
    var meta = readMeta();
    meta[field] = new Date().toISOString();
    writeJson(KEY_META, meta);
  }

  // Журнал есть - значит, прошлый импорт не дошёл до конца. Возвращает null или { startedAt }
  // null - журнала нет. { unreadable: true } - прочитать журнал не удалось: считаем, что он может быть
  // (безопасный режим), и ничего не пишем. Иначе { startedAt, keys }.
  function readJournal() {
    var state = readRawStrict(KEY_IMPORT);
    if (!state.ok) {
      return { unreadable: true, startedAt: '', keys: null };
    }
    var raw = state.value;
    if (raw === null) {
      return null;
    }
    var startedAt = '';
    var keys = null; // null - список не удалось прочитать: тогда нужны все разделы
    try {
      var value = JSON.parse(raw);
      if (isObj(value) && validIso(value.startedAt)) {
        startedAt = value.startedAt;
      }
      if (isObj(value) && Array.isArray(value.keys) && value.keys.length > 0 && value.keys.every(isKnownKey)) {
        keys = value.keys.slice();
      }
    } catch (e) {
      /* журнал есть, даты нет */
    }
    return { unreadable: false, startedAt: startedAt, keys: keys };
  }

  function isJournalUnreadable() {
    var state = readJournal();
    return !!(state && state.unreadable);
  }

  // Разделы, которые обязательно должны быть в файле для завершения восстановления (порядок как в REGISTRY)
  function requiredKeys(journal) {
    var out = [];
    REGISTRY.forEach(function (section) {
      if (!journal.keys || journal.keys.indexOf(section.key) !== -1) {
        out.push(section.key);
      }
    });
    return out;
  }

  function hasUserData(summary) {
    return summary.habits + summary.tasks + summary.ops + summary.plants > 0 || !!summary.name;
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

  /* ---------- Проверка исходных данных перед экспортом ----------
     Обычная копия строится из «очищенных» данных (readCurrentData): повреждённые записи, неизвестные поля и значения,
     которые не прошли проверку, в неё не попадают. Контрольная сумма считается уже по очищенному, поэтому полноту
     исходных данных она не доказывает. Поэтому перед экспортом сырое значение каждого раздела сравнивается с очищенным.
     Только читает хранилище и ничего не пишет. Результат по разделу:
       kind: 'ok' (данные целы) | 'empty' (пустой список) | 'absent' (ключа нет) - экспорт возможен;
             'unreadable' (ошибка чтения) | 'bad-json' | 'wrong-type' | 'altered' | 'unverifiable' - экспорт отказан.
     Нет значения у необязательного поля (старые записи) потерей не считается: модули подставляют то же запасное значение. */

  function hasOwn(object, key) {
    return Object.prototype.hasOwnProperty.call(object, key);
  }

  // found: { dropped, duplicates, unknown: {поле: true}, replaced: {поле: true} }
  function compareValue(raw, clean, name, found) {
    if (raw === undefined) {
      return; // значения нет: подставлено запасное, ничего не потеряно
    }
    if (Array.isArray(raw) && Array.isArray(clean)) {
      compareList(raw, clean, found);
    } else if (isObj(raw) && isObj(clean)) {
      compareObject(raw, clean, found);
    } else if (raw !== clean) {
      found.replaced[name] = true; // значение заменено или изменено при нормализации
    }
  }

  function compareObject(raw, clean, found) {
    Object.keys(raw).forEach(function (key) {
      if (raw[key] === undefined) {
        return;
      }
      if (!hasOwn(clean, key)) {
        found.unknown[key] = true; // поле, которого нет в очищенной записи, при экспорте исчезло бы
      } else {
        compareValue(raw[key], clean[key], key, found);
      }
    });
  }

  // Очистка сохраняет порядок и только удаляет записи, поэтому идём по двум спискам одновременно
  function compareList(raw, clean, found) {
    var seen = Object.create(null);
    var j = 0;
    raw.forEach(function (item) {
      var id = isObj(item) ? item.id : undefined;
      var hasId = typeof id === 'string' && id !== '';
      if (hasId && seen[id]) {
        found.duplicates += 1;
        return;
      }
      if (hasId) {
        seen[id] = true;
      }
      var kept = clean[j];
      if (hasId && isObj(kept) && kept.id === id) {
        compareObject(item, kept, found);
        j += 1;
      } else {
        found.dropped += 1;
      }
    });
    if (j !== clean.length) {
      found.dropped += 1; // очищенный список содержит то, чего нет в исходном: сравнение недостоверно
    }
  }

  function fieldList(map) {
    var names = Object.keys(map);
    return names.slice(0, 3).map(function (n) { return '«' + short(n) + '»'; }).join(', ') + (names.length > 3 ? ' и ещё ' + (names.length - 3) : '');
  }

  function inspectSection(section, snapshot) {
    var out = { key: section.key, label: section.label, kind: 'ok', reasons: [] };
    var state = readRawStrict(section.key);
    if (!state.ok) {
      out.kind = 'unreadable';
      out.reasons.push('не удалось прочитать данные из памяти браузера');
      return out;
    }
    if (state.value === null) {
      if (snapshot) snapshot[section.key] = section.empty();
      out.kind = 'absent';
      return out;
    }
    var parsed;
    try {
      parsed = JSON.parse(state.value);
    } catch (e) {
      out.kind = 'bad-json';
      out.reasons.push('данные повреждены и не читаются');
      return out;
    }
    var wantList = section.key !== KEY_PROFILE;
    if (wantList ? !Array.isArray(parsed) : !isObj(parsed)) {
      out.kind = 'wrong-type';
      out.reasons.push('неверный тип данных (ожидался ' + (wantList ? 'список' : 'набор полей') + ')');
      return out;
    }
    var found = { dropped: 0, duplicates: 0, unknown: {}, replaced: {} };
    try {
      var clean = section.check(parsed, { errors: [] });
      if (!validSection(section, clean)) throw new Error('Invalid section');
      if (wantList) {
        compareList(parsed, clean, found);
      } else {
        compareObject(parsed, clean, found);
      }
    } catch (e2) {
      out.kind = 'unverifiable';
      out.reasons.push('не удалось полностью проверить данные');
      return out;
    }
    if (found.dropped > 0) {
      out.reasons.push('записей, не прошедших проверку: ' + found.dropped);
    }
    if (found.duplicates > 0) {
      out.reasons.push('повторяющихся идентификаторов: ' + found.duplicates);
    }
    if (Object.keys(found.unknown).length > 0) {
      out.reasons.push('неизвестные поля: ' + fieldList(found.unknown));
    }
    if (Object.keys(found.replaced).length > 0) {
      out.reasons.push('значения изменились бы при проверке: ' + fieldList(found.replaced));
    }
    if (out.reasons.length > 0) {
      out.kind = 'altered';
    } else if (wantList && parsed.length === 0) {
      out.kind = 'empty';
    }
    if (snapshot && !isProblemKind(out.kind)) snapshot[section.key] = clean;
    return out;
  }

  function isProblemKind(kind) {
    return kind !== 'ok' && kind !== 'empty' && kind !== 'absent';
  }

  // Разделы, которые нельзя выгрузить без потери информации (пустой список - всё в порядке)
  function dataProblems(snapshot) {
    var problems = [];
    REGISTRY.forEach(function (section) {
      var result;
      try {
        result = inspectSection(section, snapshot);
      } catch (e) {
        result = { key: section.key, label: section.label, kind: 'unverifiable', reasons: ['не удалось полностью проверить данные'] };
      }
      if (isProblemKind(result.kind)) {
        problems.push(result);
      }
    });
    return problems;
  }

  function problemsSentence(problems) {
    var parts = problems.map(function (p) {
      return '«' + p.label + '» (' + p.reasons.join('; ') + ')';
    });
    return (problems.length === 1 ? 'В разделе ' : 'В разделах ') + parts.join(', ') +
      ' обнаружены данные, которые приложение не может полностью проверить.';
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

  async function renderProfile() {
    profileEl.textContent = '';
    profileEl.appendChild(el('p', 'card-title', 'Мой профиль'));

    var head = el('div', 'profile-head');
    var avatar = el('div', 'avatar');
    var texts = el('div', 'profile-texts');
    var nameEl = el('p', 'profile-name');
    texts.appendChild(nameEl);
    texts.appendChild(el('p', 'profile-sub', 'Имя и фото на этом устройстве'));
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

    var current = (await profileRepo.read()).value.name;
    input.value = current;
    var updateName=window.ModoPersonal?.profile(avatar,profileEl,current,showName)||showName;
    updateName(current);

    input.addEventListener('input', function () {
      status.textContent = '';
      status.className = 'set-status';
    });

    form.addEventListener('submit', async function (event) {
      event.preventDefault();
      var value = input.value.replace(/\s+/g, ' ').trim();
      var result = await profileRepo.save({ name: value });
      if (result.ok) {
        input.value = value;
        updateName(value);
        status.textContent = value ? 'Имя сохранено' : 'Имя удалено';
        status.className = 'set-status is-ok';
      } else {
        status.textContent = dal.failureText(result);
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
    renderBackupInfo();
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

  function integrityTextOf(value) {
    return JSON.stringify(JSON.parse(JSON.stringify(value)));
  }

  function integrityText(sections, attachments) {
    return integrityTextOf({ sections: sections, attachments: attachments });
  }

  function countOf(value) {
    return Array.isArray(value) ? value.length : 1;
  }

  function buildBackup(data) {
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

  function downloadFile(json, name, say, emergency) {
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
    if (emergency) {
      say('Файл «' + name + '» подготовлен. Если он открылся в браузере, нажмите «Поделиться» и выберите «Сохранить в Файлы». ' + EMERGENCY_NOTE, 'ok');
      return;
    }
    touchMeta('lastExportAt');
    renderBackupInfo();
    say('Файл «' + name + '» подготовлен. Если он открылся в браузере, нажмите «Поделиться» и выберите «Сохранить в Файлы».', 'ok');
  }

  /* ---------- Аварийная копия ----------
     Только читает localStorage: ничего не пишет, не нормализует, не трогает журнал, дату экспорта и блокировки.
     Обычный импорт такой файл отвергает (другой app), поэтому восстановить из него данные приложение не может. */

  var EMERGENCY_NOTE = 'Это не обычная резервная копия: в ней могут быть неполные или смешанные данные, приложение не восстанавливает из неё данные и не снимает предупреждение.';
  var lastEmergencyStamp = '';
  var emergencySeq = 0;

  /* Состав аварийной копии определён явно и целиком:
       1) ключи данных модулей: ровно те же, что и в обычной копии (список REGISTRY: привычки, задачи, финансы, имя, растения
          вместе с фотографиями, историей и заметками, которые хранятся внутри ключа растений);
       2) служебные ключи: журнал mylife.import.v1 (обязательно) и mylife.meta.v1 (даты копий, для справки).
     Прочие ключи «mylife.*» не копируются: в файл попадают только их имена (otherKeys), чтобы ничего не скрывать,
     но и чужие данные не выгружать. Новый модуль приложения попадает в аварийную копию тогда же, когда его ключ
     добавлен в REGISTRY (то есть в обычную резервную копию). */
  function emergencyKeys() {
    var keys = REGISTRY.map(function (section) {
      return section.key;
    });
    keys.push(KEY_IMPORT, KEY_META);
    return keys;
  }

  function emergencyEntry(key) {
    var state = readRawStrict(key);
    if (!state.ok) {
      return { state: 'unreadable', raw: null, json: null, valid: null, count: null, error: state.error };
    }
    if (state.value === null) {
      return { state: 'absent', raw: null, json: null, valid: null, count: null, error: '' };
    }
    var entry = { state: 'present', raw: state.value, json: false, valid: null, count: null, error: '' };
    var parsed;
    try {
      parsed = JSON.parse(state.value);
      entry.json = true;
    } catch (e) {
      return entry;
    }
    entry.count = Array.isArray(parsed) ? parsed.length : null;
    for (var i = 0; i < REGISTRY.length; i += 1) {
      if (REGISTRY[i].key === key) {
        try {
          var ctx = { errors: [] };
          REGISTRY[i].check(parsed, ctx);
          entry.valid = ctx.errors.length === 0;
        } catch (e2) {
          entry.valid = false;
        }
      }
    }
    return entry;
  }

  // Имена прочих ключей «mylife.*» (без значений); null - перечислить ключи не удалось
  function otherAppKeys(known) {
    try {
      var names = [];
      var keys = storage.keys();
      for (var i = 0; i < keys.length; i += 1) {
        var name = keys[i];
        if (typeof name === 'string' && name.indexOf('mylife.') === 0 && known.indexOf(name) === -1) {
          names.push(name);
        }
      }
      return names.sort();
    } catch (e) {
      return null;
    }
  }

  function emergencyBody(journal, entries, otherKeys) {
    return { journal: journal, entries: entries, otherKeys: otherKeys };
  }

  function buildEmergency() {
    var keys = emergencyKeys();
    var entries = {};
    keys.forEach(function (key) {
      entries[key] = emergencyEntry(key);
    });
    var journal = readJournal();
    var summary = journal ? { state: journal.unreadable ? 'unreadable' : 'present', startedAt: journal.startedAt, keys: journal.keys } : { state: 'absent', startedAt: '', keys: null };
    var body = emergencyBody(summary, entries, otherAppKeys(keys));
    return {
      app: EMERGENCY_APP,
      kind: 'emergency',
      emergencyVersion: 1,
      // Без журнала копия создаётся из-за данных, которые не удалось проверить: прежняя формулировка про импорт была бы неверной
      status: summary.state === 'unreadable' ? 'journal-unreadable' : (summary.state === 'present' ? 'incomplete-import-possible' : 'data-problems'),
      warning: summary.state === 'absent' ?
        'Аварийная копия: часть данных повреждена или не прошла проверку, поэтому обычная копия не создавалась. Это не резервная копия приложения MODO, обычный импорт её не принимает.' :
        'Аварийная копия: данные могут быть неполными или смешанными из-за прерванного импорта. Это не резервная копия приложения MODO, обычный импорт её не принимает.',
      appVersion: APP_VERSION,
      createdAt: new Date().toISOString(),
      journal: body.journal,
      entries: body.entries,
      otherKeys: body.otherKeys,
      integrity: { algorithm: 'crc32', value: crcHex(crc32(integrityTextOf(body))) }
    };
  }

  function emergencyName() {
    var now = new Date();
    var stamp = dateKey(now) + '-' + pad(now.getHours()) + pad(now.getMinutes()) + pad(now.getSeconds()) + '-' + String(now.getMilliseconds() + 1000).slice(1);
    if (stamp === lastEmergencyStamp) {
      emergencySeq += 1;
    } else {
      lastEmergencyStamp = stamp;
      emergencySeq = 1;
    }
    return 'my-life-EMERGENCY-' + stamp + (emergencySeq > 1 ? '-' + emergencySeq : '') + '.json';
  }

  function exportEmergency() {
    var say = setBackupStatus;
    // Доступна при журнале прерванного импорта (в том числе нечитаемом) или при данных, которые не удаётся проверить
    if (!readJournal() && dataProblems().length === 0) {
      say('Аварийная копия доступна только при незавершённом импорте или при данных, которые не удаётся полностью проверить.', 'error');
      return;
    }
    var json;
    var name = emergencyName();
    try {
      json = JSON.stringify(buildEmergency(), null, 2);
    } catch (e) {
      say('Не удалось подготовить аварийную копию. Данные не изменены.', 'error');
      return;
    }
    // Как и в обычном экспорте: «Поделиться» вызывается сразу после нажатия, без ожидания
    var file = null;
    try {
      file = new File([json], name, { type: 'application/json' });
    } catch (e2) {
      file = null;
    }
    if (file && navigator.share && navigator.canShare) {
      var canShare = false;
      try {
        canShare = navigator.canShare({ files: [file] });
      } catch (e3) {
        canShare = false;
      }
      if (canShare) {
        navigator.share({ files: [file] }).then(function () {
          say('Аварийная копия сохранена. ' + EMERGENCY_NOTE, 'ok');
        }, function (error) {
          if (error && error.name === 'AbortError') {
            say('Сохранение отменено.', '');
          } else {
            downloadFile(json, name, say, true);
          }
        });
        return;
      }
    }
    downloadFile(json, name, say, true);
  }

  // onStatus - необязательная функция: получает те же сообщения (для окна импорта)
  function exportBackup(onStatus) {
    var backup;
    var json;
    var say = function (text, kind) {
      setBackupStatus(text, kind);
      if (typeof onStatus === 'function') {
        onStatus(text, kind);
      }
    };
    // Пока есть журнал прерванного импорта, текущие данные могут быть неполными: копию не создаём
    var pending = readJournal();
    if (pending) {
      say(pending.unreadable ?
        'Сохранение копии отключено: не удаётся прочитать журнал прерванного импорта, поэтому нельзя быть уверенным, что данные целы. Можно сохранить аварийную копию.' :
        'Сохранение копии отключено: прошлое восстановление не завершено, текущие данные могут быть неполными. Сначала завершите восстановление из файла.', 'error');
      return;
    }
    // Если какой-то раздел нельзя выгрузить без потери информации, обычную копию не создаём:
    // файл не формируется, дата экспорта не пишется, данные не меняются
    var snapshot = {};
    var problems = dataProblems(snapshot);
    if (problems.length > 0) {
      say('Резервная копия не создана. ' + problemsSentence(problems) + ' Исходные данные не изменены. Можно сохранить аварийную копию.', 'error');
      renderBackupInfo();
      return;
    }
    var name = 'my-life-backup-' + dateKey(new Date()) + '.json';
    try {
      backup = buildBackup(snapshot);
      json = JSON.stringify(backup);
      if (new Blob([json]).size > MAX_FILE) {
        say('Копия превышает 5 МБ. Восстановить такой файл нельзя. Данные не изменены.', 'error');
        return;
      }
    } catch (e) {
      say('Не удалось подготовить файл.', 'error');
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
          touchMeta('lastExportAt');
          renderBackupInfo();
          say('Резервная копия готова.', 'ok');
        }, function (error) {
          if (error && error.name === 'AbortError') {
            say('Сохранение отменено.', '');
          } else {
            downloadFile(json, name, say);
          }
        });
        return;
      }
    }
    downloadFile(json, name, say);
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

  function isKnownKey(key) {
    for (var i = 0; i < REGISTRY.length; i += 1) {
      if (REGISTRY[i].key === key) {
        return true;
      }
    }
    return false;
  }

  // Число записей в разделе, которого мы не понимаем: берём заявленное или считаем сами (null - неизвестно)
  function entryCount(entry) {
    if (isNum(entry.count) && entry.count >= 0 && Math.floor(entry.count) === entry.count) {
      return entry.count;
    }
    return Object.prototype.hasOwnProperty.call(entry, 'data') ? countOf(entry.data) : null;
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
      if (!isObj(entry)) {
        result.errors.push('Раздел «' + label + '»: неверный формат.');
        return;
      }
      // Раздел, которого это приложение не знает, или известный раздел более новой схемы:
      // не читаем и не восстанавливаем, но показываем пользователю
      if (!isKnownKey(key)) {
        result.skipped.push({ key: key, label: short(key), count: entryCount(entry), kind: 'unknown' });
        return;
      }
      if (isNum(entry.schema) && entry.schema > SCHEMA_VERSION) {
        result.skipped.push({ key: key, label: label, count: entryCount(entry), kind: 'schema' });
        return;
      }
      if (!Object.prototype.hasOwnProperty.call(entry, 'data')) {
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
    var result = { ok: false, errors: [], data: null, exportedAt: '', missing: [], skipped: [], format: 0, checked: false, emergency: false, emergencyDoc: null };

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
    if (isObj(json) && json.app === EMERGENCY_APP) {
      // Аварийный файл никогда не превращается в данные для записи: ok остаётся false
      result.emergency = true;
      result.emergencyDoc = json;
      result.errors.push('Это аварийная копия. Приложение не восстанавливает данные из таких файлов: в них могут быть неполные или смешанные данные. ' +
        'Для восстановления нужна обычная резервная копия.');
      return result;
    }
    if (!isObj(json) || json.app !== APP_ID) {
      result.errors.push('Это не резервная копия приложения «' + APP_NAME + '».');
      return result;
    }
    if (json.formatVersion !== 1 && json.formatVersion !== FORMAT_VERSION) {
      if (isNum(json.formatVersion) && json.formatVersion > FORMAT_VERSION) {
        result.errors.push('Файл создан более новой версией приложения (формат ' + json.formatVersion + '; это приложение читает форматы 1 и ' + FORMAT_VERSION + '). ' +
          'Он не будет открыт целиком, чтобы не потерять данные. Обновите приложение и повторите попытку.');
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
      rawData = {};
      Object.keys(json.data).forEach(function (key) {
        if (isKnownKey(key)) {
          rawData[key] = json.data[key];
        } else {
          result.skipped.push({ key: key, label: short(key), count: countOf(json.data[key]), kind: 'unknown' });
        }
      });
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
    var skippedKey = {};
    result.skipped.forEach(function (item) {
      skippedKey[item.key] = true;
    });
    REGISTRY.forEach(function (section) {
      known[section.key] = true;
      if (skippedKey[section.key]) {
        return; // раздел более новой схемы: не читаем, текущие данные остаются
      }
      if (!Object.prototype.hasOwnProperty.call(rawData, section.key)) {
        if (section.optional) {
          result.missing.push(section.label);
          return;
        }
        ctx.errors.push('В файле нет раздела «' + section.label + '».');
        return;
      }
      clean[section.key] = section.check(rawData[section.key], ctx);
      if (!ctx.errors.length && !validSection(section, clean[section.key])) {
        ctx.errors.push('Раздел «' + section.label + '» не прошёл проверку.');
      }
    });
    Object.keys(rawData).forEach(function (key) {
      if (!known[key]) {
        ctx.errors.push('Неизвестный раздел данных «' + short(key) + '». Возможно, файл создан более новой версией приложения.');
      }
    });

    if (ctx.errors.length === 0 && Object.keys(clean).length === 0) {
      ctx.errors.push('В файле нет ни одного раздела, который это приложение может восстановить.');
    }
    if (ctx.errors.length > 0) {
      result.errors = ctx.errors;
      return result;
    }
    result.ok = true;
    result.data = clean;
    result.exportedAt = formatStamp(json.exportedAt);
    return result;
  }

  /* Записывает разделы из файла. Результат (строка):
       'ok'          - записано, журнал снят;
       'not-started' - журнал записать не удалось, данные не тронуты;
       'rolled-back' - при записи была пойманная ошибка, прежние значения возвращены и проверены, журнал снят;
       'failed'      - ошибка, и вернуть прежние значения полностью не удалось: журнал остаётся;
       'blocked'     - уже есть журнал прерванного импорта: ничего не записано, журнал не тронут.
     Если приложение будет закрыто системой посреди записи, откат выполнить некому: об этом
     сообщит оставшийся журнал при следующем запуске (он только обнаруживает прерывание). */
  function applyImport(clean) {
    // Нельзя начинать новый импорт поверх незавершённого: журнал не перезаписываем,
    // а смешанные данные не считаем исходным состоянием для отката
    if (readJournal()) {
      return 'blocked';
    }
    var previous = {};
    var keys = [];
    try {
      REGISTRY.forEach(function (section) {
        previous[section.key] = storage.get(section.key);
        if (Object.prototype.hasOwnProperty.call(clean, section.key)) {
          keys.push(section.key);
        }
      });
    } catch (e) {
      return 'not-started';
    }

    // Признак незавершённого импорта пишем непосредственно перед первой записью данных
    if (!writeJson(KEY_IMPORT, { startedAt: new Date().toISOString(), keys: keys })) {
      return 'not-started';
    }

    var written = {};
    var expected = {};
    try {
      REGISTRY.forEach(function (section) {
        // Раздел, которого нет в файле (старая копия или пропущенный), не трогаем: текущие данные остаются
        if (Object.prototype.hasOwnProperty.call(clean, section.key)) {
          expected[section.key] = JSON.stringify(clean[section.key]);
          written[section.key] = true;
          storage.set(section.key, expected[section.key]);
        }
      });
      keys.forEach(function (key) {
        if (storage.get(key) !== expected[key]) throw new Error('Import verification failed');
      });
    } catch (e) {
      // Автоматический откат пойманной ошибки: возвращаем прежние значения тех разделов, которые уже
      // записаны, затем проверяем, что ВСЕ разделы равны прежним
      var restored = true;
      REGISTRY.forEach(function (section) {
        try {
          if (written[section.key] && storage.get(section.key) !== previous[section.key]) {
            if (previous[section.key] === null) {
              storage.remove(section.key);
            } else {
              storage.set(section.key, previous[section.key]);
            }
          }
          if (storage.get(section.key) !== previous[section.key]) {
            restored = false;
          }
        } catch (e2) {
          restored = false;
        }
      });
      if (!restored) {
        return 'failed';
      }
      try {
        storage.remove(KEY_IMPORT);
      } catch (e3) {
        /* журнал останется: при следующем запуске приложение предложит проверить данные */
      }
      return 'rolled-back';
    }

    // Подтверждаем завершение только после снятия журнала.
    try {
      storage.remove(KEY_IMPORT);
      if (storage.get(KEY_IMPORT) !== null) return "pending";
    } catch (e4) {
      return "pending";
    }
    return 'ok';
  }

  /* Завершение прерванного импорта. Журнал не перезаписывается и снимается только после того, как
     все обязательные разделы записаны и прочитаны обратно. Запись из одного и того же файла можно
     повторять сколько угодно раз, поэтому откат не нужен (достоверного прежнего состояния нет).
       'ok'            - записано, проверено, журнал снят;
       'incomplete'    - в файле нет обязательного раздела: ничего не записано;
       'failed'        - запись или проверка не удалась: журнал остаётся;
       'journal-stuck' - данные записаны и проверены, но журнал снять не удалось;
       'no-journal'    - журнала уже нет;
       'journal-unreadable' - журнал прочитать не удалось: ничего не записано. */
  function applyRecovery(clean, required) {
    var before = readRawStrict(KEY_IMPORT);
    if (!before.ok) {
      return 'journal-unreadable'; // состояние журнала неизвестно: ничего не пишем
    }
    if (before.value === null) {
      return 'no-journal';
    }
    for (var i = 0; i < required.length; i += 1) {
      if (!Object.prototype.hasOwnProperty.call(clean, required[i])) {
        return 'incomplete';
      }
    }
    var expected = {};
    try {
      required.forEach(function (key) {
        expected[key] = JSON.stringify(clean[key]);
        storage.set(key, expected[key]);
      });
      required.forEach(function (key) {
        if (storage.get(key) !== expected[key]) {
          throw new Error('verify');
        }
      });
    } catch (e) {
      return 'failed';
    }
    try {
      storage.remove(KEY_IMPORT);
    } catch (e2) {
      return 'journal-stuck';
    }
    var after = readRawStrict(KEY_IMPORT);
    return after.ok && after.value === null ? 'ok' : 'journal-stuck';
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

  function skippedLine(item) {
    var count = item.count === null ? 'число записей неизвестно' : item.count + ' ' + plural(item.count, 'запись', 'записи', 'записей');
    return '«' + item.label + '»: ' + count + (item.kind === 'schema' ? ', схема новее известной' : ', раздел неизвестен');
  }

  function appendSkippedList(parent, parsed) {
    var list = el('ul', 'err-list');
    parsed.skipped.slice(0, 6).forEach(function (item) {
      list.appendChild(el('li', '', skippedLine(item)));
    });
    if (parsed.skipped.length > 6) {
      list.appendChild(el('li', '', 'и ещё разделов: ' + (parsed.skipped.length - 6)));
    }
    parent.appendChild(list);
  }

  // Файл поддерживаемого формата, но с данными, которых это приложение не понимает.
  // Действие по умолчанию - отмена; дальше можно идти только явным нажатием.
  function showSkippedWarning(parsed, recover) {
    panelEl.textContent = '';
    panelEl.appendChild(buildSheetHeader('В файле есть незнакомые данные', 'Файл целый, но создан другой версией приложения.'));
    appendSkippedList(panelEl, parsed);
    panelEl.appendChild(el('p', 'warn-text',
      'Эти данные не будут восстановлены и нигде не сохранятся. Если продолжить, будут восстановлены только известные разделы, ' +
      'а текущие данные в пропущенных разделах останутся как есть. Лучше отменить и обновить приложение.'));
    var actions = el('div', 'sheet-actions');
    actions.appendChild(makeButton('Отмена', 'btn btn-primary', closeSheet));
    actions.appendChild(makeButton('Восстановить только известное', 'btn btn-secondary', function () {
      if (recover) {
        showRecoveryConfirm(parsed, recover, true);
      } else {
        showImportConfirm(parsed, true);
      }
    }));
    panelEl.appendChild(actions);
    openSheet();
  }

  function showImportConfirm(parsed, skippedAccepted) {
    if (parsed.skipped.length > 0 && !skippedAccepted) {
      showSkippedWarning(parsed);
      return;
    }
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

    if (parsed.skipped.length > 0) {
      panelEl.appendChild(el('p', 'sheet-sub', 'Не будут восстановлены разделов: ' + parsed.skipped.length + ' (незнакомые данные). Текущие данные в них не меняются.'));
    }

    panelEl.appendChild(el('p', 'warn-text',
      'Все текущие данные на этом iPhone будут заменены данными из файла. Отменить это нельзя. ' +
      'Если сомневаетесь, сначала сохраните копию текущих данных.'));

    if (hasUserData(now) && !readJournal()) {
      var saveStatus = el('p', 'set-status');
      saveStatus.setAttribute('role', 'status');
      var saveActions = el('div', 'sheet-actions');
      saveActions.appendChild(makeButton('Сначала сохранить копию текущих данных', 'btn btn-secondary', function () {
        exportBackup(function (text, kind) {
          saveStatus.textContent = text;
          saveStatus.className = 'set-status' + (kind ? ' is-' + kind : '');
        });
      }));
      panelEl.appendChild(saveActions);
      panelEl.appendChild(saveStatus);
    }

    var actions = el('div', 'sheet-actions');
    actions.appendChild(makeButton('Отмена', 'btn btn-secondary', closeSheet));
    actions.appendChild(makeButton('Заменить', 'btn btn-danger', function () {
      var outcome = applyImport(parsed.data);
      if (outcome !== 'ok') {
        showImportError([
          outcome === 'blocked' ? (isJournalUnreadable() ?
            'Импорт не начат: не удаётся прочитать журнал прерванного импорта (безопасный режим). Данные и журнал не изменены. Перезапустите приложение.' :
            'Импорт не начат: найдено незавершённое восстановление. Данные и журнал не изменены. Сначала завершите восстановление из файла в «Настройках».') :
          outcome === 'pending' ? 'Данные записаны, но завершение импорта не подтверждено. Перезапустите приложение и проверьте журнал восстановления.' :
          outcome === 'not-started' ? 'Импорт не начат: не удалось сделать служебную запись (возможно, не хватает места). Ваши данные не изменены.' :
          outcome === 'rolled-back' ? 'Не удалось записать данные: в памяти браузера не хватает места или запись запрещена. Прежние данные восстановлены.' :
          'Не удалось записать данные и не удалось полностью вернуть прежние. Часть данных может быть новой, а часть прежней. Журнал сохранён: завершите восстановление из файла в «Настройках».'
        ]);
        renderBackupInfo();
        return;
      }
      try {
        sessionStorage.setItem(FLASH_KEY, 'Данные импортированы: ' + countsText(incoming) + '.' +
          (parsed.skipped.length > 0 ? ' Пропущено незнакомых разделов: ' + parsed.skipped.length + '.' : ''));
      } catch (e) {
        /* сообщение после перезагрузки не покажем, данные уже записаны */
      }
      // Перезагрузка страницы заново читает данные во всех модулях
      window.location.reload();
    }));
    panelEl.appendChild(actions);
    openSheet();
  }

  function sectionList(keys) {
    return keys.map(function (key) {
      return '«' + sectionLabel(key) + '»';
    }).join(', ');
  }

  // Новый импорт при незавершённом: ничего не записываем
  function showImportBlocked() {
    panelEl.textContent = '';
    var pending = readJournal();
    var unreadable = !!(pending && pending.unreadable);
    panelEl.appendChild(buildSheetHeader('Импорт сейчас недоступен', unreadable ? 'Не удаётся проверить журнал импорта.' : 'Прошлое восстановление не завершено.'));
    panelEl.appendChild(el('p', 'warn-text', unreadable ?
      'Приложение не может прочитать журнал прерванного импорта и поэтому не знает, закончилось ли прошлое восстановление. ' +
      'Пока это не выяснено, импорт отключён. Данные в приложении не изменены. Перезапустите приложение.' :
      'Новый импорт поверх незавершённого мог бы окончательно перемешать данные, поэтому он отключён. ' +
      'Данные в приложении не изменены. Сначала завершите восстановление: выберите файл полной копии, из которой шёл прерванный импорт.'));
    var actions = el('div', 'sheet-actions');
    actions.appendChild(makeButton('Закрыть', 'btn btn-secondary', closeSheet));
    if (!unreadable) {
      actions.appendChild(makeButton('Завершить восстановление из файла', 'btn btn-primary', function () {
        closeSheet();
        fileMode = 'recover';
        fileInput.click();
      }));
    }
    panelEl.appendChild(actions);
    openSheet();
  }

  function showRecoveryRejected(problems) {
    panelEl.textContent = '';
    panelEl.appendChild(buildSheetHeader('Файл не подходит для восстановления', 'Данные не изменены, предупреждение сохранено.'));
    var list = el('ul', 'err-list');
    problems.forEach(function (message) {
      list.appendChild(el('li', '', message));
    });
    panelEl.appendChild(list);
    panelEl.appendChild(el('p', 'sheet-sub', 'Выберите полную копию, из которой шёл прерванный импорт.'));
    var actions = el('div', 'sheet-actions');
    actions.appendChild(makeButton('Закрыть', 'btn btn-secondary', closeSheet));
    panelEl.appendChild(actions);
    openSheet();
  }

  function showRecoveryConfirm(parsed, required, skippedAccepted) {
    if (parsed.skipped.length > 0 && !skippedAccepted) {
      showSkippedWarning(parsed, required);
      return;
    }
    panelEl.textContent = '';
    panelEl.appendChild(buildSheetHeader('Завершить восстановление?', parsed.exportedAt ? 'Копия от ' + parsed.exportedAt : 'Файл проверен'));
    panelEl.appendChild(el('p', 'sheet-sub', 'Из файла будут записаны разделы, которые затрагивал прерванный импорт: ' + sectionList(required) + '.'));
    if (parsed.skipped.length > 0) {
      panelEl.appendChild(el('p', 'sheet-sub', 'Не будут восстановлены разделов: ' + parsed.skipped.length + ' (незнакомые данные).'));
    }
    panelEl.appendChild(el('p', 'warn-text',
      'Данные в этих разделах будут заменены данными из файла. Предупреждение исчезнет само только после того, как запись будет проверена. ' +
      'Если запись прервётся, предупреждение останется, и восстановление можно будет повторить.'));
    var actions = el('div', 'sheet-actions');
    actions.appendChild(makeButton('Отмена', 'btn btn-secondary', closeSheet));
    actions.appendChild(makeButton('Записать и завершить', 'btn btn-danger', function () {
      var outcome = applyRecovery(parsed.data, required);
      if (outcome !== 'ok') {
        renderBackupInfo();
        showImportError([
          outcome === 'incomplete' ? 'В файле нет всех нужных разделов. Данные не изменены, предупреждение сохранено.' :
          outcome === 'no-journal' ? 'Незавершённого восстановления уже нет. Данные не изменены.' :
          outcome === 'journal-unreadable' ? 'Не удаётся прочитать журнал прерванного импорта, поэтому восстановление не выполнено. Данные не изменены.' :
          outcome === 'journal-stuck' ? 'Данные записаны и проверены, но снять предупреждение не удалось. Повторите восстановление из того же файла.' :
          'Не удалось записать или проверить данные (возможно, не хватает места). Часть данных может быть из файла, часть прежней. Предупреждение сохранено: повторите восстановление из того же файла.'
        ]);
        return;
      }
      try {
        sessionStorage.setItem(FLASH_KEY, 'Восстановление после прерванного импорта завершено: ' + sectionList(required) + '.');
      } catch (e) {
        /* сообщение после перезагрузки не покажем, данные уже записаны */
      }
      window.location.reload();
    }));
    panelEl.appendChild(actions);
    openSheet();
  }

  // Проверяет, что файл содержит ВСЕ разделы, которые затрагивал прерванный импорт
  function startRecovery(parsed) {
    var journal = readJournal();
    if (!journal) {
      showImportError(['Незавершённого восстановления нет. Для обычного импорта нажмите «Импортировать из файла».']);
      return;
    }
    if (journal.unreadable) {
      showImportError(['Не удаётся прочитать журнал прерванного импорта, поэтому восстановление сейчас невозможно. Данные не изменены. Перезапустите приложение.']);
      return;
    }
    var required = requiredKeys(journal);
    var problems = [];
    required.forEach(function (key) {
      var newer = parsed.skipped.some(function (item) {
        return item.key === key;
      });
      if (newer) {
        problems.push('Раздел «' + sectionLabel(key) + '» в файле создан более новой схемой, эту версию приложения он не восстановит.');
      } else if (!Object.prototype.hasOwnProperty.call(parsed.data, key)) {
        problems.push('В файле нет раздела «' + sectionLabel(key) + '», а прерванный импорт его затрагивал.');
      }
    });
    if (problems.length > 0) {
      showRecoveryRejected(problems);
      return;
    }
    showRecoveryConfirm(parsed, required, false);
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
    var partial = parsed.skipped.length > 0;
    panelEl.appendChild(buildSheetHeader(partial ? 'Копия прочитана частично' : 'Копия в порядке', parsed.exportedAt ? 'Копия от ' + parsed.exportedAt : 'Файл проверен'));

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
    if (partial) {
      panelEl.appendChild(el('p', 'sheet-sub', 'В файле есть данные, которых это приложение не понимает (они не будут восстановлены):'));
      appendSkippedList(panelEl, parsed);
    } else {
      touchMeta('lastVerifyAt'); // дата последней успешной проверки полной копии
      renderBackupInfo();
    }
    panelEl.appendChild(el('p', 'sheet-sub', 'Данные в приложении не изменены.'));

    var actions = el('div', 'sheet-actions');
    actions.appendChild(makeButton('Закрыть', 'btn btn-secondary', closeSheet));
    panelEl.appendChild(actions);
    openSheet();
  }

  // Проверка аварийного файла: только показывает сведения. Содержимое никуда не передаётся и не записывается.
  function showEmergencyInfo(doc) {
    var problems = [];
    var entries = isObj(doc.entries) ? doc.entries : null;
    if (doc.kind !== 'emergency' || doc.emergencyVersion !== 1 || !entries || !isObj(doc.journal) || !(doc.otherKeys === null || Array.isArray(doc.otherKeys))) {
      problems.push('Неверная структура аварийной копии.');
    } else if (!isObj(doc.integrity) || doc.integrity.algorithm !== 'crc32' || typeof doc.integrity.value !== 'string') {
      problems.push('В аварийной копии нет контрольной суммы.');
    } else if (crcHex(crc32(integrityTextOf(emergencyBody(doc.journal, doc.entries, doc.otherKeys)))) !== doc.integrity.value) {
      problems.push('Контрольная сумма не совпадает: файл повреждён или изменён.');
    }
    if (problems.length > 0) {
      showImportError(problems);
      return;
    }
    panelEl.textContent = '';
    panelEl.appendChild(buildSheetHeader('Аварийная копия', typeof doc.createdAt === 'string' && formatStamp(doc.createdAt) ? 'Создана ' + formatStamp(doc.createdAt) : 'Файл проверен'));
    var rows = el('div', 'info-rows');
    rows.appendChild(infoRow('Целостность', 'контрольная сумма совпала'));
    rows.appendChild(infoRow('Журнал импорта', doc.journal.state === 'present' ? 'был' : doc.journal.state === 'unreadable' ? 'не удалось прочитать' : 'не было'));
    Object.keys(entries).forEach(function (key) {
      var entry = isObj(entries[key]) ? entries[key] : {};
      var text = entry.state === 'absent' ? 'нет' : entry.state === 'unreadable' ? 'не прочитан' : entry.json === false ? 'не JSON' :
        (entry.valid === false ? 'есть, не проходит проверку' : 'есть') + (isNum(entry.count) ? ', записей: ' + entry.count : '');
      rows.appendChild(infoRow(isKnownKey(key) ? sectionLabel(key) : short(key), text));
    });
    panelEl.appendChild(rows);
    panelEl.appendChild(el('p', 'warn-text', EMERGENCY_NOTE));
    panelEl.appendChild(el('p', 'sheet-sub', 'Данные в приложении не изменены.'));
    var actions = el('div', 'sheet-actions');
    actions.appendChild(makeButton('Закрыть', 'btn btn-secondary', closeSheet));
    panelEl.appendChild(actions);
    openSheet();
  }

  var fileMode = 'import'; // что делать с выбранным файлом: 'import', 'verify' (только проверить) или 'recover' (завершить прерванный импорт)

  function handleFile(file) {
    if (!file) {
      return;
    }
    if (fileMode === 'import' && readJournal()) {
      showImportBlocked();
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
      if (parsed.emergency && fileMode === 'verify') {
        showEmergencyInfo(parsed.emergencyDoc);
      } else if (parsed.ok && fileMode === 'verify') {
        showVerifyResult(parsed);
      } else if (parsed.ok && fileMode === 'recover') {
        startRecovery(parsed);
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
    journalEl = el('div', 'set-journal');
    backupEl.appendChild(journalEl);
    backupEl.appendChild(el('p', 'card-text', 'В файл входят локальные привычки, отметки, локальные задачи, локальные операции, локальные растения с фото и имя. Облачные растения, задачи, привычки и операции в копию не входят. Импорт их не меняет.'));
    backupCountsEl = el('p', 'set-counts');
    backupEl.appendChild(backupCountsEl);
    backupMetaEl = el('div', 'set-meta');
    backupEl.appendChild(backupMetaEl);

    var actions = el('div', 'set-actions');
    actions.appendChild(makeButton('Экспортировать данные', 'btn btn-primary', function () {
      exportBackup();
    }));
    actions.appendChild(makeButton('Импортировать из файла', 'btn btn-secondary', function () {
      fileMode = 'import';
      if (readJournal()) {
        showImportBlocked();
        return;
      }
      fileInput.click();
    }));
    actions.appendChild(makeButton('Проверить копию', 'btn btn-secondary', function () {
      fileMode = 'verify';
      fileInput.click();
    }));
    var backupTools = el('details', 'quiet-fold');
    backupTools.appendChild(el('summary', '', 'Экспорт, импорт и проверка'));
    backupTools.appendChild(actions);
    backupEl.appendChild(backupTools);

    backupStatusEl = el('p', 'set-status');
    backupStatusEl.setAttribute('role', 'status');
    backupEl.appendChild(backupStatusEl);
    renderBackupInfo();
    refreshCounts();
  }

  var journalEl = null;
  var backupMetaEl = null;

  // Предупреждение о прерванном импорте, даты последней копии и проверки, напоминание
  function renderBackupInfo() {
    if (!journalEl || !backupMetaEl) {
      return;
    }
    journalEl.textContent = '';
    var journal = readJournal();
    if (journal && journal.unreadable) {
      journalEl.appendChild(el('p', 'warn-text',
        'Не удаётся прочитать журнал прерванного импорта (ошибка чтения хранилища). Приложение не может проверить, завершилось ли прошлое восстановление, ' +
        'поэтому включён безопасный режим: обычный импорт и сохранение копии отключены, журнал не изменяется, восстановление не выполняется. ' +
        'Данные не менялись. Перезапустите приложение; если ошибка повторится, сохраните аварийную копию.'));
      var uActions = el('div', 'set-actions');
      uActions.appendChild(makeButton('Сохранить аварийную копию', 'btn btn-secondary', exportEmergency));
      journalEl.appendChild(uActions);
    } else if (journal) {
      var need = requiredKeys(journal);
      journalEl.appendChild(el('p', 'warn-text',
        'Прошлое восстановление из файла' + (journal.startedAt ? ' (' + formatStamp(journal.startedAt) + ')' : '') + ' не было завершено. ' +
        'Часть данных могла остаться прежней, а часть стать новой' + (journal.keys ? ' (затронуты разделы: ' + sectionList(need) + ')' : '') + '. ' +
        'Журнал только сообщает о прерывании и ничего не восстанавливает сам. ' +
        'Пока восстановление не завершено, обычный импорт и сохранение копии отключены: текущие данные могут быть неполными. ' +
        'Выберите файл полной копии, из которой шёл импорт.'));
      var jActions = el('div', 'set-actions');
      jActions.appendChild(makeButton('Завершить восстановление из файла', 'btn btn-primary', function () {
        fileMode = 'recover';
        fileInput.click();
      }));
      jActions.appendChild(makeButton('Сохранить аварийную копию', 'btn btn-secondary', exportEmergency));
      journalEl.appendChild(jActions);
      journalEl.appendChild(el('p', 'card-text', 'Если файла копии нет, можно сохранить аварийную копию. ' + EMERGENCY_NOTE));
    } else {
      // Журнала нет, но часть данных нельзя выгрузить без потери информации: обычная копия отключена, аварийная доступна
      var problems = dataProblems();
      if (problems.length > 0) {
        journalEl.appendChild(el('p', 'warn-text',
          'Обнаружены данные, которые приложение не может полностью проверить. Пока это так, обычная резервная копия не создаётся: ' +
          'иначе получился бы неполный файл, выглядящий исправным. Исходные данные не изменены.'));
        problems.forEach(function (p) {
          journalEl.appendChild(el('p', 'card-text', p.label + ': ' + p.reasons.join('; ') + '.'));
        });
        var pActions = el('div', 'set-actions');
        pActions.appendChild(makeButton('Сохранить аварийную копию', 'btn btn-secondary', exportEmergency));
        journalEl.appendChild(pActions);
        journalEl.appendChild(el('p', 'card-text', 'Аварийная копия сохраняет данные как есть, без исправлений. ' + EMERGENCY_NOTE));
      }
    }

    backupMetaEl.textContent = '';
    var meta = readMeta();
    var rows = el('div', 'info-rows');
    rows.appendChild(infoRow('Последний экспорт', meta.lastExportAt ? formatStamp(meta.lastExportAt) : 'ещё не создавался'));
    rows.appendChild(infoRow('Проверка копии', meta.lastVerifyAt ? formatStamp(meta.lastVerifyAt) : 'ещё не выполнялась'));
    backupMetaEl.appendChild(rows);
    if (hasUserData(summarize(readCurrentData()))) {
      var age = meta.lastExportAt ? (Date.now() - Date.parse(meta.lastExportAt)) / 86400000 : Infinity;
      if (age >= REMIND_DAYS) {
        backupMetaEl.appendChild(el('p', 'card-text',
          meta.lastExportAt ? 'Копия не создавалась больше ' + REMIND_DAYS + ' дней. Рекомендуем сохранить свежую.' : 'Рекомендуем сохранить первую копию: так данные не пропадут вместе с памятью Safari.'));
      }
    }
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
      'Облачные записи синхронизируются после входа. Изменения без сети ждут отправки на этом устройстве. Имя, фото профиля и оформление хранятся локально. Ручная копия не включает фото профиля и настройки оформления.'));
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
