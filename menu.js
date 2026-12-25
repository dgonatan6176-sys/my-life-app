(function () {
  'use strict';

  // Боковое меню модулей. Ничего не знает о самих модулях:
  // пункты берутся из разметки (.drawer-item), переходы делает app.js.
  var drawer = document.getElementById('drawer');
  var backdrop = document.getElementById('drawer-backdrop');
  var openBtn = document.getElementById('menu-open');
  var closeBtn = document.getElementById('menu-close');
  if (!drawer || !backdrop || !openBtn || !closeBtn) {
    return;
  }

  var isOpen = false;
  var hideTimer = null;
  var items = Array.prototype.slice.call(drawer.querySelectorAll('.drawer-item'));

  function setItemsFocusable(on) {
    items.concat([closeBtn,document.getElementById('drawer-profile')],Array.from(drawer.querySelectorAll('.dock-extra'))).forEach(function (el) {
      el.tabIndex = on && !el.hidden ? 0 : -1;
    });
  }

  function open() {
    if (isOpen) {
      return;
    }
    isOpen = true;
    clearTimeout(hideTimer);
    backdrop.hidden = false;
    drawer.setAttribute('aria-hidden', 'false');
    openBtn.setAttribute('aria-expanded', 'true');
    setItemsFocusable(true);
    // Кадр на применение начального состояния, чтобы сработала анимация
    requestAnimationFrame(function () {
      requestAnimationFrame(function () {
        if (!isOpen) {
          return;
        }
        document.body.classList.add('menu-open');
        // Фокус переносим, когда панель уже видима: на скрытый элемент браузер его не отдаёт
        closeBtn.focus({ preventScroll: true });
      });
    });
  }

  function close(returnFocus) {
    if (!isOpen) {
      return;
    }
    isOpen = false;
    document.body.classList.remove('menu-open');
    drawer.setAttribute('aria-hidden', 'true');
    openBtn.setAttribute('aria-expanded', 'false');
    setItemsFocusable(false);
    hideTimer = setTimeout(function () {
      if (!isOpen) {
        backdrop.hidden = true;
      }
    }, 320);
    if (returnFocus) {
      openBtn.focus({ preventScroll: true });
    }
  }

  openBtn.addEventListener('click', open);
  closeBtn.addEventListener('click', function () {
    close(true);
  });
  backdrop.addEventListener('click', function () {
    close(true);
  });
  items.forEach(function (item) {
    item.addEventListener('click', function () {
      close(false);
    });
  });
  // Переход через нижнюю панель или карточки Главной тоже закрывает меню
  Array.prototype.slice.call(document.querySelectorAll('.tabbar .tab')).forEach(function (tab) {
    tab.addEventListener('click', function () {
      close(false);
    });
  });
  document.addEventListener('keydown', function (event) {
    if (event.key === 'Escape' && isOpen) {
      close(true);
    }
  });

  // Свайп влево по меню закрывает его
  var startX = null;
  drawer.addEventListener('touchstart', function (event) {
    startX = event.touches.length === 1 ? event.touches[0].clientX : null;
  }, { passive: true });
  drawer.addEventListener('touchend', function (event) {
    if (startX !== null && event.changedTouches.length && startX - event.changedTouches[0].clientX > 60) {
      close(true);
    }
    startX = null;
  }, { passive: true });
})();
