import {test} from 'node:test'
import assert from 'node:assert/strict'
import Module from 'manifold-3d'
import {build,initial,sheetSize,footprint,gateCenter} from '../src/model.js'
import {assembly,inventory,companion,bounds} from '../src/assembly.js'
import {stl} from '../src/view.js'

const lib=await Module()
lib.setup()

for(const connector of ['dovetail','gate'])
test(`${connector}: all binary STLs have two opposing triangles at every edge`,()=>{
  const {parts,warnings}=build(lib,{...initial,connector},true)
  assert.deepEqual(warnings,[])
  assert.equal(Object.keys(parts).length,7)
  assert.ok(!parts.retainer)
  for(const [name,data] of Object.entries(parts)){
    const file=stl(data),count=file.getUint32(80,true)
    assert.ok(count>0)
    assert.equal(file.byteLength,84+50*count)
    const edges=new Map()
    for(let i=0;i<count;i++){
      const points=[0,1,2].map(j=>[0,4,8].map(k=>file.getFloat32(96+50*i+12*j+k,true)).join(','))
      assert.equal(new Set(points).size,3,name)
      for(let j=0;j<3;j++){
        const a=points[j],b=points[(j+1)%3]
        const key=[a,b].sort().join(';')
        const list=edges.get(key)||[]
        list.push(a<b?1:-1)
        edges.set(key,list)
      }
    }
    for(const pair of edges.values()){
      assert.equal(pair.length,2,name)
      assert.equal(pair[0]+pair[1],0,name)
    }
  }
})

test('blank, disconnected and hand-connected chambers',()=>{
  const p={...initial,count:0,ports:[],strokes:[]}
  assert.match(build(lib,p).warnings.join(),/Dibuja cámaras/)
  for(const x of [-.25,.25])p.strokes.push({r:5,points:[[x,0]]})
  assert.match(build(lib,p).warnings.join(),/sin conectar/)
  p.strokes.push({r:3,points:[[-.25,0],[.25,0]]})
  assert.deepEqual(build(lib,p).warnings,[])
  p.strokes.push({erase:true,r:5,points:[[0,0]]})
  assert.match(build(lib,p).warnings.join(),/sin conectar/)
})

test('dimensions, blocked doors and collisions',()=>{
  assert.deepEqual(sheetSize(initial),[104,84])
  assert.throws(()=>build(lib,{...initial,height:6}))
  const {warnings}=build(lib,{...initial,bed:100,ports:[...initial.ports,initial.ports[0]],count:0})
  assert.match(warnings.join(),/solapa/)
  assert.match(warnings.join(),/volumen/)
  assert.match(warnings.join(),/sin acceso/)
})

test('different counts and seeds generate deterministic connected cavities',()=>{
  for(const count of [1,5,10,20]){
    const p={...initial,count,seed:count*12}
    const a=build(lib,p)
    assert.deepEqual(a.polygons,build(lib,p).polygons)
    assert.doesNotMatch(a.warnings.join(),/sin conectar|sin acceso/)
  }
})

test('opposing doors slide together without interference and have an open passage',()=>{
  const {Manifold,Mesh}=lib
  const solids=[]
  const keep=s=>{solids.push(s);return s}
  const half=(side,male)=>{
    const p={...initial,ports:[{side,male,pos:50}],count:1}
    const {vertices,indices}=build(lib,p).parts.base
    return keep(new Manifold(new Mesh({numProp:3,vertProperties:vertices,triVerts:indices})))
  }
  try{
    const left=half(1,true),right=half(3,false)
    for(const z of [0,4,8]){
      const moving=keep(right.translate([initial.width,0,z]))
      assert.ok(keep(left.intersect(moving)).volume()<.0001)
    }
    const probe=keep(Manifold.cube([36,4,4],true))
    for(const [part,x] of [[left,60],[right,-60]]){
      assert.ok(keep(part.intersect(keep(probe.translate([x,0,4.5])))).isEmpty())
    }
  }finally{for(const s of solids)s.delete()}
})

