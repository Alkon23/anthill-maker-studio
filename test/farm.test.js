import {test} from 'node:test'
import assert from 'node:assert/strict'
import Module from 'manifold-3d'
import {unzipSync,strFromU8} from 'fflate'
import {initial} from '../src/model.js'
import {align,buildDesigns,connections,dataFor,groupOf,inspect,materials,nearest,newFarm,portsFor,readFarm,realign,translate,turnGroup} from '../src/farm.js'
import {farmZip} from '../src/farm-export.js'

const lib=await Module()
lib.setup()
function setup(connector='gate',n=2){
  const f=newFarm({...initial,connector})
  for(let id=2;id<=n;id++)f.modules.push({...structuredClone(f.modules[0]),id,name:'Nido '+id,x:200*(id-1)})
  return f
}
function check(f){
  const models=buildDesigns(lib,f,new Map()),report=inspect(lib,f,models)
  f.links=report.links
  return {models,report,items:materials(f,models)}
}

test('legacy project, independent gate overrides and versioned farm round trip',()=>{
  assert.deepEqual(readFarm(initial,JSON.parse),newFarm())
  const f=setup()
  align(f,'2:3','1:1')
  f.modules[1].gates[0]=true
  assert.equal(dataFor(f,f.modules[0]).ports[0].closed,false)
  assert.equal(dataFor(f,f.modules[1]).ports[0].closed,true)
  check(f)
  const loaded=readFarm(JSON.parse(JSON.stringify(f)),JSON.parse)
  check(loaded)
  assert.deepEqual(loaded,f)
  loaded.designs[0].type='unknown'
  assert.throws(()=>readFarm(loaded,JSON.parse),/desconocido/)
})

test('snapping mixed sizes, rotating a group and disconnecting by moving one module',()=>{
  const f=setup()
  f.designs.push({id:2,type:'basic',data:{...initial,connector:'gate',width:80,length:90}})
  f.modules[1].design=2
  f.modules[1].x=124
  const ids=new Set([2]),snap=nearest(f,ids,10)
  assert.equal(snap.dx,-6)
  assert.equal(snap.reason,'')
  translate(f,ids,snap.dx,snap.dy)
  const {report}=check(f)
  assert.deepEqual(report.errors,[])
  assert.equal(report.links.length,1)
  const group=groupOf(f,1)
  assert.equal(group.size,2)
  turnGroup(f,group,f.modules[0])
  translate(f,group,14,-10)
  assert.deepEqual(check(f).report.links,report.links)
  translate(f,ids,0,-30)
  assert.equal(check(f).report.links.length,0)
})

test('dovetails mate after automatic rotation; identical sexes, wrong heights and collisions are rejected',()=>{
  const f=setup('dovetail')
  assert.throws(()=>align(f,'2:1','1:1'),/macho/)
  align(f,'2:0','1:1')
  const {report,items}=check(f)
  assert.deepEqual(report.errors,[])
  assert.equal(report.links.length,1)
  assert.equal(items.find(t=>t.kind==='cap').count,3)
  assert.equal(items.find(t=>t.kind==='plug').count,3)
  f.designs.push({id:2,type:'basic',data:{...initial,floor:2.5}})
  f.modules[1].design=2
  assert.match(check(f).report.errors.join(),/incompatibles/)
  f.modules[1].x=0
  assert.match(check(f).report.errors.join(),/solapan/)
})

test('layout realigns three linked modules after resizing from either end',()=>{
  const f=setup('gate',3)
  align(f,'2:3','1:1')
  align(f,'3:3','2:1')
  f.links=connections(portsFor(f)).links
  const previous=structuredClone(f)
  f.designs[0].data.width=153
  const fixed=f.modules[2].x
  realign(f,previous,3)
  assert.equal(f.modules[2].x,fixed)
  assert.equal(f.modules[0].x,fixed-342)
  assert.deepEqual(check(f).report.links,previous.links)
})

test('four modules, three gate joints: assembly, ZIP, cut list and grouped meshes',()=>{
  const f=setup('gate',4)
  align(f,'2:3','1:1');align(f,'3:2','1:0');align(f,'4:0','1:2')
  const {report,models,items}=check(f)
  assert.equal(report.links.length,3)
  assert.equal(report.openEnds.length,10)
  assert.deepEqual(report.errors,[])
  assert.deepEqual(Object.fromEntries(items.map(t=>[t.kind,t.count])),{base:4,frame:4,gate:16,panel:4,screw:28,bridge:6})
  const files=unzipSync(farmZip(f,models,report,items))
  assert.deepEqual(JSON.parse(strFromU8(files['proyecto.json'])),f)
  assert.match(strFromU8(files['lista-de-piezas.csv']),/Tornillo;28;Externo/)
  assert.match(strFromU8(files['modulos/panel-1.svg']),/104mm/)
  assert.match(strFromU8(files['montaje.svg']),/Nido 4/)
  assert.equal(Object.keys(files).filter(t=>t.endsWith('.stl')).length,4)
  assert.ok(files['conectores/bridge-1.stl'].length>84)
})

test('only exterior openings are flagged; closed gates retain mechanical connections',()=>{
  const f=setup()
  align(f,'2:3','1:1')
  for(const {id,index} of check(f).report.openEnds)f.modules[id-1].gates[index]=true
  const {report}=check(f)
  assert.deepEqual(report.openEnds,[])
  assert.equal(report.links.length,1)
  assert.equal(dataFor(f,f.modules[0]).ports[1].closed,false)
})

test('an unmatched closure cannot occupy a neighboring module and blocks ZIP export',()=>{
  const f=setup('dovetail')
  f.modules[1].x=124
  const {report,models,items}=check(f)
  assert.match(report.errors.join(),/solapan/)
  assert.throws(()=>farmZip(f,models,report,items),/montaje/)
})
