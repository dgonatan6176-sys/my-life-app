(function () {
  'use strict';
  const dateKey = d => [d.getFullYear(),String(d.getMonth()+1).padStart(2,'0'),String(d.getDate()).padStart(2,'0')].join('-');
  const noon = key => new Date(key+'T12:00:00');
  const inRange = (date,a,b) => date >= a && date <= b;
  const money = n => (n/100).toLocaleString('ru-RU',{minimumFractionDigits:n%100?2:0,maximumFractionDigits:2})+' ₽';
  const short = key => noon(key).toLocaleDateString('ru-RU',{day:'numeric',month:'short'});
  const percent = (n,total) => total ? Math.round(100*n/total)+'%' : '—';
  function report(name,items,a,b,today,model) {
    const within = key => inRange(key,a,b);
    const rows = [];
    if (name==='finance') {
      let income=0,expense=0;
      const days = new Map();
      for (const op of items) {
        if (!within(op.date)) continue;
        const day = days.get(op.date)||{income:0,expense:0};
        day[op.type]+=op.amount;
        days.set(op.date,day);
        if (op.type==='income') income+=op.amount;
        else expense+=op.amount;
      }
      for (const key of [...days.keys()].sort().reverse()) {
        const d=days.get(key);
        rows.push([key.split('-').reverse().join('.'),money(d.income-d.expense),d.income,d.expense]);
      }
      return {value:money(income-expense),caption:'Итог за период',pairs:[['Доходы',income],['Расходы',expense]],rows};
    }
    if(name==='growth'){
      const sessions=items.filter(r=>r.kind==='workout'&&within(r.date));
      const total=k=>sessions.reduce((sum,r)=>sum+Number(r[k]||0),0);
      sessions.sort((x,y)=>y.date.localeCompare(x.date));
      return {value:total('minutes')+' мин',caption:'Время тренировок',pairs:[['Занятия',sessions.length],['Дни',new Set(sessions.map(r=>r.date)).size]],
        rows:sessions.map(r=>[short(r.date)+' · '+r.title,r.minutes+' мин',0,0])};
    }
    let first=0,second=0;
    for (const item of items) {
      let x=0,y=0;
      if (name==='habits') {
        const start=model?item.start:dateKey(new Date(item.createdAt));
        for (let d=noon(start>a?start:a); dateKey(d)<=b; d.setDate(d.getDate()+1)) {
          const key=dateKey(d);
          const p=model?model.progress(item,key):{count:Number(!!item.done[key]),total:1};
          x+=p.count;
          y+=p.total-p.count;
        }
        if (x+y) rows.push([item.title||item.name,x+' из '+(x+y),x,y]);
      } else if (name==='planner') {
        x=Number(!!item.done && !!item.doneAt && within(dateKey(new Date(item.doneAt))));
        y=Number(!item.done && item.due<today && within(item.due));
        if (x+y) rows.push([item.title,x?'Готово':'Просрочено',x,y]);
      } else {
        x=item.waterings.filter(r=>within(r.date)).length;
        y=item.feedings.filter(r=>within(r.date)).length;
        if (x+y) rows.push([item.name,x+' / '+y,x,y]);
      }
      first+=x;second+=y;
    }
    if (name==='habits') return {value:percent(first,first+second),caption:'Отметки по плану',pairs:[['Отметки',first],['Без отметки',second]],rows};
    if (name==='planner') return {value:String(first),caption:'Завершено за период',pairs:[['Готово',first],['Просрочено',second]],rows};
    return {value:String(first+second),caption:'События ухода',pairs:[['Поливы',first],['Подкормки',second]],rows};
  }
  if (typeof document==='undefined') {module.exports=report;return;}
  const by = id => document.getElementById('stats-'+id);
  const panel=document.getElementById('screen-analytics');
  const modules=[
    ['finance','Финансы','ModoFinance','По дням · доходы и расходы. Учитываются только записанные операции.'],
    ['habits','Привычки','ModoHabits','Отметки по расписанию, включая сегодняшний день, если он входит в период.'],
    ['planner','Планер','ModoPlanner','Готовые задачи — по дате завершения. Просроченные — открытые задачи, срок которых попал в период и уже прошёл.'],
    ['growth','Тренировки','ModoGrowth','Продолжительность и дни занятий за период.'],
    ['plants','Растения','ModoGarden','Поливы / подкормки по растениям.']
  ];
  function el(tag,cls,text) {
    const node=document.createElement(tag);
    node.className=cls;
    if (text!==undefined) node.textContent=text;
    return node;
  }
  function bars(x,y,max) {
    const bar=el('span','stat-bars');
    bar.setAttribute('aria-hidden','true');
    for (const amount of [x,y]) {
      const strip=el('i','');
      strip.style.width=(max?100*amount/max:0)+'%';
      bar.append(strip);
    }
    return bar;
  }
  function card([name,title,,hint],data,expanded) {
    const box=el('details','glass-card stat-'+name);
    box.dataset.module=name;
    const head=el('summary','');
    head.append(el('span','card-title',title));
    box.append(head);
    if (!data) {
      head.append(el('span','card-text','Данные недоступны'));
      box.append(el('p','card-text','Проверь подключение и открой раздел ещё раз.'));
      return box;
    }
    box.open=expanded.has(name);
    head.append(el('strong','',data.value),el('span','card-text',data.caption));
    const [x,y]=data.pairs.map(p=>p[1]);
    const labels=el('span','stat-labels');
    data.pairs.forEach(([label,n])=>{
      const part=el('span','',label);
      part.append(el('b','',name==='finance'?money(n):String(n)));
      labels.append(part);
    });
    if(name!=='growth')head.append(bars(x,y,x+y));
    head.append(labels);
    box.append(el('p','card-text',hint));
    const max=data.rows.reduce((m,r)=>Math.max(m,r[2]+r[3]),0);
    for (const [label,value,a,b] of data.rows) {
      const row=el('div','stat-row');
      row.append(el('span','',label),el('span','',value));
      if (name==='finance') row.append(bars(a,b,max),el('small','', 'Доходы '+money(a)+' · Расходы '+money(b)));
      box.append(row);
    }
    if (!data.rows.length) box.append(el('p','card-text','За этот период записей нет.'));
    return box;
  }
  let mode='week',ticket=0,last='';
  async function render() {
    if (panel.hidden) return;
    const id=++ticket;
    const now=new Date(),today=dateKey(now);
    now.setDate(now.getDate()-6);
    let a=mode==='week'?dateKey(now):today.slice(0,8)+'01',b=today;
    by('from').max=by('to').max=today;
    if (mode==='custom') {
      a=by('from').value;b=by('to').value;
    } else {
      by('from').value=a;by('to').value=b;
    }
    const out=by('output');
    if (!a||!b||a>b||b>today||a.length!==10||b.length!==10) {
      by('period').textContent='Выбери даты по сегодня включительно.';
      last='';out.replaceChildren();return;
    }
    by('period').textContent=(a.slice(0,4)===b.slice(0,4)?short(a):short(a)+' '+a.slice(0,4))+' — '+short(b)+' '+b.slice(0,4);
    const scope=by('scope').value;
    const results=await Promise.all(modules.map(async ([name,,source])=>{
      try {
        const repo=source&&window[source];
        if (!repo && name==='growth')return null;
        if (!repo && scope==='shared') return 'local';
        const result=await (repo?repo.view():window.ModoData.view(name));
        if (!['ok','absent'].includes(result.status)) return null;
        const items=result.items.filter(r=>!repo||scope==='all'||r.scope===scope);
        return report(name,items,a,b,today,repo?.model);
      } catch {return null;}
    }));
    if (id!==ticket) return;
    const stamp=JSON.stringify(results);
    if(stamp===last) return;
    last=stamp;
    const expanded=new Set([...out.querySelectorAll('details[open]')].map(n=>n.dataset.module));
    out.replaceChildren(...modules.map((m,i)=>results[i]==='local'?null:card(m,results[i],expanded)).filter(Boolean));
  }
  by('tabs').onclick=e=>{
    const button=e.target.closest('button');
    if (!button) return;
    mode=button.value;
    for (const btn of by('tabs').children) {
      btn.classList.toggle('is-active',btn===button);
      btn.setAttribute('aria-pressed',String(btn===button));
    }
    by('dates').hidden=mode!=='custom';
    render();
  };
  for (const key of ['scope','from','to']) by(key).onchange=render;
  document.querySelector('[data-tab="analytics"]').addEventListener('click',render);
  for (const key of ['finance','habits','planner','plants','growth']) window.addEventListener('modo-'+key+'-change',render);
  document.addEventListener('visibilitychange',()=>{if (!document.hidden) render();});
})();
