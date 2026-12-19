import {$,el,call,run,list,errands} from './shared.js'
let desk,job,view='',traceCount=0
const {watchToken}=await chrome.storage.session.get('watchToken')
if(!watchToken||new URLSearchParams(location.search).get('token')!==watchToken){
  throw Error('Open Still Point from the toolbar.')
}
document.body.hidden=false
parent.postMessage('still-point-ready','*')
let closing=false
async function closeWatch(){
  if(closing)return
  closing=true
  if(!matchMedia('(prefers-reduced-motion: reduce)').matches){
    const lid=document.querySelector('.lid')
    const current=getComputedStyle(lid).transform
    lid.getAnimations().forEach(a=>a.cancel())
    await lid.animate([{transform:current,visibility:'visible'},{transform:'rotateX(0deg)',visibility:'visible'}],
      {duration:300,easing:'cubic-bezier(.55,.05,.85,.5)',fill:'forwards'}).finished.catch(()=>{})
  }
  parent.postMessage('still-point-close','*')
}
$('close').onclick=closeWatch
addEventListener('message',e=>{if(e.source===parent&&e.data==='still-point-close-request')closeWatch()})
addEventListener('keydown',e=>{if(e.key==='Escape')view?panel(''):closeWatch()})
const sections={ask:'Ask Still Point',desk:'Reading desk',end:'Finish session',start:'Intention',nudge:'A brief detour?'}
function panel(name){
  view=name
  $('face').hidden=!!name
  $('drawer').hidden=!name
  $('caption').textContent=sections[name]||''
  for(const k of Object.keys(sections)){
    $(['ask','desk','end'].includes(k)?k+'Panel':k).hidden=k!==name
  }
  $('error').textContent=''
  $('scroll').scrollTop=0
  if(name==='ask'&&job?.unread&&!document.hidden)call('read')
  if(name==='start')$('goal').focus()
  if(name==='ask')showAnswer(!!job)
}
$('return').onclick=()=>panel('')
$('plan').onclick=()=>panel('start')
$('begin').onclick=()=>{
  if(!$('goal').value.trim())return panel('start')
  if($('minutes').reportValidity())$('start').requestSubmit()
}
$('goal').oninput=()=>{$('detail').textContent=$('goal').value||'A little time to think.'}
$('editTime').onclick=()=>{panel('');$('minutes').focus()}
$('browse').onclick=()=>$('journal').click()
function tick(){
  const secs=desk?Math.max(0,Math.ceil((desk.end-Date.now())/1000)):Number($('minutes').value)*60
  $('countdown').textContent=[Math.floor(secs/60),secs%60].map(n=>String(n).padStart(2,'0')).join(':')
  $('phase').textContent=desk?secs?'Time remaining':'Time to pause':'Focus session'
  $('editTime').textContent=$('minutes').value+' min ✎'
  $('mini').textContent=$('countdown').textContent
}
function showAnswer(open){
  $('ask').hidden=open
  $('result').hidden=!open
  $('scroll').scrollTop=0
}
$('another').onclick=()=>{showAnswer(false);$('question').focus()}
function displayJob(){
  if(!job||job.running)showAnswer(!!job)
  $('another').hidden=!!job?.running
  $('send').disabled=!!job?.running
  $('cancel').hidden=!job?.running
  if(!job){$('trace').replaceChildren();traceCount=0;return}
  $('request').textContent=job.question
  $('status').textContent=job.running?'Working · you can close the watch':job.error?'Stopped':'Errand complete'
  $('answer').textContent=job.answer||job.error||job.events.at(-1)?.purpose||'Choosing a tool…'
  list($('sources'),job.sources||[])
  if(job.events.length<traceCount||!job.events.length){$('trace').replaceChildren();traceCount=0}
  job.events.forEach((event,i)=>{
    let d=$('trace').children[i]
    if(!d){d=el('details');d.append(el('summary'),el('pre'));$('trace').append(d)}
    d.firstChild.textContent=(i+1)+' · '+event.tool+(event.result?'':' …')
    d.lastChild.textContent=(event.purpose||'')+'\nInput\n'+JSON.stringify(event.args,null,2)+'\nResult\n'+(event.result?JSON.stringify(event.result,null,2):'Pending')
  })
  traceCount=job.events.length

}
async function render(){
  const state=await chrome.storage.local.get(['desk','job','notice'])
  const changed=desk?.id!==state.desk?.id
  desk=state.desk;job=state.job
  $('idle').hidden=$('duration').hidden=!!desk; $('journal').hidden=!desk;$('working').hidden=!desk
  $('detail').textContent=job?.running?'Running your errand…':desk?.intention||$('goal').value||'A little time to think.'
  $('detail').title=desk?.intention||''
  $('askTab').lastElementChild.textContent=job?.running?'Working':job?.unread?'Ready':'Ask'
  if(changed){
    $('next').value=desk?.next||'';$('summary').value=desk?.summary||''
    panel('')
  }
  tick()
  if(!desk)return
  if(!view&&state.notice)panel('nudge')
  if(job?.unread&&!closing&&!document.hidden){
    if(!view)panel('ask')
    else if(view==='ask')call('read')
  }
  displayJob()
  list($('pages'),desk.pages,p=>call('remove',{url:p.url}))
  errands($('errands'),desk.errands)
  $('deskTab').title=desk.pages.length+' saved pages'
  if(view==='nudge'&&!state.notice)panel('')
  if(state.notice)$('offer').textContent='Need something from '+state.notice.host+'?'
}
$('minutes').oninput=tick
$('start').onsubmit=run(()=>call('start',{intention:$('goal').value,minutes:Number($('minutes').value)}))
for(const k of ['desk','ask','end'])$(k+'Tab').onclick=()=>panel(k)
$('mode').onchange=()=>{$('scope').textContent={desk:'Gemini can read saved pages and recent errand results.',web:'Only public web search and math. Use a public intention and question.',mail:'Gmail results go to Gemini. No web search.'}[$('mode').value]}
$('mode').onchange()
$('ask').onsubmit=run(async()=>{
  await call('ask',{question:$('question').value,mail:$('mode').value==='mail',publicSearch:$('mode').value==='web'})
  $('question').value=''
  await closeWatch()
})
for(const k of ['add','back','cancel','later','dismiss','extend'])$(k).onclick=run(async()=>{
  await call(k)
  if(k==='extend'||k==='dismiss')panel('')
  if(k==='back'||k==='later')await closeWatch()
})
$('fetch').onclick=run(async()=>{panel('ask');showAnswer(false);$('mode').value=$('offer').textContent.includes('mail.google.com')?'mail':'web';$('mode').onchange();$('question').focus();await call('dismiss')})
$('prepare').onclick=run(async()=>{
  $('prepare').disabled=true
  try{
    const draft=await call('prepare')
    $('summary').value=draft.summary;$('next').value=draft.next
  }finally{$('prepare').disabled=false}
})
$('save').onclick=run(async()=>{
  if(!$('next').value.trim())throw Error('Leave yourself a next step before saving.')
  await call('save_session',{next:$('next').value.trim(),summary:$('summary').value})
  $('goal').value=''
  $('detail').textContent='A little time to think.'
  await closeWatch()
  $('journal').click()
})
$('discard').onclick=run(()=>confirm('Discard unsaved progress?')&&call('discard'))
$('settings').onclick=()=>chrome.runtime.openOptionsPage()
$('journal').onclick=()=>chrome.tabs.create({url:chrome.runtime.getURL('journal.html')})
chrome.storage.onChanged.addListener((_,area)=>{if(area==='local')render()})
setInterval(tick,1000)
await render()
