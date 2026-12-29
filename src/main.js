import '@fontsource-variable/manrope'
import '@fontsource/dm-mono/latin-400.css'
import './style.css'
import Module from 'manifold-3d'
import url from 'manifold-3d/manifold.wasm?url'
import {createIcons,Box,Settings,Download,ChevronDown,ChevronUp,Undo2,Redo2,Save,FolderOpen,Plus,Minus,Maximize,MousePointer2,Hand,Brush,Eraser,Plug,Axis3d,Grid2x2,Ruler,Layers,SlidersHorizontal,Shuffle,Printer,CircleCheck,TriangleAlert,Trash2,X,Sun,Moon,PenLine,FilePlus,Eye,EyeOff,Route,Shapes,Move3d,RotateCcw,FileJson,Scan,PanelRight,SquareDashed,Mouse,Waypoints} from 'lucide'
import {build,initial,position,sheetSize,sides,fitDefaults,joint,gateCenter,samples,footprint} from './model'
import {inventory,companion} from './assembly'
import {viewport,stl} from './view'
import {farmWorkspace} from './farm-ui'
import './farm.css'

const icons={Box,Settings,Download,ChevronDown,ChevronUp,Undo2,Redo2,Save,FolderOpen,Plus,Minus,Maximize,MousePointer2,Hand,Brush,Eraser,Plug,Axis3d,Grid2x2,Ruler,Layers,SlidersHorizontal,Shuffle,Printer,CircleCheck,TriangleAlert,Trash2,X,Sun,Moon,PenLine,FilePlus,Eye,EyeOff,Route,Shapes,Move3d,RotateCcw,FileJson,Scan,PanelRight,SquareDashed,Mouse,Waypoints}
const $=s=>document.querySelector(s)
const host=$('#viewport'),dialog=$('dialog')
const icon=name=>`<i data-lucide="${name.replace(/([a-z])([A-Z])/g,'$1-$2').toLowerCase()}"></i>`
const paint=()=>createIcons({icons,attrs:{width:18,height:18,'stroke-width':1.8}})
const escape=s=>s.replaceAll('&','&amp;').replaceAll('<','&lt;').replaceAll('"','&quot;')
const button=(id,glyph,title,text='',cls='',disabled=false)=>`<button data-action="${id}" class="${cls}" title="${title}" aria-label="${title}" ${disabled?'disabled':''}>${glyph?icon(glyph):''}${text}</button>`
const printer=['bed','nozzle','minimum']
const dovetail=['neck','angle','depth','gap','opening','passage']
const gateFields=['border','projection','housing','corner','rotor','radial','axial','grip','opening','passage']
const profile=[...printer,...dovetail,...gateFields,'hole','connector','integratedFrame']
const fields={
  width:['Ancho',36,500],length:['Largo',36,500],height:['Alto',5,100],floor:['Grosor del suelo',.5,20],
  wall:['Grosor de pared',.5,20],radius:['Radio de esquina',.1,12],count:['Cámaras',0,48,''],seed:['Semilla',0,999999,''],
  size:['Tamaño de cámara',30,170,'%'],tunnel:['Ancho del túnel',1,20],toolSize:['Diámetro del pincel',1,60],
  sheet:['Grosor de la tapa',.5,10],frame:['Grosor del marco',1,10],hole:['Diámetro del orificio guía',1,4],
  bed:['Volumen de impresión (lado)',100,600],nozzle:['Diámetro de la boquilla',.1,2],minimum:['Grosor mínimo de pared',.4,6],
  neck:['Ancho del cuello',6,40],depth:['Profundidad del encaje',2,14],angle:['Ángulo de la cola de milano',5,35,'°'],
  gap:['Holgura del encaje',.05,.8],passage:['Ancho del paso',1,20],opening:['Altura del paso',1,20],
  rotor:['Diámetro del rotor',9,24],radial:['Holgura radial',.05,.6],
  axial:['Holgura vertical',.05,.6],grip:['Altura de la palanca',2,12],
  border:['Ancho del borde',8,30],projection:['Saliente del conector',7.5,40],
  housing:['Ancho del conector',28,70],corner:['Radio del conector',.5,12]
}
const number=n=>n.toLocaleString('es')
const covers={Clear:'Transparente',Opaque:'Opaca'}
const names={Body:'Base',Doors:'Puertas',Interior:'Interior',Cover:'Tapa',Parts:'Lista de piezas'}
function parseProject(text){
  const q={...fitDefaults,...JSON.parse(text)}
  // Migrate only the old stock housing; keep custom dimensions on imported projects.
  if(!q.integratedFrame&&q.projection===14.5&&q.housing===32&&q.corner===4&&q.rotor===12){
    for(const key of ['projection','housing','corner'])q[key]=fitDefaults[key]
  }
  q.integratedFrame=true
  if(q.connector==='friction')q.connector='gate'
  if(!['dovetail','gate'].includes(q.connector))throw Error()
  for(const key of ['diameter','bore','insertion','clearance','chamfer'])delete q[key]
  const valid=Object.entries(fields).every(([k,[,min,max,unit]])=>Number.isFinite(q[k])&&q[k]>=min&&q[k]<=max&&(unit!==''||Number.isInteger(q[k])))
  if(!valid||typeof q.name!=='string'||!['Clear','Opaque'].includes(q.cover)||
    !Array.isArray(q.ports)||!q.ports.every(t=>sides[t.side]&&Number.isInteger(t.side)&&Number.isFinite(t.pos)&&t.pos>=0&&t.pos<=100&&typeof t.male==='boolean')||
    !Array.isArray(q.strokes)||!q.strokes.every(s=>Number.isFinite(s.r)&&s.r>0&&s.r<=30&&s.points.length&&s.points.every(pt=>Array.isArray(pt)&&pt.length===2&&pt.every(Number.isFinite))))throw Error()
  if(q.name==='Nest module 01')q.name=initial.name
  return q
}
let p=structuredClone(initial),dark=false
try{
  dark=localStorage.theme==='dark'
  if(localStorage.formic)p=parseProject(localStorage.formic)
}catch{}
const undo=[],redo=[],open=new Set(['Body','Interior'])
let flat=false,lid=false,measure=true,tool='select',result,lib,view,stroke,drag,saved=true,farm
const display={mode:'3d',spread:24,connection:-1,hidden:new Set(),solo:'',highlight:'',closures:false,items:[]}
function setMode(mode){
  flat=mode==='2d'
  tool='select'
  display.mode=mode
  display.solo=display.highlight=''
  display.hidden.clear()
  display.closures=false
  if(flat||mode==='parts')display.connection=-1
  $('#panel').scrollTop=0
}
const selected=bool=>bool?'selected':''
const field=k=>{
  const [label,min,max,unit='mm']=fields[k]
  return `<label>${label}<span class="value"><input aria-label="${label}" type="number" data-key="${k}" value="${p[k]}" min="${min}" max="${max}" step="${unit===''?1:'any'}">${unit}</span></label>`
}
const list=keys=>keys.map(field).join('')
function section(title,glyph,body,badge=''){
  const visible=open.has(title)
  return `<section class="section"><button class="sectionTitle" data-action="toggle:${title}" aria-expanded="${visible}">${icon(glyph)}${names[title]}${badge?`<small>${badge}</small>`:''}${icon(visible?'ChevronUp':'ChevronDown')}</button>${visible?`<div class="content">${body}</div>`:''}</section>`
}
function connectorSelector(){
  return `<label class="joint">Tipo de conector<select aria-label="Tipo de conector" data-connector>
    <option value="dovetail" ${p.connector==='dovetail'?'selected':''}>Cola de milano</option>
    <option value="gate" ${p.connector==='gate'?'selected':''}>Compuerta giratoria</option>
    </select></label><p>${p.connector==='gate'?`El marco sujeta los rotores. Las dos pletinas unen los módulos con cuatro tornillos. Separación entre bases: ${number(p.projection*2)} mm.`:'Desliza un módulo desde arriba para unir las puertas.'} Se aplica a todas las puertas del módulo.</p>`
}
function ports(){
  return connectorSelector()+button('settings','Settings','Ajustar dimensiones del conector','Dimensiones del conector','wide')+
    `<p>Arrastra las puertas en 2D o indica su posición en porcentaje. ${p.connector==='gate'?'Pulsa Abierta o Cerrada para girar cada compuerta en la vista previa.':'Pulsa Macho (M) o Hembra (H) para cambiar el tipo.'}</p>`+
  p.ports.map((q,i)=>`<div class="port">
    <select aria-label="Lado de la puerta ${i+1}" data-side="${i}">${sides.map((s,j)=>`<option ${q.side===j?'selected':''}>${s}</option>`).join('')}</select>
    ${p.connector==='gate'?button(`turn:${i}`,'',`${q.closed?'Abrir':'Cerrar'} compuerta ${i+1}`,q.closed?'Cerrada':'Abierta',selected(!q.closed)):button(`gender:${i}`,'','Cambiar tipo',q.male?'Macho':'Hembra')}
    <input aria-label="Posición de la puerta ${i+1}" type="number" min="0" max="100" data-pos="${i}" value="${q.pos}">%
    ${button(`delete:${i}`,'Trash2','Eliminar puerta')}</div>`).join('')+
    button('add','Plus','Añadir puerta','Añadir puerta','wide')+button('doors','Plug','Colocar puertas en el plano','Colocar en 2D',selected(tool==='doors')+' wide')+
    joinControl()
}
function joinControl(){
  if(!p.ports.length||!result.parts)return ''
  return `<label class="joint">Previsualizar unión<select data-join aria-label="Previsualizar unión">
    <option value="-1">Sin módulo vecino</option>${p.ports.map((port,i)=>`<option value="${i}" ${i===display.connection?'selected':''}>${i+1} · ${sides[port.side]} · ${number(port.pos)} %</option>`).join('')}</select></label>`
}
function prepareDisplay(){
  if(!result.parts||!p.ports[display.connection])display.connection=-1
  display.items=result.parts?inventory(p,result.parts,display.connection):[]
  if(!display.items.some(t=>t.key===display.solo))display.solo=''
  display.partner=null
  if(display.connection>=0&&!display.solo){
    if(result.neighbor?.index!==display.connection){
      const neighbor=companion(p,display.connection)
      const {parts}=build(lib,neighbor.project)
      result.neighbor={...neighbor,index:display.connection,parts}
    }
    display.partner=result.neighbor
  }
}
function visiblePart(key){
  if(display.hidden.has(key))return false
  if(display.mode==='parts')return true
  if(key==='bridge')return !!display.partner
  if(key==='panel'||key==='frame')return lid||display.mode==='explode'||!!display.partner
  if(key==='cap'||key==='plug')return display.closures||display.mode==='explode'
  if(key==='screw')return visiblePart('frame')||!!display.partner
  return true
}
function revealPart(key){
  display.hidden.delete(key)
  if(display.mode==='parts')return
  if(['panel','frame','screw'].includes(key))lid=true
  if(['cap','plug'].includes(key))display.closures=true
  if(key==='bridge'&&display.connection<0)display.connection=0
}
function partList(){
  const {mode,hidden,highlight,solo,items,connection}=display
  if(!items.length)return '<p>Corrige las dimensiones en la vista 3D para ver las piezas.</p>'
  const reset=solo||highlight||hidden.size?button('all','RotateCcw','Mostrar todas las piezas','Mostrar todas','wide'):''
  const cards=items.map(({key,name,count,format,note,size})=>{
    const file=format==='SVG'?'svg':key
    return `<article class="piece ${selected(highlight===key||solo===key)}">
      <button data-action="highlight:${key}" title="Resaltar ${name}">${name}<small>×${count}</small></button>
      <div>${button('hide:'+key,visiblePart(key)?'Eye':'EyeOff',`${visiblePart(key)?'Ocultar':'Mostrar'} ${name}`,'','',!!solo)}
      ${button('solo:'+key,'Scan',solo===key?'Volver':`Aislar ${name}`,'',selected(solo===key))}
      ${format==='Externo'?'':button('file:'+file,'Download',`Descargar ${name} · ${format}`)}</div>
      <p>${size.map(n=>number(+n.toFixed(2))).join(' × ')} mm · ${format}</p>
      ${note?`<p>${note}</p>`:''}</article>`
  }).join('')
  return `${mode==='explode'?`<label class="joint">Separación <input aria-label="Separación" id="spread" type="range" min="0" max="60" value="${display.spread}"></label>`:''}
    ${joinControl()}${connection>=0?'<p>Las cantidades excluyen el módulo vecino de referencia.</p>':''}
    <p>${mode==='parts'?'Una muestra por tipo, a escalas distintas. Pulsa su nombre para aislarla.':'Pulsa el nombre para resaltar la pieza o el icono de enfoque para aislarla.'}</p>
    ${reset}${cards}`
}
function applyTheme(){
  document.body.classList.toggle('dark',dark)
  const toggle=$('#theme'),label=dark?'Usar tema claro':'Usar tema oscuro'
  toggle.title=label
  toggle.setAttribute('aria-label',label)
  toggle.innerHTML=icon(dark?'Sun':'Moon')
  paint()
}
function ui(){
  prepareDisplay()
  const {mode,solo}=display
  const inspecting=mode==='parts'||mode==='explode'
  $('#project').innerHTML=button('project','','Menú del proyecto',`<span>${escape(p.name)}</span>${icon('ChevronDown')}`)
  $('#history').innerHTML=button('undo','Undo2','Deshacer','','',!undo.length)+button('redo','Redo2','Rehacer','','',!redo.length)
  $('#actions').innerHTML=button('settings','Settings','Ajustes')+button('save','Save','Guardar módulo JSON','<span>Guardar módulo</span>','save')+button('export','Download','Exportar módulo','Exportar','primary')+button('inspector','PanelRight','Mostrar u ocultar propiedades','','mobile')
  $('#mode').innerHTML=[['2d','Grid2x2','2D'],['3d','Box','3D'],['explode','Layers','Despiece'],['parts','Shapes','Piezas']].map(([key,glyph,text])=>button(key,glyph,text,text,selected(key===mode))).join('')
  $('#tools').innerHTML=[['select','MousePointer2','Seleccionar o girar'],['pan','Hand','Desplazar'],['brush','Brush','Dibujar cámara'],['tunnel','Route','Dibujar túnel'],['erase','Eraser','Borrar'],['doors','Plug','Colocar o mover puertas']].map(([id,g,t],i)=>(i===2||i===5?'<hr>':'')+button(id,g,t,'',selected(tool===id))).join('')
  $('#display').innerHTML=button('measure','Ruler','Mostrar u ocultar medidas','',selected(measure))+button('lid','Layers','Mostrar u ocultar tapa','',selected(lid))
  $('#tools').hidden=inspecting||!!solo
  $('#display').hidden=inspecting||!!solo||!!display.partner
  $('#zoom').innerHTML=button('out','Minus','Alejar')+'<span id="percent">100%</span>'+button('in','Plus','Acercar')+'<hr>'+button('reset','Maximize','Ajustar vista')
  const drawing=['brush','erase','tunnel'].includes(tool)
  $('#hint').innerHTML=tool==='doors'?'Pulsa un borde para añadir una puerta · Arrastra para moverla':drawing?`${tool==='erase'?'Borrar':'Dibujar'} · ${number(p[tool==='tunnel'?'tunnel':'toolSize'])} mm`:flat?'Arrastra para desplazar · Rueda para acercar':'Arrastra para girar · Rueda para acercar'
  $('#heading').innerHTML=`${icon('SlidersHorizontal')} Ajustes del módulo`+button('settings','Settings','Impresora y encajes')
  const total=footprint(p).map(number).join(' × ')
  $('#panel').innerHTML=section('Body','Box',`<div class="triple">${list(['width','length','height'])}</div><p>Con conectores: ${total} mm</p>`+list(['wall','floor','radius']))+
    (!flat?section('Parts','Layers',partList(),display.items.length):'')+
    section('Doors','Plug',ports(),String(p.ports.length))+
    section('Interior','Shapes',list(['count','size','tunnel'])+
    `<label title="Ajusta el alto de la base sin cambiar el suelo ni la tapa">Altura de cámara<span class="value"><input aria-label="Altura de cámara" type="number" data-key="cavity" min="1" max="${100-p.floor-p.sheet}" step="any" value="${+(p.height-p.floor-p.sheet).toFixed(3)}">mm</span></label>`+
    button('generate','Shuffle','Regenerar cámaras','Generar distribución','wide')+
    (flat?list(['seed','toolSize'])+button('clear','Trash2','Vaciar interior','Vaciar interior','wide'):'') )+
    section('Cover','Layers',`<div class="pair">${['Clear','Opaque'].map(c=>button(c,'',covers[c],covers[c],selected(p.cover===c))).join('')}</div>`+list(['sheet','frame'])+
    `<p>${p.cover==='Clear'?'Lámina externa':'Tapa impresa'}: ${sheetSize(p).map(number).join(' × ')} mm. Sujétala con el marco impreso y cuatro tornillos.</p>`+
    button('lid',lid?'EyeOff':'Eye','Mostrar u ocultar tapa',lid?'Ocultar tapa':'Ver tapa','wide'),covers[p.cover])
  if(inspecting){
    $('#heading').innerHTML=`${icon('Layers')} Lista de piezas`+button('3d','X','Volver al módulo')
    $('#panel').innerHTML=`<div class="content inventory">${partList()}</div>`
  }
  $('#workspace').classList.toggle('catalog',mode==='parts'&&!solo)
  if(mode==='parts')$('#hint').textContent='Muestras a distintas escalas'
  if(display.partner)$('#hint').innerHTML=button('disconnect','X','Salir de la unión','Salir de la unión')
  if(solo)$('#hint').innerHTML=button('all','RotateCcw','Mostrar todas las piezas','Mostrar todas')
  const warnings=result.warnings
  $('#hint').classList.toggle('error',!result.parts)
  if(!result.parts)$('#hint').textContent=warnings[0]
  $('footer').innerHTML=button('checks',warnings.length?'TriangleAlert':'CircleCheck','Comprobar geometría',warnings.length?`${warnings.length} aviso${warnings.length>1?'s':''}`:'Geometría válida',warnings.length?'error':'success')+
    `<span>${[p.width,p.length,p.height].map(number).join(' × ')} mm</span><span>${p.ports.length} puerta${p.ports.length===1?'':'s'}</span><span>${saved?'Guardado localmente':'Error al guardar'}</span>`+button('settings','Printer','Ajustes de impresión',`Bambu Lab A1 · ${number(p.nozzle)} mm`)
  paint()
  view.set(p,result.parts,flat,lid,tool,measure,display)
}
function rebuild(){
  try{result=build(lib,p)}catch(e){result={warnings:[e.message||'Dimensiones no válidas']}}
  saved=farm.sync(p)
  ui()
}
function change(fn){
  undo.push(structuredClone(p))
  if(undo.length>60)undo.shift()
  redo.length=0;fn();rebuild()
}
function modal(title,content){
  dialog.innerHTML=`<h2>${title}${button('close','X','Cerrar')}</h2>${content}`
  paint()
  if(!dialog.open)dialog.showModal()
}
function download(file,data){
  const a=document.createElement('a')
  a.download=p.name.replace(/[^\p{L}\d-]/gu,'-')+'-'+file
  a.href=URL.createObjectURL(new Blob([data]))
  a.click()
  setTimeout(()=>URL.revokeObjectURL(a.href),30000)
}
function settings(){
  const gate=p.connector==='gate'
  modal('Ajustes',`<h3>Bambu Lab A1</h3>${list(printer)}<h3>Puertas</h3>${connectorSelector()}${list(gate?gateFields:dovetail)}
    ${gate?`<p>Diámetro del alojamiento: ${number(p.rotor+2*p.radial)} mm. La palanca indica la dirección del paso.</p>`:''}
    <h3>Tornillos del marco</h3>${field('hole')}<p>Orificio del marco: ${number(p.hole+.7)} mm. Prueba los tornillos antes del montaje.</p>`+
  button('preset','Save','Guardar valores predeterminados','Usar en proyectos nuevos','wide'))
}
const issues=()=>result.warnings.map(t=>`<p class="error">${escape(t)}</p>`).join('')
function exportsMenu(){
  const gate=p.connector==='gate'
  const hardware=gate?[['gate','Rotor con palanca · 1 por puerta'],['bridge','Pletina · 2 por unión']]:[['cap','Cierre para puerta macho'],['plug','Tapón para puerta hembra']]
  const entries=[['base','Base del módulo'],['frame','Marco de sujeción'],p.cover==='Clear'?['svg','Plantilla de corte']:['panel','Tapa opaca'],...hardware,['calibration',gate?'Rotor y anillos de prueba':'Calibración del encaje']]
  modal('Exportar piezas',issues()+(result.parts?entries.filter(([key])=>!gate||p.ports.length||['base','frame','panel','svg'].includes(key)).map(([key,title])=>button('file:'+key,'Download',title,title+`<small>${key==='svg'?'SVG':'STL'}</small>`,'wide')).join(''):'')+
  `<p>Holguras de calibración de izquierda a derecha: ${samples.map(number).join(' · ')} mm. Mantén ese orden en el laminador.</p>${gate?'<p>Coloca la tapa y los rotores antes de fijar el marco con los cuatro tornillos de las esquinas. Atornilla las dos pletinas en los rebajes de la unión. Cierra ambas compuertas antes de separar los módulos. Retira las pletinas antes de levantar el marco, que también sujeta los rotores.</p>':''}<p>Este diseño no incluye rejillas de ventilación. Comprueba el encaje, la ventilación, la humedad y las posibles vías de escape antes de introducir hormigas.</p>`)
}
function action(id){
  if(id.startsWith('farm:'))return farm.action(id.slice(5))
  if(farm.active&&id!=='close')return farm.action(id)
  const [cmd,arg]=id.split(':')
  const q=p.ports[+arg]
  switch(cmd){
    case 'toggle':open.has(arg)?open.delete(arg):open.add(arg);break
    case 'inspector':document.body.classList.toggle('expanded');return
    case 'project':return modal('Diseño del módulo',`<input id="name" aria-label="Nombre del diseño" maxlength="60" value="${escape(p.name)}">`+button('rename','PenLine','Cambiar nombre','Cambiar nombre','wide')+button('new','FilePlus','Restablecer diseño','Restablecer diseño','wide')+button('load','FolderOpen','Reemplazar módulo','Reemplazar con módulo JSON','wide')+button('save','FileJson','Guardar módulo','Guardar módulo JSON','wide'))
    case 'rename':dialog.close();return change(()=>p.name=$('#name').value.trim()||'Sin título')
    case 'new':dialog.close();return change(()=>p=defaults())
    case 'load':dialog.close();return $('#file').click()
    case 'save':dialog.close();return download('proyecto.json',JSON.stringify(p,null,2))
    case 'settings':return settings()
    case 'preset':localStorage.defaults=JSON.stringify(Object.fromEntries(profile.map(k=>[k,p[k]])));dialog.close();return
    case 'close':return dialog.close()
    case 'checks':return modal('Comprobación de geometría',issues()||'<p>La malla y la distribución han superado las comprobaciones. Imprime las piezas de calibración y verifica las holguras antes de usar el módulo.</p>')
    case 'export':return exportsMenu()
    case 'file':{
      if(arg==='svg'){
        const [x,y]=sheetSize(p)
        return download('plantilla.svg',`<svg xmlns="http://www.w3.org/2000/svg" width="${x}mm" height="${y}mm" viewBox="0 0 ${x} ${y}"><rect width="${x}" height="${y}" fill="none" stroke="black" stroke-width=".01"/></svg>`)
      }
      const file={base:'base',frame:'marco',panel:'tapa',gate:'rotor',bridge:'pletina',cap:'cierre',plug:'tapon',calibration:'calibracion'}[arg]
      return download(file+'.stl',stl(result.parts[arg]||build(lib,p,true).parts[arg]))
    }
    case 'undo':case 'redo':{
      const [from,to]=cmd==='undo'?[undo,redo]:[redo,undo]
      if(from.length){to.push(p);p=from.pop();rebuild()}return
    }
    case 'in':case 'out':return view.zoom(cmd==='in'?1.2:1/1.2)
    case 'reset':return view.reset()
    case '2d':case '3d':case 'parts':case 'explode':setMode(cmd);break
    case 'disconnect':display.connection=-1;break
    case 'all':display.hidden.clear();display.solo=display.highlight='';lid=true;display.closures=true;break
    case 'solo':display.solo=display.solo===arg?'':arg;display.highlight='';break
    case 'highlight':
      display.highlight=display.highlight===arg?'':arg
      display.solo=''
      revealPart(arg)
      break
    case 'hide':
      if(visiblePart(arg))display.hidden.add(arg)
      else revealPart(arg)
      break
    case 'select':case 'pan':tool=cmd;break
    case 'measure':measure=!measure;break
    case 'lid':lid=!lid;tool='select';break
    case 'Clear':case 'Opaque':lid=true;tool='select';return change(()=>p.cover=cmd)
    case 'brush':case 'erase':case 'tunnel':case 'doors':
      setMode('2d');lid=false;tool=cmd;open.add(cmd==='doors'?'Doors':'Interior');break
    case 'generate':return change(()=>{p.seed=Math.floor(Math.random()*1e6);p.count||=9;lid=false})
    case 'clear':return change(()=>{p.count=0;p.strokes=[];tool='brush';lid=false})
    case 'delete':return change(()=>p.ports.splice(+arg,1))
    case 'gender':return change(()=>q.male=!q.male)
    case 'turn':return change(()=>q.closed=!q.closed)
    case 'add':{
      const options=sides.flatMap((_,side)=>Array.from({length:99},(_,i)=>({side,pos:i+1,male:true})))
      const score=t=>Math.min(t.pos,100-t.pos,...p.ports.filter(q=>q.side===t.side).map(q=>Math.abs(t.pos-q.pos)))*(t.side%2?p.length:p.width)
      const best=options.reduce((a,b)=>score(b)>score(a)?b:a)
      return change(()=>p.ports.push(best))
    }
  }
  ui()
}
document.addEventListener('click',e=>{
  const btn=e.target.closest('button')
  if(btn?.dataset.action)action(btn.dataset.action)
})
document.addEventListener('input',e=>{
  if(e.target.dataset.farm==='spread')return farm.input(e.target)
  if(e.target.id!=='spread')return
  display.spread=+e.target.value
  view.set(p,result.parts,flat,lid,tool,measure,display)
})
document.addEventListener('change',e=>{
  const el=e.target,{key,side,pos}=el.dataset
  if(el.dataset.farm)return farm.input(el)
  if(el.hasAttribute('data-join')){
    if(flat||display.mode==='parts')setMode('3d')
    display.solo=''
    display.connection=+el.value
    if(display.connection>=0)open.add('Parts')
    ui()
    return
  }
  if(el.hasAttribute('data-connector')){
    change(()=>p.connector=el.value)
    if(dialog.open)settings()
    return
  }
  if(key){
    if(!el.value||!el.checkValidity()){el.value=el.defaultValue;return}
    change(()=>{
      if(key==='cavity')p.height=+(+el.value+p.floor+p.sheet).toFixed(3)
      else p[key]=+el.value
    })
    if(dialog.open)settings()
  }
  if(side!==undefined)change(()=>p.ports[side].side=sides.indexOf(el.value))
  if(pos!==undefined)change(()=>p.ports[pos].pos=Math.min(100,Math.max(0,+el.value)))
})
$('#file').onchange=async e=>{
  try{
    const text=await e.target.files[0].text()
    if(farm.active)farm.load(JSON.parse(text),e.target.dataset.import==='module')
    else{const imported=parseProject(text);change(()=>p=imported)}
  }
  catch{modal('No se pudo abrir el proyecto','Selecciona un archivo JSON válido de Anthill Maker Studio (AMS).')}
  e.target.value=''
}
document.onkeydown=e=>{
  if(dialog.open||e.target.matches('input,select'))return
  if(e.ctrlKey||e.metaKey){
    const cmd={s:'save',z:e.shiftKey?'redo':'undo',y:'redo'}[e.key.toLowerCase()]
    if(cmd){e.preventDefault();action(cmd)}
  }else if(e.key==='Escape')action('select')
}
function edge([x,y]){
  const u=x/p.width+.5,v=.5-y/p.length
  const gaps=[Math.abs(v*p.length),Math.abs((1-u)*p.width),Math.abs((1-v)*p.length),Math.abs(u*p.width)]
  const side=gaps.indexOf(Math.min(...gaps))
  return {side,pos:Math.round(Math.max(0,Math.min(1,side%2?v:u))*100)}
}
host.onpointerdown=e=>{
  if(!flat||tool==='select'||tool==='pan'||stroke||drag)return
  host.setPointerCapture(e.pointerId)
  const [x,y]=view.point(e)
  if(tool==='doors'){
    const near=([a,b])=>Math.hypot(x-a,y-b)<Math.max(5,joint(p).width/2)
    const i=p.ports.findIndex(t=>near(position(p,t))||(p.connector==='gate'&&near(gateCenter(p,t))))
    drag={i,...edge([x,y])}
  }else stroke={r:(tool==='tunnel'?p.tunnel:p.toolSize)/2,erase:tool==='erase',points:[[x/p.width,y/p.length]]}
}
host.onpointermove=e=>{
  if(!stroke&&!drag)return
  const [x,y]=view.point(e)
  if(drag)Object.assign(drag,edge([x,y]))
  const [a,b]=view.project(0,0),scale=view.project(1,0)[0]-a
  if(stroke){
    const last=stroke.points.at(-1)
    if(Math.hypot(x-last[0]*p.width,y-last[1]*p.length)>.4)stroke.points.push([x/p.width,y/p.length])
  }
  const path=stroke?stroke.points.map(([u,v])=>[a+u*p.width*scale,b-v*p.length*scale]).join(' '):view.project(...position(p,drag)).join(',')+' '+view.project(...position(p,drag)).join(',')
  $('#dimensions').innerHTML=`<polyline points="${path}" fill="none" stroke="${stroke?.erase?'#ba423c':'#357651'}" opacity=".7" stroke-width="${scale*(stroke?stroke.r*2:joint(p).width)}" stroke-linecap="round"/>`
}
host.onpointerup=()=>{
  if(stroke||drag)change(()=>{
    if(stroke)p.strokes.push(stroke)
    if(drag){
      const {i,side,pos}=drag
      if(i<0)p.ports.push({side,pos,male:true})
      else Object.assign(p.ports[i],{side,pos})
    }
    stroke=drag=null
  })
}
host.onpointercancel=()=>{stroke=drag=null;ui()}
function defaults(){
  const data=structuredClone(initial)
  return localStorage.defaults?parseProject(JSON.stringify({...data,integratedFrame:false,...JSON.parse(localStorage.defaults)})):data
}
async function start(){
  applyTheme()
  $('#theme').addEventListener('click',()=>{
    dark=!dark
    localStorage.theme=dark?'dark':'light'
    applyTheme()
  })
  $('#hint').textContent='Cargando el editor…'
  lib=await Module({locateFile:()=>url})
  lib.setup()
  view=viewport(host)
  farm=farmWorkspace({lib,view,parse:parseProject,button,paint,modal,defaults,
    edit(data){
      p=data;undo.length=redo.length=0;display.connection=-1;lid=false
      setMode('3d');rebuild()
    }})
  farm.start(p)
}
start().catch(e=>{console.error(e);$('#hint').textContent='No se pudo iniciar el editor. Comprueba la compatibilidad con WebGL 2 y vuelve a cargar la página.'})
