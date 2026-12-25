import {test} from 'node:test'
import assert from 'node:assert/strict'
import {progress,streak,plan,restoreBody,versionLabel} from './habit-model.js'
import {reconcile} from './pilot/sync.js'
const habit={start:'2026-12-11',title:'Чтение','s2026-12-11':'12345/2'}
const friday={'m2026-12-11_1':true,'m2026-12-11_2':true}
const monday={'m2026-12-14_1':true,'m2026-12-14_2':true}
test('two scheduled slots are independent and required',()=>{
  const body={...habit,...friday}
  assert.equal(progress(body,habit.start).complete,true)
  body['m2026-12-11_1']=false
  assert.equal(progress(body,habit.start).complete,false)
  assert.equal(progress(body,habit.start).count,1)
  assert.equal(progress(body,'2026-12-10').total,0)
})
test('weekends and today do not interrupt a streak, a missed scheduled day does',()=>{
  assert.equal(streak({...habit,...friday},'2026-12-13'),1)
  assert.equal(streak({...habit,...friday},'2026-12-14'),1)
  assert.equal(streak({...habit,...friday},'2026-12-15'),0)
  assert.equal(streak({...habit,...friday,...monday},'2026-12-15'),2)
})
test('schedule changes do not recalculate earlier dates',()=>{
  const body={...habit,...friday,'s2026-12-14':'135/3'}
  assert.equal(progress(body,habit.start).total,2)
  assert.equal(progress(body,'2026-12-14').total,3)
  assert.equal(progress(body,'2026-12-15').total,0)
  assert.equal(plan(body,'2026-12-16'),'135/3')
})
test('two clients updating separate slots retain both marks',()=>{
  const r={base:{body:habit,version:1,deleted_at:null},body:{...habit,'m2026-12-11_1':true},deleted:null}
  reconcile(r,{body:{...habit,'m2026-12-11_2':true},version:2,deleted_at:null})
  assert.equal(progress(r.body,habit.start).complete,true)
  assert.equal(r.conflict,null)
})
test('matching marks do not duplicate progress',()=>{
  const body={...habit,'m2026-12-11_1':true}
  const r={base:{body:habit,version:1,deleted_at:null},body,deleted:null}
  reconcile(r,{body,version:2,deleted_at:null})
  assert.equal(progress(r.body,habit.start).count,1)
  assert.equal(r.conflict,null)
})
test('conflicting schedules and concurrent deletion require a decision',()=>{
  for(const deleted_at of [null,'2026-12-11']){
    const r={base:{body:habit,version:1,deleted_at:null},body:{...habit,'s2026-12-14':'135/1'},deleted:null}
    const remote={body:deleted_at?habit:{...habit,'s2026-12-14':'246/1'},version:2,deleted_at}
    reconcile(r,remote)
    assert.equal(r.conflict,remote)
    assert.equal(r.body['s2026-12-14'],'135/1')
  }
})
test('restoring settings preserves check-ins and logs the exact slot',()=>{
  const body=restoreBody({...habit,...friday},{...habit,title:'Книга'})
  assert.equal(body.title,'Книга')
  assert.equal(body['m2026-12-11_2'],true)
  assert.match(versionLabel({body:{...habit,'m2026-12-11_2':true}},{body:habit}),/№ 2/)
})

import {encode,decode,cachedRpc} from './plant-model.js'
const plant={name:'Фикус',image:{kind:'lib',id:'g-leaf',auto:true},createdAt:1,notes:'',waterings:[],feedings:[],reminder:'2026-12-17',reminderText:'Пересадить'}
const water={id:'a',date:'2026-12-16',note:'',createdAt:2}
test('Plant photo, access, reminder and independent care survive a round trip',()=>{
  const data={...plant,image:{kind:'photo',data:'data:image/jpeg;base64,/9j/2Q=='},waterings:[water],feedings:[{...water,fertilizer:'A'}]}
  const meta={id:'x',scope:'shared',rev:'a'}
  assert.deepEqual(decode({...encode(data),...meta}),{...data,...meta})
})
test('Concurrent plant edits merge two care events and keep photo and reminder',()=>{
  const base={version:1,deleted_at:null,body:encode(plant)}
  const r={base,deleted:null,body:encode({...plant,waterings:[water]})}
  const remote={...plant,image:{kind:'photo',data:'data:image/jpeg;base64,/9j/2Q=='},waterings:[{...water,id:'b'}]}
  reconcile(r,{version:2,deleted_at:null,body:encode(remote)})
  assert.ok(!r.conflict)
  assert.deepEqual(decode(r.body).waterings.map(x=>x.id).sort(),['a','b'])
  assert.deepEqual(r.body.image,remote.image)
  assert.equal(r.body.reminder,plant.reminder)
})
test('Concurrent plant names conflict and care removal survives unrelated changes',()=>{
  const base={version:1,deleted_at:null,body:encode({...plant,waterings:[water]})}
  const r={base,deleted:null,body:encode(plant)}
  reconcile(r,{version:2,deleted_at:null,body:{...base.body,title:'Б'}})
  assert.equal(decode(r.body).waterings.length,0)
  r.body.title='В'
  reconcile(r,{version:3,deleted_at:null,body:{...base.body,title:'Г'}})
  assert.equal(r.conflict.body.title,'Г')
})
test('Plant cache avoids photo downloads and drops rows missing from authorized response',async()=>{
  let step=0
  const rpc=cachedRpc(async(action,{p_known})=>{
    if(++step===1)return [{id:'x',version:1,body:encode(plant)}]
    if(step===2){assert.equal(p_known.x,1);return [{id:'x',version:1}]}
    if(step===3)return []
    return [{id:'x',version:1}]
  })
  await rpc('read',{})
  assert.equal((await rpc('read',{}))[0].body.title,plant.name)
  assert.deepEqual(await rpc('read',{}),[])
  await assert.rejects(rpc('read',{}),/limit/)
})

