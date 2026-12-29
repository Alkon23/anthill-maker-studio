import {initial,sides} from './model.js'
import {moduleTypes,newFarm,readFarm,nextId,dataFor,buildDesigns,inspect,instances,materials,groupOf,turnGroup,translate,nearest,align,realign} from './farm.js'
import {drawing,farmZip,partFile,safe} from './farm-export.js'

const $=s=>document.querySelector(s)
const num=v=>v.toLocaleString('es',{maximumFractionDigits:2})
const plural=(n,text)=>`${n} ${text}${n===1?'':'s'}`
const clone=structuredClone

export function farmWorkspace({lib,view,parse,button,paint,modal,edit,theme,defaults}){
  const map=$('#farm-map'),cache=new Map(),history=[],future=[]
  const btn=(id,glyph,title,text='',cls='',disabled=false)=>button('farm:'+id,glyph,title,text,cls,disabled)
  let project,selected,models,report,items,active=true,saved=true,pending='',drag=null,lastClick=null,editStart
  let mode='2d',cover=true,moveGroup=true,hand=false,spread=24,solo='',zoom=1,pan=[0,0],scale=1,origin=[0,0],fitBox
  const current=()=>project.modules.find(m=>m.id===selected)
  const design=()=>project.designs.find(d=>d.id===current().design)
  const save=()=>{
    try{localStorage.formicFarm=JSON.stringify(project);saved=true}catch{saved=false}
    return saved
  }
  function snapshot(){return {project:clone(project),selected}}
  function record(before){
    history.push(before)
    if(history.length>50)history.shift()
    future.length=0
  }
  function change(fn,fit=false){
    const before=snapshot()
    fn()
    record(before)
    refresh(fit)
  }
  function refresh(fit=false){
    pending='';drag=null;solo=''
    if(!current())selected=project.modules[0].id
    models=buildDesigns(lib,project,cache)
    report=inspect(lib,project,models)
    project.links=report.links
    items=materials(project,models)
    if(fit||!fitBox)resetMap()
    save()
    render()
  }
  function resetMap(){
    fitBox=report.box
    pan=[0,0];zoom=1
  }
  function download(name,data){
    const a=document.createElement('a')
    a.download=project.name.replace(/[^\p{L}\d-]/gu,'-')+'-'+name
    a.href=URL.createObjectURL(new Blob([data]));a.click()
    setTimeout(()=>URL.revokeObjectURL(a.href),30000)
  }
  function draw(layout=report,snap){
    if(!active||mode!=='2d'||!fitBox)return
    const w=map.clientWidth,h=map.clientHeight
    if(!w||!h)return
    const pad=w<540?64:176
    scale=Math.max(.02,Math.min((w-pad)/fitBox.w,(h-205)/fitBox.h,5))*zoom
    origin=[(fitBox.x+fitBox.r)/2+pan[0],(fitBox.y+fitBox.t)/2+pan[1]]
    map.setAttribute('viewBox',`${origin[0]-w/scale/2} ${-origin[1]-h/scale/2} ${w/scale} ${h/scale}`)
    map.innerHTML=drawing(project,models,layout,{selected,pending,snap,scale})
    $('#percent').textContent=Math.round(zoom*100)+'%'
    map.style.cursor=hand?'grab':'default'
    $('#hint').textContent=snap?.reason||layout.errors[0]||(snap?'Suelta para conectar':pending?'Elige una puerta verde de otro módulo':'Arrastra para mover · Doble clic para editar')
    $('#hint').classList.toggle('error',!!(layout.errors.length||snap?.reason))
  }
  function render3d(){
    if(!active||mode==='2d')return
    const parts=Object.fromEntries(items.map(t=>[t.key,t.data]))
    const rows=mode==='parts'?[]:instances(project,models,{cover:mode==='explode'||cover,spread:mode==='explode'?spread:0})
    view.set(design().data,parts,false,true,'select',false,{farm:true,mode,items,solo,rows,
      selected,hidden:new Set(),connection:-1,spread})
  }
  function moduleList(){
    const group=groupOf(project,selected)
    const rows=project.modules.map(m=>{
      const d=project.designs.find(t=>t.id===m.design)
      const shared=project.modules.filter(t=>t.design===m.design).length>1
      return btn(`pick:${m.id}`,'Box','Seleccionar módulo '+m.id,
        `<span>${safe(m.name)}<em>${moduleTypes[d.type].label} · ${num(d.data.width)} × ${num(d.data.length)}${shared?' · Vinculado':''}</em></span><small>${m.id}</small>`,
        `moduleRow ${selected===m.id?'selected':group.has(m.id)?'related':''}`)
    }).join('')
    return `<div class="fleet"><h3>Módulos <small>${project.modules.length}</small></h3>${rows}
      ${btn('add','Plus','Añadir módulo','Añadir módulo','wide')}
      ${btn('library','FolderOpen','Biblioteca de diseños','Biblioteca','wide')}</div>`
  }
  function properties(){
    const m=current(),d=design(),p=dataFor(project,m)
    const linked=project.modules.filter(t=>t.design===m.design).length
    const ports=report.ports.filter(t=>t.id===m.id).map(t=>{
      const q=p.ports[t.index]
      const link=project.links.find(l=>l.a===m.id&&l.i===t.index||l.b===m.id&&l.j===t.index)
      const peer=link&&(link.a===m.id?link.b:link.a)
      const type=p.connector==='gate'?'Compuerta':q.male?'Macho':'Hembra'
      return `<div class="farmDoor"><span>${t.index+1} · ${sides[t.side]}<em>${type} · ${link?'Módulo '+peer:'Libre'}</em></span>
        ${p.connector==='gate'?btn(`gate:${t.index}`,'','Girar compuerta '+(t.index+1),q.closed?'Cerrada':'Abierta',q.closed?'':'selected'):''}
        ${link?btn('focus:'+t.index,'Scan','Ver unión con el módulo '+peer):btn('port:'+t.index,'Plug','Conectar puerta '+(t.index+1),'',pending===t.key?'selected':'')}</div>`
    }).join('')
    return `<div class="content inventory">
      <label class="joint">Nombre<input class="farmName" maxlength="60" data-farm="name" value="${safe(m.name)}"></label>
      <p>${moduleTypes[d.type].label} · ${num(p.width)} × ${num(p.length)} × ${num(p.height)} mm · ${90*m.turn}°</p>
      ${btn('edit','PenLine','Editar módulo','Editar módulo','wide')}
      ${linked>1?`<p>El diseño se comparte con ${linked-1} ${linked===2?'copia':'copias'}. Los cambios se aplican a todas.</p>${btn('unlink','Plug','Desvincular diseño','Desvincular diseño','wide')}`:''}
      <div class="pair">${btn('rotate','RotateCcw','Girar 90°','Girar 90°')}${btn('duplicate','Box','Duplicar módulo','Duplicar')}</div>
      <label><input type="checkbox" data-farm="group" ${moveGroup?'checked':''}> Mover y girar el grupo</label>
      ${project.links.some(l=>[l.a,l.b].includes(m.id))?btn('detach','Plug','Separar módulo','Separar módulo','wide'):''}
      <h3>Puertas <small>${p.ports.length}</small></h3>${ports||'<p>Sin puertas</p>'}
      ${closeEndsButton()}
      <p>Selecciona dos puertas libres para alinear los módulos automáticamente.</p>
      ${btn('remove','Trash2','Eliminar módulo','Eliminar módulo','wide error',project.modules.length===1)}
    </div>`
  }
  function closeEndsButton(){
    return report.openEnds.length?btn('closeEnds','Plug','Cerrar compuertas libres de todo el hormiguero',`Cerrar salidas libres (${report.openEnds.length})`,'wide'):''
  }
  function bill(){
    return `<div class="content inventory">
      ${mode==='explode'?`<label class="joint">Separación<input type="range" min="0" max="60" data-farm="spread" value="${spread}"></label>`:''}
      <p>Cantidades para todo el hormiguero. ${mode==='parts'?'Una muestra por tipo, a distintas escalas.':''}</p>
      ${items.map(t=>`<article class="piece ${solo===t.key?'selected':''}">
        ${btn('solo:'+t.key,'','Aislar '+t.name,`${t.name}<small>×${t.count}</small>`)}
        <div>${btn('solo:'+t.key,'Scan','Inspeccionar '+t.name)}${t.format==='Externo'?'':btn('file:'+t.key,'Download','Descargar '+t.name)}</div>
        <p>${t.size.map(num).join(' × ')} mm · ${t.format}</p></article>`).join('')}
      <p>Los tornillos son orientativos. Comprueba las medidas antes del montaje.</p></div>`
  }
  function render(){
    if(!active)return
    const flat=mode==='2d',list=mode==='parts'||mode==='explode'
    document.body.classList.add('farm')
    $('#workspace').classList.toggle('catalog',mode==='parts'&&!solo)
    $('#library').innerHTML=moduleList()
    $('#switch').innerHTML=btn('home','Waypoints','Hormiguero','Hormiguero','selected')+btn('edit','Box','Editar módulo','Módulo')
    $('#project').innerHTML=btn('project','','Menú del proyecto',`<span>${safe(project.name)}</span> ▾`)
    $('#history').innerHTML=btn('undo','Undo2','Deshacer','','',!history.length)+btn('redo','Redo2','Rehacer','','',!future.length)
    $('#actions').innerHTML=btn('theme','Sun','Cambiar tema')+btn('save','Save','Guardar proyecto','<span>Guardar</span>','save')+btn('export','Download','Exportar hormiguero','Exportar','primary')+btn('inspector','PanelRight','Propiedades','','mobile')
    $('#mode').innerHTML=[['2d','Grid2x2','2D'],['3d','Box','3D'],['explode','Layers','Despiece'],['parts','Shapes','Piezas']].map(([id,g,t])=>btn(id,g,t,t,id===mode?'selected':'')).join('')
    $('#tools').hidden=!flat
    $('#tools').innerHTML=btn('select','MousePointer2','Seleccionar','',hand?'':'selected')+btn('pan','Hand','Desplazar','',hand?'selected':'')+'<hr>'+btn('rotate','RotateCcw','Girar 90°')+btn('duplicate','Box','Duplicar')+btn('add','Plus','Añadir módulo')
    $('#display').hidden=mode!=='3d'
    $('#display').innerHTML=btn('cover','Layers','Mostrar u ocultar tapas','',cover?'selected':'')
    $('#zoom').innerHTML=btn('out','Minus','Alejar')+'<span id="percent">100%</span>'+btn('in','Plus','Acercar')+'<hr>'+btn('reset','Maximize','Ajustar vista')
    $('#hint').classList.remove('error')
    $('#hint').innerHTML=solo?btn('solo','RotateCcw','Mostrar todas','Mostrar todas'):mode==='parts'?'Muestras a distintas escalas':'Arrastra para girar · Rueda para acercar'
    $('#heading').innerHTML=list?'Lista de piezas':`Módulo ${selected} ${btn('edit','PenLine','Editar módulo')}`
    $('#panel').innerHTML=list?bill():properties()
    const count=report.errors.length+report.warnings.length
    $('footer').innerHTML=btn('checks',count?'TriangleAlert':'CircleCheck','Comprobar montaje',count?plural(count,'aviso'):'Montaje válido',count?'error':'success')+
      `<span>${num(report.box.w)} × ${num(report.box.h)} mm</span><span>${plural(project.modules.length,'módulo')} · ${project.links.length} ${project.links.length===1?'conexión':'conexiones'} · ${report.ports.length-report.busy.size} libres</span><span>${saved?'Guardado localmente':'Error al guardar'}</span>`+btn('list','Box','Lista de módulos','Módulos','mobile')
    paint()
    map.hidden=!flat
    $('#workspace').classList.toggle('mapActive',flat)
    if(flat)draw()
    else render3d()
  }
  function editModule(){
    editStart=snapshot()
    active=false
    document.body.classList.remove('farm','expanded')
    map.hidden=true
    $('#workspace').classList.remove('mapActive')
    $('#library').replaceChildren()
    $('#switch').innerHTML=btn('home','Waypoints','Volver al hormiguero','Hormiguero')+button('3d','Box','Módulo','Módulo','selected')
    edit(clone(design().data))
  }
  function sync(p){
    const d=design()
    if(JSON.stringify(d.data)===JSON.stringify(p))return saved
    const old=d.data
    d.data=clone(p)
    for(const m of project.modules.filter(m=>m.design===d.id)){
      if(m.name===old.name)m.name=p.name
      if(old.ports.length!==p.ports.length)m.gates={}
      for(const [i,t] of p.ports.entries())if(old.ports[i]?.closed!==t.closed)delete m.gates[i]
    }
    realign(project,editStart.project,selected)
    project.links=inspect(lib,project,buildDesigns(lib,project,cache)).links
    return save()
  }
  function back(){
    if(active)return
    const lost=editStart.project.links.filter(l=>!project.links.some(t=>l.a===t.a&&l.b===t.b&&l.i===t.i&&l.j===t.j))
    if(JSON.stringify(editStart.project)!==JSON.stringify(project))record(editStart)
    active=true
    document.body.classList.remove('expanded')
    mode='2d'
    refresh(true)
    if(lost.length)modal('Revisa las conexiones',`<p>Estas uniones ya no coinciden después de editar el diseño:</p>${lost.map(l=>`<p>Módulo ${l.a} · puerta ${l.i+1} ↔ módulo ${l.b} · puerta ${l.j+1}</p>`).join('')}<p>Elige dos puertas compatibles para volver a unirlos o deshaz la edición.</p>`)
  }
  function add(data,linkedId=null){
    change(()=>{
      const id=nextId(project.modules),designId=linkedId||nextId(project.designs)
      if(!linkedId)project.designs.push({id:designId,type:'basic',data:clone(data)})
      const margin=data.connector==='gate'?data.projection:data.depth
      project.modules.push({id,design:designId,name:linkedId||project.modules.some(m=>m.name===data.name)?`Nido ${id}`:data.name,
        x:report.box.r+margin+data.width/2+32,y:current().y,turn:0,gates:{}})
      selected=id;mode='2d'
    },true)
  }
  function moveIds(){return moveGroup?groupOf(project,selected):new Set([selected])}
  function choosePort(key){
    if(report.busy.has(key))return
    if(!pending||pending===key){
      pending=pending===key?'':key
      mode='2d';render();return
    }
    const before=snapshot()
    try{
      align(project,pending,key)
      const test=inspect(lib,project,models)
      if(test.errors.length)throw Error(test.errors[0])
      record(before);refresh(true)
    }catch(e){
      project=before.project;pending='';render()
      modal('No se puede conectar',`<p>${safe(e.message)}</p>`)
    }
  }
  const issueList=()=>[...report.errors,...report.warnings].map(t=>`<p class="error">${safe(t)}</p>`).join('')
  function action(id){
    const [cmd,arg]=id.split(':')
    const m=current()
    const close=()=>$('dialog').close()
    const item=items.find(t=>t.key===arg)
    switch(cmd){
      case 'home':return back()
      case 'edit':return editModule()
      case 'theme':theme();break
      case 'inspector':document.body.classList.toggle('expanded');return
      case 'list':return modal('Módulos',moduleList())
      case 'project':return modal('Hormiguero',`<input id="name" maxlength="60" aria-label="Nombre del hormiguero" value="${safe(project.name)}">`+
        btn('rename','PenLine','Cambiar nombre','Cambiar nombre','wide')+btn('new','FilePlus','Nuevo hormiguero','Nuevo hormiguero','wide')+
        btn('load','FolderOpen','Abrir proyecto','Abrir proyecto JSON','wide')+btn('save','Save','Guardar proyecto','Guardar proyecto JSON','wide'))
      case 'rename':close();return change(()=>project.name=$('#name').value.trim()||'Mi hormiguero')
      case 'new':close();return change(()=>{project=newFarm(defaults());selected=1;mode='2d'},true)
      case 'load':close();$('#file').dataset.import='farm';return $('#file').click()
      case 'save':close();return download('proyecto.json',JSON.stringify(project,null,2))
      case 'checks':return modal('Comprobación del montaje',issueList()+closeEndsButton()||'<p>Las uniones y los contornos de las bases son compatibles. Verifica los ajustes con una impresión de prueba.</p>')
      case 'closeEnds':close();return change(()=>{
        for(const {id,index} of report.openEnds)project.modules.find(t=>t.id===id).gates[index]=true
      })
      case 'export':return modal('Exportar hormiguero',issueList()+`<p>${plural(project.modules.length,'módulo')} · ${plural(items.length,'referencia')}. El ZIP incluye el proyecto, plano SVG, lista CSV, modelos STL y plantillas de corte.</p>`+
        btn('zip','Download','Descargar ZIP','Descargar ZIP','wide primary',!!report.errors.length)+btn('save','Save','Guardar proyecto','Guardar proyecto JSON','wide')+
        '<p>Comprueba las holguras, los cierres, la ventilación y la humedad antes de introducir hormigas.</p>')
      case 'zip':return download('hormiguero.zip',farmZip(project,models,report,items))
      case 'file':return download(`${item.key}.${item.format.toLowerCase()}`,partFile(item))
      case 'undo':case 'redo':{
        const [from,to]=cmd==='undo'?[history,future]:[future,history]
        if(!from.length)return
        to.push(snapshot())
        const state=from.pop();project=state.project;selected=state.selected
        return refresh(true)
      }
      case '2d':case '3d':case 'parts':case 'explode':mode=cmd;solo=pending='';$('#panel').scrollTop=0;break
      case 'solo':solo=solo===arg?'':arg||'';break
      case 'pick':close();selected=+arg;solo='';if(['parts','explode'].includes(mode))mode='2d';break
      case 'add':case 'library':return modal('Biblioteca de diseños',
        btn('basic','Plus','Nuevo módulo básico','Nuevo módulo básico','wide')+btn('import','FolderOpen','Importar módulo','Importar módulo JSON','wide')+
        '<h3>Diseños del proyecto</h3><p>Al colocar un diseño se crea una copia vinculada. Puedes desvincularla desde sus propiedades.</p>'+
        project.designs.map(d=>btn('place:'+d.id,'Box','Colocar diseño '+d.id,`${safe(d.data.name)} · ${num(d.data.width)} × ${num(d.data.length)}`,'wide libraryItem')).join(''))
      case 'basic':close();return add({...defaults(),name:`Nido ${nextId(project.modules)}`})
      case 'import':close();$('#file').dataset.import='module';return $('#file').click()
      case 'place':close();return add(project.designs.find(d=>d.id===+arg).data,+arg)
      case 'duplicate':return modal('Duplicar módulo',btn('copy','Box','Copia independiente','Copia independiente','wide')+btn('linked','Waypoints','Copia vinculada','Copia vinculada','wide')+'<p>Las copias vinculadas comparten el diseño. La posición, la orientación y el estado de cada compuerta son independientes.</p>')
      case 'copy':case 'linked':close();return add(dataFor(project,m),cmd==='linked'?m.design:null)
      case 'unlink':return change(()=>{
        const d=clone(design());d.id=nextId(project.designs);d.data.name=m.name
        m.design=d.id;project.designs.push(d)
      })
      case 'remove':if(project.modules.length>1)return change(()=>{project.modules=project.modules.filter(t=>t!==m)},true);return
      case 'detach':return change(()=>{
        const {width,length}=design().data
        m.x=report.box.r+(m.turn%2?length:width)/2+60
      },true)
      case 'focus':{
        const port=report.ports.find(t=>t.key===`${selected}:${arg}`)
        mode='2d';pending='';solo='';zoom=2
        fitBox={x:port.x-60,r:port.x+60,y:port.y-60,t:port.y+60,w:120,h:120}
        pan=[0,0];document.body.classList.remove('expanded');break
      }
      case 'port':return choosePort(`${selected}:${arg}`)
      case 'gate':return change(()=>m.gates[arg]=!dataFor(project,m).ports[arg].closed)
      case 'rotate':return change(()=>turnGroup(project,moveIds(),m),true)
      case 'select':case 'pan':hand=cmd==='pan';pending='';break
      case 'cover':cover=!cover;break
      case 'reset':if(mode!=='2d')return view.reset();resetMap();return draw()
      case 'in':case 'out':{
        const factor=cmd==='in'?1.2:1/1.2
        if(mode!=='2d')return view.zoom(factor)
        zoom=Math.min(12,Math.max(.15,zoom*factor));return draw()
      }
    }
    render()
  }
  function input(el){
    if(el.dataset.farm==='spread'){spread=+el.value;render3d()}
    if(el.dataset.farm==='group')moveGroup=el.checked
    if(el.dataset.farm==='name')change(()=>current().name=el.value.trim()||'Nido')
  }
  function load(value,asModule){
    if(asModule)return add(parse(JSON.stringify(value)))
    const imported=readFarm(value,parse)
    change(()=>{project=imported;selected=project.modules[0].id;mode='2d'},true)
  }
  map.onwheel=e=>{e.preventDefault();action(e.deltaY<0?'in':'out')}
  map.onpointerdown=e=>{
    if(drag||e.button>1)return
    const key=e.target.closest('[data-port]')?.dataset.port
    if(key&&!hand&&!report.busy.has(key))return choosePort(key)
    const id=Number(e.target.closest('[data-module]')?.dataset.module||key?.split(':')[0])
    const moving=id&&!hand&&e.button===0
    if(moving)selected=id
    pending=''
    map.setPointerCapture(e.pointerId)
    drag={x:e.clientX,y:e.clientY,pan:[...pan],before:snapshot(),ids:moving?moveIds():null,pointer:e.pointerId}
  }
  map.onpointermove=e=>{
    if(!drag||drag.pointer!==e.pointerId)return
    const x=(e.clientX-drag.x)/scale,y=(drag.y-e.clientY)/scale
    if(!drag.moved&&Math.hypot(x,y)*scale<3)return
    drag.moved=true
    if(!drag.ids){
      pan=[drag.pan[0]-x,drag.pan[1]-y];draw();return
    }
    project=clone(drag.before.project)
    translate(project,drag.ids,x,y)
    const snap=nearest(project,drag.ids,Math.min(18,30/scale))
    if(snap&&!snap.reason)translate(project,drag.ids,snap.dx,snap.dy)
    draw(inspect(lib,project,models),snap)
  }
  map.onpointerup=e=>{
    if(!drag||drag.pointer!==e.pointerId)return
    const {before,moved,ids}=drag
    drag=null
    if(moved&&ids){
      record(before);return refresh()
    }
    if(!moved&&ids){
      if(lastClick?.id===selected&&performance.now()-lastClick.time<350){lastClick=null;return editModule()}
      lastClick={id:selected,time:performance.now()}
    }
    render()
  }
  map.onpointercancel=()=>{if(drag){project=drag.before.project;drag=null;render()}}
  new ResizeObserver(()=>draw()).observe(map)
  function start(fallback){
    try{project=localStorage.formicFarm?readFarm(JSON.parse(localStorage.formicFarm),parse):newFarm(fallback)}
    catch{
      project=newFarm(fallback)
      try{if(localStorage.formicFarm)localStorage.formicFarmBackup=localStorage.formicFarm}catch{}
      modal('No se pudo abrir el hormiguero','Se ha abierto el módulo anterior. Puedes cargar una copia JSON desde el menú del proyecto.')
    }
    selected=project.modules[0].id
    refresh(true)
  }
  return {start,action,input,load,sync,back,get active(){return active}}
}
