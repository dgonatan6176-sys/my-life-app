// Local pilot only. Never opens production storage or sends requests.
const categories = ['Работа','Дом','Растения','Принтер','Приложение','Прочее']
const fields = ['title','notes','category','due','done']
const uuid = () => crypto.randomUUID()
const check = (ok, message) => { if (!ok) throw new Error(message) }

function validate(task) {
  check(typeof task.title === 'string' && task.title.trim(), 'title')
  check(typeof task.notes === 'string' && categories.includes(task.category), 'details')
  check(typeof task.done === 'boolean', 'done')
  check(task.due === '' || (typeof task.due === 'string' &&
    /^\d{4}-\d\d-\d\d$/.test(task.due) && Number.isFinite(Date.parse(task.due)) &&
    new Date(task.due).toISOString().slice(0,10) === task.due), 'due')
}

export function merge(base, current, patch) {
  const changes = {}, conflicts = []
  for (const [field, value] of Object.entries(patch)) {
    check(fields.includes(field), 'protected field')
    if (value === base[field] || value === current[field]) continue
    if (current[field] !== base[field]) conflicts.push(field)
    else changes[field] = value
  }
  return { changes, conflicts }
}

export function openPlanner(uid, device = 'default') {
  check(typeof uid === 'string' && uid.trim() && typeof device === 'string' && device, 'identity')
  const name = 'modo.pilot.v1.' + JSON.stringify([uid, device])
  return new Promise((resolve, reject) => {
    const request = indexedDB.open("test."+name, 2)
    request.onupgradeneeded = event => {
      const db = request.result
      db.createObjectStore('conflicts', {keyPath:'conflictId'})
      if (event.oldVersion >= 1) return
      db.createObjectStore('tasks', {keyPath:'id'})
      db.createObjectStore('history', {keyPath:['id','rev']})
      const queue = db.createObjectStore('queue', {autoIncrement:true})
      queue.createIndex('op', 'opId', {unique:true})
    }
    request.onerror = () => reject(request.error)
    request.onsuccess = () => {
      const db = request.result
      db.onversionchange = () => db.close()
      resolve(repository(db, uid))
    }
  })
}

function repository(db, uid) {
  // Requests stay inside IDB callbacks. Report success only after commit.
  function run(write, work) {
    return new Promise((resolve, reject) => {
      const tx = db.transaction(['tasks','queue','history','conflicts'], write ? 'readwrite' : 'readonly')
      let result, failure
      tx.oncomplete = () => resolve(result)
      tx.onabort = () => reject(failure || tx.error || new Error('transaction aborted'))
      function guard(fn) {
        try { fn() } catch (e) { failure = e; tx.abort() }
      }
      function read(request, next) {
        request.onsuccess = () => guard(() => next(request.result))
      }
      guard(() => work(tx.objectStore('tasks'), tx.objectStore('queue'),
        tx.objectStore('history'), read, value => { result = value }, tx.objectStore('conflicts')))
    })
  }

  function write(action, id, rev, input = {}, scope = 'private') {
    const patch = structuredClone(input)
    return run(true, (tasks, queue, history, read, finish, drafts) => {
      read(tasks.get(id), current => {
        if (action === 'create') {
          check(!current && ['private','shared'].includes(scope), 'create')
          apply({id,scope,rev:0,createdAt:Date.now(),deleted:false,
            title:'',notes:'',category:'Прочее',due:'',done:false,doneAt:0})
          return
        }
        check(current && Number.isSafeInteger(rev) && rev > 0, 'missing revision')
        read(history.get([id,rev]), base => {
          check(base, 'unknown revision')
          if (current.deleted !== (action === 'restore') ||
              (rev !== current.rev && (action !== 'patch' || base.lifecycle !== current.lifecycle))) {
            return conflict(base, ['deleted'])
          }
          apply(base)
        })

        function conflict(base, fields) {
          const draft = {conflictId:uuid(),status:'conflict', fields, base, current, proposed:{action,patch}}
          drafts.add(draft)
          finish(draft)
        }
        function apply(base) {
          const prior = current || base
          const {changes, conflicts} = merge(base, prior, patch)
          if (conflicts.length) return conflict(base, conflicts)
          if (action === 'patch' && !Object.keys(changes).length)
            return finish({status:'unchanged', task:prior})
          const now = Date.now()
          if ('done' in changes) changes.doneAt = changes.done ? now : 0
          const task = {...prior,...changes,rev:prior.rev+1, deleted:action==='delete',
            lifecycle:(prior.lifecycle || 0) + Number(action==='delete' || action==='restore')}
          validate(task)
          const operation = {opId:uuid(), uid, id, action, scope:task.scope,
            localRev:task.rev, previousLocalRev:prior.rev, createdAt:now,
            patch:action==='create' ? Object.fromEntries([...fields,'createdAt','doneAt'].map(k=>[k,task[k]])) : changes}
          tasks.put(task)
          history.add(task)
          queue.add(operation)
          finish({status:'saved',task,opId:operation.opId})
        }
      })
    })
  }
  return {
    close: () => db.close(),
    create: (data, scope) => write('create',uuid(),0,data,scope),
    patch: (id, rev, data) => write('patch',id,rev,data),
    remove: (id, rev) => write('delete',id,rev),
    restore: (id, rev) => write('restore',id,rev),
    list: (deleted=false) => run(false,(t,q,h,read,end) => read(t.getAll(), rows=>end(rows.filter(x=>x.deleted===deleted)))),
    history: id => run(false,(t,q,h,read,end) => read(h.getAll(IDBKeyRange.bound([id,1],[id,Number.MAX_SAFE_INTEGER])),end)),
    pending: () => run(false,(t,q,h,read,end) => read(q.getAll(),end)),
    conflicts: () => run(false,(t,q,h,read,end,drafts) => read(drafts.getAll(),end)),
    // Local simulation only. A server adapter must also commit the server snapshot and version.
    acknowledge: opId => run(true,(t,q,h,read,end) => read(q.openCursor(), cursor => {
      if (!cursor || cursor.value.opId !== opId) return end(false)
      cursor.delete()
      end(true)
    }))
  }
}