import {stats,matches} from './growth.js'
test('Diary counts entries and days separately and ignores missing mood',()=>{
  const diary=[{kind:'diary',date:'2026-12-17',mood:'4',reflection:'Прогулка'},{kind:'diary',date:'2026-12-17',mood:''}]
  assert.deepEqual(stats('diary',diary).map(x=>x[1]),[2,1,'4/5'])
  assert.ok(matches(diary[0],'ПРОГУЛ','4'))
  assert.ok(!matches(diary[0],'прогул','3'))
})
test('Reading totals use current progress without counting unfinished books as finished',()=>{
  const books=[{status:'done',page:'300'},{status:'reading',page:'200'}]
  assert.deepEqual(stats('book',books).map(x=>x[1]),[2,1,500])
})
test('Concurrent edits cannot silently merge incompatible page and length',()=>{
  const b={kind:'book',status:'reading',page:'1',total:'300',image:[]}
  const r={base:{version:1,body:b,deleted_at:null},body:{...b,page:'250'},deleted:null}
  reconcile(r,{version:2,body:{...b,total:'150'},deleted_at:null})
  assert.equal(r.conflict.version,2)
})
test('Offline diary edits preserve a photo added on another device',()=>{
  const b={kind:'diary',notes:'',image:[]}
  const r={base:{version:1,body:b,deleted_at:null},body:{...b,notes:'А'},deleted:null}
  reconcile(r,{version:2,body:{...b,image:['photo']},deleted_at:null})
  assert.deepEqual(r.body,{kind:'diary',notes:'А',image:['photo']})
})

import {selectRows,webURL,tags,linkAllowed,asFile} from './library.js'
const item={kind:'list',title:'Список',createdAt:1,modified:3,tags:['дом'],scope:'private',favorite:true,
  steps:['aaaaaaaa-aaaa-aaaa-aaaa-aaaaaaaaaaaa:Лампа'],image:['%D0%94.txt:YWJj'],category:'Покупки'}
const second={...item,kind:'note',title:'Адрес',scope:'shared',createdAt:2,modified:2,favorite:false}
test('Library searches steps, file names and tags, sorts without mutating records',()=>{
  const rows=[item,second],filters={scope:'all',query:'',sort:'title'}
  assert.equal(selectRows(rows,filters)[0],second)
  assert.equal(selectRows(rows,{...filters,sort:'createdAt'})[0],second)
  assert.equal(selectRows(rows,{...filters,sort:'modified'})[0],item)
  assert.deepEqual(selectRows(rows,{...filters,scope:'shared'}),[second])
  assert.deepEqual(selectRows(rows,{...filters,kind:'list',favorite:true,tag:'дом',query:'ЛАМПА Д.txt'}),[item])
  assert.deepEqual(tags('Дом, #дом, Дом, Уют'),['дом','уют'])
  assert.equal(rows[0],item)
})
test('Library links cannot resolve a private item in a shared card or open script URLs',()=>{
  assert.equal(linkAllowed('shared',item),false)
  assert.equal(linkAllowed('shared',second),true)
  assert.equal(linkAllowed('private',item),true)
  for(const url of ['javascript:alert(1)','data:text/html,test','file:///tmp','https://user:pass@host/'])assert.equal(webURL(url),'')
  assert.equal(webURL('https://example.org'),'https://example.org/')
})
test('Library downloads original bytes and treats HTML as download only',async()=>{
  const file=asFile(item.image[0])
  assert.equal(file.name,'Д.txt')
  assert.equal(await file.text(),'abc')
  assert.equal(asFile('example.html:YWJj').type,'application/octet-stream')
})
test('Independent checklist marks survive concurrent devices despite timestamp changes',()=>{
  const row={base:{body:item,version:1,deleted_at:null},body:{...item,modified:5,tick_a:true},deleted:null}
  reconcile(row,{version:2,body:{...item,modified:4,tick_b:true},deleted_at:null})
  assert.ok(!row.conflict && row.body.tick_a && row.body.tick_b)
})

