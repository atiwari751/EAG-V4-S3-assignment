import {$,el,call,run,list,errands} from './shared.js'
let selected
const date=value=>new Date(value).toLocaleString(undefined,{dateStyle:'medium',timeStyle:'short'})
function section(name,count,open=false){
  const details=el('details')
  details.open=open
  details.append(el('summary',name+' · '+count))
  return details
}
async function show(id){
  selected=id
  const [record,{desk}]=await Promise.all([call('load_session',{id}),chrome.storage.local.get('desk')])
  if(!record||id!==selected)return
  for(const button of $('entries').children)button.classList.toggle('selected',button.dataset.id===id)
  const sheet=$('sheet'),pages=el('div'),tasks=el('div')
  const restore=el('button','Restore desk & resume · '+record.minutes+' min','primary resume')
  restore.onclick=run(async()=>{
    restore.disabled=true
    try{await call('restore_workspace',{id});restore.textContent='Session running · open the watch'}
    catch(e){restore.disabled=false;throw e}
  })
  const del=el('button','Delete entry','quiet')
  const active=desk?.id===id
  if(active){
    restore.disabled=del.disabled=true
    restore.textContent='Session running · open the watch'
    del.textContent='Finish or discard the active session before deleting'
  }
  del.onclick=run(async()=>{
    if(!confirm('Delete “'+record.intention+'” saved '+date(record.saved)+' and its errands?'))return
    del.disabled=true
    try{
      const remaining=await call('delete',{id})
      $('feedback').textContent='Deleted “'+record.intention+'”. '+(remaining?'Showing another entry · '+remaining+' remaining.':'Your journal is empty.')
    }finally{del.disabled=false}
  })
  list(pages,record.pages)
  const reading=section('Reading desk',record.pages.length,true)
  reading.append(pages)
  const results=section('Completed errands',record.errands.length)
  errands(tasks,record.errands)
  results.append(tasks)
  const last=record.pages.find(p=>p.url===record.last)
  sheet.replaceChildren(el('small','Session '+String(record.visits).padStart(2,'0')+' · '+record.minutes+' min intervals'),
    el('h2',record.intention),el('small','Where you stopped'),el('p',record.summary||last?.title||'No note left.'),
    el('small','Next step'),el('p',record.next,'next'),restore,reading,results,$('shelf'),del)
}
async function render(){
  $('error').textContent=''
  const {journals={},later=[]}=await chrome.storage.local.get(['journals','later'])
  const records=Object.values(journals).sort((a,b)=>b.saved-a.saved)
  $('entries').replaceChildren()
  for(const record of records){
    const button=el('button',record.intention)
    button.append(el('span',date(record.saved)))
    button.dataset.id=record.id
    button.onclick=run(()=>{$('feedback').textContent='';return show(record.id)})
    $('entries').append(button)
  }
  $('shelf').hidden=!later.length
  $('laterCount').textContent='Saved for later · '+later.length
  list($('later'),later,p=>call('forget',{url:p.url}))
  $('count').textContent=records.length+' saved intention'+(records.length===1?'':'s')
  if(records.length)await show(journals[selected]?.id||records[0].id)
  else $('sheet').replaceChildren(el('h2','Your first page awaits.'),el('p','Begin a session on a web page, add your reading material to Desk, then choose Finish → Save & finish.'),$('shelf'))
}
$('settings').onclick=()=>chrome.runtime.openOptionsPage()
chrome.storage.onChanged.addListener(changes=>{
  if(changes.journals||changes.later||changes.desk?.newValue?.id!==changes.desk?.oldValue?.id)render()
})
await render()
