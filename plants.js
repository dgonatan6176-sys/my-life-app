(async function () {
  'use strict';

  var cloud = window.ModoGarden;
  var repo = cloud || window.ModoData.repo('plants');
  var guard = repo.guard;
  var lastError = '';
  var NAME_MAX = 60;
  var NOTES_MAX = 2000;
  var NOTE_MAX = 500;
  var FERT_MAX = 60;
  var PHOTO_SIDE = 288;
  var PHOTO_MAX = 150000;
  var PHOTO_RE = /^data:image\/jpeg;base64,[A-Za-z0-9+\/=]+$/;
  var HISTORY_LIMIT = 10;

  var MONTHS = ['Январь', 'Февраль', 'Март', 'Апрель', 'Май', 'Июнь', 'Июль', 'Август', 'Сентябрь', 'Октябрь', 'Ноябрь', 'Декабрь'];
  var MONTHS_GEN = ['января', 'февраля', 'марта', 'апреля', 'мая', 'июня', 'июля', 'августа', 'сентября', 'октября', 'ноября', 'декабря'];
  var MONTHS_SHORT = ['янв', 'фев', 'мар', 'апр', 'мая', 'июн', 'июл', 'авг', 'сен', 'окт', 'ноя', 'дек'];
  var WEEKDAYS = ['Пн', 'Вт', 'Ср', 'Чт', 'Пт', 'Сб', 'Вс'];

  var ICON_CLOSE = '<svg viewBox="0 0 24 24" aria-hidden="true"><path d="M6.5 6.5l11 11M17.5 6.5l-11 11"/></svg>';
  var ICON_PREV = '<svg viewBox="0 0 24 24" aria-hidden="true"><path d="M14.5 6l-6 6 6 6"/></svg>';
  var ICON_NEXT = '<svg viewBox="0 0 24 24" aria-hidden="true"><path d="M9.5 6l6 6-6 6"/></svg>';

  var listEl = document.getElementById('plants-list');
  var addBtn = document.getElementById('plant-add');
  var sheetEl = document.getElementById('sheet');
  var panelEl = document.getElementById('sheet-panel');
  var Art = window.ModoPlantArt;

  if (!listEl || !addBtn || !sheetEl || !panelEl || !Art) {
    return;
  }

  /* ---------- Мелкие помощники ---------- */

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

  function pad(n) {
    return n < 10 ? '0' + n : '' + n;
  }

  function dateKey(date) {
    return date.getFullYear() + '-' + pad(date.getMonth() + 1) + '-' + pad(date.getDate());
  }

  function todayKey() {
    return dateKey(new Date());
  }

  function isValidKey(value) {
    if (typeof value !== 'string' || !/^\d{4}-\d{2}-\d{2}$/.test(value)) {
      return false;
    }
    var p = value.split('-');
    return dateKey(new Date(+p[0], +p[1] - 1, +p[2])) === value;
  }

  function parts(key) {
    var p = key.split('-');
    return { y: +p[0], m: +p[1] - 1, d: +p[2] };
  }

  function shortDate(key) {
    var p = parts(key);
    return p.d + ' ' + MONTHS_SHORT[p.m] + (p.y !== new Date().getFullYear() ? ' ' + p.y : '');
  }

  function longDate(key) {
    var p = parts(key);
    return p.d + ' ' + MONTHS_GEN[p.m] + ' ' + p.y;
  }

  function uid() {
    return 'p' + Date.now().toString(36) + Math.random().toString(36).slice(2, 8);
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

  /* ---------- Хранение ---------- */

  function text(value, max) {
    return typeof value === 'string' ? value.trim().slice(0, max) : '';
  }

  var saving=false, refreshTicket=0;
  async function persist(plant,remove) {
    if(cloud){
      if(saving)return false;
      saving=true;
      refreshTicket++;
      panelEl.inert=true;
      try{
        plants=(await cloud.save(plant,remove)).items;
        return true;
      }catch(e){
        lastError=e.message==='stale'?'Карточка изменилась. Закройте её и откройте снова.':'Не удалось сохранить на устройстве.';
        return false;
      }finally{saving=false;panelEl.inert=false;}
    }
    var result = await repo.save(plants);
    
    if (!result.ok) lastError = window.ModoData.failureText(result);
    return result.ok;
  }

  var plants = (await repo.read()).items;
  if(cloud){
    const previous=await window.ModoData.view('plants');
    if(previous.items?.length){
      const link=el('a','card-text','На устройстве · '+previous.items.length+' · Открыть для копирования');
      link.href='?plants=local';
      link.style.cssText='display:block;color:inherit;padding:12px 0;overflow-wrap:anywhere';
      listEl.before(link);
    }
  }

  function getPlant(id) {
    for (var i = 0; i < plants.length; i++) {
      if (plants[i].id === id) {
        return plants[i];
      }
    }
    return null;
  }

  function clone(value) {
    return JSON.parse(JSON.stringify(value));
  }

  var STORAGE_ERROR = 'Не удалось сохранить: в памяти браузера не хватает места. Уберите часть своих фото и повторите.';

  var GUARD_SAVE_ERROR = 'Изменение не сохранено: данные этого раздела прочитаны не полностью, поэтому запись временно запрещена, чтобы их не потерять. Сохранённые данные не изменены.';

  function failText() {
    return guard.active ? GUARD_SAVE_ERROR : (lastError || STORAGE_ERROR);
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

    closeSheet();
    render();
  }

  function openUnlockConfirm() {
    panelEl.textContent = '';
    panelEl.appendChild(buildHeader('Подтвердите снятие защиты'));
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
    panelEl.appendChild(buildHeader('Снять защиту?'));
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
    plants = (await repo.read()).items;
    render();
  }

  function buildGuardNote() {
    var note = el('div', 'glass-card plants-card');
    note.setAttribute('data-guard', 'on');
    var title = el('p', 'plants-text');
    title.appendChild(el('strong', '', 'Данные прочитаны не полностью'));
    note.appendChild(title);
    note.appendChild(el('p', 'plants-text', problemText() + ' Чтобы не потерять их, изменения в этом разделе пока не сохраняются. Данные в памяти браузера не изменены.'));
    var actions = el('div', 'sheet-actions');
    if (guard.problem === 'read') {
      actions.appendChild(makeButton('Прочитать снова', 'btn btn-secondary', recheck));
    }
    actions.appendChild(makeButton('Снять защиту…', 'btn btn-secondary', openUnlock));
    note.appendChild(actions);
    return note;
  }

  /* ---------- Полив и подкормка: вычисления ---------- */

  function hasOn(list, key) {
    for (var i = 0; i < list.length; i++) {
      if (list[i].date === key) {
        return true;
      }
    }
    return false;
  }

  function lastDate(list) {
    var best = '';
    list.forEach(function (rec) {
      if (rec.date > best) {
        best = rec.date;
      }
    });
    return best;
  }

  function wateredOn(plant, key) {
    return hasOn(plant.waterings, key);
  }

  function statusText(plant, today) {
    if (wateredOn(plant, today)) {
      return 'Полита сегодня';
    }
    var last = lastDate(plant.waterings);
    return last ? 'Последний полив: ' + shortDate(last) : 'Поливов пока нет';
  }

  function sortedDesc(list) {
    return list.slice().sort(function (a, b) {
      if (a.date !== b.date) {
        return a.date < b.date ? 1 : -1;
      }
      return b.createdAt - a.createdAt;
    });
  }

  /* ---------- Картинки ---------- */

  function renderImage(container, plant) {
    container.textContent = '';
    if (plant.image && plant.image.kind === 'photo') {
      var img = el('img', 'plant-photo');
      img.alt = '';
      img.decoding = 'async';
      img.src = plant.image.data;
      container.appendChild(img);
    } else {
      container.innerHTML = Art.svg(plant.image, plant.name);
    }
  }

  // Уменьшает фото до квадрата PHOTO_SIDE × PHOTO_SIDE (JPEG), всё остаётся на устройстве
  function processPhoto(file, done) {
    if (!file || (file.type && file.type.indexOf('image/') !== 0)) {
      done(new Error('type'));
      return;
    }
    var url = URL.createObjectURL(file);
    var img = new Image();
    img.onload = function () {
      try {
        var w = img.naturalWidth;
        var h = img.naturalHeight;
        var side = Math.min(w, h);
        if (!side) {
          throw new Error('size');
        }
        var canvas = document.createElement('canvas');
        canvas.width = PHOTO_SIDE;
        canvas.height = PHOTO_SIDE;
        var ctx = canvas.getContext('2d');
        ctx.fillStyle = '#ffffff';
        ctx.fillRect(0, 0, PHOTO_SIDE, PHOTO_SIDE);
        ctx.drawImage(img, (w - side) / 2, (h - side) / 2, side, side, 0, 0, PHOTO_SIDE, PHOTO_SIDE);
        var q = 0.72;
        var data = canvas.toDataURL('image/jpeg', q);
        while (data.length > PHOTO_MAX && q > 0.3) {
          q -= 0.1;
          data = canvas.toDataURL('image/jpeg', q);
        }
        if (!PHOTO_RE.test(data) || data.length > PHOTO_MAX) {
          throw new Error('big');
        }
        URL.revokeObjectURL(url);
        done(null, data);
      } catch (e) {
        URL.revokeObjectURL(url);
        done(e);
      }
    };
    img.onerror = function () {
      URL.revokeObjectURL(url);
      done(new Error('decode'));
    };
    img.src = url;
  }

  /* ---------- Уведомление ---------- */

  var toastEl = null;
  var toastTimer = null;

  function toast(message) {
    if (!toastEl) {
      toastEl = el('div', 'toast');
      toastEl.setAttribute('role', 'status');
      toastEl.setAttribute('aria-live', 'polite');
      toastEl.hidden = true;
      document.body.appendChild(toastEl);
    }
    clearTimeout(toastTimer);
    toastEl.textContent = message;
    toastEl.hidden = false;
    requestAnimationFrame(function () {
      toastEl.classList.add('is-on');
    });
    toastTimer = setTimeout(function () {
      toastEl.classList.remove('is-on');
      setTimeout(function () {
        toastEl.hidden = true;
      }, 250);
    }, 2400);
  }

  /* ---------- Окно (общее для всех модулей) ---------- */

  function openSheet() {
    sheetEl.hidden = false;
  }

  function closeSheet() {
    if(saving)return;
    sheetEl.hidden = true;
    panelEl.textContent = '';
    if(cloud)refreshFromStorage();
  }

  function buildHeader(title, subtitle) {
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

  /* ---------- Календарь ухода ---------- */

  // opts: plant, show: ['water'] | ['feed'] | ['water','feed'], selectable, state: { selected }, onChange
  function buildCalendar(opts) {
    var now = new Date();
    var today = dateKey(now);
    var start = opts.state && opts.state.selected ? parts(opts.state.selected) : { y: now.getFullYear(), m: now.getMonth() };
    var view = { y: start.y, m: start.m };
    var wrap = el('div', 'cal pc-cal');

    function draw() {
      wrap.textContent = '';
      var water = {};
      var feed = {};
      opts.plant.waterings.forEach(function (rec) {
        water[rec.date] = true;
      });
      opts.plant.feedings.forEach(function (rec) {
        feed[rec.date] = true;
      });

      var nav = el('div', 'pc-nav');
      var prev = el('button', 'icon-btn pc-nav-btn');
      prev.type = 'button';
      prev.innerHTML = ICON_PREV;
      prev.setAttribute('aria-label', 'Предыдущий месяц');
      prev.addEventListener('click', function () {
        view.m -= 1;
        if (view.m < 0) {
          view.m = 11;
          view.y -= 1;
        }
        draw();
      });
      var isCurrent = view.y === now.getFullYear() && view.m === now.getMonth();
      var next = el('button', 'icon-btn pc-nav-btn');
      next.type = 'button';
      next.innerHTML = ICON_NEXT;
      next.setAttribute('aria-label', 'Следующий месяц');
      next.disabled = isCurrent;
      next.addEventListener('click', function () {
        view.m += 1;
        if (view.m > 11) {
          view.m = 0;
          view.y += 1;
        }
        draw();
      });
      nav.appendChild(prev);
      nav.appendChild(el('p', 'cal-title pc-title', MONTHS[view.m] + ' ' + view.y));
      nav.appendChild(next);
      wrap.appendChild(nav);

      var grid = el('div', 'cal-grid');
      WEEKDAYS.forEach(function (name) {
        grid.appendChild(el('span', 'cal-wd', name));
      });
      var offset = (new Date(view.y, view.m, 1).getDay() + 6) % 7;
      for (var i = 0; i < offset; i++) {
        grid.appendChild(el('span', 'cal-day is-empty'));
      }
      var days = new Date(view.y, view.m + 1, 0).getDate();
      var selected = opts.state ? opts.state.selected : '';
      for (var d = 1; d <= days; d++) {
        var key = view.y + '-' + pad(view.m + 1) + '-' + pad(d);
        var hasW = opts.show.indexOf('water') !== -1 && water[key];
        var hasF = opts.show.indexOf('feed') !== -1 && feed[key];
        var cls = 'cal-day pc-day';
        if (hasW) {
          cls += ' has-water';
        }
        if (hasF) {
          cls += ' has-feed';
        }
        if (key === today) {
          cls += ' is-today';
        }
        var future = key > today;
        if (future) {
          cls += ' is-future';
        }
        var label = d + ' ' + MONTHS_GEN[view.m] + (hasW ? ', полив' : '') + (hasF ? ', подкормка' : '');
        var cell;
        if (opts.selectable) {
          cell = el('button', cls + (key === selected ? ' is-selected' : ''), String(d));
          cell.type = 'button';
          cell.disabled = future;
          cell.setAttribute('aria-pressed', key === selected ? 'true' : 'false');
          cell.setAttribute('data-date', key);
          (function (k) {
            cell.addEventListener('click', function () {
              opts.state.selected = k;
              draw();
              if (opts.onChange) {
                opts.onChange(k);
              }
            });
          })(key);
        } else {
          cell = el('span', cls, String(d));
          cell.setAttribute('data-date', key);
        }
        cell.setAttribute('aria-label', label);
        grid.appendChild(cell);
      }
      wrap.appendChild(grid);
    }

    draw();
    return wrap;
  }

  function buildLegend(show) {
    var legend = el('div', 'pc-legend');
    if (show.indexOf('water') !== -1) {
      var w = el('span', 'pc-legend-item');
      w.appendChild(el('span', 'pc-mark pc-mark-water'));
      w.appendChild(document.createTextNode('Полив'));
      legend.appendChild(w);
    }
    if (show.indexOf('feed') !== -1) {
      var f = el('span', 'pc-legend-item');
      f.appendChild(el('span', 'pc-mark pc-mark-feed'));
      f.appendChild(document.createTextNode('Подкормка'));
      legend.appendChild(f);
    }
    return legend;
  }

  /* ---------- История ---------- */

  // Строка истории; удаление записи в два нажатия, чтобы не стереть случайно
  function removeCareButton(plant,kind,rec,onChanged){
    const list=kind==='water'?plant.waterings:plant.feedings;
      var del = el('button', 'icon-btn pc-hist-del');
      del.type = 'button';
      del.innerHTML = ICON_CLOSE;
      del.setAttribute('aria-label', 'Удалить: ' + (kind==='water'?'полив':'подкормка') + ' за ' + longDate(rec.date));
      var armed = false;
      var timer = null;
      del.addEventListener('click', async function () {
        if(saving)return;
        if (!armed) {
          armed = true;
          del.classList.add('is-armed');
          del.textContent = 'Удалить?';
          timer = setTimeout(function () {
            armed = false;
            del.classList.remove('is-armed');
            del.innerHTML = ICON_CLOSE;
          }, 3500);
          return;
        }
        clearTimeout(timer);
        del.disabled=true;
        var index = list.indexOf(rec);
        if (index !== -1) {
          list.splice(index, 1);
        }
        if (!(await persist(plant))) {
          if (index !== -1) {
            list.splice(index, 0, rec); // запись возвращается на то же место того же списка
          }
          del.disabled=false;armed=false;del.classList.remove('is-armed');del.innerHTML=ICON_CLOSE;
          toast(failText());
          return;
        }
        render();
        toast('Запись удалена');
        onChanged();
      });

    return del;
  }

  function careGlyph(key){
    const paths={
      water:'M12 3C10 7 5 11 5 15a7 7 0 0 0 14 0c0-4-5-8-7-12ZM8.5 15q0 2 2 3',
      feed:'M5 17C2 7 12 6 20 4c1 12-4 18-13 15M3 22l12-11',
      manage:'M3 7h5m4 0h9M3 17h10m4 0h4M8 5h4v4H8zM13 15h4v4h-4z',
      links:'M10 13a5 5 0 0 0 7 0l3-3a5 5 0 0 0-7-7l-2 2M14 11a5 5 0 0 0-7 0l-3 3a5 5 0 0 0 7 7l2-2',
      history:'M3 5v5h5M3 10a9 9 0 1 1 1 7M12 7v5l4 2'
    };
    const node=el('span','bot-symbol '+key);
    node.innerHTML='<svg aria-hidden="true" viewBox="0 0 24 24"><path d="'+paths[key]+'"/></svg>';
    return node;
  }

  function careJournal(plant,state,refresh){
    const root=el('section','bot-log');
    const header=el('div','bot-title');
    const entries=[...plant.waterings.map(rec=>({kind:'water',rec})),...plant.feedings.map(rec=>({kind:'feed',rec}))];
    entries.sort((a,b)=>b.rec.date.localeCompare(a.rec.date)||b.rec.createdAt-a.rec.createdAt);
    header.append(el('h3','','Журнал ухода'),el('span','',String(entries.length)));
    const filters=el('div','bot-filters'),body=el('div','bot-days');
    function draw(){
      for(const button of filters.children)button.setAttribute('aria-pressed',String(button.dataset.kind===state.filter));
      const days=new Map();
      for(const {kind,rec} of entries){
        if(state.filter!=='all'&&state.filter!==kind)continue;
        if(!days.has(rec.date))days.set(rec.date,[]);
        days.get(rec.date).push({kind,rec});
      }
      body.replaceChildren();
      if(!days.size)body.append(el('p','bot-empty',state.filter==='all'?'Здесь появятся записи о поливе и подкормке.':state.filter==='water'?'Поливов пока нет':'Подкормок пока нет'));
      for(const [date,items] of [...days].slice(0,state.limit)){
        const block=el('div','bot-date');
        const label=el('time','',date===todayKey()?'Сегодня':longDate(date));
        label.dateTime=date;block.append(label);
        for(const {kind,rec} of items){
          const row=el('div','bot-event'),info=el('div','bot-info');
          info.append(el('span','',kind==='water'?'Полив':'Подкормка'));
          if(kind==='feed'&&rec.fertilizer)info.append(el('small','',rec.fertilizer));
          if(rec.note)info.append(el('small','',rec.note));
          row.append(careGlyph(kind),info,removeCareButton(plant,kind,rec,refresh));
          block.append(row);
        }
        body.append(block);
      }
      if(days.size>state.limit)body.append(makeButton('Показать ещё','bot-more',()=>{state.limit+=7;draw()}));
    }
    for(const [kind,name] of [['all','Все'],['water','Поливы'],['feed','Подкормки']]){
      const b=makeButton(name,'',()=>{state.filter=kind;state.limit=3;draw()});
      b.dataset.kind=kind;filters.append(b);
    }
    root.append(header);
    if(entries.length)root.append(filters);
    root.append(body);draw();return root;
  }

  function buildHistory(plant, kind, onChanged, limited) {
    var box = el('div', 'pc-hist');
    var list = kind === 'water' ? plant.waterings : plant.feedings;
    var records = sortedDesc(list);
    var shown = limited ? records.slice(0, HISTORY_LIMIT) : records;

    if (records.length === 0) {
      box.appendChild(el('p', 'pc-hist-empty', kind === 'water' ? 'Поливов пока нет' : 'Подкормок пока нет'));
      return box;
    }

    shown.forEach(function (rec) {
      var row = el('div', 'pc-hist-row');
      var info = el('div', 'pc-hist-text');
      info.appendChild(el('span', 'pc-hist-date', longDate(rec.date)));
      if (kind === 'feed' && rec.fertilizer) {
        info.appendChild(el('span', 'pc-hist-fert', rec.fertilizer));
      }
      if (rec.note) {
        info.appendChild(el('span', 'pc-hist-note', rec.note));
      }
      row.appendChild(info);

      var del = removeCareButton(plant,kind,rec,onChanged);
      row.appendChild(del);
      box.appendChild(row);
    });

    if (limited && records.length > shown.length) {
      var more = makeButton('Показать все (' + records.length + ')', 'btn btn-secondary pc-hist-more', function () {
        var full = buildHistory(plant, kind, onChanged, false);
        box.replaceWith(full);
      });
      box.appendChild(more);
    }
    return box;
  }

  /* ---------- Окно полива / подкормки ---------- */

  function openCare(kind, plantId, from, state) {
    var plant = getPlant(plantId);
    if (!plant) {
      return;
    }
    var isWater = kind === 'water';
    var show = [kind];
    var st = state || { selected: todayKey() };

    panelEl.textContent = '';
    panelEl.appendChild(buildHeader(isWater ? 'Полив' : 'Подкормка', plant.name));

    var form = el('form', 'sheet-form');
    form.noValidate = true;

    var calendar = buildCalendar({ plant: plant, show: show, selectable: true, state: st, onChange: updateSelected });
    form.appendChild(calendar);
    form.appendChild(buildLegend(show));

    var selectedEl = el('p', 'pc-selected');
    const linked=el('div','sprout-plan');
    const reminders=cloud?notices(plant):[];
    const choices=new Map();
    function showLinked(){
      linked.replaceChildren();
      const due=reminders.filter(item=>careType(item)===kind && item.date<=st.selected);
      linked.style.display=due.length?'grid':'none';
      if(!due.length)return;
      linked.append(el('h3','','Отметить вместе с уходом'));
      for(const item of due){
        const row=el('label','sprout-line sprout-card');
        const box=el('input','');
        box.type='checkbox';
        box.checked=choices.get(item)??(due.length===1);
        choices.set(item,box.checked);
        box.onchange=()=>choices.set(item,box.checked);
        const info=el('span','sprout-info');
        info.append(el('strong','',item.label||careNames[kind]),el('small','',shortDate(item.date)+' · '+cadence(item.days)));
        if(item.days)info.append(el('span','','Следующее напоминание · '+longDate(afterDays(st.selected,item.days))));
        row.append(info,box);linked.append(row);
      }
    }
    function updateSelected() {
      var key = st.selected;
      selectedEl.textContent = (key === todayKey() ? 'Сегодня, ' : '') + longDate(key);
      showLinked();
    }
    updateSelected();
    form.append(selectedEl,linked);

    var fert = null;
    if (!isWater) {
      fert = el('input', 'field');
      fert.type = 'text';
      fert.maxLength = FERT_MAX;
      fert.placeholder = 'Название удобрения (необязательно)';
      fert.autocomplete = 'off';
      fert.setAttribute('aria-label', 'Название удобрения');
      fert.setAttribute('enterkeyhint', 'done');
      form.appendChild(fert);
    }

    var note = el('textarea', 'field field-area');
    note.maxLength = NOTE_MAX;
    note.rows = 2;
    note.placeholder = 'Заметка (необязательно)';
    note.setAttribute('aria-label', 'Заметка');
    form.appendChild(note);

    var error = el('p', 'field-error');
    error.hidden = true;
    form.appendChild(error);

    var actions = el('div', 'sheet-actions');
    actions.appendChild(makeButton('Отмена', 'btn btn-secondary', function () {
      if (from === 'detail') {
        openDetail(plantId);
      } else {
        closeSheet();
      }
    }));
    var submit = el('button', 'btn btn-primary', isWater ? 'Добавить полив' : 'Добавить подкормку');
    submit.type = 'submit';
    actions.appendChild(submit);
    form.appendChild(actions);

    form.addEventListener('submit', async function (event) {
      event.preventDefault();
      var rec = {
        id: uid(),
        date: st.selected,
        note: text(note.value, NOTE_MAX),
        createdAt: Date.now()
      };
      var list = isWater ? plant.waterings : plant.feedings;
      if (!isWater) {
        rec.fertilizer = text(fert.value, FERT_MAX);
      }
      const selected=reminders.filter(item=>item.date<=rec.date&&choices.get(item));
      const target=selected.length?advanceCare(plant,reminders,selected,rec.date):plant;
      const existing=selected.length&&list.some(r=>r.date===rec.date);
      if(existing&&(rec.note||rec.fertilizer)){
        error.textContent='Уход за этот день уже записан. Чтобы добавить отдельную запись с заметкой, снимите отметку напоминания.';
        error.hidden=false;
        return;
      }
      if(!existing)list.push(rec);
      if (!(await persist(target))) {
        if(!existing)list.pop();
        error.textContent = failText();
        error.hidden = false;
        return;
      }
      render();
      const nextDates=selected.filter(r=>r.days).map(r=>afterDays(rec.date,r.days)).sort();
      toast((existing?'Уже в журнале':(isWater?'Полив':'Подкормка')+' · '+shortDate(rec.date))+(nextDates.length?' → '+shortDate(nextDates[0]):''));
      if (from === 'detail') {
        openDetail(plantId);
      } else {
        closeSheet();
      }
    });

    panelEl.appendChild(form);

    panelEl.appendChild(el('h3', 'pc-section', isWater ? 'История поливов' : 'История подкормок'));
    panelEl.appendChild(buildHistory(plant, kind, function () {
      openCare(kind, plantId, from, st);
    }, true));

    openSheet();
  }

  /* ---------- Карточка растения ---------- */

  const careNames={water:'Полив',feed:'Подкормка',other:'Другое'};
  function careType(item){
    if(item.kind)return item.kind;
    const label=(item.label||'').trim().toLowerCase();
    if(/^(не |отмен|пропус)/.test(label))return 'other';
    if(/(^|[^а-яё])(удобр|подкорм|подкармл|внести подкорм)/.test(label))return 'feed';
    if(/(^|[^а-яё])(полив|полить|полей|поливай)/.test(label))return 'water';
    return 'other';
  }
  function advanceCare(plant,items,selected,day){
    const list=items.filter(item=>!selected.includes(item));
    for(const item of selected){
      if(item.days)list.push({...item,date:afterDays(day,item.days),kind:careType(item)});
    }
    return applySchedule({...plant},list);
  }
  function finishNotice(plant,items,index,day){
    const item=items[index];
    if(!item||item.date>day)return null;
    const kind=careType(item);
    const updated=advanceCare(plant,items,[item],day);
    const next=item.days?afterDays(day,item.days):'';

    let message='Выполнено';
    if(kind==='feed'||kind==='water'){
      const key=kind==='feed'?'feedings':'waterings';
      if(plant[key].some(r=>r.date===day)){
        message=careNames[kind]+' уже в журнале';
      }else{
        const rec={id:uid(),date:day,createdAt:Date.now(),note:item.label||careNames[kind]};
        if(kind==='feed')rec.fertilizer='';
        updated[key]=[...plant[key],rec];
        message=kind==='feed'?'Подкормка записана':'Полив записан';
      }
    }
    return {updated,message,next};
  }
  function notices(plant){
    return plant?.careSchedule ?? (plant?.reminder?[{date:plant.reminder,label:plant.reminderText||'',days:0}]:[]);
  }
  function applySchedule(plant,items){
    items.sort((a,b)=>a.date.localeCompare(b.date));
    plant.careSchedule=items;
    plant.reminder=items[0]?.date||'';
    plant.reminderText=items[0]?.label||'';
    return plant;
  }
  function afterDays(date,n){
    const d=new Date(date+'T12:00:00');
    d.setDate(d.getDate()+n);
    return dateKey(d);
  }
  function cadence(n){
    const unit=n%100>=11&&n%100<=14?'дней':n%10===1?'день':[2,3,4].includes(n%10)?'дня':'дней';
    return n===1?'Каждый день':n?'Раз в '+n+' '+unit:'Один раз';
  }
  function scheduleEditor(parent,plant){
    const section=el('section','sprout-plan'),cards=el('div','sprout-stack');
    const add=makeButton('＋ Напоминание','sprout-add',()=>insert({date:todayKey(),days:10,label:''},true));
    section.append(el('h3','','Напоминания'),cards,add,el('small','','В приложении и календаре. Повтор отсчитывается от отметки «Готово».'));
    parent.append(section);
    function insert(item,focus){
      const card=el('div','sprout-edit');
      const label=el('input','field'),date=el('input','field'),days=el('input','field');
      label.placeholder='Полив, подкормка, пересадка…';label.maxLength=120;label.value=item.label;
      label.setAttribute('aria-label','О чём напомнить');
      date.type='date';date.required=true;date.min='1000-01-01';date.max='9998-12-31';date.value=item.date;
      date.setAttribute('aria-label','Дата напоминания');
      days.type='number';days.inputMode='numeric';days.min=1;days.max=365;days.step=1;days.required=true;days.value=item.days||10;
      days.setAttribute('aria-label','Интервал в днях');
      const bar=el('div','sprout-line'),presets=el('div','sprout-pills'),custom=el('label','sprout-line'),preview=el('small','sprout-preview');
      const remove=makeButton('×','sprout-remove',()=>{card.remove();add.hidden=false});
      remove.setAttribute('aria-label','Удалить напоминание');
      bar.append(label,remove);
      const types=el('div','sprout-pills sprout-types');
      types.setAttribute('role','group');types.setAttribute('aria-label','Тип ухода');
      const hint=el('small','');
      let chosen=item.kind;
      function updateType(){
        const kind=chosen||careType({label:label.value});
        for(const b of types.children)b.setAttribute('aria-pressed',String(b.dataset.kind===kind));
        hint.textContent=kind==='other'?'Без записи в журнале':'«Готово» добавит в журнал: '+careNames[kind].toLowerCase();
      }
      for(const [kind,title] of Object.entries(careNames)){
        const b=makeButton(title,'',()=>{chosen=kind;updateType()});
        b.dataset.kind=kind;types.append(b);
      }
      label.oninput=updateType;updateType();
      custom.append('Раз в ',days,' дн.');
      let repeat=!!item.days;
      function update(){
        custom.hidden=!repeat;days.disabled=!repeat;
        const n=repeat?Number(days.value):0;
        for(const b of presets.children)b.setAttribute('aria-pressed',String(+b.dataset.n===n&&(!repeat||n>0)));
        preview.textContent=!date.validity.valid?'Выберите дату':repeat&&!days.validity.valid?'Укажите от 1 до 365 дней':repeat?cadence(n)+' · '+shortDate(date.value)+' → '+shortDate(afterDays(date.value,n)):'Один раз · '+longDate(date.value);
      }
      for(const n of [0,3,7,10,14,30]){
        const b=makeButton(n?n+' дн.':'Один раз','',()=>{repeat=!!n;if(n)days.value=n;update()});
        b.dataset.n=n;presets.append(b);
      }
      days.oninput=date.oninput=update;
      card.append(bar,types,hint,el('small','','Ближайшая дата'),date,presets,custom,preview);
      card.read=()=>({date:date.value,kind:chosen||careType({label:label.value}),label:text(label.value,120)||(chosen&&chosen!=='other'?careNames[chosen]:'Уход'),days:repeat?+days.value:0});
      cards.append(card);update();add.hidden=cards.children.length>=12;
      if(focus){label.focus();card.scrollIntoView({block:'nearest'})}
    }
    notices(plant).forEach(item=>insert(item,false));
    return {add,read(){
      for(const input of cards.querySelectorAll('input'))if(!input.reportValidity())return null;
      return Array.from(cards.children,c=>c.read());
    }};
  }
  function openDetail(plantId,state={filter:'all',limit:3}) {
    var plant = getPlant(plantId);
    if (!plant) {
      closeSheet();
      return;
    }
    var today = todayKey();

    panelEl.textContent = '';
    const detail=el('div','bot-detail');
    panelEl.append(detail);
    const heading=buildHeader(plant.name,'');
    detail.append(heading);

    var hero = el('div', 'plant-hero');
    renderImage(hero, plant);
    heading.prepend(hero);
    const stats=el('div','bot-stats');
    for(const [kind,label,records] of [['water','Полив',plant.waterings],['feed','Подкормка',plant.feedings]]){
      const cell=el('div','bot-stat'),texts=el('div',''),last=lastDate(records);
      texts.append(el('small','',label),el('span','',last===today?'Сегодня':last?shortDate(last):'Нет записей'));
      cell.append(careGlyph(kind),texts);stats.append(cell);
    }
    detail.append(stats);
    if(cloud){
      const section=el('section','sprout-plan'),head=el('div','sprout-line');
      head.append(el('h3','','Напоминания'),makeButton('＋ Добавить','sprout-add',()=>openEditor(plant.id,true)));
      section.append(head);
      const items=notices(plant);
      if(!items.length)section.append(el('small','','Например, поливать раз в 10 дней'));
      if(items.length>=12)head.lastChild.hidden=true;
      items.forEach((item,i)=>{
        const row=el('div','sprout-line sprout-card'),info=makeButton('','sprout-info',()=>openEditor(plant.id,i));
        const due=item.date<=today;
        row.classList.toggle('sprout-due',due);
        info.append(el('strong','',item.label||'Уход'),el('span','',(item.date===today?'Сегодня':item.date<today?'Просрочено · '+shortDate(item.date):shortDate(item.date))+' · '+cadence(item.days)));
        const kind=careType(item);
        if(kind!=='other'&&item.label!==careNames[kind])info.append(el('small','',careNames[kind]+' · в журнал'));
        if(due&&item.days)info.append(el('small','','Если выполнить сегодня → '+longDate(afterDays(today,item.days))));
        const done=makeButton('Готово','sprout-done',async()=>{
          if(saving||done.disabled||!row.isConnected)return;
          const result=finishNotice(plant,items,i,todayKey());
          if(!result)return;
          done.disabled=true;
          const {updated,message,next}=result;
          if(!await persist(updated)){done.disabled=false;toast(failText());return}
          section.inert=true;done.textContent='✓';row.classList.add('sprout-complete');
          render();
          if(!matchMedia('(prefers-reduced-motion: reduce)').matches)await new Promise(resolve=>setTimeout(resolve,350));
          if(row.isConnected&&!sheetEl.hidden)refresh();
          toast(message+(next?' · Далее '+shortDate(next):''));
        });
        if(!due){
          done.disabled=true;
          done.textContent='С '+shortDate(item.date);
          done.setAttribute('aria-label','Можно отметить с '+longDate(item.date));
        }
        row.append(info,done);section.append(row);
      });
      section.dataset.day=today;
      section.oncareday=()=>{if(section.dataset.day!==todayKey()&&!saving&&!sheetEl.hidden)refresh()};
      detail.append(section);
    }
    if (plant.notes) {
      detail.appendChild(el('p', 'task-notes pc-notes', plant.notes));
    }

    detail.appendChild(buildCalendar({ plant: plant, show: ['water', 'feed'], selectable: false, state: null }));
    detail.appendChild(buildLegend(['water', 'feed']));

    var care = el('div', 'sheet-actions pc-care');
    care.appendChild(makeButton('Полить', 'btn btn-primary', function () {
      openCare('water', plantId, 'detail');
    }));
    care.appendChild(makeButton('Удобрить', 'btn btn-secondary', function () {
      openCare('feed', plantId, 'detail');
    }));
    care.children[0].prepend(careGlyph('water'));
    care.children[1].prepend(careGlyph('feed'));
    detail.appendChild(care);

    var manage = el('div', 'sheet-actions pc-manage');
    manage.appendChild(makeButton('Редактировать', 'btn btn-secondary', function () {
      openEditor(plantId);
    }));
    manage.appendChild(makeButton('Удалить', 'btn btn-danger-soft', function () {
      openDelete(plantId);
    }));
    var options = el('details', 'quiet-fold');
    options.appendChild(el('summary', '', 'Управление растением'));
    options.appendChild(manage);
    if(!cloud && window.ModoPlantCopy){
      const copy=makeButton('Скопировать в растения','btn btn-secondary',async()=>{
        if(!confirm('Скопировать растение с фото, заметками и уходом в Cup? Оригинал останется на устройстве.'))return;
        copy.disabled=true;
        try{
          const {rpc,model}=window.ModoPlantCopy;
          const seed=JSON.stringify([window.ModoAccount,plant.id,plant.createdAt]);
          const hash=await crypto.subtle.digest('SHA-256',new TextEncoder().encode(seed));
          const hex=[...new Uint8Array(hash)].map(n=>n.toString(16).padStart(2,'0')).join('');
          const key=hex.slice(0,32);
          const versions=await rpc('read',{p_task:key});
          if(versions.length){toast('Карточка уже скопирована. Проверьте растения и корзину.');return;}
          await rpc('write',{p_action:'create',p_task:key,p_op:hex.slice(32),p_patch:model.encode(plant),p_base:0,p_shared:false});
          toast('Копия сохранена в растениях');
        }catch(e){
          toast(e.message==='conflict'||e.message==='operation mismatch'?'Копия уже существует':'Не удалось подтвердить копирование. Проверьте соединение и список растений.');
        }finally{copy.disabled=false;}
      });
      options.appendChild(copy);
    }
    function refresh(){
      const top=sheetEl.scrollTop,inside=panelEl.scrollTop;
      openDetail(plantId,state);
      sheetEl.scrollTop=top;panelEl.scrollTop=inside;
    }
    detail.append(careJournal(plant,state,refresh));
    const tools=el('div','bot-tools');
    tools.append(options);
    if(cloud)tools.append(cloud.history(plant,closeSheet));
    for(const summary of tools.querySelectorAll('summary')){
      const fold=summary.parentElement;
      summary.prepend(careGlyph(fold===options?'manage':fold.classList.contains('record-links')?'links':'history'));
    }
    detail.append(tools);

    openSheet();
    sheetEl.scrollTop = 0;
    panelEl.scrollTop = 0;
  }

  /* ---------- Удаление ---------- */

  function openDelete(plantId) {
    var plant = getPlant(plantId);
    if (!plant) {
      return;
    }
    panelEl.textContent = '';
    panelEl.appendChild(buildHeader('Удалить растение?', plant.name));

    var w = plant.waterings.length;
    var f = plant.feedings.length;
    panelEl.appendChild(el('p', 'confirm-text',
      cloud?'Растение, фото и история ухода переместятся в корзину. Карточку можно восстановить.':
      'Растение будет удалено вместе со всей историей ухода: ' +
      w + ' ' + plural(w, 'полив', 'полива', 'поливов') + ' и ' +
      f + ' ' + plural(f, 'подкормка', 'подкормки', 'подкормок') + '. Отменить это нельзя.'));

    var actions = el('div', 'sheet-actions');
    actions.appendChild(makeButton('Отмена', 'btn btn-secondary', function () {
      openDetail(plantId);
    }));
    actions.appendChild(makeButton('Удалить', 'btn btn-danger', async function () {
      var snapshot = clone(plants);
      plants = plants.filter(function (p) {
        return p.id !== plantId;
      });
      if (!(await persist(plant,true))) {
        plants = snapshot;
        toast(failText());
        return;
      }
      closeSheet();
      render();
      toast('Растение удалено');
    }));
    panelEl.appendChild(actions);
    openSheet();
  }

  /* ---------- Добавление и редактирование ---------- */

  function openEditor(plantId,noticeIndex) {
    var plant = plantId ? getPlant(plantId) : null;
    if (plantId && !plant) {
      return;
    }
    var draft = {
      image: plant ? clone(plant.image) : { kind: 'lib', id: Art.match('').id, auto: true }
    };

    panelEl.textContent = '';
    panelEl.appendChild(buildHeader(plant ? 'Редактировать растение' : 'Новое растение'));

    var form = el('form', 'sheet-form');
    form.noValidate = true;

    var name = el('input', 'field');
    name.type = 'text';
    name.maxLength = NAME_MAX;
    name.placeholder = 'Название растения';
    name.value = plant ? plant.name : '';
    name.autocomplete = 'off';
    name.setAttribute('autocapitalize', 'sentences');
    name.setAttribute('enterkeyhint', 'done');
    name.setAttribute('aria-label', 'Название растения');
    var nameError = el('p', 'field-error', 'Введите название');
    nameError.hidden = true;

    form.appendChild(name);
    form.appendChild(nameError);
    if(cloud&&!plant){
      var access=el('select','field field-select');
      access.setAttribute('aria-label','Доступ к растению');
      access.add(new Option('Личное · только я','private'));
      access.add(new Option('Общее · для семьи','shared'));
      if(!window.ModoSolo)form.appendChild(access);
      var notice=el('p','card-text','Оба участника увидят фото, заметки и историю и смогут менять карточку.');
      notice.hidden=true;
      access.onchange=()=>{notice.hidden=access.value!=='shared';};
      form.appendChild(notice);
    }

    form.appendChild(el('label', 'field-label', 'Изображение'));

    var imgRow = el('div', 'pl-image-row');
    var preview = el('div', 'plant-thumb pl-preview');
    var previewText = el('p', 'pl-preview-text');
    imgRow.appendChild(preview);
    imgRow.appendChild(previewText);
    form.appendChild(imgRow);

    var libBtn = makeButton('Из библиотеки', 'btn btn-secondary', function () {
      lib.hidden = !lib.hidden;
      libBtn.setAttribute('aria-expanded', lib.hidden ? 'false' : 'true');
      if (!lib.hidden) {
        search.focus({ preventScroll: true });
      }
    });
    libBtn.setAttribute('aria-expanded', 'false');

    var photoInput = el('input', 'visually-hidden');
    photoInput.type = 'file';
    photoInput.accept = 'image/*';
    photoInput.tabIndex = -1;
    photoInput.setAttribute('aria-hidden', 'true');
    photoInput.setAttribute('data-role', 'plant-photo');
    var photoBtn = makeButton('Своё фото', 'btn btn-secondary', function () {
      photoInput.click();
    });
    var autoBtn = makeButton('Подобрать по названию', 'btn btn-secondary pl-auto', function () {
      draft.image = { kind: 'lib', id: Art.match(name.value).id, auto: true };
      updatePreview();
    });

    var imgButtons = el('div', 'sheet-actions pl-image-buttons');
    imgButtons.appendChild(libBtn);
    imgButtons.appendChild(photoBtn);
    form.appendChild(imgButtons);
    form.appendChild(autoBtn);
    form.appendChild(photoInput);

    var imgError = el('p', 'field-error');
    imgError.hidden = true;
    form.appendChild(imgError);

    var lib = el('div', 'pl-lib');
    lib.hidden = true;
    var search = el('input', 'field pl-search');
    search.type = 'search';
    search.placeholder = 'Найти в библиотеке';
    search.autocomplete = 'off';
    search.setAttribute('aria-label', 'Поиск по библиотеке');
    var grid = el('div', 'pl-grid');
    lib.appendChild(search);
    lib.appendChild(grid);
    form.appendChild(lib);

    function fillGrid() {
      grid.textContent = '';
      var q = Art.norm(search.value);
      var all = Art.library.concat(Art.groups);
      var count = 0;
      all.forEach(function (entry) {
        if (q) {
          var hay = Art.norm(entry.title) + ' ' + entry.keys.map(Art.norm).join(' ');
          if (hay.indexOf(q) === -1) {
            return;
          }
        }
        count += 1;
        var tile = el('button', 'pl-tile');
        tile.type = 'button';
        tile.setAttribute('data-lib', entry.id);
        var picked = draft.image.kind === 'lib' && draft.image.id === entry.id && !draft.image.auto;
        tile.setAttribute('aria-pressed', picked ? 'true' : 'false');
        if (picked) {
          tile.classList.add('is-picked');
        }
        var art = el('span', 'pl-tile-art');
        art.innerHTML = Art.svg({ kind: 'lib', id: entry.id });
        tile.appendChild(art);
        tile.appendChild(el('span', 'pl-tile-name', entry.title));
        tile.addEventListener('click', function () {
          draft.image = { kind: 'lib', id: entry.id, auto: false };
          updatePreview();
        });
        grid.appendChild(tile);
      });
      if (count === 0) {
        grid.appendChild(el('p', 'pc-hist-empty', 'Ничего не найдено. Выберите группу или своё фото.'));
      }
    }

    function updatePreview() {
      renderImage(preview, { name: name.value, image: draft.image });
      var t;
      if (draft.image.kind === 'photo') {
        t = 'Своё фото';
      } else if (draft.image.auto) {
        t = 'Подобрано по названию: ' + Art.title(draft.image);
      } else {
        t = 'Из библиотеки: ' + Art.title(draft.image);
      }
      previewText.textContent = t;
      autoBtn.hidden = draft.image.kind === 'lib' && draft.image.auto;
      imgError.hidden = true;
      fillGrid();
    }

    name.addEventListener('input', function () {
      nameError.hidden = true;
      if (draft.image.kind === 'lib' && draft.image.auto) {
        draft.image = { kind: 'lib', id: Art.match(name.value).id, auto: true };
        updatePreview();
      }
    });
    search.addEventListener('input', fillGrid);
    search.addEventListener('keydown', function (event) {
      if (event.key === 'Enter') {
        event.preventDefault();
      }
    });

    photoInput.addEventListener('change', function () {
      var file = photoInput.files && photoInput.files[0];
      photoInput.value = '';
      if (!file) {
        return;
      }
      processPhoto(file, function (err, data) {
        if (err) {
          imgError.textContent = 'Не удалось открыть это фото. Выберите другое изображение.';
          imgError.hidden = false;
          return;
        }
        draft.image = { kind: 'photo', data: data };
        updatePreview();
      });
    });

    form.appendChild(el('label', 'field-label', 'Заметки'));
    var notes = el('textarea', 'field field-area');
    notes.maxLength = NOTES_MAX;
    notes.rows = 3;
    notes.placeholder = 'Свет, грунт, особенности ухода (необязательно)';
    notes.value = plant ? plant.notes : '';
    notes.setAttribute('aria-label', 'Заметки');
    form.appendChild(notes);
    if(cloud){
      var schedule=scheduleEditor(form,plant);
    }

    var saveError = el('p', 'field-error');
    saveError.hidden = true;
    form.appendChild(saveError);

    var actions = el('div', 'sheet-actions');
    actions.appendChild(makeButton('Отмена', 'btn btn-secondary', function () {
      if (plant) {
        openDetail(plant.id);
      } else {
        closeSheet();
      }
    }));
    var submit = el('button', 'btn btn-primary', plant ? 'Сохранить' : 'Добавить');
    submit.type = 'submit';
    actions.appendChild(submit);
    form.appendChild(actions);

    form.addEventListener('submit', async function (event) {
      event.preventDefault();
      var value = text(name.value, NAME_MAX);
      if (!value) {
        nameError.hidden = false;
        name.focus();
        return;
      }
      const entries=cloud?schedule.read():[];
      if(!entries)return;
      var snapshot = clone(plants);
      var target = plantId ? getPlant(plantId) : null;
      if (plantId && !target) {
        closeSheet();
        return;
      }
      if (target) {
        target.name = value;
        target.notes = text(notes.value, NOTES_MAX);
        target.image = clone(draft.image);
      } else {
        target = {
          id: uid(),
          name: value,
          notes: text(notes.value, NOTES_MAX),
          image: clone(draft.image),
          createdAt: Date.now(),
          waterings: [],
          feedings: []
        };
        plants.push(target);
      }
      if(cloud){
        target.scope=plant?plant.scope:access.value;
        applySchedule(target,entries);
      }
      if (!(await persist(target))) {
        plants = snapshot;
        saveError.textContent = failText();
        saveError.hidden = false;
        return;
      }
      render();
      toast(plant ? 'Изменения сохранены' : 'Растение добавлено');
      if (plant) {
        openDetail(target.id);
      } else {
        closeSheet();
      }
    });

    panelEl.appendChild(form);
    updatePreview();
    openSheet();
    if(cloud&&noticeIndex===true)schedule.add.click();
    else if(cloud&&Number.isInteger(noticeIndex))form.querySelectorAll('.sprout-edit')[noticeIndex]?.querySelector('input').focus();
    if (!plant) {
      name.focus();
    }
  }

  /* ---------- Список ---------- */

  function buildRow(plant, today) {
    var row = el('article', 'glass-card plant-row');
    row.setAttribute('data-plant-id', plant.id);

    var main = el('button', 'plant-main');
    main.type = 'button';
    main.setAttribute('aria-label', 'Открыть карточку растения «' + plant.name + '»');
    var thumb = el('span', 'plant-thumb');
    renderImage(thumb, plant);
    main.appendChild(thumb);

    var info = el('span', 'plant-info');
    info.appendChild(el('span', 'plant-name', plant.name));
    if(cloud){

      if(plant.reminder)info.appendChild(el('span','plant-status'+(plant.reminder<=today?' plant-due':''),shortDate(plant.reminder)+' · '+(plant.reminderText||'Уход')+(notices(plant)[0]?.days?' · '+cadence(notices(plant)[0].days):'')+(notices(plant).length>1?' +'+(notices(plant).length-1):'')));
    }
    var watered = wateredOn(plant, today);
    info.appendChild(el('span', 'plant-status' + (watered ? ' is-ok' : ''), statusText(plant, today)));
    var lastFeed = lastDate(plant.feedings);
    info.appendChild(el('span', 'plant-status plant-status-sub', lastFeed ? 'Подкормка: ' + shortDate(lastFeed) : 'Подкормок пока нет'));
    main.appendChild(info);
    main.addEventListener('click', function () {
      openDetail(plant.id);
    });
    row.appendChild(main);

    var actions = el('div', 'plant-actions');
    var water = makeButton('Полить', 'btn btn-primary plant-btn', function () {
      openCare('water', plant.id, 'list');
    });
    water.setAttribute('data-act', 'water');
    water.setAttribute('aria-label', 'Полить: ' + plant.name);
    var feed = makeButton('Удобрить', 'btn btn-secondary plant-btn', function () {
      openCare('feed', plant.id, 'list');
    });
    feed.setAttribute('data-act', 'feed');
    feed.setAttribute('aria-label', 'Удобрить: ' + plant.name);
    actions.appendChild(water);
    actions.appendChild(feed);
    row.appendChild(actions);
    return row;
  }

  function render() {
    var today = todayKey();
    listEl.textContent = '';
    if (guard.active) {
      listEl.appendChild(buildGuardNote());
    }
    if (plants.length === 0) {
      var empty = el('div', 'glass-card plants-card plants-empty');
      empty.appendChild(el('p', 'plants-title', 'Растений пока нет'));
      empty.appendChild(el('p', 'plants-text', 'Добавьте первое растение, чтобы записывать полив и подкормки и видеть историю ухода.'));
      empty.appendChild(makeButton('Добавить растение', 'btn btn-primary', function () {
        openEditor(null);
      }));
      listEl.appendChild(empty);
      return;
    }
    plants.forEach(function (plant) {
      listEl.appendChild(buildRow(plant, today));
    });
  }

  /* ---------- Подключение ---------- */

  addBtn.addEventListener('click', function () {
    openEditor(null);
  });

  async function refreshFromStorage() {
    if (sheetEl.hidden && !saving) {
      const ticket=++refreshTicket;
      const result=await repo.read();
      if(ticket!==refreshTicket||!sheetEl.hidden||saving)return;
      plants=result.items;
      render();
    }
  }

  document.addEventListener('visibilitychange', function () {
    if (!document.hidden) {
      panelEl.querySelector('.sprout-plan')?.oncareday?.();
      refreshFromStorage();
    }
  });
  window.addEventListener('pageshow', refreshFromStorage);
  if(cloud){
    window.addEventListener('modo-plants-change',refreshFromStorage);
    document.querySelector('[data-tab="plants"]').addEventListener('click',refreshFromStorage);
    var reminderDay=todayKey();
    setInterval(function(){
      if(document.hidden||reminderDay===todayKey())return;
      reminderDay=todayKey();
      panelEl.querySelector('.sprout-plan')?.oncareday?.();
      refreshFromStorage();
      window.dispatchEvent(new Event('modo-plants-day'));
    },60000);
  }

  function goToPlants() {
    var tab = document.querySelector('.tab[data-tab="plants"]');
    if (tab) {
      tab.click();
    }
  }

  // Небольшой интерфейс для Главной: чтение (без записи) и открытие карточки
  window.ModoPlants = {
    read: async function () { return (await repo.view()).items; },
    isWateredOn: wateredOn,
    renderImage: renderImage,
    todayKey: todayKey,
    openCard: async function (id) {
      goToPlants();
      plants = (await repo.read()).items;
      render();
      openDetail(id);
    },
    openAdd: async function () {
      goToPlants();
      plants = (await repo.read()).items;
      render();
      openEditor(null);
    }
  };

  render();
})();
