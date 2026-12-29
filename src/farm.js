import {build,atPort,gateLayout,initial} from './model.js'
import {assembly,bounds} from './assembly.js'

// Each type owns its geometry and mating interfaces. Positions are in mm,
// positive Y points north and turns are clockwise quarter turns.
export const moduleTypes={
  basic:{label:'Básico',build,assembly,ports:p=>p.ports.map(port=>{
    const gate=p.connector==='gate'
    const local=atPort(p,port,0,gate?p.projection:0)
    const elevation=p.floor+(gate?Math.max(1.6,p.minimum):0)
    const dimensions=gate?[p.rotor,p.hole,p.height+p.frame,gateLayout(p).offset]:
      [p.neck,p.angle,p.depth,p.height,p.frame]
    return {local,side:port.side,kind:p.connector,male:port.male,
      profile:[p.passage,p.opening,elevation,...dimensions]}
  })}
}
export function newFarm(data=initial){
  return {version:2,name:'Mi hormiguero',designs:[{id:1,type:'basic',data:structuredClone(data)}],
    modules:[{id:1,design:1,name:data.name,x:0,y:0,turn:0,gates:{}}],links:[]}
}
export function readFarm(value,parse){
  if(value.version!==2)return newFarm(parse(JSON.stringify(value)))
  const {name,modules,designs}=value
  const validIds=arr=>Array.isArray(arr)&&arr.length&&arr.every(t=>Number.isSafeInteger(t.id)&&t.id>0)&&new Set(arr.map(t=>t.id)).size===arr.length
  if(typeof name!=='string'||!validIds(modules)||!validIds(designs))throw Error('Proyecto no válido')
  for(const d of designs){
    if(!Object.hasOwn(moduleTypes,d.type))throw Error('Tipo de módulo desconocido')
    d.data=parse(JSON.stringify(d.data))
  }
  for(const m of modules){
    if(!designs.some(d=>d.id===m.design)||typeof m.name!=='string'||![m.x,m.y].every(n=>Number.isFinite(n)&&Math.abs(n)<1e6)||
      ![0,1,2,3].includes(m.turn)||!m.gates||typeof m.gates!=='object'||!Object.values(m.gates).every(v=>typeof v==='boolean'))throw Error('Posición no válida')
  }
  return {version:2,name,modules,designs,links:[]}
}
export const nextId=list=>Math.max(0,...list.map(t=>t.id))+1
export function rotate([x,y],turn){
  return [[x,y],[y,-x],[-x,-y],[-y,x]][(turn+4)%4]
}
export function world(m,pt){
  const [x,y]=rotate(pt,m.turn)
  return [x+m.x,y+m.y]
}
export function dataFor(farm,m){
  const p=farm.designs.find(d=>d.id===m.design).data
  return {...p,ports:p.ports.map((q,i)=>({...q,closed:m.gates[i]??!!q.closed}))}
}
export function portsFor(farm){
  return farm.modules.flatMap(m=>{
    const d=farm.designs.find(t=>t.id===m.design)
    return moduleTypes[d.type].ports(d.data).map((port,index)=>{
      const [x,y]=world(m,port.local)
      return {...port,x,y,index,id:m.id,key:`${m.id}:${index}`,side:(port.side+m.turn)%4}
    })
  })
}
export function incompatibility(a,b){
  if(a.kind!==b.kind)return 'Tipos de conector distintos'
  if(a.kind==='dovetail'&&a.male===b.male)return 'Se necesita una puerta macho y otra hembra'
  if(a.profile.some((n,i)=>Math.abs(n-b.profile[i])>.001))return 'Medidas del paso o del encaje incompatibles'
  return ''
}
export function connections(ports){
  const links=[],busy=new Set(),bad=new Map()
  for(let i=0;i<ports.length;i++)for(let j=0;j<i;j++){
    const a=ports[i],b=ports[j]
    if(a.id===b.id||(a.side+2)%4!==b.side||Math.hypot(a.x-b.x,a.y-b.y)>.001)continue
    const issue=incompatibility(a,b)||(busy.has(a.key)||busy.has(b.key)?'Puerta ocupada':'')
    if(issue){bad.set(a.key,issue);bad.set(b.key,issue);continue}
    busy.add(a.key);busy.add(b.key)
    links.push({a:b.id,i:b.index,b:a.id,j:a.index})
  }
  return {links,busy,bad}
}
export function groupOf(farm,id){
  const ids=new Set([id])
  for(const current of ids)for(const link of farm.links){
    if(link.a===current)ids.add(link.b)
    if(link.b===current)ids.add(link.a)
  }
  return ids
}
export function turnGroup(farm,ids,pivot,steps=1){
  const {x,y}=pivot
  for(const m of farm.modules)if(ids.has(m.id)){
    const [u,v]=rotate([m.x-x,m.y-y],steps)
    m.x=x+u;m.y=y+v;m.turn=(m.turn+steps+4)%4
  }
}
export function translate(farm,ids,x,y){
  for(const m of farm.modules)if(ids.has(m.id)){m.x+=x;m.y+=y}
}
export function nearest(farm,ids,range){
  const ports=portsFor(farm)
  const {busy}=connections(ports)
  let best
  for(const a of ports)if(ids.has(a.id))for(const b of ports){
    if(ids.has(b.id)||(a.side+2)%4!==b.side)continue
    const dx=b.x-a.x,dy=b.y-a.y,distance=Math.hypot(dx,dy)
    if(distance>range||distance<=.001)continue
    const reason=incompatibility(a,b)||(busy.has(b.key)||busy.has(a.key)?'Puerta ocupada':'')
    if(!best||(!reason&&best.reason)||(Boolean(reason)===Boolean(best.reason)&&distance<best.distance))best={a,b,dx,dy,distance,reason}
  }
  return best
}
export function align(farm,from,to){
  const ports=portsFor(farm)
  const a=ports.find(t=>t.key===from),b=ports.find(t=>t.key===to)
  if(!a||!b)throw Error('Selecciona dos puertas')
  const ids=groupOf(farm,a.id),issue=incompatibility(a,b)
  const {busy}=connections(ports)
  if(issue||busy.has(from)||busy.has(to))throw Error(issue||'Puerta ocupada')
  if(ids.has(b.id))throw Error('Ambas puertas pertenecen al mismo grupo')
  turnGroup(farm,ids,a,(b.side+2-a.side+4)%4)
  translate(farm,ids,b.x-a.x,b.y-a.y)
}

