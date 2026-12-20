import test from 'node:test'
import assert from 'node:assert/strict'
import {loop} from '../core.js'
import {tools,turnSchema,providerSchema,check,validate,validateResult,searchSchema,nudgeSchema} from '../schemas.js'
import {gmail,gemini} from '../providers.js'
const signal=new AbortController().signal
const sources=[{title:'Reference',url:'https://example.com/'}]
const message={messageId:'abc',subject:'Notes',date:'Today',from:'Alex',snippet:'Read this',sources}
const entry={id:'abc',intention:'Research',next:'Read notes',summary:'',visits:1,saved:123,minutes:25,pages:[],errands:[]}
const fixtures={
  get_session_tabs:[{},[{tabId:1,hostname:'example.com',title:'Page'}]],
  read_page:[{tabId:1},{text:'Page text',sources}],
  get_errand_history:[{},[{question:'Find page',answer:'Page',sources,mail:false}]],
  search_web:[{query:'public research'},{text:'Findings',sources}],
  search_emails:[{query:'subject:Notes'},{messages:[message]}],
  read_email:[{messageId:'abc'},{...message,text:'Read this',coverage:'Plain text, first 5500 characters'}],
  save_session:[{summary:'',next:'Read notes'},{id:'abc',saved:123}],
  load_session:[{id:'abc'},entry],
  restore_workspace:[{id:'abc'},{id:'abc',end:123,tabIds:[1]}]
}
const allowed=Object.keys(tools).filter(k=>tools[k].mode==='run')
const action=tool=>({tool,args:fixtures[tool][0],purpose:'Read evidence'})
const turn=a=>JSON.stringify({action:a})
test('all nine tools enforce input and result contracts',()=>{
  assert.deepEqual(Object.keys(tools).sort(),Object.keys(fixtures).sort())
  assert.equal(allowed.length,6)
  for(const [name,[args,output]] of Object.entries(fixtures)){
    const {mode}=tools[name]
    validate(name,args,mode)
    validateResult(name,output,args)
    assert.throws(()=>validate(name,{...args,extra:true},mode))
    assert.throws(()=>validateResult(name,Array.isArray(output)?[{}]:{...output,extra:true},args))
    if(mode==='manual')assert.throws(()=>validate(name,args))
  }
  assert.throws(()=>validate('read_page',{tabId:0}))
  assert.throws(()=>validate('read_page',{tabId:'1'}))
  assert.throws(()=>validate('search_web',{query:' '}))
  assert.throws(()=>validate('toString',{}))
  assert.throws(()=>validate('save_session',{next:'x',summary:'x'.repeat(3501)},'manual'))
})
test('nested types, ID consistency, mail history and source limits',()=>{
  assert.throws(()=>validateResult('search_web',{text:'x',sources:[]},{}))
  assert.throws(()=>validateResult('read_page',{text:'x',sources:[{title:'x',url:'javascript:alert(1)'}]},{}))
  assert.throws(()=>validateResult('search_emails',{messages:Array(6).fill(message)},{}))
  assert.throws(()=>validateResult('read_email',fixtures.read_email[1],{messageId:'other'}))
  assert.throws(()=>validateResult('get_errand_history',[{...fixtures.get_errand_history[1][0],mail:true}],{}))
  assert.throws(()=>validateResult('load_session',{...entry,pages:[{url:'file:///private'}]},{id:'abc'}))
  assert.throws(()=>validateResult('restore_workspace',fixtures.restore_workspace[1],{id:'other'}))
  validateResult('load_session',{...entry,checkEnabled:false,end:123},{id:'abc'})
})
test('turn schema enforces exclusive response shapes and available tools',()=>{
  const schema=turnSchema(allowed,true)
  for(const name of allowed)check(schema,{action:action(name)})
  const a=action('read_page')
  for(const value of [null,[],{action:a,extra:1},{action:{...a,final:'x'}},{action:{...a,args:{query:'x'}}},
    {action:{...a,purpose:42}},{action:{...a,purpose:' '}},{action:{tool:a.tool,args:a.args}},
    {action:{final:' '}},{action:{final:'x'.repeat(6001)}},{action:action('save_session')}]){
    assert.throws(()=>check(schema,value))
  }
  assert.throws(()=>check(turnSchema(allowed,false),{action:{final:'early'}}))
  assert.throws(()=>check(turnSchema(['read_page'],true),{action:action('search_web')}))
  assert.throws(()=>check(nudgeSchema,{related:true,extra:'field'}))
})
test('complete history, validation feedback and no false success after bad output',async()=>{
  const call=action('get_session_tabs')
  const replies=['{',turn({...call,purpose:''}),turn(call),turn({final:'premature'}),turn(call),turn({final:'Done'})]
  let calls=0,index=0,events
  const answer=await loop({signal,intention:'study',question:'list tabs',allowed,ask:async(_,history,{schema})=>{
    assert.equal(history.length,1+index*2)
    for(let i=0;i<index;i++){
      assert.equal(history[i*2+1].parts[0].text,replies[i])
      assert.ok(JSON.parse(history[i*2+2].parts[0].text).toolResult)
    }
    assert.equal(JSON.stringify(history).includes('poisoned result'),false)
    if(index<5)assert.throws(()=>check(schema,{action:{final:'Done'}}))
    return replies[index++]
  },execute:async()=>++calls===1?[{unknown:'poisoned result'}]:[],update:async e=>events=e})
  assert.equal(answer,'Done')
  assert.equal(calls,2)
  assert.ok(events.slice(0,4).every(e=>e.result.error))
})
test('mail and desk access close public search for the rest of this errand',async()=>{
  const replies=['search_web','search_emails','read_email','search_web','get_session_tabs','read_page'].map(action)
  replies.push({final:'Done'})
  const executed=[]
  let trace
  await loop({signal,question:'Compare notes',intention:'Study',allowed,ask:async()=>turn(replies.shift()),
    execute:async name=>{executed.push(name);return fixtures[name][1]},update:async e=>trace=e})
  assert.deepEqual(executed,['search_web','search_emails','read_email','get_session_tabs','read_page'])
  assert.match(trace[3].result.error,/disabled/)
})
test('cancellation stops the loop before tool dispatch',async()=>{
  const ctrl=new AbortController()
  await assert.rejects(loop({signal:ctrl.signal,allowed,ask:async()=>{ctrl.abort();return '{}'},execute:()=>assert.fail()}),/abort/i)
})
test('Gemini requests include the provider schema, including grounded search',async t=>{
  const schema=turnSchema(allowed,true)
  t.mock.method(globalThis,'fetch',async(_,options)=>{
    const request=JSON.parse(options.body)
    const config=request.generationConfig
    assert.equal(config.responseMimeType,'application/json')
    assert.deepEqual(config.responseJsonSchema,providerSchema(request.tools?searchSchema:schema))
    assert.doesNotMatch(JSON.stringify(config),/maxLength|minLength|pattern/)
    return Response.json({candidates:[{finishReason:'STOP',content:{parts:[{text:'{}'}]}}]})
  })
  const ask=gemini('fake','demo',signal)
  await ask('test',[],{schema})
  await assert.rejects(ask('test',[],{search:true}),/sources/)
})
test('Gmail limits read to search hits and decodes MIME without attachments',async t=>{
  const urls=[]
  t.mock.method(globalThis,'fetch',async(url,options)=>{
    urls.push(url)
    assert.equal(options.headers.Authorization,'Bearer demo')
    return Response.json(url.includes('maxResults')?{messages:[{id:'42'}]}:{id:'42',threadId:'abc',payload:{headers:[{name:'Subject',value:'Lesson'}],parts:[
      {mimeType:'text/plain',body:{data:Buffer.from('Café ⏱').toString('base64url')}},
      {mimeType:'text/plain',filename:'note.txt',body:{data:'YWJj'}}]}})
  })
  const api=gmail(signal,async()=>'demo')
  await assert.rejects(api.read_email({messageId:'42'}),/search_emails/)
  const hits=await api.search_emails({query:'subject:lesson'})
  assert.equal(hits.messages[0].subject,'Lesson')
  assert.equal((await api.read_email({messageId:'42'})).text,'Café ⏱')
  assert.match(urls[0],/subject%3Alesson/)
  assert.equal(urls.length,3)
})
test('turn correction identifies a missing purpose and rejects a mixed final',()=>{
  const schema=turnSchema(allowed,true)
  assert.throws(()=>check(schema,{action:{tool:'get_session_tabs',args:{}}}),/purpose/)
  assert.throws(()=>check(schema,{action:{...action('search_web'),final:'done'}}),/unexpected field final/)
})
test('invalid turns never dispatch, even after repeated failures',async()=>{
  let count=0
  await assert.rejects(loop({signal,intention:'Research',question:'Try',allowed,
    ask:async()=>{count++;return turn(action('restore_workspace'))},
    execute:async()=>assert.fail('Manual call executed'),update:async()=>{}}),/Step limit/)
  assert.equal(count,9)
})
test('grounded responses require exact text schema with a source',async t=>{
  let text='{"text":"Report","extra":true}'
  t.mock.method(globalThis,'fetch',async()=>Response.json({candidates:[{finishReason:'STOP',content:{parts:[{text}]},
    groundingMetadata:{groundingChunks:[{web:{title:'Source',uri:'https://example.com/'}}]}}]}))
  const ask=gemini('fake','demo',signal)
  await assert.rejects(ask('test',[],{search:true}),/unexpected field/)
  text='{"text":"Report"}'
  const result=await ask('test',[],{search:true})
  assert.equal(validateResult('search_web',result,{}).text,'Report')
})
