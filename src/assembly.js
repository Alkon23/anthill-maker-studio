import {atPort,cornerScrews,gateCenter,gateLayout} from './model.js'

export function bounds(data){
  const min=[Infinity,Infinity,Infinity],max=min.map(n=>-n)
  data.vertices.forEach((v,i)=>{
    const k=i%3
    min[k]=Math.min(min[k],v)
    max[k]=Math.max(max[k],v)
  })
  return {size:max.map((n,k)=>n-min[k]),center:max.map((n,k)=>(n+min[k])/2)}
}

// Keep the join preview separate from the user's module and its export counts.
export function companion(p,index){
  const port=p.ports[index]
  const opposite=(port.side+2)%4
  const ports=(p.connector==='gate'?[port]:p.ports.filter(q=>q.side===port.side))
    .map(q=>({...q,side:opposite,male:!q.male}))
  const gap=p.connector==='gate'?2*p.projection:0
  const [x,y]=atPort(p,port,0,gap+(port.side%2?p.width:p.length)/2)
  return {project:{...p,ports},shift:port.side%2?[x,0]:[0,y]}
}

export function inventory(p,parts,connection=-1){
  const items=[]
  function row(key,name,count,format='STL',note=''){
    if(!parts[key]||!count)return
    items.push({key,name,count,format,note,...bounds(parts[key])})
  }
  row('base','Base',1)
  row('frame','Marco',1)
  if(p.cover==='Clear')row('panel','Lámina transparente',1,'SVG','Material externo')
  else row('panel','Tapa opaca',1)
  const gate=p.connector==='gate',n=p.ports.length
  if(gate){
    row('gate','Rotor',n)
    row('retainer','Retenedor',n)
    if(n)row('bridge','Pletina',2,'STL','Por unión · 4 tornillos')
  }else{
    const free=p.ports.filter(q=>q.side!==p.ports[connection]?.side)
    row('cap','Cierre macho',free.filter(q=>q.male).length,'STL','Puertas libres')
    row('plug','Tapón hembra',free.filter(q=>!q.male).length,'STL','Puertas libres')
  }
  const joined=gate&&connection>=0
  row('screw','Tornillo',4+(gate?2*n:0)+(joined?4:0),'Externo',joined?'Incluye 4 de la unión':'Modelo orientativo')
  return items
}

// Transforms use print-space millimetres. Parts are detached vertically in the
// exploded view so each fastener stays aligned with its pilot hole.
export function assembly(p,parts,{cover=true,spread=0,connection=-1,closures=false}={}){
  const out=[]
  const add=(key,[x,y],z,angle=0,closed=false)=>out.push({key,x,y,z,angle,closed})
  const {height:h}=p
  const {anchor,bolt,offset,plate,retainer}=gateLayout(p)
  const screwLength=bounds(parts.screw).size[2]-2.2
  const screw=(point,top)=>add('screw',point,top-screwLength+spread)
  add('base',[0,0],0)
  if(cover){
    add('panel',[0,0],h-p.sheet+spread)
    add('frame',[0,0],h+2*spread)
    for(const point of cornerScrews(p))screw(point,h+p.frame+2*spread)
  }
  for(const [i,port] of p.ports.entries()){
    const angle=-port.side*90
    const at=(u,v)=>atPort(p,port,u,v)
    if(p.connector!=='gate'){
      if(closures&&port.side!==p.ports[connection]?.side)
        add(port.male?'cap':'plug',at(0,0),spread,angle+180)
      continue
    }
    add('gate',gateCenter(p,port),p.floor+spread,angle+(port.closed?90:0),!!port.closed)
    add('retainer',at(0,0),h+2*spread,angle)
    for(const x of [-offset,offset]){
      screw(at(x,anchor),h+retainer+2*spread)
      if(i===connection){
        const top=h+retainer+3*spread
        add('bridge',at(x,p.projection),top-plate,angle)
        screw(at(x,bolt),top)
        screw(at(x,2*p.projection-bolt),top)
      }
    }
  }
  return out
}