import * as cal from './calendar.js'
test('Calendar boundaries and recurrence across months',()=>{
  assert.deepEqual(cal.period('2026-01-01','week',7),['2025-12-28','2026-01-03'])
  assert.deepEqual(cal.period('2024-02-29','list'),['2024-02-01','2024-02-29'])
  assert.ok(cal.occurs({date:'2024-02-29',rule:'yearly'},'2025-02-28'))
  assert.ok(cal.occurs({date:'2026-01-31',rule:'monthly'},'2026-02-28'))
  assert.ok(cal.occurs({date:'2026-03-28',rule:'custom',step:'2'},'2026-03-30'))
})
test('Calendar exceptions can cross months, skip and revert independently',()=>{
  const timing={date:'2026-01-31',rule:'weekly'}
  const row={timing,'x_2026-01-31':{date:'2026-02-01'},'x_2026-02-07':{skip:true}}
  const dates=['2026-01-31','2026-02-01','2026-02-07','2026-02-14']
  assert.deepEqual(cal.instances(row,dates).map(e=>e.date).sort(),[dates[1],dates[3]])
  row['x_2026-02-07']=null
  assert.equal(cal.instances(row,[dates[2]]).length,1)
})
test('Calendar scope filters and paused schedules',()=>{
  const date='2026-12-18', item={date,scope:'shared',amount:1200,category:'Кофе'}
  const data={series:[item,{...item,paused:true}],growth:[{date,scope:'private',kind:'diary',title:'День'}]}
  assert.deepEqual(cal.entries(data,[date],'shared').map(e=>e.type),['series'])
  assert.deepEqual(cal.entries(data,[date],'private').map(e=>e.type),['diary'])
})

import {advance,nextDue,allowed} from './task-tools.js'
test('Planner repeat preserves anchor, resets both lists and respects the end date',()=>{
 const t={due:'2028-01-31',done:false,checks:'+One\n-Two',subtasks:'+Three',repeat:JSON.stringify({date:'2028-01-31',rule:'monthly',until:'2028-03-31'})}
 assert.equal(advance(t),true)
 assert.equal(t.due,'2028-02-29')
 assert.equal(t.checks,'-One\n-Two')
 assert.equal(t.subtasks,'-Three')
 assert.equal(nextDue(t),'2028-03-31')
 advance(t);assert.equal(advance(t),false)
})
test('Planner calendar projects weekdays, single deadlines and past completions',()=>{
 const t={due:'2026-12-21',time:'09:15',title:'Test',scope:'shared',repeat:JSON.stringify({date:'2026-12-18',rule:'weekdays',days:'15',until:''})}
 const dates=['2026-12-18','2026-12-19','2026-12-21','2026-12-25']
 assert.equal(nextDue(t),dates[3])
 const list=cal.entries({planner:[t]},dates,'shared')
 assert.deepEqual(list.map(e=>e.done),[true,false,false])
 assert.equal(cal.displayTime(list[0].timing,{clock:'24'}),'09:15')
 assert.equal(allowed('shared',{scope:'private'}),false)
 assert.equal(allowed('private',{scope:'shared'}),true)
})
test('Planner upgrades merge independent edits and protect simultaneous schedule changes',()=>{
 const body={title:'Test',notes:'',category:'Дом',done:false,due:'2027-01-01'}
 const r={body:{...body,priority:'high'},base:{version:1,body,deleted_at:null},deleted:null}
 reconcile(r,{version:2,body:{...body,assignee:'2'},deleted_at:null})
 assert.equal(r.body.assignee,'2');assert.equal(r.body.priority,'high')
 r.body.time='10:30'
 reconcile(r,{version:3,body:{...body,assignee:'2',due:'2027-01-03'},deleted_at:null})
 assert.equal(r.conflict.version,3)
})

test('Calendar and task progress exclude habits',()=>{
 const day='2026-12-18'
 const p=cal.dayProgress([{due:day,done:true},{due:'2026-12-17'},{due:'2026-12-19',repeat:JSON.stringify({date:day,rule:'daily'})}],
 day)
 assert.deepEqual(p,{done:2,total:2})
 assert.deepEqual(cal.entries({habits:[{start:day,title:'Read'}]},[day],'all',{model:{progress:()=>({total:1})}}),[])
})
test('Seven-day activity excludes other records and future workouts',()=>{
 const session={kind:'workout',date:'2026-12-31',minutes:'30'}
 const w=cal.trainingWeek([session,session,{...session,kind:'diary'},{...session,date:'2027-01-06'},{...session,date:'2026-12-29'}],'2027-01-05')
 assert.equal(w.minutes,60);assert.equal(w.sessions,2)
 assert.equal(w.days[1].minutes,60)
})
test('Home agenda drops past events and completed tasks, respects exceptions and horizon',()=>{
 const day='2026-12-18'
 const timing={date:day,mode:'time',from:'08:00',to:'09:00',rule:'daily'}
 const items=cal.upcoming({calendar:[{title:'Event',kind:'event',timing,'x_2026-12-19':{skip:true}}],
 planner:[{title:'Done',due:day,done:true},{title:'Call',due:day,time:'12:00'}],
 series:[{date:day,paused:true},{date:'2026-12-25',category:'Other',amount:100}]},day,'10:00')
 assert.deepEqual(items.map(x=>x.date),[day,'2026-12-20','2026-12-21'])
 assert.equal(items[0].title,'Call')
})
