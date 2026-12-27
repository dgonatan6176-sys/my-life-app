(function () {
  'use strict';

  var tabbarInner = document.querySelector('.tabbar-inner');
  var tabs = Array.prototype.slice.call(document.querySelectorAll('.tab'));
  // В нижней панели только постоянные разделы; остальные модули открываются из бокового меню
  var barTabs = tabs.filter(function (tab) {
    return tabbarInner.contains(tab);
  });
  var screens = Array.prototype.slice.call(document.querySelectorAll('.screen'));

  function reveal(screen) {
    if (!screen.animate) return;
    const start = performance.now();
    const seen = new WeakSet();
    const selector = '#dayboard > *, #home-cards > :not(#dayboard), #plants-list > *, #habits-list > *, #tasks-list > *, #fin-list > *, .pref, #cal-content > *, #lib-content > *, #grow-content > *, #fin-summary, #fin-chart, .screen-header + div:not(#home-cards)';
    function paint() {
      if (screen.hidden) return;
      const nodes = Array.from(screen.querySelectorAll(selector)).filter(el=>!el.hidden && !el.parentElement.closest(selector)).slice(0,9);
      nodes.forEach((el,i)=>{
        if(seen.has(el))return;
        seen.add(el);
        const elapsed=performance.now()-start;
        if(elapsed>570+i*68)return;
        const fx=el.animate([
          {opacity:0,translate:'0 46px',scale:.91},
          {opacity:1,translate:'0 -4px',scale:1.012,offset:.72},
          {opacity:1,translate:'0 0',scale:1}
        ],{duration:580,delay:60+i*68,easing:'cubic-bezier(.22,.75,.31,1)',fill:'backwards'});
        fx.currentTime=elapsed;
      });
    }
    const observer=new MutationObserver(paint);
    observer.observe(screen,{subtree:true,childList:true});
    setTimeout(()=>observer.disconnect(),920);
    requestAnimationFrame(paint);
  }
  document.addEventListener('pointerdown',function(e){
    if(!e.isPrimary || e.button!==0 || !window.matchMedia || !matchMedia('(prefers-reduced-motion:no-preference)').matches)return;
    const button=e.target.closest('button:enabled,summary,[role=button]');
    if(!button || !button.animate || button.closest('dialog'))return;
    const ring=document.createElement('i');
    ring.setAttribute('aria-hidden','true');
    ring.style.cssText='position:fixed;z-index:2147483646;pointer-events:none;width:52px;height:52px;border-radius:50%;border:2px solid currentColor;background:color-mix(in srgb,currentColor 12%,transparent);left:'+(e.clientX-26)+'px;top:'+(e.clientY-26)+'px';
    document.body.appendChild(ring);
    const fx=ring.animate([{scale:.22,opacity:.48},{scale:1.7,opacity:0}],{duration:480,easing:'ease-out'});
    fx.onfinish=fx.oncancel=()=>ring.remove();
  },{passive:true,capture:true});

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
          reveal(screen);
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
  // Keep one history level for a module and one per open overlay.
  function installBackNavigation() {
    const home = tabs.find(t => t.dataset.tab === 'home');
    const sheet = document.getElementById('sheet');
    const marker = 'modoStagingNav';
    const current = () => screens.find(s => !s.hidden)?.dataset.screen || 'home';
    const dialogs = () => Array.from(document.querySelectorAll('dialog[open]'));
    const depth = () => Number(current() !== 'home') + dialogs().length + Number(sheet && !sheet.hidden);
    const entry = () => history.state?.[marker];
    const state = (level, page) => ({[marker]: {level, page}});
    let moving = false;
    function sync() {
      if (moving || !entry()) return;
      const target = depth();
      let level = entry().level;
      const page = current();
      if (level > target) {
        moving = true;
        history.go(target - level);
        return;
      }
      while (level < target) history.pushState(state(++level, page), '');
      if (entry().page !== page) history.replaceState(state(level, page), '');
    }
    function closeTop() {
      const open = dialogs();
      const last = open[open.length - 1];
      if (last) {
        if (last.requestClose) last.requestClose();
        else if (last.dispatchEvent(new Event('cancel', {cancelable:true})) && last.open) last.close();
      } else if (sheet && !sheet.hidden) sheet.click();
      else home.click();
    }
    if (!entry()) history.replaceState(state(0, 'home'), '');
    window.addEventListener('popstate', () => {
      const next = entry();
      if (!next) { moving = false; return; }
      if (!moving) {
        if (next.level < depth()) closeTop();
        else if (next.level === 1 && depth() === 0 && next.page !== 'home') {
          tabs.find(t => t.dataset.tab === next.page)?.click();
        }
      }
      moving = false;
      sync();
    });
    const observer = new MutationObserver(sync);
    observer.observe(document.body, {subtree:true,attributes:true,attributeFilter:['open']});
    for (const node of screens.concat(sheet || [])) observer.observe(node, {attributes:true,attributeFilter:['hidden']});
    sync();
  }
  installBackNavigation();
})();
