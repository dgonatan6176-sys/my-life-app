const {test}=require('node:test')
const assert=require('node:assert/strict')
const vm=require('node:vm'),fs=require('node:fs'),path=require('node:path')
const source=file=>fs.readFileSync(path.join(__dirname,file),'utf8')
class Node {
  constructor(tag){this.tag=tag;this.children=[];this.handlers={};this.style={};this.classList={toggle(){},add(){}}}
  appendChild(n){this.children.push(n);n.parentNode=this;return n}
  append(...args){args.forEach(n=>this.appendChild(n))}
  insertBefore(n){this.appendChild(n)}
  before(...args){this.parentNode.append(...args)}
  replaceChild(n,old){this.children[this.children.indexOf(old)]=n;n.parentNode=this}
  replaceChildren(...args){this.children=[];this.append(...args)}
  get firstChild(){return this.children[0]}
  set textContent(t){this.text=t;this.children=[]}
  get textContent(){return (this.text||'')+this.children.map(n=>n.textContent).join(' ')}
  setAttribute(k,v){this[k]=v}
  addEventListener(k,f){(this.handlers[k]??=[]).push(f)}
  dispatchEvent(e){for(const f of this.handlers[e.type]||[])f(e)}
  click(){this.dispatchEvent(new Event('click'))}
  focus(){}
  add(n){this.appendChild(n);this.value??=n.value}
  find(fn){if(fn(this))return this;for(const c of this.children){const found=c.find(fn);if(found)return found}}
}
const tick=()=>new Promise(resolve=>setImmediate(resolve))
test('Planner and Home share cloud data without local writes',async()=>{
  const window=new Node(),document=new Node(),nodes={}
  document.createElement=t=>new Node(t)
  document.getElementById=k=>nodes[k]??=document.appendChild(new Node(k))
  document.querySelector=k=>document.getElementById(k)
  document.getElementById('sheet').hidden=true
  let rows=[],rev=0,localReads=0
  const db={list:async()=>structuredClone(rows),sync:async()=>structuredClone(rows),pending:()=>false,
    edit:async(row,body,deleted,shared)=>{
      if(row)assert.equal(row.rev,rows[0].rev)
      rows=[{id:'server-id',body,rev:++rev,deleted,shared:row?rows[0].shared:shared}]
    }}
  window.ModoData={view:name=>{if(name==='planner')localReads++;return {items:[],status:'ok'}}}
  const ctx=vm.createContext({window,document,Event,structuredClone(value){
    if(this&&this.guard)throw TypeError('Illegal invocation')
    return structuredClone(value)
  },connect:async()=>db,setTimeout(){},clearTimeout(){},Option:class extends Node{constructor(t,v){super('option');this.value=v}}})
  vm.runInContext(source('ui.js').replace(/^import .*\nexport /,''),ctx)
  window.ModoPlanner=await ctx.mount('demo',null)
  await vm.runInContext(source('../planner.js'),ctx)
  vm.runInContext(source('../home.js'),ctx)
  nodes['task-add'].click()
  const form=document.find(n=>n.tag==='form')
  form.find(n=>n.type==='text').value='Cloud test'
  const scope=form.find(n=>n['aria-label']==='Доступ')
  assert.equal(scope.value,'private')
  scope.value='shared'
  await form.handlers.submit[0](new Event('submit'))
  await tick()
  assert.equal(rows[0].shared,true)
  assert.equal(rows[0].body.title,'Cloud test')
  assert.equal('scope' in rows[0].body,false)
  assert.match(nodes['home-cards'].textContent,/Cloud test/)
  const filter=document.find(n=>n['aria-label']==='Доступ к задачам')
  filter.children[1].click()
  assert.doesNotMatch(nodes['tasks-list'].textContent,/Cloud test/)
  filter.children[2].click()
  assert.match(nodes['tasks-list'].textContent,/Cloud test/)
  nodes['tasks-list'].find(n=>n.className?.includes('habit-check')).click()
  await tick()
  assert.equal(rows[0].body.done,true)
  assert.doesNotMatch(nodes['home-cards'].textContent,/Cloud test/)
  rows[0].rev++;rows[0].body.done=false;rows[0].body.title='From partner'
  await window.ModoPlanner.sync();await tick()
  for(const name of ['home-cards','tasks-list'])assert.match(nodes[name].textContent,/From partner/)
  assert.equal(localReads,0)
})
