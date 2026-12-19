import {$,el,call,run,list,errands} from './shared.js'
let selected
async function show(id){
  const record=await call('load_session',{id})
  if(!record)return
  selected=id
  for(const b of $('entries').children)b.classList.toggle('selected',b.dataset.id===id)
  const sheet=$('sheet'),pages=el('div'),tasks=el('div')
  const restore=el('button','Restore desk & start '+record.minutes+' min','primary')
  restore.onclick=run(async()=>{
    restore.disabled=true
    try{await call('restore_workspace',{id});restore.textContent='Session running · open the watch'}
    catch(e){restore.disabled=false;throw e}
  })
  const del=el('button','Delete entry','quiet')
  del.onclick=run(async()=>{if(confirm('Delete this journal entry and its saved errands?')){await call('delete',{id});await render()}})
  list(pages,record.pages)
  errands(tasks,record.errands)
  sheet.replaceChildren(el('small',new Date(record.saved).toLocaleString()+' · Session '+record.visits),
    el('h2',record.intention),el('small','Where you stopped'),el('p',record.summary||record.pages.find(p=>p.url===record.last)?.title||'No note left.'),
    el('small','Next step'),el('p',record.next,'next'),restore,
    el('h3','Reading material · '+record.pages.length),pages,el('h3','Errands · '+record.errands.length),tasks,del)
}
async function render(){
  const {journals={},later=[]}=await chrome.storage.local.get(['journals','later'])
  const records=Object.values(journals).sort((a,b)=>b.saved-a.saved)
  $('entries').replaceChildren()
  for(const record of records){
    const button=el('button',record.intention)
    button.dataset.id=record.id
    button.onclick=run(()=>show(record.id))
    $('entries').append(button)
  }
  if(records.length)await show(journals[selected]?.id||records[0].id)
  else $('sheet').replaceChildren(el('h2','Your first page awaits.'),el('p','Open the watch on a web page. Begin a session, add your reading material to Desk, then choose Finish → Save & finish.'))
  $('shelf').hidden=!later.length
  list($('later'),later,async p=>{await call('forget',{url:p.url});await render()})
}
$('settings').onclick=()=>chrome.runtime.openOptionsPage()
chrome.storage.onChanged.addListener(changes=>{if(changes.journals||changes.later)render()})
await render()
