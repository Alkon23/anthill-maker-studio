export const fitDefaults={
  connector:'dovetail',rotor:12,radial:.2,axial:.25,grip:5,
  border:8,projection:9,housing:30,corner:3
}
export const samples=[.1,.15,.2,.25,.3]
export const initial = {
  ...fitDefaults,
  integratedFrame:true,
  name:'Hormiguero 01', width:120, length:100, height:13, floor:2, wall:3.2,
  radius:6, sheet:2, frame:3, hole:2.6, cover:'Clear', nozzle:0.4,
  bed:256, minimum:1.6, neck:14, depth:5, angle:16, gap:0.2,
  passage:5, opening:5, count:9, seed:42, size:100, tunnel:5,
  toolSize:10, strokes:[],
  ports:[0,1,2,3].map(side=>({side,pos:50,male:side%2===0}))
}
export const sides=['Norte','Este','Sur','Oeste']
export function position(p,{side,pos}){
  const x=p.width*(pos/100-.5), y=p.length*(.5-pos/100)
  return [[x,p.length/2],[p.width/2,y],[x,-p.length/2],[-p.width/2,y]][side]
}
export function joint(p){
  const gate=p.connector==='gate'
  return {gate,depth:gate?p.projection:p.depth,width:gate?p.rotor:p.neck,passage:p.passage}
}
// Local X runs along the door, +Y points out of the module.
export function atPort(p,port,u,v){
  const [x,y]=position(p,port)
  return [[x+u,y+v],[x+v,y-u],[x-u,y-v],[x-v,y+u]][port.side]
}
export function gateLayout(p){
  return {axis:p.projection-p.rotor/2-2,offset:p.rotor/2+4,
    bolt:p.projection-3.5,plate:1.6}
}
export function gateCenter(p,port){
  return atPort(p,port,0,gateLayout(p).axis)
}
export function footprint(p){
  const {gate,depth}=joint(p)
  const edges=new Set(p.ports.filter(q=>gate||q.male).map(q=>q.side))
  return [p.width+depth*(edges.has(1)+edges.has(3)),p.length+depth*(edges.has(0)+edges.has(2))]
}
export function cornerScrews(p){
  return [-1,1].flatMap(x=>[-1,1].map(y=>[x*(p.width/2-4.5),y*(p.length/2-4.5)]))
}
export function sheetSize(p){
  const inset=p.connector==='gate'?p.border:Math.max(p.depth+1.6,8)
  return [p.width-2*inset,p.length-2*inset]
}
const distance=(a,b)=>Math.hypot(a[0]-b[0],a[1]-b[1])

