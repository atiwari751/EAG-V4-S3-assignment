export const $=id=>document.getElementById(id)
export function el(tag,text='',cls=''){
  const node=document.createElement(tag)
  node.textContent=text
  if(cls)node.className=cls
  return node
}
export async function call(type,data={}){
  const response=await chrome.runtime.sendMessage({type,...data})
  if(response.error)throw Error(response.error)
  return response.value
}
export function run(fn){
  return async e=>{
    e?.preventDefault()
    $('error').textContent=''
    try{await fn(e)}catch(err){$('error').textContent=err.message}
  }
}
export function link(p){
  const a=el('a',p.title||p.url)
  if(/^https?:\/\//.test(p.url)){a.href=p.url;a.target='_blank';a.rel='noopener noreferrer'}
  return a
}
export function list(parent,items,remove){
  parent.replaceChildren()
  for(const p of items){
    const row=el('div','','item')
    row.append(link(p))
    if(remove){
      const button=el('button','×')
      button.title='Remove from list'
      button.onclick=run(()=>remove(p))
      row.append(button)
    }
    parent.append(row)
  }
}
export function errands(parent,items){
  parent.replaceChildren()
  for(const item of [...items].reverse()){
    const d=el('details'),sources=el('div')
    list(sources,item.sources||[])
    d.append(el('summary',item.question),el('p',item.answer),sources)
    parent.append(d)
  }
  if(!items.length)parent.append(el('p','No completed errands yet.','hint'))
}
