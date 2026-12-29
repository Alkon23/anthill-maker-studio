import * as T from 'three'
import {OrbitControls} from 'three/addons/controls/OrbitControls.js'
import {STLExporter} from 'three/addons/exporters/STLExporter.js'
import {position,joint,gateCenter,sheetSize} from './model.js'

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
    const x=p.width/2,y=p.length/2,sx=camera.position.x>=orbit.target.x?1:-1,sy=camera.position.y<=orbit.target.y?1:-1
    document.querySelector('#dimensions').innerHTML=measure?
      dimension(project(-x,-sy*y),project(x,-sy*y),p.width,sy)+
      dimension(project(sx*x,-y),project(sx*x,y),p.length,sx):''
    const label=document.querySelector('#percent')
    if(label)label.textContent=Math.round(camera.zoom*100)+'%'
    const [cx,cy]=project(0,0)
    const scale=w*camera.zoom/(2*camera.right)
    if(flat&&!covered){
      const {depth:d,passage,gate}=joint(p)
      document.querySelector('#dimensions').innerHTML+=p.ports.map(port=>{
        const [px,py]=project(...position(p,port))
        const depth=port.male?d:-d
        const reach=(p.width-sheetSize(p)[0])/2+p.wall+3
        if(gate){
          const cy=(p.rotor/2+2.5)*scale
          const gap=port.closed?p.rotor*scale/2:0
          return `<g transform="translate(${px} ${py}) rotate(${port.side*90})">
            <path d="M0 0V${cy-gap}M0 ${cy+gap}V${reach*scale}" stroke="#43290b" stroke-opacity=".28" stroke-width="${passage*scale}"/>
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
    const scale=flat?Math.min((w-padding)/(x+d*2),(h-200)/(y+d*2)):
      Math.min((w-padding)/(.85*x+.54*y),(h-165)/(.4*x+.63*y+p.height))
    const k=2*Math.max(.2,scale)
    Object.assign(camera,{left:-w/k,right:w/k,bottom:-h/k,top:h/k})
    camera.updateProjectionMatrix()
    render()
  }
  function reset(){
    camera.zoom=1
    orbit.target.set(0,0,p.height/2)
    camera.position.copy(orbit.target).add(flat?new T.Vector3(0,-.001,420):new T.Vector3(175,-282,338))
    orbit.update()
    resize()
  }
  function set(data,parts,isFlat,lid,tool,showDimensions){
    const fit=!p||flat!==isFlat
    p=data;flat=isFlat;measure=showDimensions;covered=lid
    ground.visible=!flat
    orbit.enabled=tool==='select'||tool==='pan'
    orbit.enableRotate=!flat
    orbit.mouseButtons.LEFT=tool==='pan'||flat?T.MOUSE.PAN:T.MOUSE.ROTATE
    host.style.cursor=orbit.enabled?'grab':'crosshair'
    for(const obj of [...model.children]){
      obj.geometry.dispose();obj.material.dispose();model.remove(obj)
    }
    const bound=Math.max(p.width,p.length)*.8+10
    Object.assign(light.shadow.camera,{left:-bound,right:bound,top:bound,bottom:-bound,far:700})
    light.shadow.camera.updateProjectionMatrix()
    function add(key,z,clear=false,port=null){
      const geo=geometry(parts[key]).toNonIndexed()
      geo.computeVertexNormals()
      const pos=geo.attributes.position,colors=[]
      for(let i=0;i<pos.count;i++){
        const height=pos.getZ(i)
        const floor=key==='base'&&Math.abs(height-p.floor)<.001
        const color=new T.Color(port?(port.closed?0xc45636:0x338672):clear?0xa9dce1:key==='frame'?0xd29b50:floor?0xbd803e:0xf4bf73)
        if(geo.attributes.normal.getZ(i)<.1)color.multiplyScalar(.62+.27*height/p.height)
        colors.push(color.r,color.g,color.b)
      }
      geo.setAttribute('color',new T.Float32BufferAttribute(colors,3))
      const mesh=new T.Mesh(geo,new T.MeshStandardMaterial({vertexColors:true,roughness:.83,transparent:clear,opacity:clear?.33:1}))
      mesh.position.z=z
      if(port){
        mesh.position.set(...gateCenter(p,port),z)
        mesh.rotation.z=(-port.side+(port.closed?1:0))*Math.PI/2
      }
      mesh.castShadow=!clear
      mesh.receiveShadow=true
      model.add(mesh)
      if(!clear){
        const edge=new T.LineSegments(new T.EdgesGeometry(geo,38),new T.LineBasicMaterial({color:0x754112,transparent:true,opacity:.32}))
        edge.position.copy(mesh.position)
        edge.rotation.copy(mesh.rotation)
        model.add(edge)
      }
    }
    if(parts){
      add('base',0)
      if(parts.gate)for(const port of p.ports)add('gate',p.floor,false,port)
      if(lid){add('panel',p.height-p.sheet,p.cover==='Clear');add('frame',p.height)}
    }
    if(fit)reset()
    else resize()
  }
  orbit.addEventListener('change',render)
  new ResizeObserver(resize).observe(host)
  return {set,reset,project,zoom(f){
    camera.zoom=T.MathUtils.clamp(camera.zoom*f,.3,6)
    camera.updateProjectionMatrix();render()
  },point(e){
    const box=host.getBoundingClientRect()
    const v=new T.Vector3(2*(e.clientX-box.left)/w-1,1-2*(e.clientY-box.top)/h,0).unproject(camera)
    return [v.x,v.y]
  }}
}