// All sections lie in XY. Z=0 is the print bed.
export function build(lib,p,extras=false){
  const {CrossSection:C,Manifold:M}=lib
  const resources=[]
  function keep(v){ resources.push(v); return v }
  const rect=(w,h)=>keep(C.square([w,h],true))
  const round=(w,h,r)=>keep(rect(w-2*r,h-2*r).offset(r,'Round',2,48))
  const shift=(s,v)=>keep(s.translate(v))
  const disk=(point,r)=>shift(keep(C.circle(r,32)),point)
  const union=list=>keep(C.union(list))
  const cut=(s,t)=>keep(s.subtract(t))
  const fill=(s,z,h)=>shift(keep(s.extrude(h)),[0,0,z])
  const offset=(s,d)=>keep(s.offset(d,'Round',2,32))
  const place=(s,port)=>shift(keep(s.rotate(-90*port.side)),position(p,port))
  const link=(a,b,r)=>keep(C.hull([disk(a,r),disk(b,r)]))
  const parts={},warnings=[]
  let closures
  function output(key,solid){
    if(solid.status()!=='NoError'||solid.isEmpty()) throw Error('No se pudo generar la pieza. Revisa las dimensiones.')
    const mesh=solid.getMesh()
    parts[key]={vertices:mesh.vertProperties.slice(),indices:mesh.triVerts.slice()}
  }
  try{
    const {width:w,length:l,height:h,floor,gap:g,opening}=p
    const {gate,depth:d,width,passage}=joint(p)
    const [sw,sl]=sheetSize(p), z=h-p.sheet, aw=sw-2*p.wall, al=sl-2*p.wall
    const a=width/2, b=gate?p.housing/2:a+d*Math.tan(p.angle*Math.PI/180)
    const tolerance=gate?p.radial:g
    const {offset:lug,bolt,plate}=gateLayout(p)
    if(gate&&p.ports.length){
      // The well can extend into the border, leaving a wall before the sheet recess.
      const minDepth=Math.max(7.5,width+2+p.radial+g+p.minimum-p.border)
      if(d<minDepth-1e-6)
        throw Error(`Aumenta el saliente a ${Math.ceil(minDepth*100)/100} mm o más para mantener el rotor separado de la tapa.`)
      if(p.frame<plate+1.2-1e-6)
        throw Error('Aumenta el grosor del marco a 2,8 mm o más para alojar las pletinas.')
      if(b<lug+5||p.corner>b-lug-.5||p.corner*2>=d+.5)
        throw Error('Aumenta el ancho del conector o reduce el radio de sus esquinas.')
      if(p.hole>3.2)throw Error('Usa un orificio guía de hasta 3,2 mm para las pletinas.')
    }
    // At 90° the ends of the transverse slot must lie entirely behind the socket wall.
    if(gate&&passage/Math.SQRT2+p.radial+p.axial>=a)
      throw Error('El paso es demasiado ancho para cerrar la compuerta. Aumenta el diámetro del rotor o reduce el ancho del paso.')
    const sill=gate?Math.max(1.6,p.minimum):0
    if(Math.min(aw,al)<14||z-floor<opening+p.minimum+sill||p.radius*2>=Math.min(w,l))
      throw Error('Aumenta las dimensiones de la base o reduce el rebaje, el radio o la altura del paso.')
    if(width-passage<2*p.minimum||Math.min(p.wall,p.frame,floor)<p.minimum||p.minimum<2*p.nozzle)
      warnings.push('Revisa el grosor mínimo de las paredes, el suelo y el marco según el diámetro de la boquilla.')
    if(p.tunnel<p.nozzle*2) warnings.push('El ancho del túnel es inferior al doble del diámetro de la boquilla.')
    if(!gate&&Math.max(d+1.6,8)-d-g<p.minimum-.001 && p.ports.some(t=>!t.male))
      warnings.push('El conector hembra deja una pared demasiado fina junto a la tapa.')
    if(p.radius>9&&4.5-(p.radius-4.5)*(Math.SQRT2-1)<(p.hole+.7)/2+p.minimum)
      warnings.push('El redondeo de la esquina deja poco material alrededor del tornillo.')
    if(Math.min(w,l)/2<b+12) warnings.push('El conector es demasiado ancho para esta base.')
    const span=footprint(p)
    if(Math.max(...span,h+p.frame)>p.bed) warnings.push('La pieza supera el volumen de impresión.')
    const body=round(w,l,p.radius)
    const screws=cornerScrews(p)
    const holes=r=>union(screws.map(pt=>disk(pt,r)))
    const tongue=gate?null:keep(new C([[[-a+.2,-.5],[a-.2,-.5],[a,0],[b,d],[-b,d],[-a,0]]]))
    const socket=gap=>keep(keep(tongue.rotate(180)).offset(gap,'Miter'))
    const cylinder=(start,end,r)=>shift(keep(M.cylinder(end-start,r,r,64)),[0,0,start])
    const combine=items=>keep(M.union(items))
    const stem=a-1.6
    // Round only the two outer corners. Overlap the body for a solid union.
    function tab(start){
      const top=shift(round(p.housing,d-start,p.corner),[0,(d+start)/2])
      return union([top,shift(rect(p.housing,(d-start)/2),[0,start+(d-start)/4])])
    }
    const housing=gate&&p.ports.length?tab(-.5):null
    let outline=body
    const bores=[],paths=[],targets=[],stemHoles=[],pockets=[]
    for(const [i,q] of p.ports.entries()){
      const length=q.side%2?l:w
      if(Math.min(q.pos,100-q.pos)*length/100<b+(gate?p.radius:tolerance+Math.max(9,p.radius)) ||
        p.ports.slice(0,i).some(t=>t.side===q.side&&Math.abs(q.pos-t.pos)*length/100<2*(b+tolerance)+p.minimum))
        warnings.push(`La puerta ${i+1} se solapa con una esquina u otra puerta.`)
      const reach=((q.side%2?w-aw:l-al)/2)+4
      const pt=position(p,q)
      if(gate){
        const center=gateCenter(p,q)
        outline=union([outline,place(housing,q)])
        bores.push(shift(cylinder(floor,h+1,a+p.radial),[...center,0]))
        stemHoles.push(shift(keep(C.circle(stem+p.radial,64)),center))
        for(const sign of [-1,1]){
          screws.push(atPort(p,q,sign*lug,bolt))
          pockets.push(place(shift(round(7,14,.9),[sign*lug,d]),q))
        }
      }else{
        outline=q.male?union([outline,place(tongue,q)]):cut(outline,place(socket(g),q))
      }
      const channel=place(shift(rect(passage,reach+d+1),[0,(d+1-reach)/2]),q)
      bores.push(fill(channel,floor+sill,opening))
      const target=[Math.max(-aw/2+3,Math.min(aw/2-3,pt[0])),Math.max(-al/2+3,Math.min(al/2-3,pt[1]))]
      targets.push(target)
    }
    let seed=p.seed
    const rand=()=>((seed=(1664525*seed+1013904223)>>>0)/4294967296)
    const cols=Math.max(1,Math.min(p.count,Math.round(Math.sqrt(p.count*aw/al))))
    const rows=Math.ceil(p.count/cols)
    const centers=[]
    for(let i=0;i<p.count;i++){
      const row=Math.floor(i/cols),n=Math.min(cols,p.count-row*cols)
      const dx=aw/n,dy=al/rows
      const x=dx*(i%cols+.5+(rand()-.5)*.16)-aw/2,y=dy*(row+.5+(rand()-.5)*.14)-al/2
      const r=Math.min(dx,dy)*(.31+rand()*.07)*p.size/100
      const pt=[x,y]
      const blobs=[disk(pt,r*.86)]
      for(let j=0;j<6;j++){
        const t=j*Math.PI/3
        blobs.push(disk([x+Math.cos(t)*r*.69,y+Math.sin(t)*r*.48],r*(.34+rand()*.28)))
      }
      paths.push(union(blobs))
      if(i){
        const prev=i%cols&&(!row||rand()>.42)?i-1:i-cols
        paths.push(link(pt,centers[prev],p.tunnel/2))
      }
      centers.push(pt)
    }
    for(const t of targets){
      if(centers.length){
        const near=centers.reduce((a,b)=>distance(t,a)<distance(t,b)?a:b)
        paths.push(link(t,near,p.tunnel/2))
      }
    }
    let interior=paths.length?offset(offset(union(paths),2),-2):cut(body,body)
    for(const stroke of p.strokes){
      const pts=stroke.points.map(([x,y])=>[x*w,y*l])
      const line=union(pts.map((pt,i)=>link(pt,pts[i-1]||pt,stroke.r)))
      interior=stroke.erase?cut(interior,line):union([interior,line])
    }
    const limit=round(aw,al,Math.min(4,aw/4,al/4))
    interior=keep(keep(interior.intersect(limit)).simplify(.045))
    const groups=interior.isEmpty()?[]:interior.decompose()
    groups.forEach(keep)
    if(groups.length!==1) warnings.push(groups.length?'Hay cámaras sin conectar.':'Dibuja cámaras o genera una distribución.')
    if(targets.some(t=>keep(interior.intersect(disk(t,.5))).isEmpty())) warnings.push('Hay una puerta sin acceso a las cámaras.')
    const closed=offset(offset(interior,p.minimum/2),-p.minimum/2)
    if(cut(closed,interior).area()>1) warnings.push('Hay paredes interiores demasiado finas.')
    const seat=rect(sw+2*g,sl+2*g)
    const drilled=cut(outline,holes(p.hole/2))
    const cuts=[fill(seat,z,p.sheet+1),...bores]
    if(groups.length) cuts.push(fill(interior,floor,h))
    const base=fill(drilled,0,h)
    output('base',cut(base,combine(cuts)))
    const panel=rect(sw,sl)
    output('panel',fill(panel,0,p.sheet))
    const rim=cut(cut(outline,holes((p.hole+.7)/2)),round(sw-3,sl-3,3))
    if(gate&&p.ports.length){
      // The continuous frame captures every rotor shoulder. Only the joining
      // plates need screws at the seam; the frame uses its four corner screws.
      const frame=fill(cut(rim,union(stemHoles)),0,p.frame)
      output('frame',cut(frame,fill(union(pockets),p.frame-plate,plate+1)))
      const shoulder=h-floor-p.axial,top=h-floor+p.frame+.4
      const rotor=combine([cylinder(0,shoulder,a),cylinder(shoulder,top,stem),
        fill(round(2.6,2*stem-1.2,.7),top,p.grip)])
      const valve=cut(rotor,fill(rect(passage,width+2),sill,opening))
      output('gate',valve)
      const strap=cut(round(6.5,13.4,1.3),union([-3.5,3.5].map(y=>disk([0,y],(p.hole+.7)/2))))
      output('bridge',fill(strap,0,plate))
      if(extras){
        const tests=[shift(valve,[0,width+6,0])]
        for(const [i,gap] of samples.entries()){
          const ring=cut(cylinder(0,5,a+2.5),cylinder(-1,6,a+gap))
          tests.push(shift(ring,[i*(width+8),0,0]))
        }
        output('calibration',combine(tests))
      }
    }else{
      output('frame',fill(rim,0,p.frame))
    }
    if(!gate){
      const block=shift(rect(2*b+6,d+3),[0,-(d+3)/2])
      const plug=union([shift(rect(2*b+6,3),[0,-1.5]),tongue])
      const cap=cut(block,socket(g))
      closures={plug:plug.toPolygons(),cap:cap.toPolygons()}
      output('plug',fill(plug,0,h))
      output('cap',fill(cap,0,h))
      if(extras){
        const tests=[]
        for(const [i,gap] of samples.entries()){
          const x=i*(2*b+10)
          const female=fill(cut(block,socket(gap)),0,6)
          tests.push(shift(female,[x,0,0]),shift(fill(plug,0,6),[x,6,0]))
        }
        output('calibration',combine(tests))
      }
    }
    // Nominal hardware envelope for inspection only; no printable screw export.
    const screwLength=Math.min(10,h+p.frame-1)
    output('screw',combine([cylinder(0,screwLength,p.hole/2),cylinder(screwLength,screwLength+2.2,(p.hole+3.2)/2)]))
    return {parts,warnings,polygons:interior.toPolygons(),outline:outline.toPolygons(),closures}
  }finally{for(const r of resources.reverse())if(!r.isDeleted())r.delete()}
}
