import {providerSchema,check,searchSchema} from './schemas.js'
async function request(url,options,signal){
  const response=await fetch(url,{...options,signal:AbortSignal.any([signal,AbortSignal.timeout(24000)])})
  const data=await response.json()
  if(!response.ok)throw Error('HTTP '+response.status+' — '+(data.error?.message||'Check connection and credentials.').slice(0,350))
  return data
}
export function gemini(key,model,signal){
  return async (instruction,contents,{schema,search=false})=>{
    if(!key) throw Error('Check gemini-key.txt and reload the extension.')
    const responseJsonSchema=providerSchema(search?searchSchema:schema)
    const data=await request('https://generativelanguage.googleapis.com/v1beta/models/'+encodeURIComponent(model)+':generateContent',{
      method:'POST',headers:{'Content-Type':'application/json','x-goog-api-key':key},
      body:JSON.stringify({systemInstruction:{parts:[{text:instruction}]},contents,
        ...(search?{tools:[{google_search:{}}]}:{}),
        generationConfig:{responseMimeType:'application/json',responseJsonSchema,temperature:0.1}})
    },signal)
    const c=data.candidates?.[0]
    const text=c?.content?.parts?.filter(p=>!p.thought).map(p=>p.text||'').join('').trim()
    if(!text||c.finishReason!=='STOP')throw Error('Gemini returned no complete answer. Try a shorter request or change model.')
    if(!search)return text
    const sources=(c.groundingMetadata?.groundingChunks||[]).flatMap(({web})=>web?.uri?[{title:web.title||web.uri,url:web.uri}]:[]).slice(0,6)
    if(!sources.length)throw Error('No verified search sources returned. Try more specific keywords.')
    return {...check(searchSchema,JSON.parse(text)),sources}
  }
}
export async function token(interactive=false){
  if(!chrome.runtime.getManifest().oauth2)throw Error('Configure the Gmail OAuth client first. See README.')
  const auth=await chrome.identity.getAuthToken({interactive})
  if(!auth.token)throw Error('Connect Gmail in Settings.')
  return auth.token
}
export function emailBody(part){
  if(part.filename)return ''
  if(part.mimeType==='text/plain'&&part.body?.data){
    const binary=atob(part.body.data.replace(/-/g,'+').replace(/_/g,'/'))
    return new TextDecoder().decode(Uint8Array.from(binary,c=>c.charCodeAt(0)))
  }
  return (part.parts||[]).map(emailBody).filter(Boolean).join('\n')
}
export function gmail(signal,authorize=token){
  const seen=new Set()
  async function get(path){
    const access=await authorize()
    return request('https://gmail.googleapis.com/gmail/v1/users/me/messages'+path,
      {headers:{Authorization:'Bearer '+access}},signal)
  }
  function describe(m){
    if(!m.threadId)throw Error('Gmail omitted the thread ID. Try another message.')
    const header=name=>m.payload?.headers?.find(h=>h.name.toLowerCase()===name)?.value||''
    return {messageId:m.id,subject:header('subject'),from:header('from'),date:header('date'),snippet:m.snippet??'',
      sources:[{title:header('subject')||'Gmail message',url:'https://mail.google.com/mail/u/0/#all/'+m.threadId}]}
  }
  return {
    async search_emails({query}){
      const data=await get('?maxResults=5&q='+encodeURIComponent(query))
      const messages=await Promise.all((data.messages||[]).map(async m=>{
        const result=describe(await get('/'+m.id+'?format=metadata&metadataHeaders=Subject&metadataHeaders=From&metadataHeaders=Date'))
        if(result.messageId!==m.id)throw Error('Gmail returned a different message. Retry the search.')
        return result
      }))
      for(const message of messages)seen.add(message.messageId)
      return {messages}
    },
    async read_email({messageId}){
      if(!seen.has(messageId))throw Error('Use a messageId from search_emails in this errand.')
      const m=await get('/'+messageId+'?format=full')
      const plain=emailBody(m.payload)
      return {...describe(m),text:plain.slice(0,5500)||m.snippet,coverage:plain?'Plain text, first 5500 characters':'Snippet only; open Gmail for HTML. Attachments excluded.'}
    }
  }
}
