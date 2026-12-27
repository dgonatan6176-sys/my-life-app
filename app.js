(function () {
  'use strict';

  var tabbarInner = document.querySelector('.tabbar-inner');
  var tabs = Array.prototype.slice.call(document.querySelectorAll('.tab'));
  // В нижней панели только постоянные разделы; остальные модули открываются из бокового меню
  var barTabs = tabs.filter(function (tab) {
    return tabbarInner.contains(tab);
  });
  var screens = Array.prototype.slice.call(document.querySelectorAll('.screen'));

  // Показывает экран с указанным именем и подсвечивает нужную вкладку
  function showScreen(name) {
    var index = -1;

    tabs.forEach(function (tab) {
      var isActive = tab.getAttribute('data-tab') === name;
      tab.classList.toggle('is-active', isActive);
      if (isActive) {
        tab.setAttribute('aria-current', 'page');
        index = barTabs.indexOf(tab);
      } else {
        tab.removeAttribute('aria-current');
      }
    });

    screens.forEach(function (screen) {
      var isTarget = screen.getAttribute('data-screen') === name;
      var entering = isTarget && screen.hidden;
      screen.hidden = !isTarget;
      if (isTarget) {
        screen.scrollTop = 0;
        if ((entering || !screen.dataset.visited) && window.matchMedia && window.matchMedia('(prefers-reduced-motion: no-preference)').matches) {
          screen.dataset.visited = '1';
          window.requestAnimationFrame(function () {
            if (screen.hidden || !screen.animate) return;
            var items = screen.querySelectorAll('#dayboard > *, #home-cards > *, #plants-list > *, #habits-list > *, #tasks-list > *, #fin-list > *, .pref');
            Array.from(items).slice(0, 7).forEach(function (item, index) {
              item.animate([{opacity:0,translate:'0 10px'}, {opacity:1,translate:'0 0'}],
                {duration:240,delay:24*index,easing:'cubic-bezier(.2,.76,.22,1)',fill:'backwards'});
            });
          });
        }
      }
    });

    // Двигаем капсулу под активную вкладку; если открыт модуль из меню — капсулу прячем
    tabbarInner.classList.toggle('no-active', index < 0);
    tabbarInner.style.setProperty('--i', Math.max(index, 0));
  }

  tabs.forEach(function (tab) {
    tab.addEventListener('click', function () {
      showScreen(tab.getAttribute('data-tab'));
    });
  });

  // Отключаем масштабирование жестом «щипок» в Safari
  ['gesturestart', 'gesturechange', 'gestureend'].forEach(function (eventName) {
    document.addEventListener(eventName, function (event) {
      event.preventDefault();
    });
  });

  showScreen('home');
})();