// Reposition neighbors from the edited module outwards. Each placement moves
// once, so a loop that cannot close is reported rather than repeatedly shifted.
export function realign(farm,previous,root){
  const visited=new Set(),queue=[root,...farm.modules.map(m=>m.id)]
  const oldPorts=new Map(portsFor(previous).map(t=>[t.key,t]))
  const ports=new Map(portsFor(farm).map(t=>[t.key,t]))
  const modules=new Map(farm.modules.map(m=>[m.id,m]))
  const starts=new Map(farm.modules.map(m=>[m.id,[m.x,m.y]]))
  for(const first of queue){
    if(visited.has(first))continue
    const group=new Set([first])
    visited.add(first)
    for(const id of group)for(const link of previous.links){
      if(link.a!==id&&link.b!==id)continue
      const forward=link.a===id
      const k1=`${link.a}:${link.i}`,k2=`${link.b}:${link.j}`
      const a=ports.get(forward?k1:k2),b=ports.get(forward?k2:k1)
      if(!a||!b||visited.has(b.id)||incompatibility(a,b)||a.side!==oldPorts.get(a.key)?.side||b.side!==oldPorts.get(b.key)?.side)continue
      const src=modules.get(id),dst=modules.get(b.id),[x,y]=starts.get(id)
      dst.x+=a.x-b.x+src.x-x
      dst.y+=a.y-b.y+src.y-y
      group.add(b.id);visited.add(b.id)
    }
  }
}

export function rectangle(points){
  let x=Infinity,y=Infinity,r=-Infinity,t=-Infinity
  for(const [u,v] of points){x=Math.min(x,u);y=Math.min(y,v);r=Math.max(r,u);t=Math.max(t,v)}
  return {x,y,r,t,w:r-x,h:t-y}
}
export function buildDesigns(lib,farm,cache){
  const models=new Map()
  for(const d of farm.designs){
    if(!farm.modules.some(m=>m.design===d.id))continue
    const k=JSON.stringify([d.type,d.data])
    if(!cache.has(k)){
      const {width:w,length:l}=d.data
      try{cache.set(k,moduleTypes[d.type].build(lib,d.data))}
      catch(e){cache.set(k,{error:e.message||'Dimensiones no válidas',warnings:[],polygons:[],
        outline:[[[-w/2,-l/2],[w/2,-l/2],[w/2,l/2],[-w/2,l/2]]]})}
    }
    models.set(d.id,cache.get(k))
  }
  if(cache.size>Math.max(32,models.size*2))cache.clear()
  return models
}

