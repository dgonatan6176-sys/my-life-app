import {merge} from './planner.mjs'

// A row is also its durable outbox. Only one immutable request per task can be in flight.
const taskExtra=['time','priority','assignee','repeat','checks','subtasks','links']
const fields = ['title','due','notes','category','done']
const moneyFields=['type','amount','category','date','notes']
const planFields=['amount','category','date','notes','due','offset','archived']
function equalField(a,b) {
  if(Array.isArray(a)||Array.isArray(b))return Array.isArray(a)&&Array.isArray(b)&&a.length===b.length&&a.every((v,i)=>equalField(v,b[i]))
  if(a===b)return true
  return !!a && !!b && typeof a==='object' && typeof b==='object' &&
    Object.keys(a).length===Object.keys(b).length && Object.keys(a).every(k=>a[k]===b[k])
}
const structured=body=>'image' in body||'timing' in body
function diff(a,b) {
  if(structured(a)){
    const patch={}
    for(const k of new Set([...Object.keys(a),...Object.keys(b)])){
      if(!equalField(a[k]??null,b[k]??null))patch[k]=b[k]??null
    }
    return patch
  }
  if('offset' in a)return Object.fromEntries(planFields.filter(k=>a[k]!==b[k]).map(k=>[k,b[k]]))
  if('amount' in a)return Object.fromEntries(moneyFields.filter(k=>a[k]!==b[k]).map(k=>[k,b[k]]))
  if(a.start)return Object.fromEntries(Object.entries(b).filter(([k,v])=>k!=='start'&&v!==a[k]))
  const d = Object.fromEntries(fields.filter(k=>a[k]!==b[k]).map(k=>[k,b[k]]))
  for(const key of taskExtra)if((a[key]??'')!==(b[key]??''))d[key]=b[key]??''
  if ('done' in d) d.doneAt=b.doneAt
  return d
}
const pending = r => !!(r.flight || !r.base || r.deleted!==r.base.deleted_at ||
  Object.keys(diff(r.base.body,r.body)).length)
