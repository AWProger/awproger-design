const $=s=>document.querySelector(s)
const note=text=>$('#status').textContent=text
if($('#sounds')){
 const titles=['Дождь по крыше','Прибой на гальке','Шорох камыша','Лесной ручей','Гроза за рекой','Ветер в соснах','Треск льда','Горный водопад','Песок под ногами','Волны у причала','Весенняя капель','Ветер в ущелье']
 $('#sounds').innerHTML=titles.map((title,i)=>{
  const off=[2,6,9].includes(i)
  const wave=Array.from({length:18},(_,k)=>{
   const h=3+Math.round(13*Math.abs(Math.sin(k*7+i)*Math.cos(k+i)))
   return 'M'+(k*4+2)+' '+(18-h)+'v'+2*h
  }).join('')
  return '<article data-unit class="sound"><svg aria-hidden="true" width="72" height="36" viewBox="0 0 72 36"><path stroke="currentColor" stroke-width="2" d="'+wave+'"/></svg><div><strong>'+title+'</strong><span class="meta">WAV · 00:'+(14+3*i)+'</span></div><button '+(off?'disabled>Недоступно':'>Слушать')+'</button></article>'
 }).join('')
 let ctx,player
 document.querySelectorAll('.sound button').forEach((btn,i)=>btn.onclick=async()=>{
  ctx??=new AudioContext()
  await ctx.resume()
  player?.stop()
  const src=ctx.createBufferSource(),buf=ctx.createBuffer(1,ctx.sampleRate,ctx.sampleRate)
  const samples=buf.getChannelData(0)
  for(let n=0;n<samples.length;n++)samples[n]=.06*(Math.random()-.5)*Math.sin(Math.PI*n/samples.length)
  src.buffer=buf
  const filter=ctx.createBiquadFilter()
  filter.frequency.value=400+i*320
  src.connect(filter).connect(ctx.destination)
  btn.textContent='Играет'
  src.onended=()=>{if(player===src||btn!==player?.button)btn.textContent='Слушать'}
  src.button=btn
  player=src
  src.start()
 })
 function search(){
  let count=0
  titles.forEach((v,i)=>{
   const match=v.toLowerCase().includes($('#search').value.trim().toLowerCase())
   document.querySelectorAll('.sound')[i].hidden=!match
   if(match)count++
  })
  note(count?'Найдено записей: '+count:'Ничего не найдено. Измените запрос.')
 }
 $('#search').oninput=search
 $('#lookup').onsubmit=e=>{e.preventDefault();search()}
}
if($('#print'))$('#print').onsubmit=e=>{
 e.preventDefault()
 let first
 for(const field of document.querySelectorAll('[required]')){
  const ok=field.validity.valid&&field.value.trim()!==''
  field.nextElementSibling.textContent=ok?'':field.type==='number'?'Введите целое число от 1':'Заполните поле'
  field.setAttribute('aria-invalid',!ok)
  if(!ok) first??=field
 }
 first?.focus()
 note(first?'Проверьте обязательные поля':'Параметры приняты в демо')
}
if($('tbody')){
 const names=['Лоток','Столик','Часы','Зеркало','Светильник','Ваза','Полка','Панно']
 const orders=Array.from({length:40},(_,i)=>({id:4800+i,done:i>=30,selected:false}))
 let failed=null
 const visible=()=>orders.filter(o=>$('#filter').value==='all'||o.done===($('#filter').value==='done'))
 function update(){
  const rows=visible().filter(o=>!o.done),n=rows.filter(o=>o.selected).length
  $('#all').checked=n>0&&n===rows.length
  $('#all').indeterminate=n>0&&n<rows.length
  $('#all').disabled=!rows.length
  $('#apply').disabled=!n
  note('Показано '+visible().length+' из 40 · Выбрано '+n)
 }
 function render(){
  $('tbody').innerHTML=visible().map(o=>'<tr data-unit><td><input aria-label="Заказ '+o.id+'" type="checkbox" '+(o.done?'disabled':o.selected?'checked':'')+'></td><td>№ '+o.id+'</td><td>'+names[o.id%8]+'</td><td>'+(1250+o.id%17*310)+' ₽</td><td class="'+(o.done?'done':'')+'">'+(o.done?'Передан':failed===o?'Ошибка':'Новый')+'</td></tr>').join('')
  const rows=visible()
  document.querySelectorAll('tbody input').forEach((el,i)=>el.onchange=()=>{rows[i].selected=el.checked;update()})
  $('#retry').hidden=!failed
  update()
 }
 $('#filter').onchange=render
 $('#all').onchange=e=>{visible().filter(o=>!o.done).forEach(o=>o.selected=e.target.checked);render()}
 $('#apply').onclick=()=>{
  const selected=visible().filter(o=>o.selected)
  if(selected.length>=5&&!failed)failed=selected[4]
  for(const o of selected)if(o!==failed){o.done=true;o.selected=false}
  render()
  note(failed?'Не передан заказ № '+failed.id+'. Повторите отправку.':'Передано: '+selected.length)
 }
 $('#retry').onclick=()=>{failed.done=true;failed.selected=false;failed=null;render();note('Повторная отправка успешна');$('#filter').focus()}
 render()
}
