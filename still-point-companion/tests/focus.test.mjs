import test from 'node:test'
import assert from 'node:assert/strict'
import {interval,expire,assess,contextForCheck,startPage} from '../focus.js'

const desk={id:'session',minutes:30,intention:'Learn attention',pages:[{url:'https://first.example'}]}
test('focus, reminder, two-minute break, ready, resume preserve intention',()=>{
  const focus=interval(desk,1000)
  assert.equal(focus.end,1801000)
  assert.equal(expire(focus,1800999),null)
  const reminder=expire(focus,focus.end)
  assert.equal(reminder.phase,'reminder')
  assert.equal(expire(reminder,focus.end+10000),null)
  const pause=interval({...reminder,assessment:{verdict:'aligned'}},2000000,'break')
  assert.equal(pause.end,2120000)
  assert.equal(pause.assessment,null)
  const ready=expire(pause,2200000)
  assert.equal(ready.phase,'ready')
  assert.equal(ready.end,null)
  const resumed=interval(ready,3000000)
  assert.equal(resumed.phase,'focus')
  assert.equal(resumed.end,4800000)
  assert.equal(resumed.intention,desk.intention)
})
test('Back preserves the starting page after additions or removals and supports older desks',()=>{
  const original=desk.pages[0]
  const pages=[{url:'https://next.example'},original]
  assert.equal(startPage({pages}),original)
  assert.equal(startPage({origin:original,pages:pages.slice(0,1)}),original)
})
test('deadline context omits URL path and query, limits text and excludes Gmail',()=>{
  const page={url:'https://example.com/private?q=secret',title:'Page',text:'x'.repeat(4500)}
  const context=contextForCheck(desk.intention,page)
  assert.equal(context.text.length,4000)
  assert.equal(context.host,'example.com')
  assert.ok(!JSON.stringify(context).includes('secret'))
  for(const url of ['chrome://settings','https://mail.google.com/mail/u/0/'])assert.throws(()=>contextForCheck('x',{...page,url}))
})
test('weak context is valid, fabricated evidence triggers a single correction',async()=>{
  const context={intention:'Read',host:'example.com',text:'study QKV',title:'Transformer'}
  const answer={verdict:'aligned',explanation:'This discusses attention.',evidence:'fabricated'}
  const result=await assess(context,async(_,history)=>JSON.stringify(history.length===1?answer:{...answer,evidence:'QKV'}))
  assert.equal(result.verdict,'aligned')
  let count=0
  await assert.rejects(assess(context,async()=>{count++;return JSON.stringify(answer)}))
  assert.equal(count,2)
  const uncertain=await assess(context,async()=>JSON.stringify({verdict:'insufficient_context',explanation:'Cannot tell.',evidence:''}))
  assert.equal(uncertain.verdict,'insufficient_context')
})
test('assessment rejects extra fields, missing evidence and contradictory evidence',async()=>{
  const context={intention:'Learn',title:'Topic',host:'example.com',text:'Sample'}
  const valid={verdict:'insufficient_context',explanation:'No connection yet.',evidence:''}
  for(const invalid of [{...valid,extra:1},{...valid,evidence:undefined},{...valid,evidence:'Topic'}]){
    await assert.rejects(assess(context,async()=>JSON.stringify(invalid)))
  }
})