// Use the printable outline, including male tongues and female cutouts,
// rather than rejecting compatible modules whose bounding boxes overlap.
export function inspect(lib,farm,models){
  const ports=portsFor(farm)
  const {links,busy,bad}=connections(ports)
  const errors=[...new Set(bad.values())],warnings=[],collisions=new Set()
  const openEnds=[]
  const shapes=farm.modules.map(m=>{
    const model=models.get(m.design)
    const p=dataFor(farm,m)
    if(p.connector==='gate')p.ports.forEach((port,i)=>{
      if(!port.closed&&!busy.has(`${m.id}:${i}`))openEnds.push({id:m.id,index:i})
    })
    if(model.error)errors.push(`${m.name}: ${model.error}`)
    for(const text of model.warnings)warnings.push(`${m.name}: ${text}`)
    const paths=model.outline.map(poly=>poly.map(pt=>world(m,pt)))
    // Unused dovetails need their closing parts, including the lip outside the body.
    if(model.closures){
      for(const [i,q] of p.ports.entries()){
        if(busy.has(`${m.id}:${i}`))continue
        for(const poly of model.closures[q.male?'cap':'plug']){
          paths.push(poly.map(([x,y])=>world(m,atPort(p,q,-x,-y))))
        }
      }
    }
    return {m,paths,box:rectangle(paths.flat())}
  })
  for(let i=0;i<shapes.length;i++)for(let j=0;j<i;j++){
    const a=shapes[i],b=shapes[j],u=a.box,v=b.box
    if(u.x>=v.r-.001||u.r<=v.x+.001||u.y>=v.t-.001||u.t<=v.y+.001)continue
    const s=new lib.CrossSection(a.paths),t=new lib.CrossSection(b.paths)
    const common=s.intersect(t)
    const area=common.area()
    common.delete();s.delete();t.delete()
    if(area>.001){
      collisions.add(a.m.id);collisions.add(b.m.id)
      errors.push(`Se solapan ${a.m.name} y ${b.m.name}`)
    }
  }
  const box=rectangle(shapes.flatMap(({box:b})=>[[b.x,b.y],[b.r,b.t]]))
  if(openEnds.length)warnings.push(`Compuertas abiertas al exterior: ${openEnds.length}. Ciérralas antes de introducir hormigas.`)
  return {ports,links,busy,bad,errors,warnings,collisions,box,openEnds}
}

export function instances(farm,models,opts={}){
  return farm.modules.flatMap(m=>{
    const source=models.get(m.design).parts
    if(!source)return []
    const p=dataFor(farm,m),connected=new Set(),bridges=new Set()
    for(const {a,b,i,j} of farm.links){
      if(a===m.id){connected.add(i);bridges.add(i)}
      if(b===m.id)connected.add(j)
    }
    const type=farm.designs.find(d=>d.id===m.design).type
    return moduleTypes[type].assembly(p,source,{closures:true,...opts,connected,bridges}).map(row=>{
      const [x,y]=world(m,[row.x,row.y])
      return {...row,x,y,angle:row.angle-90*m.turn,p,source,id:m.id}
    })
  })
}
const labels={base:'Base',frame:'Marco',panel:'Tapa',gate:'Rotor',cap:'Cierre macho',plug:'Tapón hembra',bridge:'Pletina',screw:'Tornillo'}
function sameMesh(a,b){
  return a===b||['vertices','indices'].every(k=>a[k].length===b[k].length&&a[k].every((v,i)=>v===b[k][i]))
}
export function materials(farm,models){
  const items=[]
  for(const {key,p,source,id} of instances(farm,models)){
    const data=source[key],format=key==='screw'?'Externo':key==='panel'&&p.cover==='Clear'?'SVG':'STL'
    let item=items.find(row=>row.kind===key&&row.format===format&&sameMesh(row.data,data))
    if(!item){
      const index=items.filter(t=>t.kind===key).length+1
      const name=format==='SVG'?'Lámina transparente':labels[key]
      item={key:`${key}-${index}`,kind:key,name:name+(index>1?` ${index}`:''),format,count:0,
        data,p,...bounds(data),uses:{}}
      items.push(item)
    }
    item.count++;item.uses[id]=(item.uses[id]||0)+1
  }
  return items
}
