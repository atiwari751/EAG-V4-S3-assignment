import test from 'node:test'
import assert from 'node:assert/strict'
import {loop,tools,validate,calculate} from '../core.js'
import {gmail,gemini} from '../providers.js'
const signal=new AbortController().signal
test('schemas reject extra arguments, noninteger tabs and automatic restoration',()=>{
  assert.equal(Object.keys(tools).length,10)
  assert.throws(()=>validate('get_session_tabs',{key:'x'}))
  assert.throws(()=>validate('read_page',{tabId:'2'}))
  assert.throws(()=>validate('restore_workspace',{id:'abc'}))
  validate('restore_workspace',{id:'abc'},'manual')
})
test('math tool handles precedence, rejects code and invalid values',()=>{
  assert.equal(calculate('sqrt(64)+2^3^2-2*4'),512)
  assert.equal(calculate('exp(0)+exp(1)+exp(1)+exp(2)+exp(3)+exp(5)'),1+Math.E+Math.E+Math.exp(2)+Math.exp(3)+Math.exp(5))
  for(const s of ['1/0','alert(1)','2 3','sqrt(-1)','2+'])assert.throws(()=>calculate(s))
})
test('loop carries every prior call and result through correction and final',async()=>{
  let n=0,events
  const answers=[{final:'premature'},{tool:'calculate',args:{expression:'1/0'}},{tool:'calculate',args:{expression:'2*4'}},{final:'8'}]
  const answer=await loop({signal,intention:'study',question:'double four',allowed:['calculate'],ask:async(_,history)=>{
    assert.equal(history.length,1+n*2)
    for(let i=0;i<n;i++){
      assert.deepEqual(JSON.parse(history[i*2+1].parts[0].text),answers[i])
      assert.ok(JSON.parse(history[i*2+2].parts[0].text).toolResult)
    }
    return JSON.stringify(answers[n++])
  },execute:(_,args)=>({value:calculate(args.expression)}),update:async e=>events=e})
  assert.equal(answer,'8')
  assert.match(events[1].result.error,/Invalid/)
  assert.equal(events[2].result.value,8)
})
test('cancel stops execution before a tool runs',async()=>{
  const ctrl=new AbortController()
  await assert.rejects(loop({signal:ctrl.signal,allowed:['calculate'],ask:async()=>{ctrl.abort();return '{}'},execute:()=>assert.fail()}),/abort/i)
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
test('Google Search output requires sources',async t=>{
  t.mock.method(globalThis,'fetch',async()=>Response.json({candidates:[{finishReason:'STOP',content:{parts:[{text:'no source'}]}}]}))
  await assert.rejects(gemini('fake','demo',signal)('test',[],true),/sources/)
})
