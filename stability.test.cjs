// Run from the repository root with node --test stability.test.cjs
const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const vm = require('node:vm');
const src = name => fs.readFileSync(name + '.js', 'utf8');
const key = n => 'mylife.' + n + '.v1';
const profile = key('profile'), journal = key('import'), habits = key('habits');
const sample = { id:'h', name:'Run', createdAt:1, done:{} };
function fixture() {
  const state = { [profile]:JSON.stringify({name:'Anna'}), [habits]:JSON.stringify([sample]) };
  const reads = {};
  const c = { Blob, TextEncoder, document:{getElementById:()=>({})}, state, reads,
    localStorage:{
      getItem(k) {
        reads[k] = (reads[k] || 0) + 1;
        if (c.fail === k) throw Error('unreadable');
        return state[k] ?? null;
      },
      setItem(k,v) {
        if (c.quota === k) throw Error('quota');
        if (k !== c.ignore) state[k] = v;
      },
      removeItem(k) { if (!c.keep) delete state[k]; }
    }
  };
  c.window = c;
  vm.runInNewContext(src('dal'),c);
  // Keep the production validation and serialization, replace only browser UI and download.
  vm.runInNewContext(src('settings').split("fileInput.addEventListener")[0] +
    'setBackupStatus=(s,k)=>window.status=k; renderBackupInfo=()=>{}; downloadFile=s=>window.file=s;' +
    'window.api={exportBackup,applyImport,parseBackup,dataProblems};})();', c);
  return c;
}
test('single snapshot and five sections round trip',()=>{
  const c=fixture();
  c.api.exportBackup();
  const p=c.api.parseBackup(c.file);
  assert.equal(p.errors.length,0);
  assert.equal(Object.keys(p.data).length,5);
  for(const k in p.data) assert.equal(c.reads[k],1);
  assert.equal(p.data[profile].name,'Anna');
  delete c.state[profile];
  assert.equal(c.api.applyImport(p.data),'ok');
  assert.equal(c.state[profile],'{"name":"Anna"}');
  assert.equal(c.api.dataProblems().length,0);
  assert.equal(c.state[journal],undefined);
});
for(const section of ['profile','habits','finance','plants','planner']) {
  test('export stops on read failure: '+section,()=>{
    const c=fixture(); c.fail=key(section);
    c.api.exportBackup();
    assert.equal(c.status,'error'); assert.equal(c.file,undefined);
  });
}
const incoming = { [profile]:{name:'Bob'},[habits]:[] };
for(const fault of ['ignore','quota']) test('verified rollback: '+fault,()=>{
  const c=fixture(),before={...c.state}; c[fault]=profile;
  assert.equal(c.api.applyImport(incoming),'rolled-back');
  assert.deepEqual(c.state,before);
});
test('no import if journal write lost',()=>{
  const c=fixture(); c.ignore=journal;
  assert.equal(c.api.applyImport(incoming),'not-started');
  assert.equal(c.state[profile],'{"name":"Anna"}');
});
test('unfinished cleanup blocks next import',()=>{
  const c=fixture(); c.keep=true;
  assert.equal(c.api.applyImport(incoming),'pending');
  assert.equal(c.api.applyImport(incoming),'blocked');
});
test('DAL refuses invalid data and stale writes',async()=>{
  const c=fixture(),r=c.ModoData.repo('habits');
  await r.read();
  assert.equal((await r.save([{}])).reason,'invalid');
  c.state[habits]='[]';
  assert.equal((await r.save([sample])).reason,'conflict');
  assert.equal(c.state[habits],'[]');
  await r.read();
  assert.ok((await r.save([sample])).ok);
  assert.ok((await r.save([])).ok);
});
test('oversized UTF-8 backup rejected before download',()=>{
  const c=fixture();
  c.state[habits]=JSON.stringify(Array.from({length:14000},(_,i)=>({...sample,id:String(i),name:'Я'.repeat(190)})));
  assert.equal(c.api.dataProblems().length,0);
  c.api.exportBackup();
  assert.equal(c.file,undefined); assert.equal(c.status,'error');
});

test('all five sections use verified writes and report only committed changes', async()=>{
  const c=fixture(), store=c.ModoData, events=[];
  const stop=store.subscribe(name=>events.push(name));
  for(const {name} of store.sections){
    const repo=store.repo(name), before=await repo.read();
    assert.equal((await repo.save(before.data)).ok,true,name);
    assert.equal(JSON.stringify((await repo.view()).data),c.state[key(name)]);
    assert.doesNotMatch(src(name==='profile'?'settings':name),/localStorage[.]/);
  }
  assert.equal(events.length,5);
  c.ignore=profile;
  assert.equal((await store.repo('profile').save({name:'Test'})).ok,false);
  stop();
  c.ignore=null;
  assert.equal((await store.repo('profile').save({name:'Test'})).ok,true);
  assert.equal(events.length,5);
});
test('ambiguous records and damaged profiles remain protected',async()=>{
  const c=fixture();
  c.state[habits]=JSON.stringify([sample,sample]);
  c.state[profile]='{';
  for(const name of ['habits','profile']){
    const repo=c.ModoData.repo(name), raw=c.state[key(name)];
    assert.equal((await repo.read()).guard.active,true);
    assert.equal((await repo.save(name==='profile'?{name:'A'}:[])).ok,false);
    assert.equal(c.state[key(name)],raw);
  }
});
test('async adapter writes immutable snapshots in order',async()=>{
  const c=fixture(), writes=[];
  const repo=c.ModoData.createStore({
    get:async k=>c.state[k], set:async(k,v)=>{writes.push(JSON.parse(v).name);c.state[k]=v}
  }).repo('profile');
  await repo.read();
  const value={name:'One'}, first=repo.save(value);
  value.name='Two';
  const second=repo.save(value);
  assert.ok((await first).ok && (await second).ok);
  assert.deepEqual(writes,['One','Two']);
});

test('accounts cannot see each other or unassigned local records',async()=>{
  const c=fixture(), dal=c.ModoData;
  c.ModoAccount='one';
  const first=dal.createStore(dal.adapters.localStorage()).repo('profile');
  assert.equal((await first.read()).value.name,'');
  assert.equal((await first.save({name:'One'})).ok,true);
  c.ModoAccount='two';
  const second=dal.createStore(dal.adapters.localStorage()).repo('profile');
  assert.equal((await second.read()).value.name,'');
  assert.equal((await second.save({name:'Two'})).ok,true);
  assert.equal((await first.read()).value.name,'One');
  assert.equal(JSON.parse(c.state[profile]).name,'Anna');
});
