// The same definitions drive Gemini's response format and the local checks.
// Optional properties are explicit. All other fields are required.
const object=(properties,optional=[])=>({
  type:'object',properties,additionalProperties:false,
  required:Object.keys(properties).filter(k=>!optional.includes(k))
})
const text=(maxLength,minLength=1,description='')=>({
  type:'string',minLength,maxLength,...(description?{description}:{})
})
const input=(description,max=1500)=>({...text(max,1,description),pattern:'^\\S(?:[\\s\\S]*\\S)?$'})
const integer=(minimum=1,maximum=Number.MAX_SAFE_INTEGER)=>({type:'integer',minimum,maximum})
const list=(items,maxItems,minItems=0)=>({type:'array',items,minItems,...(maxItems?{maxItems}:{})})
const choice=(...values)=>({type:'string',enum:values})
const boolean={type:'boolean'}
const url={...text(65536),format:'uri',pattern:'^https?://'}
const tabId={...integer(),description:'Positive tab ID from the reading desk'}
const id={...input('Journal identifier',128),pattern:'^[a-zA-Z0-9_-]+$'}
const messageId={...input('Message ID from search_emails in this errand',128),pattern:'^[a-zA-Z0-9_-]+$'}
const source=object({title:text(16384,0),url})
const message={
  messageId,subject:text(16384,0),from:text(16384,0),date:text(1024,0),
  snippet:text(5500,0),sources:list(source,1,1)
}
const page=object({tabId,title:text(65536,0),url,y:{type:'number'}},['y'])
const errand=object({
  question:text(1300),answer:text(65536),sources:list(source),mail:boolean
},['mail'])
const record=object({
  id,intention:input('Session intention',250),minutes:integer(1,240),
  visits:integer(),saved:integer(),summary:text(3500,0),next:input('Confirmed next step'),
  pages:list(page),errands:list(errand),last:url,origin:page,
  // Persisted entries may predate the timer overhaul.
  phase:choice('saved','focus'),end:{anyOf:[integer(),{type:'null'}]},
  assessment:{type:'null'},checkEnabled:boolean
},['origin','last','phase','end','assessment','checkEnabled'])

const spec=(description,properties,result,mode='run')=>({
  description,mode,parameters:object(properties),result
})
export const tools={
  search_web:spec('Search public sources before private tools. Never include private data.',
    {query:input('Public search terms')},object({text:input('Sourced summary',4000),sources:list(source,6,1)})),
  read_page:spec('Read visible text from a tab saved on the session desk.',
    {tabId},object({text:text(6000),sources:list(source,1,1)})),
  search_emails:spec('Find up to five Gmail messages with Gmail search syntax.',
    {query:input('Gmail query such as subject:assignment')},object({messages:list(object(message),5)})),
  read_email:spec('Read a previously matched Gmail message.',
    {messageId},object({...message,text:text(5500),coverage:choice('Plain text, first 5500 characters','Snippet only; open Gmail for HTML. Attachments excluded.')})),
  get_session_tabs:spec('List web pages explicitly added to this desk.',{},
    list(object({tabId,title:text(65536,0),hostname:text(253)}))),
  get_errand_history:spec('Get up to five recent non-mail errands.',{},list(errand,5)),
  save_session:spec('Save a manual note and next step for the current session.',
    {summary:text(3500,0,'Optional note, empty if omitted by the user'),next:input('Confirmed next step')},
    object({id,saved:integer()}),'manual'),
  load_session:spec('Retrieve one saved journal entry.',{id},record,'manual'),
  restore_workspace:spec('Reopen the saved desk and start the timer.',{id},
    object({id,end:integer(),tabIds:list(tabId)}),'manual')
}
export const assessmentSchema=object({
  verdict:choice('aligned','possibly_related','detour','insufficient_context'),
  explanation:input('Short, specific explanation',110),evidence:text(160,0)
})
export const nudgeSchema=object({related:boolean})
export const searchSchema=object({text:input('Brief public search answer',4000)})
export const errorSchema=object({error:input('Corrective feedback',500)})

