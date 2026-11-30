(function () {
  'use strict';

  var tabbarInner = document.querySelector('.tabbar-inner');
  var tabs = Array.prototype.slice.call(document.querySelectorAll('.tab'));
  var screens = Array.prototype.slice.call(document.querySelectorAll('.screen'));

  // Показывает экран с указанным именем и подсвечивает нужную вкладку
  function showScreen(name) {
    var index = 0;

    tabs.forEach(function (tab, i) {
      var isActive = tab.getAttribute('data-tab') === name;
      tab.classList.toggle('is-active', isActive);
      if (isActive) {
        tab.setAttribute('aria-current', 'page');
        index = i;
      } else {
        tab.removeAttribute('aria-current');
      }
    });

    screens.forEach(function (screen) {
      var isTarget = screen.getAttribute('data-screen') === name;
      screen.hidden = !isTarget;
      if (isTarget) {
        screen.scrollTop = 0;
      }
    });

    // Двигаем стеклянную капсулу под активную вкладку
    tabbarInner.style.setProperty('--i', index);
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