function accept(r,remote) {
  r.base=remote
  r.body=remote.body
  r.deleted=remote.deleted_at
  r.conflict=null
}
export function reconcile(r,remote) {
  if (!r.base || remote.version<=r.base.version) return
  if (!pending(r)) return accept(r,remote)
  // Keep direction, category and amount together across concurrent edits.
  const cash='amount' in r.body
  const terms='offset' in r.body?planFields:['amount','category','type']
  const local=diff(r.base.body,r.body)
  // The status, page and length of a book must remain coherent.
  const reading=['page','total','status']
  const competing=r.body.kind==='book' && reading.some(k=>k in local) &&
    reading.some(k=>remote.body[k]!==r.base.body[k]) && reading.some(k=>remote.body[k]!==r.body[k])
  const schedule=['due','repeat','time','done']
  const overlap='done' in r.body&&schedule.some(k=>k in local)&&schedule.some(k=>
    (remote.body[k]??'')!==(r.base.body[k]??'')&&(remote.body[k]??'')!==(r.body[k]??''))
  const conflicts=overlap?schedule:competing?reading:structured(r.body) ? Object.entries(local).filter(([k,v])=>k!=='modified'&&
    !equalField(remote.body[k],r.base.body[k])&&!equalField(remote.body[k],v))
    :cash&&terms.some(k=>k in local)&&terms.some(k=>remote.body[k]!==r.base.body[k])&&terms.some(k=>remote.body[k]!==r.body[k])?
    terms:r.body.start||cash?Object.entries(diff(r.base.body,r.body)).filter(([k,v])=>
    remote.body[k]!==r.base.body[k]&&remote.body[k]!==v):merge(r.base.body,remote.body,Object.fromEntries(fields.map(k=>[k,r.body[k]]))).conflicts.concat(taskExtra.filter(k=>k in local&&(remote.body[k]??'')!==(r.base.body[k]??'')&&(remote.body[k]??'')!==local[k]))
  if (conflicts.length || remote.deleted_at!==r.base.deleted_at || r.deleted!==r.base.deleted_at) {
    r.conflict=remote
    return
  }
  const patch=diff(r.base.body,r.body)
  accept(r,remote)
  r.body={...remote.body,...patch}
}
function prepare(r) {
  if (!pending(r) || r.conflict) return
  const action=!r.base?'create':r.deleted!==r.base.deleted_at?(r.deleted?'delete':'restore'):'patch'
  r.flight={p_task:r.id,p_op:crypto.randomUUID(),p_base:r.base?.version||0,
    p_shared:r.shared,p_action:action,p_patch:action==='create'?r.body:
      action==='patch'?diff(r.base.body,r.body):{}}
}
export async function connect(uid,rpc,device='primary',kind='tasks') {
  if (!uid) throw Error('identity')
  const name='modo.cloud.'+kind+'.1.'+JSON.stringify([uid,device])
  const db=await new Promise((ok,no)=>{
    const req=indexedDB.open("test."+name,1)
    req.onupgradeneeded=()=>req.result.createObjectStore('rows',{keyPath:'id'})
    req.onsuccess=()=>ok(req.result)
    req.onerror=()=>no(req.error)
  })
  db.onversionchange=()=>db.close()
  function transact(fn) {
    return new Promise((ok,no)=>{
      const tx=db.transaction('rows',fn?'readwrite':'readonly')
      const store=tx.objectStore('rows')
      const req=store.getAll()
      let rows,error
      req.onsuccess=()=>{
        rows=req.result
        if (!fn) return
        try { fn(rows,store) } catch(e) {error=e;tx.abort()}
      }
      tx.oncomplete=()=>ok(rows)
      tx.onabort=()=>no(error||tx.error)
    })
  }
  function edit(row,body,deleted=null,shared=false,decision='') {
    return transact((rows,store)=>{
      const r=row?rows.find(v=>v.id===row.id):{id:crypto.randomUUID(),shared}
      if (!r || r.rev!==row?.rev) throw Error('stale')
      if (r.conflict) {
        if (!decision) throw Error('stale')
        const local=r.body
        const recordPatch=structured(local)?diff(r.base.body,local):null
        if(local.kind==='book' && ['page','total','status'].some(k=>k in recordPatch)){
          for(const k of ['page','total','status'])recordPatch[k]=local[k]
        }
        accept(r,r.conflict)
        if (decision==='local') {
          r.body=structured(local) ? {...r.body,...recordPatch} : local
          r.deleted=deleted
        }
      } else {
        r.body=body
        r.deleted=deleted
        r.rejected=null
      }
      r.rev=crypto.randomUUID()
      store.put(r)
    })
  }
  async function pull() {
    const data=await rpc('read',{p_task:null})
    if (!Array.isArray(data)||data.some(row=>!row?.id||!row.body||!Number.isSafeInteger(row.version))) throw Error('limit')
    const map=new Map(data.map(row=>[row.id,row]))
    if(map.size!==data.length)throw Error('limit')
    await transact((rows,store)=>{
      for (const r of rows) {
        const remote=map.get(r.id)
        map.delete(r.id)
        if(globalThis.ModoSolo&&r.shared)continue
        if (!remote && r.base) {store.delete(r.id);continue}
        // A delete acknowledgement returns a version only. Use the authoritative
        // timestamp on the next read without overwriting a queued restore.
        if(remote?.deleted_at && remote.version===r.base?.version && !r.flight){
          if(r.deleted===r.base.deleted_at)r.deleted=remote.deleted_at
          r.base=remote
          r.clockOffset=Date.parse(remote.server_now)-Date.now()
          store.put(r)
        }
        if (remote && !r.flight && remote.version>(r.conflict||r.base)?.version) {
          reconcile(r,remote)
          r.clockOffset=Date.parse(remote.server_now)-Date.now()
          r.rev=crypto.randomUUID()
          store.put(r)
        }
      }
      for (const remote of map.values()) {
        const r={id:remote.id,shared:!!remote.household,rev:crypto.randomUUID(),
          clockOffset:Date.parse(remote.server_now)-Date.now()}
        accept(r,remote)
        store.add(r)
      }
    })
  }
  async function sync() {
    return navigator.locks.request(name,async()=>{
      await pull()
      let problem
      for (const row of await transact()) {
        if(globalThis.ModoSolo&&row.shared)continue
        if (row.conflict || row.rejected || !pending(row)) continue
        let sent
        await transact((rows,store)=>{
          const r=rows.find(v=>v.id===row.id)
          if (!r || r.conflict || r.rejected) return
          if (!r.flight) prepare(r)
          if (r.flight) {sent=r.flight;store.put(r)}
        })
        if (!sent) continue
        let version,rejected
        try {
          version=await rpc('write',sent)
          if (version!==sent.p_base+1) throw Error('version')
        } catch(e) {
          if (!['conflict','forbidden','invalid'].includes(e.message)) throw e
          if (e.message!=='conflict') {problem=e;rejected=e.message}
        }
        await transact((rows,store)=>{
          const r=rows.find(v=>v.id===row.id)
          if (r?.flight?.p_op!==sent.p_op) return
          if (version===sent.p_base+1) {
            const deleted=sent.p_action==='delete'?(r.deleted||true):null
            r.base={version,body:{...r.base?.body,...sent.p_patch},deleted_at:deleted}
          }
          r.flight=null
          if(rejected && !r.base && ('amount' in r.body?!Object.keys(diff(sent.p_patch,r.body)).length:r.body.title===sent.p_patch.title))r.rejected=rejected
          store.put(r)
        })
      }
      await pull()
      if (problem) throw problem
      return transact()
    })
  }
  function discardRejected(id,rev) {
    return transact((rows,store)=>{
      const r=rows.find(v=>v.id===id)
      if(!r||r.rev!==rev||r.base||r.flight||!r.rejected)throw Error('stale')
      store.delete(id)
    })
  }
  async function restoreVersion(task,version,source){
    return navigator.locks.request(name,async()=>{
      const r=(await transact()).find(row=>row.id===task.id)
      if(!r||r.rev!==task.rev||r.deleted||r.conflict||pending(r)||
        r.base.version!==version||source.task_id!==task.id||
        source.deleted_at||source.version>=version)throw Error('stale')
      const patch=diff(r.body,source.body)
      if(!Object.keys(patch).length)return
      await rpc('write',{p_task:r.id,p_op:crypto.randomUUID(),p_base:version,
        p_action:'patch',p_shared:r.shared,p_patch:patch})
      await pull()
    })
  }
  return {edit,sync,list:()=>transact(),close:()=>db.close(),pending,discardRejected,restoreVersion}
}