export function turnSchema(allowed,canFinish){
  const options=allowed.map(name=>{
    const spec=tools[name]
    if(!Object.hasOwn(tools,name)||spec.mode!=='run')throw Error('Unavailable tool')
    return object({tool:choice(name),args:spec.parameters,purpose:input('Short visible action label',140)})
  })
  if(canFinish)options.push(object({final:input('Answer grounded in successful tool results',6000)}))
  if(!options.length)throw Error('No available action')
  return object({action:options.length===1?options[0]:{anyOf:options}})
}

// Gemini accepts a subset of JSON Schema. Retain string constraints locally.
export function providerSchema(schema){
  const {minLength,maxLength,pattern,format,...out}=schema
  if(out.properties)out.properties=Object.fromEntries(Object.entries(out.properties).map(([k,v])=>[k,providerSchema(v)]))
  if(out.items)out.items=providerSchema(out.items)
  if(out.anyOf)out.anyOf=out.anyOf.map(providerSchema)
  return out
}

// Validate the JSON Schema subset used above, without coercion or field stripping.
export function check(schema,value,path='$'){
  const fail=detail=>{throw Error(path+': '+detail)}
  if(schema.anyOf){
    // These action alternatives are disjoint. Keep the specific field error
    // for the selected tool rather than reporting an opaque union mismatch.
    if(schema.anyOf.every(branch=>branch.type==='object')){
      const branch=schema.anyOf.find(b=>b.properties.tool
        ? b.properties.tool.enum.includes(value?.tool)
        : b.properties.final&&value&&Object.hasOwn(value,'final'))
      if(branch)return check(branch,value,path)
    }
    for(const branch of schema.anyOf){
      try{return check(branch,value,path)}catch{/* Try the next alternative. */}
    }
    fail('unexpected structure or tool')
  }
  switch(schema.type){
    case 'object':
      if(!value||typeof value!=='object'||Array.isArray(value))fail('expected object')
      for(const k of schema.required)if(!Object.hasOwn(value,k))fail('missing '+k)
      for(const k of Object.keys(value)){
        if(!Object.hasOwn(schema.properties,k))fail('unexpected field '+k.slice(0,60))
        check(schema.properties[k],value[k],path+'.'+k)
      }
      break
    case 'array':
      if(!Array.isArray(value)||value.length<schema.minItems||value.length>schema.maxItems)fail('invalid array or item count')
      for(let i=0;i<value.length;i++)check(schema.items,value[i],path+'['+i+']')
      break
    case 'string':
      if(typeof value!=='string')fail('expected string')
      if(schema.enum&&!schema.enum.includes(value))fail('expected '+schema.enum.join(' or '))
      if(value.length<schema.minLength||value.length>schema.maxLength||(schema.minLength&&!value.trim()))
        fail('expected '+schema.minLength+'–'+schema.maxLength+' characters')
      if(schema.pattern&&!new RegExp(schema.pattern).test(value))fail(schema.description||'invalid format')
      if(schema.format==='uri'){
        if(!URL.canParse(value)||new URL(value).username||new URL(value).password)fail('invalid source URL')
      }
      break
    case 'integer':
      if(!Number.isSafeInteger(value)||value<schema.minimum||value>schema.maximum)fail('expected in-range integer')
      break
    case 'number':if(!Number.isFinite(value))fail('expected finite number');break
    case 'boolean':if(typeof value!=='boolean')fail('expected boolean');break
    case 'null':if(value!==null)fail('expected null');break
    default:fail('unsupported schema')
  }
  return value
}
export function validate(name,args,mode='run'){
  if(typeof name!=='string'||!Object.hasOwn(tools,name)||tools[name].mode!==mode)
    throw Error('Unavailable tool. Choose an enabled tool.')
  return check(tools[name].parameters,args,name+'.args')
}
export function validateResult(name,result,args){
  if(typeof name!=='string'||!Object.hasOwn(tools,name))throw Error('Unknown result type')
  check(tools[name].result,result,name+'.result')
  if(name==='read_email'&&result.messageId!==args.messageId)throw Error('Mismatched Gmail message ID')
  if(name==='get_errand_history'&&result.some(e=>e.mail))throw Error('Mail excluded from desk history')
  if(args?.id&&result.id!==args.id)throw Error('Mismatched journal ID')
  return result
}
