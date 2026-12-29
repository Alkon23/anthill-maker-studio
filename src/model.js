export const fitDefaults={
  connector:'dovetail',rotor:12,radial:.2,axial:.25,grip:5
}
export const samples=[.1,.15,.2,.25,.3]
export const initial = {
  ...fitDefaults,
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
  return {gate,depth:gate?0:p.depth,width:gate?p.rotor:p.neck,passage:p.passage}
}
export function gateCenter(p,port){
  const [x,y]=position(p,port),r=p.rotor/2+2.5
  return [[x,y-r],[x-r,y],[x,y+r],[x+r,y]][port.side]
}
export function sheetSize(p){
  const inset=p.connector==='gate'?p.rotor+5:Math.max(p.depth+1.6,8)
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
  function output(key,solid){
    if(solid.status()!=='NoError'||solid.isEmpty()) throw Error('No se pudo generar la pieza. Revisa las dimensiones.')
    const mesh=solid.getMesh()
    parts[key]={vertices:mesh.vertProperties.slice(),indices:mesh.triVerts.slice()}
  }
  try{
    const {width:w,length:l,height:h,floor,gap:g,opening}=p
    const {gate,depth:d,width,passage}=joint(p)
    const [sw,sl]=sheetSize(p), z=h-p.sheet, aw=sw-2*p.wall, al=sl-2*p.wall
    const a=width/2, b=gate?a+9:a+d*Math.tan(p.angle*Math.PI/180)
    const tolerance=gate?p.radial:g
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
    const maleSides=new Set(p.ports.filter(q=>q.male).map(q=>q.side))
    const span=[w+d*(maleSides.has(1)+maleSides.has(3)),l+d*(maleSides.has(0)+maleSides.has(2))]
    if(Math.max(...span,h+p.frame)>p.bed) warnings.push('La pieza supera el volumen de impresión.')
    const body=round(w,l,p.radius)
    const screws=[]
    for(const x of [-1,1]) for(const y of [-1,1]) screws.push([x*(w/2-4.5),y*(l/2-4.5)])
    const holes=r=>union(screws.map(pt=>disk(pt,r)))
    const tongue=gate?null:keep(new C([[[-a+.2,-.5],[a-.2,-.5],[a,0],[b,d],[-b,d],[-a,0]]]))
    const socket=gap=>keep(keep(tongue.rotate(180)).offset(gap,'Miter'))
    const cylinder=(start,end,r)=>shift(keep(M.cylinder(end-start,r,r,64)),[0,0,start])
    const combine=items=>keep(M.union(items))
    const stem=a-1.6,frameHoles=[]
    let outline=body
    const bores=[],paths=[],targets=[]
    for(const [i,q] of p.ports.entries()){
      const length=q.side%2?l:w
      if(Math.min(q.pos,100-q.pos)*length/100<b+tolerance+Math.max(9,p.radius) ||
        p.ports.slice(0,i).some(t=>t.side===q.side&&Math.abs(q.pos-t.pos)*length/100<2*(b+tolerance)+p.minimum))
        warnings.push(`La puerta ${i+1} se solapa con una esquina u otra puerta.`)
      const reach=((q.side%2?w-aw:l-al)/2)+4
      const pt=position(p,q)
      if(gate){
        const center=gateCenter(p,q)
        bores.push(shift(cylinder(floor,h+1,a+p.radial),[...center,0]))
        frameHoles.push(shift(keep(C.circle(stem+p.radial,64)),center))
        // Two screw-on straps span the seam, one on either side of the rotor.
        const direction=[1,-1,-1,1][q.side]
        for(const sign of [-1,1]){
          const offset=sign*(a+5)
          screws.push(q.side%2?[pt[0]+direction*4.5,pt[1]+offset]:[pt[0]+offset,pt[1]-direction*4.5])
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
    output('frame',fill(frameHoles.length?cut(rim,union(frameHoles)):rim,0,p.frame))
    if(gate){
      // The shoulder stays captive under the frame. The grip fits through its opening.
      const shoulder=h-floor-p.axial,top=h-floor+p.frame+.4
      const rotor=combine([cylinder(0,shoulder,a),cylinder(shoulder,top,stem),
        fill(round(2.6,2*stem-1.2,.7),top,p.grip)])
      const valve=cut(rotor,fill(rect(passage,width+2),sill,opening))
      output('gate',valve)
      if(extras){
        const strap=cut(round(8,17,2),union([-4.5,4.5].map(y=>disk([0,y],(p.hole+.7)/2))))
        output('bridge',fill(strap,0,p.frame))
        const tests=[shift(valve,[0,width+6,0])]
        for(const [i,gap] of samples.entries()){
          const ring=cut(cylinder(0,5,a+2.5),cylinder(-1,6,a+gap))
          tests.push(shift(ring,[i*(width+8),0,0]))
        }
        output('calibration',combine(tests))
      }
    }else if(extras){
      const block=shift(rect(2*b+6,d+3),[0,-(d+3)/2])
      const plug=union([shift(rect(2*b+6,3),[0,-1.5]),tongue])
      output('plug',fill(plug,0,h))
      output('cap',fill(cut(block,socket(g)),0,h))
      const tests=[]
      for(let i=0;i<5;i++){
        const x=i*(2*b+10)
        const female=fill(cut(block,socket((i+2)/20)),0,6)
        tests.push(shift(female,[x,0,0]),shift(fill(plug,0,6),[x,6,0]))
      }
      output('calibration',keep(M.union(tests)))
    }
    return {parts,warnings,polygons:interior.toPolygons()}
  }finally{for(const r of resources.reverse())if(!r.isDeleted())r.delete()}
}