test('quarter-turn gate clears the base and frame, opens the passage and blocks it at 90°',()=>{
  const p={...initial,connector:'gate',count:1}
  const {parts}=build(lib,p,true)
  const solids=[]
  const keep=s=>{solids.push(s);return s}
  function part(key){
    const data=parts[key]
    return keep(new lib.Manifold(new lib.Mesh({numProp:3,vertProperties:data.vertices,triVerts:data.indices})))
  }
  try{
    const base=part('base'),frame=keep(part('frame').translate([0,0,p.height]))
    const rotor=part('gate')
    const center=p.length/2+1
    const panel=keep(part('panel').translate([0,0,p.height-p.sheet]))
    const components=frame.decompose()
    components.forEach(keep)
    assert.equal(components.length,1)
    // Test the straight inlet through to the chamber entrance, before the tunnel bends.
    const probe=keep(keep(lib.Manifold.cube([4.9,30,4.9],true)).translate([0,50,6.1]))
    assert.ok(keep(base.intersect(probe)).isEmpty())
    for(let angle=0;angle<=90;angle+=15){
      const valve=keep(keep(rotor.rotate([0,0,angle])).translate([0,center,p.floor]))
      assert.ok(keep(base.intersect(valve)).volume()<.0001)
      assert.ok(keep(frame.intersect(valve)).volume()<.0001)
      assert.ok(keep(panel.intersect(valve)).isEmpty())
      if(angle===0)assert.ok(keep(valve.intersect(probe)).isEmpty())
      if(angle===90){
        const barrier=keep(keep(lib.Manifold.cube([5,1,5],true)).translate([0,center+4,6.1]))
        assert.ok(keep(barrier.subtract(valve)).isEmpty())
      }
    }
    const second=keep(frame.translate([0,118,0]))
    const neighbor=keep(base.translate([0,118,0]))
    const joined=assembly(p,parts,{connection:0})
    for(const {x,y,z} of joined.filter(t=>t.key==='bridge')){
      const strap=keep(part('bridge').translate([x,y,z]))
      assert.equal(y,59)
      for(const s of [frame,second,panel])assert.ok(keep(strap.intersect(s)).volume()<.0001)
      for(const boltY of [55.5,62.5]){
        const screw=keep(keep(lib.Manifold.cylinder(21,1.25,1.25,32)).translate([x,boltY,0]))
        for(const s of [strap,frame,base,second,neighbor])assert.ok(keep(screw.intersect(s)).isEmpty())
      }
    }
    // The new plate holes are only 1.82 mm from the former anchor axes.
    // Probe each axis without touching the 1.3 mm radius plate hole.
    for(const x of [-10.5,10.5]){
      const pin=keep(keep(lib.Manifold.cylinder(12,.3,.3,32)).translate([x,53.75,.5]))
      assert.ok(keep(pin.subtract(base)).isEmpty())
    }
  }finally{for(const s of solids)s.delete()}
})

test('rejects oversized gate passages and undersized modules',()=>{
  const p={...initial,connector:'gate'}
  assert.throws(()=>build(lib,{...p,passage:9}),/cerrar/)
  assert.throws(()=>build(lib,{...p,width:35}),/dimensiones/)
  assert.throws(()=>build(lib,{...p,projection:7.5}),/saliente/)
  assert.throws(()=>build(lib,{...p,frame:2}),/marco/)
  assert.deepEqual(sheetSize(p),[104,84])
})

test('external footprint, screws and companion alignment agree on all four sides',()=>{
  const p={...initial,connector:'gate'}
  const {parts,warnings}=build(lib,p)
  assert.deepEqual(warnings,[])
  assert.deepEqual(bounds(parts.base).size,[138,118,13])
  assert.deepEqual(bounds(parts.frame).size,[138,118,3])
  assert.deepEqual(footprint(p),[138,118])
  const bill=inventory(p,parts)
  assert.equal(bill.find(t=>t.key==='screw').count,4)
  assert.equal(bill.find(t=>t.key==='panel').format,'SVG')
  assert.equal(assembly(p,parts).filter(t=>t.key==='bridge').length,0)
  for(const [i,port] of p.ports.entries()){
    const {project,shift}=companion(p,i)
    const rows=assembly(p,parts,{connection:i})
    assert.equal(rows.filter(t=>t.key==='bridge').length,2)
    assert.equal(rows.filter(t=>t.key==='screw').length,8)
    assert.equal(inventory(p,parts,i).find(t=>t.key==='screw').count,8)
    assert.equal(Math.abs(shift[port.side%2?0:1])-(port.side%2?p.width:p.length),18)
    const c=gateCenter(p,port)
    const other=gateCenter(project,project.ports[0])
    assert.equal(Math.hypot(...other.map((n,k)=>n+shift[k]-c[k])),16)
    const single={...p,ports:[port]}
    assert.deepEqual(bounds(build(lib,single).parts.base).size.slice(0,2),footprint(single))
  }
  assert.match(build(lib,{...p,bed:135}).warnings.join(),/volumen/)
})

test('bill of materials distinguishes free doors, connected doors and external hardware',()=>{
  const p={...initial,cover:'Opaque'}
  const {parts}=build(lib,p)
  const bill=inventory(p,parts,1)
  assert.equal(bill.find(t=>t.key==='panel').format,'STL')
  assert.equal(bill.find(t=>t.key==='cap').count,2)
  assert.equal(bill.find(t=>t.key==='plug').count,1)
  const rows=assembly(p,parts,{connection:1,closures:true,spread:20})
  for(const item of bill)assert.equal(rows.filter(t=>t.key===item.key).length,item.count)
  const empty={...initial,connector:'gate',ports:[]}
  const noDoors=build(lib,empty)
  assert.deepEqual(inventory(empty,noDoors.parts).map(t=>t.key),['base','frame','panel','screw'])
  assert.deepEqual(footprint(empty),[120,100])
})
