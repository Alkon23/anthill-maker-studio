import {zipSync,strToU8} from 'fflate'
import {sheetSize,position,gateCenter} from './model.js'
import {dataFor,incompatibility} from './farm.js'
import {stl} from './view.js'

export const safe=s=>String(s).replaceAll('&','&amp;').replaceAll('<','&lt;').replaceAll('>','&gt;').replaceAll('"','&quot;')
const fmt=v=>Math.round(v*100)/100
const path=polys=>polys.map(poly=>'M'+poly.map(([x,y])=>`${fmt(x)},${fmt(y)}`).join('L')+'Z').join('')

export function drawing(farm,models,report,{selected,pending,snap,scale=2,print=false}={}){
  const {box,ports,busy,bad,collisions}=report
  const nodes=farm.modules.map(m=>{
    const model=models.get(m.design),p=dataFor(farm,m),[sw,sl]=sheetSize(p)
    const color=collisions.has(m.id)||model.error?'#c23924':m.id===selected?'#986800':'#956333'
    const doors=p.ports.map((q,i)=>{
      const [x,y]=position(p,q)
      const gate=p.connector==='gate'
      const depth=gate?p.projection:q.male?p.depth:-p.depth
      const reach=(p.width-sw)/2+p.wall+3
      const [gx,gy]=gateCenter(p,q)
      const closure=!gate&&model.closures&&!busy.has(`${m.id}:${i}`)?`<path transform="rotate(180)" d="${path(model.closures[q.male?'cap':'plug'])}" fill="#d49d58" stroke="#97642b" stroke-width=".35"/>`:''
      return `<g transform="translate(${x} ${y}) rotate(${-90*q.side})">${closure}<path d="M0 ${depth}V${-reach}" stroke="#874e23" stroke-width="${p.passage}" opacity=".57"/></g>`+
        (gate?`<g transform="translate(${gx} ${gy}) rotate(${90*(q.side+Number(q.closed))})"><circle r="${p.rotor/2}" fill="${q.closed?'#b84f34':'#307562'}"/><path d="M0 -3V3" stroke="white" stroke-width="1.6" stroke-linecap="round"/></g>`:'')
    }).join('')
    const title=`${m.id} · ${safe(m.name.slice(0,23))}`
    const fs=Math.min(13/scale,Math.min(p.width,p.length)/Math.max(4,m.name.slice(0,23).length*.65+4))
    return `<g data-module="${m.id}" transform="translate(${m.x} ${-m.y})">
      <g transform="scale(1 -1) rotate(${-90*m.turn})">
        <path d="${path(model.outline)}" fill="${m.id===selected?'#ffcd79':'#f1bc72'}" stroke="${color}" stroke-width="${(m.id===selected?2.5:1.3)/scale}"/>
        <rect x="${-sw/2}" y="${-sl/2}" width="${sw}" height="${sl}" fill="#ffdb9a" stroke="#ab743a" stroke-width=".45"/>
        <path d="${path(model.polygons)}" fill-rule="evenodd" fill="#b87939" stroke="#975f2c" stroke-width=".4"/>
        ${doors}
      </g>
      <g pointer-events="none"><rect x="${-fs*(title.replace(/&\w+;/g,'_').length*.32+1)}" y="${-fs}" width="${fs*(title.replace(/&\w+;/g,'_').length*.64+2)}" height="${fs*2}" rx="${fs*.45}" fill="${m.id===selected?'#25261f':'#fffaf1'}" opacity=".96"/>
      <text y="${fs*.34}" text-anchor="middle" font-family="sans-serif" font-weight="600" font-size="${fs}" fill="${m.id===selected?'#fff':'#3e301e'}">${title}</text></g></g>`
  }).join('')
  const source=ports.find(port=>port.key===pending)
  const markers=ports.map(port=>{
    const near=port.key===snap?.a.key||port.key===snap?.b.key
    const candidate=source&&source.id!==port.id&&!busy.has(port.key)
    const invalid=bad.has(port.key)||near&&snap.reason||candidate&&incompatibility(source,port)
    const color=invalid?'#c14030':busy.has(port.key)?'#2673bd':near||candidate||pending===port.key?'#25825b':'#d79f00'
    return `<circle data-port="${port.key}" cx="${port.x}" cy="${-port.y}" r="${(near||pending===port.key?8:5.5)/scale}" fill="${color}" stroke="white" stroke-width="${1.5/scale}"/>`
  }).join('')
  const content=nodes+markers
  return print?`<svg xmlns="http://www.w3.org/2000/svg" width="${box.w+16}mm" height="${box.h+16}mm" viewBox="${box.x-8} ${-box.t-8} ${box.w+16} ${box.h+16}">${content}</svg>`:content
}

export function partFile(item){
  if(item.format==='STL'){
    const data=stl(item.data)
    return new Uint8Array(data.buffer,data.byteOffset,data.byteLength)
  }
  const [x,y]=sheetSize(item.p)
  return strToU8(`<svg xmlns="http://www.w3.org/2000/svg" width="${x}mm" height="${y}mm" viewBox="0 0 ${x} ${y}"><rect width="${x}" height="${y}" fill="none" stroke="black" stroke-width=".01"/></svg>`)
}
export function farmZip(farm,models,report,items){
  if(report.errors.length)throw Error('Corrige el montaje antes de exportar.')
  const files={'proyecto.json':strToU8(JSON.stringify(farm,null,2)),
    'montaje.svg':strToU8(drawing(farm,models,report,{print:true}))}
  const csv=['Pieza;Cantidad;Formato;Dimensiones (mm);Módulos (ID:cantidad);Archivo']
  for(const item of items){
    const folder=['base','frame','panel'].includes(item.kind)?'modulos':'conectores'
    const name=item.format==='Externo'?'':`${folder}/${item.key}.${item.format.toLowerCase()}`
    if(name)files[name]=partFile(item)
    csv.push([item.name,item.count,item.format,item.size.map(fmt).join(' × '),Object.entries(item.uses).map(a=>a.join(':')).join(', '),name].join(';'))
  }
  files['lista-de-piezas.csv']=strToU8('\ufeff'+csv.join('\r\n'))
  return zipSync(files,{level:4})
}
