import {$,run} from './shared.js'
import {token} from './providers.js'
const db=chrome.storage.local
let {settings={}}=await db.get('settings')
const permissions={origins:['http://*/*','https://*/*']}
let granted=await chrome.permissions.contains(permissions)
function refresh(){
  $('grant').textContent=granted?'Remove page access':'Allow page access'
  $('connect').textContent=settings.mail?'Disconnect Gmail':'Connect Gmail'
}
$('client').textContent=chrome.runtime.getManifest().oauth2?'OAuth client configured.':'Use the README to register a Chrome Extension OAuth client for this ID: '+chrome.runtime.id
$('model').value=settings.model||'gemini-3.5-flash-lite'
$('nudges').checked=!!settings.nudges
async function save(){
  await db.set({settings})
  refresh()
  $('error').textContent='Saved.'
}
$('prefs').onsubmit=run(async()=>{
  settings={...settings,model:$('model').value.trim(),nudges:$('nudges').checked}
  await save()
})

$('grant').onclick=run(async()=>{
  if(granted)await chrome.permissions.remove(permissions)
  else await chrome.permissions.request(permissions)
  granted=await chrome.permissions.contains(permissions)
  refresh()
})
$('connect').onclick=run(async()=>{
  if(settings.mail)await chrome.identity.clearAllCachedAuthTokens()
  else await token(true)
  settings.mail=!settings.mail
  await save()
})
refresh()
