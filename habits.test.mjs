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
