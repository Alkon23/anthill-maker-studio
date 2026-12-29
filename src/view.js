import * as T from 'three'
import {OrbitControls} from 'three/addons/controls/OrbitControls.js'
import {STLExporter} from 'three/addons/exporters/STLExporter.js'
import {position,joint,gateLayout,sheetSize} from './model.js'
import {assembly} from './assembly.js'

function geometry({vertices,indices}){
  const geo=new T.BufferGeometry()
  geo.setAttribute('position',new T.BufferAttribute(vertices,3))
  geo.setIndex(new T.BufferAttribute(indices,1))
  return geo
}
export function stl(data){
  const mesh=new T.Mesh(geometry(data))
  const result=new STLExporter().parse(mesh,{binary:true})
  mesh.geometry.dispose()
  mesh.material.dispose()
  return result
}
export function viewport(host){
  const renderer=new T.WebGLRenderer({antialias:true,alpha:true})
  renderer.setPixelRatio(Math.min(2,devicePixelRatio))
  renderer.shadowMap.enabled=true
  renderer.shadowMap.type=T.PCFSoftShadowMap
  host.append(renderer.domElement)
  const scene=new T.Scene(),camera=new T.OrthographicCamera(-1,1,1,-1,.1,3000)
  camera.up.set(0,0,1)
  const orbit=new OrbitControls(camera,renderer.domElement)
  orbit.minZoom=.3
  orbit.maxZoom=6
  orbit.maxPolarAngle=Math.PI*.499
  const light=new T.DirectionalLight(0xfff8ea,2.1)
  light.position.set(-110,-130,260)
  light.castShadow=true
  light.shadow.mapSize.set(2048,2048)
  light.shadow.bias=-.00015
  light.shadow.normalBias=.08
  const ground=new T.Mesh(new T.PlaneGeometry(2000,2000),new T.ShadowMaterial({opacity:.16}))
  ground.position.z=-.1
  ground.receiveShadow=true
  const ambient=new T.HemisphereLight(0xfffaf1,0xffdbb0,1.66)
  ambient.position.set(0,0,1)
  const model=new T.Group()
  scene.add(ground,light,ambient,model)
  let w,h,p,flat=false,measure=true,covered=false
  let layout='',grid=false,special=false,options,meshes,labels=[],size,center
  const labelLayer=document.querySelector('#labels')
  function project(x,y,z=0){
    const pt=new T.Vector3(x,y,z).project(camera)
    return [(pt.x+1)*w/2,(1-pt.y)*h/2]
  }
  function dimension(start,end,value,side){
    const [x,y]=start,dx=end[0]-x,dy=end[1]-y,len=Math.hypot(dx,dy)
    if(len<70)return ''
    const angle=Math.atan2(dy,dx)*180/Math.PI
    const off=side*(flat?39:45)
    return `<g transform="translate(${x} ${y}) rotate(${angle})">
      <path d="M0 ${side*6}V${off+side*7}M${len} ${side*6}V${off+side*7}M0 ${off}H${len}"/>
      <path class="ticks" d="M-3 ${off+4}l6 -8M${len-3} ${off+4}l6 -8"/>
      <g transform="translate(${len/2} ${off}) rotate(${Math.abs(angle)>90?180:0})"><rect x="-36" y="-10" width="72" height="20" rx="4"/><text y="4">${value.toLocaleString('es')} mm</text></g></g>`
  }
  function render(){
    if(!p||!w)return
    renderer.render(scene,camera)
    for(const {node,x,y} of labels){
      const [left,top]=project(x,y)
      node.style.left=`${left}px`
      node.style.top=`${top}px`
    }
    const x=p.width/2,y=p.length/2,sx=camera.position.x>=orbit.target.x?1:-1,sy=camera.position.y<=orbit.target.y?1:-1
    document.querySelector('#dimensions').innerHTML=measure?
      dimension(project(-x,-sy*y),project(x,-sy*y),p.width,sy)+
      dimension(project(sx*x,-y),project(sx*x,y),p.length,sx):''
    const label=document.querySelector('#percent')
    if(label)label.textContent=Math.round(camera.zoom*100)+'%'
    const [cx,cy]=project(0,0)
    const scale=w*camera.zoom/(2*camera.right)
    if(flat&&!covered&&!special){
      const {depth:d,passage,gate}=joint(p)
      document.querySelector('#dimensions').innerHTML+=p.ports.map(port=>{
        const [px,py]=project(...position(p,port))
        const depth=port.male?d:-d
        const reach=(p.width-sheetSize(p)[0])/2+p.wall+3
        if(gate){
          const cy=-gateLayout(p).axis*scale
          const gap=port.closed?p.rotor*scale/2:0
          return `<g transform="translate(${px} ${py}) rotate(${port.side*90})">
            <path d="M0 ${-d*scale}V${cy-gap}M0 ${cy+gap}V${reach*scale}" stroke="#43290b" stroke-opacity=".28" stroke-width="${passage*scale}"/>
            <circle cy="${cy}" r="${p.rotor*scale/2}" fill="none" stroke="#674522" stroke-dasharray="4 3"/></g>`
        }
        return `<g transform="translate(${px} ${py}) rotate(${port.side*90})">
          <rect x="${-passage*scale/2}" y="${-depth*scale}" width="${passage*scale}" height="${(reach+depth)*scale}" fill="#683d1630" stroke="#674522" stroke-dasharray="4 3"/>
          <text y="${(port.male?-d/2:d+1.6)*scale+4}" style="fill:#38240c">${port.male?'M':'H'}</text></g>`
      }).join('')
    }
    document.querySelector('#axes').innerHTML=`<svg width="90" height="90">${['X','Y','Z'].map((l,i)=>{
      const [x,y]=project(+(i===0),+(i===1),+(i===2))
      const a=(x-cx)*31/scale,b=(y-cy)*31/scale
      if(Math.hypot(a,b)<4)return ''
      return `<g transform="translate(45 45)" fill="${['#c3533b','#418856','#4685c4'][i]}"><path stroke="currentColor" style="stroke:inherit" d="M0 0L${a} ${b}"/><circle cx="${a}" cy="${b}" r="8"/><text x="${a}" y="${b+3.5}" fill="white">${l}</text></g>`
    }).join('')}<circle cx="45" cy="45" r="4" fill="#746e5f"/></svg>`
  }
  function resize(){
    if(!p)return
    w=host.clientWidth;h=host.clientHeight
    renderer.setSize(w,h)
    const {width:x,length:y}=p
    const padding=w<600?94:185
    const d=joint(p).depth
    const scale=grid?Math.min((w-52)/size.x,(h-170)/size.y):
      special?Math.min((w-padding)/(.86*size.x+.55*size.y),(h-168)/(.41*size.x+.64*size.y+.73*size.z)):
      flat?Math.min((w-padding)/(x+d*2),(h-200)/(y+d*2)):
      Math.min((w-padding)/(.85*x+.54*y+2*d),(h-165)/(.4*x+.63*y+p.height+2*d))
    const k=2*Math.max(.2,scale)
    Object.assign(camera,{left:-w/k,right:w/k,bottom:-h/k,top:h/k})
    camera.updateProjectionMatrix()
    render()
  }
  function reset(){
    camera.zoom=1
    if(special)orbit.target.copy(center)
    else orbit.target.set(0,0,p.height/2)
    camera.position.copy(orbit.target).add(flat||grid?new T.Vector3(0,-.001,1300):new T.Vector3(525,-846,1014))
    orbit.update()
    resize()
  }
  function set(data,parts,isFlat,lid,tool,showDimensions,state){
    options=state;meshes=parts
    const {mode,solo,hidden,highlight,items,partner,connection}=state
    const spread=mode==='explode'?state.spread:0
    const columns=host.clientWidth<620?2:3
    const next=[state.farm?'farm':'module',mode,isFlat,solo,connection,columns,items.length,!!parts].join(':')
    const fit=layout!==next
    layout=next
    p=data;flat=isFlat;covered=lid
    grid=mode==='parts'&&!solo&&!!parts
    special=!!parts&&(state.farm||grid||!!solo||mode==='explode'||!!partner)
    measure=showDimensions&&!special
    ground.visible=!flat&&!grid&&!solo
    orbit.enabled=tool==='select'||tool==='pan'
    orbit.enableRotate=!flat&&!grid
    orbit.mouseButtons.LEFT=tool==='pan'||flat||grid?T.MOUSE.PAN:T.MOUSE.ROTATE
    host.style.cursor=orbit.enabled?'grab':'crosshair'
    labels=[]
    labelLayer.replaceChildren()
    for(const obj of [...model.children]){
      obj.traverse(child=>{child.geometry?.dispose();child.material?.dispose()})
      model.remove(obj)
    }
    function add(source,{key,x=0,y=0,z=0,angle=0,closed=false,p:design,id},parent=model){
      if(!source[key]||(!solo&&hidden.has(key)))return
      const item=state.farm&&(grid||solo)?items.find(it=>it.key===key):null
      const kind=item?.kind||key
      const material=design||item?.p||p
      const clear=kind==='panel'&&material.cover==='Clear'
      const geo=geometry(source[key]).toNonIndexed()
      geo.computeVertexNormals()
      const pos=geo.attributes.position,colors=[]
      const palette={gate:closed?0xc45636:0x338672,frame:0xd29b50,
        screw:0xadb4bf,bridge:0x447fc4,panel:clear?0x85c7dc:0xf4bf73}
      for(let i=0;i<pos.count;i++){
        const height=pos.getZ(i)
        const floor=kind==='base'&&Math.abs(height-material.floor)<.001
        const color=new T.Color(palette[kind]??(floor?0xbd803e:0xf4bf73))
        if(geo.attributes.normal.getZ(i)<.1)color.multiplyScalar(.62+.27*height/material.height)
        colors.push(color.r,color.g,color.b)
      }
      geo.setAttribute('color',new T.Float32BufferAttribute(colors,3))
      const mesh=new T.Mesh(geo,new T.MeshStandardMaterial({vertexColors:true,roughness:kind==='screw'?.42:.83,
        metalness:kind==='screw'?.42:0,transparent:clear,opacity:clear?.42:1,
        emissive:key===highlight?0x946000:id&&id===state.selected&&kind==='base'?0x392300:0}))
      mesh.position.set(x,y,z)
      mesh.rotation.z=angle*Math.PI/180
      mesh.castShadow=!clear
      mesh.receiveShadow=true
      parent.add(mesh)
      if(kind!=='screw'){
        const edge=new T.LineSegments(new T.EdgesGeometry(geo,38),new T.LineBasicMaterial({color:clear?0x286b83:0x583619,transparent:true,opacity:clear?.65:.32}))
        mesh.add(edge)
      }
    }
    if(parts&&solo){
      add(parts,{key:solo})
    }else if(grid){
      const visible=items.filter(item=>!hidden.has(item.key))
      const rows=Math.max(1,Math.ceil(visible.length/columns))
      size=new T.Vector3(columns*116,rows*96,80)
      center=new T.Vector3()
      visible.forEach((item,i)=>{
        const group=new T.Group()
        const x=(i%columns-(columns-1)/2)*116,y=((rows-1)/2-Math.floor(i/columns))*96
        group.position.set(x,y+9,0)
        group.rotation.set(-.65,0,-.42)
        group.scale.setScalar(79/Math.hypot(...item.size))
        const [cx,cy,cz]=item.center
        add(parts,{key:item.key,x:-cx,y:-cy,z:-cz},group)
        model.add(group)
        const node=document.createElement('button')
        node.dataset.action='solo:'+item.key
        node.textContent=`${item.name} ×${item.count}`
        node.title='Aislar pieza'
        labelLayer.append(node)
        labels.push({node,x,y:y-33})
      })
    }else if(state.farm){
      for(const row of state.rows)add(row.source,row)
    }else if(parts){
      const cover=lid||special
      const closures=mode==='explode'||state.closures
      for(const row of assembly(p,parts,{cover,spread,connection,closures}))add(parts,row)
      if(partner){
        const [dx,dy]=partner.shift
        for(const row of assembly(partner.project,partner.parts,{cover,spread})){
          add(partner.parts,{...row,x:row.x+dx,y:row.y+dy})
        }
      }
    }
    if(!grid){
      const box=new T.Box3().setFromObject(model)
      if(state.farm&&!box.isEmpty()){
        const c=box.getCenter(new T.Vector3())
        for(const child of model.children){child.position.x-=c.x;child.position.y-=c.y}
        box.translate(new T.Vector3(-c.x,-c.y,0))
      }
      size=box.getSize(new T.Vector3())
      center=box.getCenter(new T.Vector3())
      if(box.isEmpty()){size.set(p.width,p.length,p.height);center.set(0,0,p.height/2)}
    }
    const bound=Math.max(size.x,size.y,size.z,10)*1.5+10
    light.position.set(-110,-130,260).multiplyScalar(Math.max(1,bound/200))
    Object.assign(light.shadow.camera,{left:-bound,right:bound,top:bound,bottom:-bound,far:bound*4+700})
    light.shadow.camera.updateProjectionMatrix()
    if(fit)reset()
    else{
      if(special&&!grid){
        camera.position.add(center.clone().sub(orbit.target))
        orbit.target.copy(center)
        orbit.update()
      }
      resize()
    }
  }
  orbit.addEventListener('change',render)
  new ResizeObserver(()=>{
    if(grid)set(p,meshes,flat,covered,'select',false,options)
    else resize()
  }).observe(host)
  return {set,reset,project,zoom(f){
    camera.zoom=T.MathUtils.clamp(camera.zoom*f,.3,6)
    camera.updateProjectionMatrix();render()
  },point(e){
    const box=host.getBoundingClientRect()
    const v=new T.Vector3(2*(e.clientX-box.left)/w-1,1-2*(e.clientY-box.top)/h,0).unproject(camera)
    return [v.x,v.y]
  }}
}
