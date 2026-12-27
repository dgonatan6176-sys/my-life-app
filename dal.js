/* MODO. Репозитории разделов и адаптер локального хранилища. */
(function (root) {
  'use strict';

  var VERSION = '2.6';

  var KEYS = {
    habits: 'mylife.habits.v1',
    planner: 'mylife.planner.v1',
    finance: 'mylife.finance.v1',
    plants: 'mylife.plants.v1',
    profile: 'mylife.profile.v1'
  };

  /* ---------- Общие помощники ---------- */

  function hasOwn(obj, key) {
    return Object.prototype.hasOwnProperty.call(obj, key);
  }

  function isObject(value) {
    return !!value && typeof value === 'object' && !Array.isArray(value);
  }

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
    var p = value.split('-');
    return dateKey(new Date(+p[0], +p[1] - 1, +p[2])) === value;
  }

  function text(value, max) {
    return typeof value === 'string' ? value.trim().slice(0, max) : '';
  }

  function uid() {
    return 'p' + Date.now().toString(36) + Math.random().toString(36).slice(2, 8);
  }

  // Строгое сравнение прочитанного значения с его нормализованным видом.
  // optional: поля, отсутствие которых допустимо (старый формат); trim: отличие только в пробелах по краям не считается потерей.
  function sameData(raw, norm, optional, trim) {
    if (raw === norm) {
      return true;
    }
    if (trim && typeof raw === 'string' && typeof norm === 'string' && raw.trim() === norm) {
      return true;
    }
    var key;
    if (Array.isArray(raw)) {
      if (!Array.isArray(norm) || raw.length !== norm.length) {
        return false;
      }
      for (var i = 0; i < raw.length; i++) {
        if (!sameData(raw[i], norm[i], optional, trim)) {
          return false;
        }
      }
      return true;
    }
    if (raw && norm && typeof raw === 'object' && typeof norm === 'object' && !Array.isArray(norm)) {
      for (key in raw) {
        if (hasOwn(raw, key) && (!hasOwn(norm, key) || !sameData(raw[key], norm[key], optional, trim))) {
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

  /* ---------- Описания разделов ---------- */

  var CATEGORIES = ['Работа', 'Дом', 'Растения', 'Принтер', 'Приложение', 'Прочее'];
  var MAX_KOP = 99999999999;
  var NAME_MAX = 60;
  var NOTES_MAX = 2000;
  var NOTE_MAX = 500;
  var FERT_MAX = 60;
  var PHOTO_MAX = 150000;
  var PHOTO_RE = /^data:image\/jpeg;base64,[A-Za-z0-9+\/=]+$/;
  var PROFILE_NAME_MAX = 40;

  function normHabit(item) {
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

  function normTask(item) {
    if (!(item && typeof item.id === 'string' && typeof item.title === 'string')) {
      return null;
    }
    return {
      id: item.id,
      title: item.title,
      notes: typeof item.notes === 'string' ? item.notes : '',
      category: CATEGORIES.indexOf(item.category) !== -1 ? item.category : 'Прочее',
      due: isValidKey(item.due) ? item.due : '',
      done: item.done === true,
      doneAt: typeof item.doneAt === 'number' ? item.doneAt : 0,
      createdAt: typeof item.createdAt === 'number' ? item.createdAt : 0
    };
  }

  function normOp(item) {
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
    return {
      id: item.id,
      type: item.type,
      amount: item.amount,
      category: typeof item.category === 'string' && item.category ? item.category : 'Прочее',
      date: isValidKey(item.date) ? item.date : dateKey(createdAt ? new Date(createdAt) : new Date()),
      notes: typeof item.notes === 'string' ? item.notes : '',
      createdAt: createdAt
    };
  }

  // Картинка по умолчанию берётся из библиотеки растений, если она уже загружена к моменту вызова
  function fallbackImage(name) {
    var art = root.ModoPlantArt;
    if (art && typeof art.match === 'function') {
      try {
        var ref = art.match(name);
        if (ref && typeof ref.id === 'string') {
          return { kind: 'lib', id: ref.id, auto: true };
        }
      } catch (e) {
        /* берём запасной вариант */
      }
    }
    return { kind: 'lib', id: 'g-leaf', auto: true };
  }

  function normImage(image, name) {
    if (image && image.kind === 'photo' && typeof image.data === 'string' && PHOTO_RE.test(image.data) && image.data.length <= PHOTO_MAX * 1.4) {
      return { kind: 'photo', data: image.data };
    }
    if (image && image.kind === 'lib' && typeof image.id === 'string' && /^[a-z0-9:_-]{1,40}$/.test(image.id)) {
      return { kind: 'lib', id: image.id, auto: image.auto === true };
    }
    return fallbackImage(name);
  }

  function normCare(list, withFert) {
    var out = [];
    if (!Array.isArray(list)) {
      return out;
    }
    list.forEach(function (item) {
      if (!item || typeof item !== 'object' || !isValidKey(item.date)) {
        return;
      }
      var rec = {
        id: typeof item.id === 'string' && item.id ? item.id : uid(),
        date: item.date,
        note: text(item.note, NOTE_MAX),
        createdAt: typeof item.createdAt === 'number' && isFinite(item.createdAt) ? item.createdAt : 0
      };
      if (withFert) {
        rec.fertilizer = text(item.fertilizer, FERT_MAX);
      }
      out.push(rec);
    });
    return out;
  }

  function normPlant(item) {
    var name = item && typeof item === 'object' ? text(item.name, NAME_MAX) : '';
    if (!name || typeof item.id !== 'string' || !item.id) {
      return null;
    }
    return {
      id: item.id,
      name: name,
      notes: text(item.notes, NOTES_MAX),
      image: normImage(item.image, name),
      createdAt: typeof item.createdAt === 'number' && isFinite(item.createdAt) ? item.createdAt : 0,
      waterings: normCare(item.waterings, false),
      feedings: normCare(item.feedings, true)
    };
  }

  function normProfile(value) {
    var name = typeof value.name === 'string' ? value.name.trim() : '';
    if (name.length > PROFILE_NAME_MAX) {
      name = '';
    }
    return { name: name };
  }

  // kind: 'list' (массив записей) или 'object' (один объект)
  var SECTIONS = [
    { name: 'habits', key: KEYS.habits, label: 'Привычки', kind: 'list', normalize: normHabit, optional: ['createdAt', 'done'], trim: false },
    { name: 'planner', key: KEYS.planner, label: 'Планер', kind: 'list', normalize: normTask,
      optional: ['notes', 'category', 'due', 'done', 'doneAt', 'createdAt'], trim: false },
    { name: 'finance', key: KEYS.finance, label: 'Финансы', kind: 'list', normalize: normOp, optional: ['category', 'date', 'notes', 'createdAt'], trim: false },
    { name: 'plants', key: KEYS.plants, label: 'Растения', kind: 'list', normalize: normPlant,
      optional: ['notes', 'image', 'createdAt', 'waterings', 'feedings', 'id', 'note', 'fertilizer', 'auto'], trim: true },
    { name: 'profile', key: KEYS.profile, label: 'Профиль', kind: 'object', normalize: normProfile, optional: ['name'], trim: true }
  ];

  function emptyOf(section) {
    return section.kind === 'list' ? [] : { name: '' };
  }

  // Разбор уже прочитанного значения: { problem, count, data }
  //   problem: '' (прочитано полностью), 'type' (неожиданный тип), 'records' (часть данных потеряна или изменена при нормализации)
  function interpretValue(section, value) {
    if (section.kind === 'object') {
      if (!isObject(value)) {
        return { problem: 'type', count: 0, data: emptyOf(section) };
      }
      var normObj = section.normalize(value);
      var same = sameData(value, normObj, section.optional, section.trim);
      return { problem: same ? '' : 'records', count: same ? 0 : 1, data: normObj };
    }
    if (!Array.isArray(value)) {
      return { problem: 'type', count: 0, data: [] };
    }
    var list = [];
    var bad = 0;
    var ids = new Set();
    value.forEach(function (item) {
      var norm = section.normalize(item);
      if (!norm) {
        bad += 1;
        return;
      }
      if (ids.has(norm.id) || !sameData(item, norm, section.optional, section.trim)) {
        bad += 1;
      }
      ids.add(norm.id);
      list.push(norm);
    });
    return { problem: bad > 0 ? 'records' : '', count: bad, data: list };
  }

  var STATUS = { '': 'ok', read: 'read-error', json: 'bad-json', type: 'bad-type', records: 'lossy' };

  // Разбор сырого чтения: raw = { ok, value, error }
  function interpretRaw(section, raw) {
    var result = { status: 'ok', problem: '', count: 0, data: emptyOf(section), raw: null, error: '' };
    if (!raw.ok) {
      result.problem = 'read';
      result.error = raw.error;
    } else if (raw.value === null || raw.value === '') {
      result.status = 'absent';
      result.raw = raw.value;
    } else {
      result.raw = raw.value;
      var value;
      var parsed = true;
      try {
        value = JSON.parse(raw.value);
      } catch (e) {
        parsed = false;
      }
      if (!parsed) {
        result.problem = 'json';
      } else {
        var r = interpretValue(section, value);
        result.problem = r.problem;
        result.count = r.count;
        result.data = r.data;
      }
    }
    if (result.status !== 'absent') {
      result.status = STATUS[result.problem];
    }
    if (section.kind === 'list') {
      result.items = result.data;
    } else {
      result.value = result.data;
    }
    return result;
  }

  /* ---------- Адаптер localStorage ---------- */

  function localStorageAdapter() {
    var prefix = root.ModoAccount ? 'test.modo.user.' + root.ModoAccount + '.' : '';
    return {
      name: 'localStorage',
      get: function (key) {
        return root.localStorage.getItem(prefix + key);
      },
      set: function (key, value) {
        root.localStorage.setItem(prefix + key, value);
      },
      remove: function (key) {
        root.localStorage.removeItem(prefix + key);
      },
      keys: function () {
        var out = [];
        var storage = root.localStorage;
        for (var i = 0; i < storage.length; i += 1) {
          var name = storage.key(i);
          if (typeof name === 'string') {
            if (name.startsWith(prefix)) out.push(name.slice(prefix.length));
          }
        }
        return out;
      }
    };
  }

  /* ---------- Хранилище данных ---------- */

  function attempt(fn) {
    return new Promise(function (resolve) {
      resolve(fn());
    });
  }

  function errorName(e) {
    return (e && e.name) || 'Error';
  }

  function classify(e) {
    if (e && e.modoVerify) {
      return 'verify';
    }
    if (e && (e.name === 'QuotaExceededError' || e.code === 22 || e.code === 1014 || e.name === 'NS_ERROR_DOM_QUOTA_REACHED')) {
      return 'quota';
    }
    return 'error';
  }

  function createStore(adapter) {
    var chain = Promise.resolve();
    var subscribers = new Set();
    function announce(section) {
      subscribers.forEach(function (listener) {
        try { listener(section.name); } catch (e) { console.error(e); }
      });
    }

    // Записи выполняются строго по очереди: две записи не перемешиваются
    function enqueue(task) {
      var run = chain.then(task);
      chain = run.then(function () {}, function () {});
      return run;
    }

    // Строгое чтение: { ok, value (строка или null), error }
    function getRaw(key) {
      return attempt(function () {
        return adapter.get(key);
      }).then(function (value) {
        return { ok: true, value: value === undefined ? null : value, error: '' };
      }, function (e) {
        return { ok: false, value: null, error: errorName(e) };
      });
    }

    function removeRaw(key) {
      return attempt(function () {
        return adapter.remove(key);
      }).then(function () {
        return true;
      }, function () {
        return false;
      });
    }

    function putRaw(key, value) {
      return attempt(function () {
        return adapter.set(key, value);
      });
    }

    // Возвращает прежнее значение ключа, если текущее отличается от него. Результат: true (возвращено и проверено),
    // false (вернуть не удалось или прежнее значение неизвестно), null (возвращать нечего)
    function rollback(key, prev) {
      return getRaw(key).then(function (now) {
        if (now.ok && prev.known && now.value === prev.value) {
          return null;
        }
        if (!prev.known) {
          return false;
        }
        var restore = prev.value === null ? removeRaw(key) : putRaw(key, prev.value).then(function () {
          return true;
        }, function () {
          return false;
        });
        return restore.then(function (done) {
          if (!done) {
            return false;
          }
          return getRaw(key).then(function (check) {
            return check.ok && check.value === prev.value;
          });
        });
      });
    }

    // Запись с подтверждением: запись, чтение обратно, сравнение; при отказе прежнее значение возвращается
    function writeVerified(key, value, baseline) {
      var prev = { known: false, value: null };
      return getRaw(key).then(function (before) {
        if (!before.ok) return { ok: false, reason: 'read', rolledBack: null };
        if (baseline && (!before.ok || !baseline.ok || before.value !== baseline.value)) {
          return { ok: false, reason: before.ok && baseline.ok ? 'conflict' : 'read', rolledBack: null };
        }
        if (before.ok) {
          prev = { known: true, value: before.value };
        }
        return putRaw(key, value).then(function () {
          return getRaw(key);
        }).then(function (back) {
          if (!back.ok || back.value !== value) {
            var err = new Error('verify');
            err.modoVerify = true;
            throw err;
          }
          return { ok: true, reason: '', rolledBack: null };
        }).catch(function (e) {
          var reason = classify(e);
          return rollback(key, prev).then(function (restored) {
            return { ok: false, reason: reason, rolledBack: restored };
          });
        });
      });
    }

    /* ----- Сырой канал: исходные строки без разбора и без защиты разделов ----- */
    var raw = {
      get: function (key) {
        return getRaw(String(key));
      },
      set: function (key, value) {
        if (typeof value !== 'string') {
          return Promise.resolve({ ok: false, reason: 'type', rolledBack: null });
        }
        return enqueue(function () {
          return writeVerified(String(key), value);
        });
      },
      remove: function (key) {
        return enqueue(function () {
          return removeRaw(String(key)).then(function (done) {
            return { ok: done, reason: done ? '' : 'error' };
          });
        });
      },
      keys: function () {
        return attempt(function () {
          return adapter.keys();
        }).then(function (list) {
          return { ok: true, keys: (list || []).slice(), error: '' };
        }, function (e) {
          return { ok: false, keys: null, error: errorName(e) };
        });
      }
    };

    /* ----- Репозитории ----- */
    var repos = {};

    function makeRepo(section) {
      var guard = { active: false, problem: '', count: 0, unlocked: false };
      var loaded = false;
      var baseline;

      function applyGuard(result) {
        if (guard.unlocked) {
          guard.active = false;
          return;
        }
        guard.active = result.problem !== '';
        guard.problem = result.problem;
        guard.count = result.count;
      }

      function guardCopy() {
        return { active: guard.active, problem: guard.problem, count: guard.count, unlocked: guard.unlocked };
      }

      function read() {
        return getRaw(section.key).then(function (r) {
          var result = interpretRaw(section, r);
          baseline = r;
          loaded = true;
          applyGuard(result);
          result.guard = guardCopy();
          return result;
        });
      }

      return {
        name: section.name,
        key: section.key,
        label: section.label,
        kind: section.kind,
        guard: guard,
        // Читает раздел и обновляет состояние защиты. Ничего не пишет.
        read: read,
        // Повторное чтение: защита снимается сама, если теперь всё прочитано полностью
        recheck: read,
        // Чтение только для показа: состояние защиты не меняет
        view: function () {
          return getRaw(section.key).then(function (r) {
            var result = interpretRaw(section, r);
            result.guard = guardCopy();
            return result;
          });
        },
        // Снятие защиты до перезагрузки страницы (подтверждения запрашивает вызывающий код)
        unlock: function () {
          guard.unlocked = true;
          guard.active = false;
          return guardCopy();
        },
        // Запись раздела целиком. Результат: { ok, reason, rolledBack }
        //   reason: 'guard' | 'not-read' | 'type' | 'serialize' | 'quota' | 'verify' | 'error'
        save: function (data) {
          var okType = section.kind === 'list' ? Array.isArray(data) : isObject(data);
          if (!okType) {
            return Promise.resolve({ ok: false, reason: 'type', rolledBack: null });
          }
          var serialized;
          try {
            serialized = JSON.stringify(data);
          } catch (e) {
            return Promise.resolve({ ok: false, reason: 'serialize', rolledBack: null });
          }
          if (typeof serialized !== 'string') {
            return Promise.resolve({ ok: false, reason: 'serialize', rolledBack: null });
          }
          if (interpretValue(section, JSON.parse(serialized)).problem) {
            return Promise.resolve({ ok: false, reason: 'invalid', rolledBack: null });
          }
          return enqueue(function () {
            if (guard.active) {
              return { ok: false, reason: 'guard', rolledBack: null };
            }
            if (!loaded) {
              return { ok: false, reason: 'not-read', rolledBack: null };
            }
            return writeVerified(section.key, serialized, baseline).then(function (result) {
              if (result.ok) {
                baseline = { ok: true, value: serialized };
                announce(section);
              }
              return result;
            });
          });
        },
        // Проверка данных без записи: { ok, problem, count }
        validate: function (data) {
          var r = interpretValue(section, data);
          return { ok: r.problem === '', problem: r.problem, count: r.count };
        },
        // Снимок состояния в памяти для отката и его восстановление
        snapshot: function (data) {
          return JSON.stringify(data);
        },
        restore: function (snap) {
          return JSON.parse(snap);
        }
      };
    }

    SECTIONS.forEach(function (section) {
      repos[section.name] = makeRepo(section);
    });

    return {
      version: VERSION,
      subscribe: function (listener) {
        subscribers.add(listener);
        return function () { subscribers.delete(listener); };
      },
      adapter: adapter.name || 'custom',
      keys: KEYS,
      raw: raw,
      sections: SECTIONS.map(function (s) {
        return { name: s.name, key: s.key, label: s.label, kind: s.kind };
      }),
      repo: function (name) {
        if (!hasOwn(repos, name)) {
          throw new Error('ModoData: неизвестный раздел «' + name + '»');
        }
        return repos[name];
      },
      view: function (name) {
        return this.repo(name).view();
      }
    };
  }

  var storage = localStorageAdapter();
  var store = createStore(storage);
  // Импорт и аварийные копии работают с исходными строками, без нормализации.
  store.backup = Object.freeze(storage);
  store.failureText = function (result) {
    if (result.reason === 'conflict') return 'Данные изменены в другом окне. Изменение не записано. Обновите страницу и повторите.';
    if (result.reason === 'invalid') return 'Не удалось проверить записи. Исходные данные не изменены.';
    if (result.reason === 'read' || result.reason === 'guard') return 'Раздел не удалось прочитать полностью. Сохранение заблокировано.';
    if (result.rolledBack === false) return 'Запись не подтверждена. Проверьте данные и резервную копию перед повтором.';
    return 'Не удалось сохранить. Проверьте свободное место и разрешение на запись.';
  };
  store.createStore = createStore;
  store.adapters = { localStorage: localStorageAdapter };
  root.ModoData = store;
})(window);
