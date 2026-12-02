(function () {
  'use strict';

  /* ==========================================================
     Библиотека изображений растений MODO.
     Картинки рисуются прямо в приложении (SVG), поэтому им не нужны ни файлы,
     ни интернет, и они почти не занимают места.

     КАК ДОБАВИТЬ РАСТЕНИЕ: допишите одну строку в LIBRARY ниже.
       id      — короткое имя латиницей (уникальное)
       title   — название для списка
       shape   — форма рисунка (см. SHAPES): broad, split, spear, rosette, cactus,
                 palm, fern, flower, vine, round, herb, grass
       hue     — оттенок листьев (0–360, зелёный около 90–160)
       keys    — начала слов, по которым растение находится по названию
                 (русские и латинские, без учёта регистра и «ё»)
       petal   — цвет цветков (для shape: flower), pot: 'clay' — глиняный горшок
     Если точного совпадения нет, берётся картинка группы (GROUPS).
     ========================================================== */

  var LIBRARY = [
    { id: 'monstera', title: 'Монстера', shape: 'split', hue: 140, keys: ['монстер', 'monstera'] },
    { id: 'ficus-lyrata', title: 'Фикус лировидный', shape: 'broad', hue: 130, keys: ['лировидн', 'lyrata'] },
    { id: 'ficus-benjamin', title: 'Фикус Бенджамина', shape: 'broad', hue: 108, keys: ['бенджамин', 'benjamin'] },
    { id: 'ficus-rubber', title: 'Фикус каучуконосный', shape: 'broad', hue: 152, keys: ['каучук', 'эластик', 'elastica'] },
    { id: 'ficus', title: 'Фикус', shape: 'broad', hue: 125, keys: ['фикус', 'ficus'] },
    { id: 'zamioculcas', title: 'Замиокулькас', shape: 'spear', hue: 150, keys: ['замиокулькас', 'долларов', 'zamio'] },
    { id: 'sansevieria', title: 'Сансевиерия', shape: 'spear', hue: 140, keys: ['сансевиер', 'щучий хвост', 'тещин', 'sansevier'] },
    { id: 'spathiphyllum', title: 'Спатифиллум', shape: 'flower', hue: 145, petal: '#fbfaf6', keys: ['спатифил', 'женское счастье', 'spathi'] },
    { id: 'orchid', title: 'Орхидея', shape: 'flower', hue: 140, petal: '#e9a7c5', keys: ['орхиде', 'фаленопсис', 'orchid', 'phalaenopsis'] },
    { id: 'anthurium', title: 'Антуриум', shape: 'flower', hue: 145, petal: '#e2574c', keys: ['антуриум', 'anthur'] },
    { id: 'violet', title: 'Фиалка', shape: 'flower', hue: 135, petal: '#9c7bd6', keys: ['фиалк', 'сенполи', 'saintpaulia'] },
    { id: 'begonia', title: 'Бегония', shape: 'flower', hue: 140, petal: '#ee8a7a', keys: ['бегони', 'begonia'] },
    { id: 'geranium', title: 'Герань', shape: 'flower', hue: 118, petal: '#e5584f', keys: ['герань', 'пеларгони', 'pelarg'] },
    { id: 'hibiscus', title: 'Гибискус', shape: 'flower', hue: 125, petal: '#e8505b', keys: ['гибискус', 'китайская роза', 'hibiscus'] },
    { id: 'cyclamen', title: 'Цикламен', shape: 'flower', hue: 140, petal: '#d96ba6', keys: ['цикламен', 'cyclamen'] },
    { id: 'azalea', title: 'Азалия', shape: 'flower', hue: 130, petal: '#f08bb0', keys: ['азали', 'azalea'] },
    { id: 'rose', title: 'Роза', shape: 'flower', hue: 130, petal: '#df5f6f', keys: ['роза', 'розы', 'розу', 'rose'] },
    { id: 'lavender', title: 'Лаванда', shape: 'herb', hue: 120, petal: '#9a86d1', keys: ['лаванд', 'lavender'] },
    { id: 'aloe', title: 'Алоэ', shape: 'rosette', hue: 135, pot: 'clay', keys: ['алоэ', 'aloe'] },
    { id: 'echeveria', title: 'Эхеверия', shape: 'rosette', hue: 165, pot: 'clay', keys: ['эхевери', 'echeveria'] },
    { id: 'haworthia', title: 'Хавортия', shape: 'rosette', hue: 150, pot: 'clay', keys: ['хаворти', 'haworth'] },
    { id: 'agave', title: 'Агава', shape: 'rosette', hue: 168, pot: 'clay', keys: ['агав', 'agave'] },
    { id: 'succulent', title: 'Суккулент', shape: 'rosette', hue: 152, pot: 'clay', keys: ['суккулент', 'седум', 'очиток', 'sedum', 'succulent'] },
    { id: 'jade', title: 'Толстянка', shape: 'round', hue: 135, keys: ['толстянк', 'крассул', 'денежн', 'crassula'] },
    { id: 'kalanchoe', title: 'Каланхоэ', shape: 'flower', hue: 138, petal: '#f0a04b', keys: ['каланхо', 'kalanchoe'] },
    { id: 'cactus', title: 'Кактус', shape: 'cactus', hue: 150, pot: 'clay', keys: ['кактус', 'опунци', 'эхинопсис', 'cactus', 'opuntia'] },
    { id: 'palm', title: 'Пальма', shape: 'palm', hue: 128, keys: ['пальм', 'хамедоре', 'арека', 'финик', 'palm', 'areca'] },
    { id: 'yucca', title: 'Юкка', shape: 'palm', hue: 138, keys: ['юкк', 'yucca'] },
    { id: 'dracaena', title: 'Драцена', shape: 'palm', hue: 120, keys: ['драцен', 'dracaena'] },
    { id: 'fern', title: 'Папоротник', shape: 'fern', hue: 125, keys: ['папоротник', 'нефролеп', 'fern', 'nephrolepis'] },
    { id: 'chlorophytum', title: 'Хлорофитум', shape: 'grass', hue: 118, keys: ['хлорофитум', 'chlorophytum'] },
    { id: 'cyperus', title: 'Циперус', shape: 'grass', hue: 135, keys: ['циперус', 'cyperus'] },
    { id: 'bamboo', title: 'Бамбук', shape: 'grass', hue: 100, keys: ['бамбук', 'лаки', 'bamboo'] },
    { id: 'ivy', title: 'Плющ', shape: 'vine', hue: 140, keys: ['плющ', 'hedera', 'ivy'] },
    { id: 'pothos', title: 'Эпипремнум', shape: 'vine', hue: 112, keys: ['эпипремнум', 'сциндапсус', 'pothos', 'epipremnum'] },
    { id: 'philodendron', title: 'Филодендрон', shape: 'vine', hue: 145, keys: ['филодендрон', 'philodendron'] },
    { id: 'tradescantia', title: 'Традесканция', shape: 'vine', hue: 150, keys: ['традескан', 'tradescantia'] },
    { id: 'hoya', title: 'Хойя', shape: 'vine', hue: 130, keys: ['хойя', 'hoya'] },
    { id: 'peperomia', title: 'Пеперомия', shape: 'round', hue: 125, keys: ['пепером', 'peperomia'] },
    { id: 'pilea', title: 'Пилея', shape: 'round', hue: 118, keys: ['пилея', 'pilea'] },
    { id: 'calathea', title: 'Калатея', shape: 'broad', hue: 148, keys: ['калате', 'маранта', 'calathea', 'maranta'] },
    { id: 'alocasia', title: 'Алоказия', shape: 'broad', hue: 155, keys: ['алоказ', 'alocasia'] },
    { id: 'croton', title: 'Кротон', shape: 'broad', hue: 95, keys: ['кротон', 'croton'] },
    { id: 'lemon', title: 'Лимон', shape: 'broad', hue: 112, keys: ['лимон', 'цитрус', 'мандарин', 'апельсин', 'lemon'] },
    { id: 'basil', title: 'Базилик', shape: 'herb', hue: 112, keys: ['базилик', 'basil'] },
    { id: 'mint', title: 'Мята', shape: 'herb', hue: 135, keys: ['мята', 'мяты', 'мяту', 'mint'] },
    { id: 'parsley', title: 'Зелень', shape: 'herb', hue: 125, keys: ['петруш', 'укроп', 'кинза', 'зелень', 'салат', 'parsley'] },
    { id: 'rosemary', title: 'Розмарин', shape: 'herb', hue: 150, keys: ['розмарин', 'rosemary'] }
  ];

  var GROUPS = [
    { id: 'g-leaf', title: 'Лиственное', shape: 'broad', hue: 130, keys: ['листв', 'дерев'] },
    { id: 'g-flower', title: 'Цветущее', shape: 'flower', hue: 135, petal: '#e9a7c5', keys: ['цвет', 'цветущ'] },
    { id: 'g-succ', title: 'Суккулент', shape: 'rosette', hue: 150, pot: 'clay', keys: ['сукк'] },
    { id: 'g-cactus', title: 'Кактус', shape: 'cactus', hue: 150, pot: 'clay', keys: ['кактус'] },
    { id: 'g-palm', title: 'Пальма', shape: 'palm', hue: 128, keys: ['пальм'] },
    { id: 'g-fern', title: 'Папоротник', shape: 'fern', hue: 125, keys: ['папорот'] },
    { id: 'g-vine', title: 'Вьющееся', shape: 'vine', hue: 130, keys: ['выющ', 'вьющ', 'лиан', 'ампел'] },
    { id: 'g-herb', title: 'Трава и зелень', shape: 'herb', hue: 118, keys: ['трава', 'трав', 'пряност'] },
    { id: 'g-grass', title: 'Злаковое', shape: 'grass', hue: 115, keys: ['злак'] }
  ];

  var DEFAULT_ID = 'g-leaf';

  /* ---------- Нормализация и подбор по названию ---------- */

  function norm(text) {
    return String(text || '')
      .toLowerCase()
      .replace(/ё/g, 'е')
      .replace(/[^a-zа-я0-9 ]+/g, ' ')
      .replace(/\s+/g, ' ')
      .trim();
  }

  function keyMatches(key, text, words) {
    var k = norm(key);
    if (!k) {
      return false;
    }
    if (k.indexOf(' ') !== -1) {
      return text.indexOf(k) !== -1;
    }
    for (var i = 0; i < words.length; i++) {
      if (words[i].indexOf(k) === 0) {
        return true;
      }
    }
    return false;
  }

  function bestIn(list, text, words) {
    var best = null;
    var bestLen = 0;
    list.forEach(function (entry) {
      entry.keys.forEach(function (key) {
        if (keyMatches(key, text, words) && norm(key).length > bestLen) {
          best = entry;
          bestLen = norm(key).length;
        }
      });
    });
    return best;
  }

  function find(id) {
    var i;
    for (i = 0; i < LIBRARY.length; i++) {
      if (LIBRARY[i].id === id) {
        return LIBRARY[i];
      }
    }
    for (i = 0; i < GROUPS.length; i++) {
      if (GROUPS[i].id === id) {
        return GROUPS[i];
      }
    }
    return null;
  }

  // Возвращает ссылку на картинку: точное растение, иначе группа, иначе универсальная
  function match(name) {
    var text = norm(name);
    if (text) {
      var words = text.split(' ');
      var exact = bestIn(LIBRARY, text, words);
      if (exact) {
        return { kind: 'lib', id: exact.id };
      }
      var group = bestIn(GROUPS, text, words);
      if (group) {
        return { kind: 'lib', id: group.id };
      }
    }
    return { kind: 'lib', id: DEFAULT_ID };
  }

  /* ---------- Рисование ---------- */

  function r(n) {
    return Math.round(n * 10) / 10;
  }

  function hsl(h, s, l) {
    return 'hsl(' + r(h) + ',' + s + '%,' + l + '%)';
  }

  function leafD(len, wid) {
    return 'M0 0C' + r(wid) + ' ' + r(-len * 0.28) + ' ' + r(wid) + ' ' + r(-len * 0.8) + ' 0 ' + r(-len) +
      'C' + r(-wid) + ' ' + r(-len * 0.8) + ' ' + r(-wid) + ' ' + r(-len * 0.28) + ' 0 0Z';
  }

  function leaf(x, y, angle, len, wid, fill, vein) {
    return '<g transform="translate(' + r(x) + ' ' + r(y) + ') rotate(' + r(angle) + ')"><path d="' + leafD(len, wid) + '" fill="' + fill + '"/>' +
      (vein ? '<path d="M0 -2V' + r(-len * 0.84) + '" stroke="rgba(255,255,255,0.38)" stroke-width="0.9" fill="none" stroke-linecap="round"/>' : '') + '</g>';
  }

  function tones(h) {
    return { dark: hsl(h, 36, 33), mid: hsl(h, 36, 43), light: hsl(h, 34, 54), pale: hsl(h, 30, 66) };
  }

  var SHAPES = {
    broad: function (e, c) {
      var out = '<path d="M50 74V42" stroke="' + c.dark + '" stroke-width="2" stroke-linecap="round"/>';
      [[50, 68, -66, 27, 10, c.dark], [50, 64, 66, 27, 10, c.dark], [50, 58, -38, 30, 11, c.mid], [50, 54, 40, 30, 11, c.mid],
        [50, 47, -14, 30, 10.5, c.light], [50, 45, 15, 28, 10, c.light]].forEach(function (l) {
        out += leaf(l[0], l[1], l[2], l[3], l[4], l[5], true);
      });
      return out;
    },
    split: function (e, c) {
      var out = '';
      [[-50, 30, 13, c.dark], [50, 30, 13, c.dark], [0, 40, 16, c.mid]].forEach(function (l) {
        out += '<g transform="translate(50 72) rotate(' + l[0] + ')"><path d="' + leafD(l[1], l[2]) + '" fill="' + l[3] + '"/>';
        [-0.3, -0.5, -0.7].forEach(function (f) {
          var y = r(l[1] * f);
          out += '<path d="M0 ' + y + 'L' + r(l[2] * 0.95) + ' ' + r(y - 4) + 'M0 ' + y + 'L' + r(-l[2] * 0.95) + ' ' + r(y - 4) + '" stroke="hsl(' + e.hue + ',16%,91%)" stroke-width="2.4" stroke-linecap="round"/>';
        });
        out += '<path d="M0 -2V' + r(-l[1] * 0.9) + '" stroke="rgba(255,255,255,0.35)" stroke-width="1"/></g>';
      });
      return out;
    },
    spear: function (e, c) {
      var out = '';
      [[-24, 44, 5.5, c.dark], [24, 44, 5.5, c.dark], [-12, 52, 6, c.mid], [12, 52, 6, c.mid], [0, 58, 6.5, c.light]].forEach(function (l) {
        out += '<g transform="translate(50 74) rotate(' + l[0] + ')"><path d="' + leafD(l[1], l[2]) + '" fill="' + l[3] + '" stroke="hsl(' + (e.hue + 28) + ',48%,62%)" stroke-width="1"/>' +
          '<path d="M0 -4V' + r(-l[1] * 0.8) + '" stroke="rgba(255,255,255,0.25)" stroke-width="1.2"/></g>';
      });
      return out;
    },
    rosette: function (e, c) {
      var out = '';
      var ring = function (angles, len, wid, fill) {
        angles.forEach(function (a) {
          out += leaf(50, 70, a, len, wid, fill, false);
        });
      };
      ring([-78, -52, -26, 0, 26, 52, 78], 30, 7, c.dark);
      ring([-65, -39, -13, 13, 39, 65], 26, 6.5, c.mid);
      ring([-40, -14, 14, 40], 20, 5.5, c.light);
      ring([-18, 0, 18], 14, 4.5, c.pale);
      return out;
    },
    cactus: function (e, c) {
      var out = '<path d="M31 56v-9a4 4 0 0 1 8 0v9a8 8 0 0 0 8 8" stroke="' + c.mid + '" stroke-width="7" fill="none" stroke-linecap="round" stroke-linejoin="round"/>' +
        '<path d="M69 54v-12a4 4 0 0 0-8 0v14a8 8 0 0 1-8 8" stroke="' + c.mid + '" stroke-width="7" fill="none" stroke-linecap="round" stroke-linejoin="round"/>' +
        '<rect x="41" y="26" width="18" height="50" rx="9" fill="' + c.mid + '"/>' +
        '<path d="M46 32v40M50 30v44M54 32v40" stroke="' + c.light + '" stroke-width="1.2" stroke-linecap="round" opacity="0.7"/>';
      [[44, 38], [56, 44], [45, 52], [55, 60], [47, 66]].forEach(function (p) {
        out += '<circle cx="' + p[0] + '" cy="' + p[1] + '" r="0.9" fill="rgba(255,255,255,0.75)"/>';
      });
      out += '<circle cx="50" cy="25" r="3.4" fill="#ee9db6"/><circle cx="50" cy="25" r="1.3" fill="#f6d36a"/>';
      return out;
    },
    palm: function (e, c) {
      var out = '<path d="M50 74C50 62 52 50 50 40" stroke="hsl(30,28%,48%)" stroke-width="3.6" stroke-linecap="round" fill="none"/>';
      [[-78, 34, 7, c.dark], [78, 34, 7, c.dark], [-52, 36, 7.5, c.mid], [52, 36, 7.5, c.mid], [-24, 36, 7, c.light], [24, 36, 7, c.light], [0, 30, 6, c.light]].forEach(function (l) {
        out += leaf(50, 42, l[0], l[1], l[2], l[3], true);
      });
      return out;
    },
    fern: function (e, c) {
      var out = '';
      [[-62, c.dark], [62, c.dark], [-34, c.mid], [34, c.mid], [0, c.light]].forEach(function (f) {
        var a = f[0];
        out += '<path d="M50 74Q' + r(50 + a * 0.2) + ' 56 ' + r(50 + Math.sin(a * Math.PI / 180) * 38) + ' ' + r(74 - Math.cos(a * Math.PI / 180) * 38) + '" stroke="' + f[1] + '" stroke-width="1" fill="none"/>';
        for (var i = 1; i <= 6; i++) {
          var t = i / 6.4;
          var ang = a * (1 + 0.45 * t);
          var d = 38 * t;
          var x = 50 + Math.sin(ang * Math.PI / 180) * d;
          var y = 74 - Math.cos(ang * Math.PI / 180) * d;
          var s = 12 * (1.1 - t * 0.55);
          out += leaf(x, y, ang - 62, s, 3.8, f[1], false) + leaf(x, y, ang + 62, s, 3.8, f[1], false);
        }
      });
      return out;
    },
    flower: function (e, c) {
      var out = '';
      [[50, 74, -58, 22, 9, c.dark], [50, 74, 58, 22, 9, c.dark], [50, 74, -28, 25, 10, c.mid], [50, 74, 28, 25, 10, c.mid]].forEach(function (l) {
        out += leaf(l[0], l[1], l[2], l[3], l[4], l[5], true);
      });
      var petal = e.petal || '#e9a7c5';
      [[36, 44], [50, 33], [65, 46]].forEach(function (p) {
        out += '<path d="M50 74Q' + p[0] + ' 62 ' + p[0] + ' ' + (p[1] + 4) + '" stroke="' + c.dark + '" stroke-width="1.6" fill="none" stroke-linecap="round"/>';
        for (var i = 0; i < 5; i++) {
          var a = i * 72 - 90;
          out += '<circle cx="' + r(p[0] + Math.cos(a * Math.PI / 180) * 5.4) + '" cy="' + r(p[1] + Math.sin(a * Math.PI / 180) * 5.4) + '" r="4.3" fill="' + petal + '" stroke="rgba(0,0,0,0.10)" stroke-width="0.6"/>';
        }
        out += '<circle cx="' + p[0] + '" cy="' + p[1] + '" r="2.6" fill="#f2cf63"/>';
      });
      return out;
    },
    vine: function (e, c) {
      var out = '';
      [[50, 74, 50, 38, 16, 40, 18, 80], [50, 74, 50, 38, 84, 40, 82, 80]].forEach(function (s, idx) {
        out += '<path d="M' + s[0] + ' ' + s[1] + 'C' + s[2] + ' ' + s[3] + ' ' + s[4] + ' ' + s[5] + ' ' + s[6] + ' ' + s[7] + '" stroke="' + c.dark + '" stroke-width="1.6" fill="none" stroke-linecap="round"/>';
        for (var i = 1; i <= 8; i++) {
          var t = i / 8.3;
          var u = 1 - t;
          var x = u * u * u * s[0] + 3 * u * u * t * s[2] + 3 * u * t * t * s[4] + t * t * t * s[6];
          var y = u * u * u * s[1] + 3 * u * u * t * s[3] + 3 * u * t * t * s[5] + t * t * t * s[7];
          var side = i % 2 ? 1 : -1;
          out += leaf(x, y, (idx ? 90 : -90) + side * 55, 11, 5.2, i % 3 ? c.mid : c.light, true);
        }
      });
      return out;
    },
    round: function (e, c) {
      var out = '<path d="M50 74V36" stroke="' + c.dark + '" stroke-width="2.4" stroke-linecap="round"/>';
      [[50, 66, 0], [50, 56, 1], [50, 46, 0], [50, 38, 1]].forEach(function (l, i) {
        var f = i % 2 ? c.light : c.mid;
        out += '<ellipse cx="' + (l[0] - 9) + '" cy="' + l[1] + '" rx="9" ry="6.2" transform="rotate(-18 ' + (l[0] - 9) + ' ' + l[1] + ')" fill="' + f + '" stroke="' + c.dark + '" stroke-opacity="0.25" stroke-width="0.8"/>' +
          '<ellipse cx="' + (l[0] + 9) + '" cy="' + (l[1] - 3) + '" rx="9" ry="6.2" transform="rotate(18 ' + (l[0] + 9) + ' ' + (l[1] - 3) + ')" fill="' + c.mid + '" stroke="' + c.dark + '" stroke-opacity="0.25" stroke-width="0.8"/>';
      });
      out += '<ellipse cx="50" cy="32" rx="8" ry="5.4" fill="' + c.light + '"/>';
      return out;
    },
    herb: function (e, c) {
      var out = '';
      [[-38, 36], [-24, 44], [-10, 50], [4, 52], [18, 48], [32, 42], [44, 34]].forEach(function (s, i) {
        var a = s[0];
        var len = s[1];
        var tx = 50 + Math.sin(a * Math.PI / 180) * len;
        var ty = 74 - Math.cos(a * Math.PI / 180) * len;
        out += '<path d="M50 74L' + r(tx) + ' ' + r(ty) + '" stroke="' + c.dark + '" stroke-width="1.3" stroke-linecap="round"/>';
        for (var k = 1; k <= 4; k++) {
          var t = k / 4.4;
          var x = 50 + (tx - 50) * t;
          var y = 74 + (ty - 74) * t;
          out += leaf(x, y, a - 55, 8.5, 3.6, i % 2 ? c.mid : c.light, false) + leaf(x, y, a + 55, 8.5, 3.6, i % 2 ? c.light : c.mid, false);
        }
        out += '<circle cx="' + r(tx) + '" cy="' + r(ty) + '" r="' + (e.petal ? 2.6 : 2) + '" fill="' + (e.petal || c.pale) + '"/>';
      });
      return out;
    },
    grass: function (e, c) {
      var out = '';
      [-52, -38, -24, -11, 0, 11, 24, 38, 52].forEach(function (a, i) {
        var dx = a * 0.9;
        var col = i % 2 ? c.mid : c.dark;
        out += '<path d="M50 74Q' + r(50 + dx * 0.15) + ' ' + r(52 - Math.abs(a) * 0.1) + ' ' + r(50 + dx) + ' ' + r(44 + Math.abs(a) * 0.55) + '" stroke="' + col + '" stroke-width="3.2" fill="none" stroke-linecap="round"/>' +
          '<path d="M50 72Q' + r(50 + dx * 0.15) + ' ' + r(52 - Math.abs(a) * 0.1) + ' ' + r(50 + dx * 0.96) + ' ' + r(46 + Math.abs(a) * 0.55) + '" stroke="' + c.pale + '" stroke-width="0.9" fill="none" stroke-linecap="round" opacity="0.8"/>';
      });
      return out;
    }
  };

  function pot(clay) {
    var body = clay ? '#d9a483' : '#f3f0ea';
    var rim = clay ? '#e7b999' : '#faf8f4';
    return '<ellipse cx="50" cy="94.6" rx="21" ry="2.6" fill="rgba(0,0,0,0.12)"/>' +
      '<path d="M33.5 75h33l-3.6 17.6a3 3 0 0 1-2.9 2.4H40a3 3 0 0 1-2.9-2.4z" fill="' + body + '"/>' +
      '<path d="M54 75h12.5l-3.6 17.6a3 3 0 0 1-2.9 2.4H51z" fill="rgba(0,0,0,0.07)"/>' +
      '<rect x="30.5" y="70.5" width="39" height="6.5" rx="3.2" fill="' + rim + '" stroke="rgba(0,0,0,0.08)" stroke-width="0.6"/>';
  }

  function drawEntry(entry) {
    var c = tones(entry.hue);
    var draw = SHAPES[entry.shape] || SHAPES.broad;
    return '<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 100 100" preserveAspectRatio="xMidYMid slice" focusable="false" aria-hidden="true">' +
      '<rect width="100" height="100" fill="' + hsl(entry.hue, 14, 92) + '"/>' +
      '<circle cx="50" cy="46" r="36" fill="' + hsl(entry.hue, 20, 86) + '" opacity="0.6"/>' +
      draw(entry, c) + pot(entry.pot === 'clay') + '</svg>';
  }

  // SVG-картинка по ссылке { kind: 'lib', id }; неизвестный id заменяется подбором по названию
  function svg(ref, name) {
    var entry = ref && ref.kind === 'lib' ? find(ref.id) : null;
    if (!entry) {
      entry = find(match(name).id);
    }
    return drawEntry(entry);
  }

  function title(ref) {
    var entry = ref && ref.kind === 'lib' ? find(ref.id) : null;
    return entry ? entry.title : '';
  }

  function add(entry) {
    if (entry && entry.id && entry.shape && entry.keys && !find(entry.id)) {
      LIBRARY.push(entry);
    }
  }

  window.ModoPlantArt = {
    library: LIBRARY,
    groups: GROUPS,
    defaultId: DEFAULT_ID,
    match: match,
    find: find,
    svg: svg,
    title: title,
    add: add,
    norm: norm
  };
})();
