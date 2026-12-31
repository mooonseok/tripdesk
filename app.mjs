import {adapt,readPicks,savePicks,quote,storageKey} from './family-data.mjs'
import {syncRooms} from './occupancy.mjs'
import {buildSample,periods,categories} from './sample.mjs'
import {comparableMinimum} from './comparison.mjs'
import {parseQuoteAmount,quoteComparison} from './quote-compare.mjs'
import {stayLabel} from './stay.mjs'

const $=s=>document.querySelector(s)
const people=$('#people'), rooms=$('#rooms'), dialog=$('dialog')
const money=n=>n.toLocaleString('ko-KR')+'원'
const period=d=>periods.find(([key])=>key===d)[1]
const button=(id,label,props='')=>'<button data-act="'+id+'" '+props+'>'+label+'</button>'
const tab=(id,label,on)=>button(id,label,'aria-pressed="'+on+'"')
const minimum=rows=>comparableMinimum(rows.map(q=>({amount:q.total})))
let cities,state,origin,timer,returnToCompare=false
let saved={}
try {saved=JSON.parse(localStorage.getItem(storageKey))||{}} catch {}
for(let i=1;i<=8;i++) people.add(new Option(i+'명',i))
people.value=Number.isInteger(saved.people)&&saved.people>0&&saved.people<=8?saved.people:2
syncRooms(rooms,+people.value)
if(Number.isInteger(saved.rooms)&&saved.rooms>0&&saved.rooms<=+people.value)rooms.value=saved.rooms
function restore(raw){
 cities=adapt(buildSample(+people.value,+rooms.value))
 state=readPicks(cities,raw)
 render()
}
const model=(i=state.ci,d=state.date)=>quote(cities,i,d,state.chosen,state.airChoices)
const unit=n=>money(state.per?Math.round(n/+people.value):n)
function save(){
 try{
  localStorage.setItem(storageKey,JSON.stringify({...savePicks(cities,state),people:+people.value,rooms:+rooms.value}))
 } catch { /* Keep working in memory. */ }
}
function say(text){
 clearTimeout(timer)
 $('#notice').textContent=text
 timer=setTimeout(()=>$('#notice').textContent='',2800)
}
function render(){
 const {picks,date,per}=state
 const rows=cities.map((_,i)=>model(i)),low=minimum(rows)
 $('#periods').innerHTML=periods.map(([d,label])=>tab('date-'+d,label,d===date)).join('')
 $('#unit').innerHTML=tab('total','전체 비용',!per)+tab('per','1인 평균',per)
 $('#overview').innerHTML=rows.map(q=>{
  const {i,city,total,v}=q,best=total===low,added=picks.includes(i)
  const photo='<img src="'+city.src+'" alt=""><span class="scene">'+city.tag+'</span>'
  const details='<span class="summary"><strong>'+city.name+'</strong>'+(best?'<em>최저</em>':'')+
   '<b>'+unit(total)+' <span aria-hidden="true">›</span></b></span>'+
   '<span class="parts">항공 '+unit(v[0])+' <i>·</i> 숙박 '+unit(v[1])+'</span>'
  return '<article>'+button('open-'+i,photo+details,'class="item"')+
   button('pick-'+i,added?'✓':'+','class="pick" aria-label="'+city.name+' 비교 선택" aria-pressed="'+added+'"')+'</article>'
 }).join('')
 $('#cart').innerHTML='<strong>비교할 여행지 <span>'+picks.length+'/3</span></strong><div>'+
  (picks.map(i=>button('remove-'+i,cities[i].name+' ×','aria-label="'+cities[i].name+' 제외"')).join('')||'여행지를 2곳 이상 선택하세요')+'</div>'
 $('#compare').disabled=picks.length<2
 save()
}
function show(name,html){
 if(!dialog.open) origin=document.activeElement
 dialog.innerHTML='<div class="bar cap"><h2 id="modal-name">'+name+'</h2>'+
  button('close','×','aria-label="닫기"')+'</div><div class="inside">'+html+'</div>'
 if(!dialog.open)dialog.showModal()
 dialog.scrollTop=0
}
dialog.onclose=()=>{render();if(origin?.dataset?.act)$('[data-act="'+origin.dataset.act+'"]')?.focus({preventScroll:true})}
function compare(){
 const rows=periods.map(([d,label])=>{
  const group=state.picks.map(i=>model(i,d)),low=minimum(group)
  const list=group.map(q=>button('detail-'+q.i+'-'+d,'<b>'+q.city.name+'</b><span>'+
   (q.total===low?'<em>최저</em>':unit(q.total-low)+' 더')+'</span><strong>'+unit(q.total)+' ›</strong>','class="compare-row"')).join('')
  return '<section><h3>'+label+(d===state.date?' · 선택 기간':'')+'</h3>'+list+'</section>'
 }).join('')
 show('기간별 비교','<p>'+(state.per?'1인 평균':people.value+'명 총액')+' 기준입니다. 여행지를 누르면 세부 비용을 볼 수 있어요.</p>'+rows)
}
function detail(){
 const q=model()
 const options=(rows,selected,kind)=>rows.map((r,i)=>{
  const disabled=kind==='room'&&q.a.arrivals[i].closed
  const title=kind==='room'?r.title:r.time+' '+r.title
  return '<option value="'+i+'" '+(disabled?'disabled ':'')+(i===selected?'selected':'')+'>'+title+
   (disabled?' · 입실 불가':' · '+money(r.price))+'</option>'
 }).join('')
 const choices='<label>왕복 항공<select id="flight">'+options(q.airs,q.airIdx,'air')+'</select></label>'+
  '<label>숙소 · 2박<select id="room">'+options(q.rooms,q.idx,'room')+'</select><small>'+stayLabel(q.r)+'</small></label>'+
  (q.a.arrivals.some(a=>a.closed)?'<p class="warn">밤 11시 이후에는 입실 가능한 숙소만 선택할 수 있어요.</p>':'')
 const lines=categories.map((cat,i)=>'<div class="bar cost"><span>'+cat+'</span><b>'+unit(q.v[i])+'</b></div>').join('')
 const days=q.city.days.map((name,i)=>'<li><b>'+(i+1)+'일차</b> '+(i===0&&q.airIdx?'숙소 입실 후 휴식':name)+'</li>').join('')
 const test='<details><summary>다른 숙박비로 계산해 보기</summary><label>2박 전체 숙박비 (원)'+
  '<input inputmode="numeric" id="trial" maxlength="12" placeholder="'+q.r.price+'"></label><output id="answer" aria-live="polite"></output></details>'
 show(q.city.name+' · '+period(state.date),'<p>'+people.value+'명 · 객실 '+rooms.value+'개 · 선택란은 총액 기준</p>'+choices+
  '<section>'+lines+'<div class="bar amount"><strong>'+(state.per?'1인 평균':'전체 비용')+'</strong><b>'+unit(q.total)+'</b></div></section>'+test+
  '<details><summary>여행 일정</summary><ol>'+days+'</ol></details>'+
  button(returnToCompare?'back':'close',returnToCompare?'기간별 비교로 돌아가기':'완료','class="primary done"'))
 save()
}
dialog.oninput=e=>{
 if(e.target.id!=='trial')return
 const n=parseQuoteAmount(e.target.value),answer=$('#answer')
 if(n===null){answer.textContent='';return}
 if(!Number.isFinite(n)){answer.textContent='1원부터 99,999,999원까지 입력하세요.';return}
 const {total,delta}=quoteComparison(model(),[null,n])
 answer.textContent='전체 비용 '+money(total)+' · '+(delta>0?'+':'')+money(delta)+' 차이'
}
dialog.onchange=e=>{
 const key=state.ci+'-'+state.date
 if(e.target.id==='room')state.chosen[key]=+e.target.value
 else if(e.target.id==='flight')state.airChoices[key]=+e.target.value
 else return
 const id=e.target.id
 detail()
 $('#'+id).focus({preventScroll:true})
}
document.addEventListener('click',e=>{
 const act=e.target.closest('[data-act]')?.dataset.act
 if(!act)return
 const [kind,index,day]=act.split('-'),i=Number(index)
 if(kind==='close')return dialog.close()
 if(kind==='back')return compare()
 if(kind==='open'||kind==='detail'){
  returnToCompare=kind==='detail'
  state.ci=i
  if(day)state.date=Number(day)
  return detail()
 }
 if(kind==='pick'||kind==='remove'){
  const at=state.picks.indexOf(i)
  if(at>=0)state.picks.splice(at,1)
  else if(state.picks.length<3)state.picks.push(i)
  else return say('최대 3곳까지 비교할 수 있어요. 선택한 곳을 먼저 빼 주세요.')
 }
 if(kind==='date')state.date=i
 if(kind==='total'||kind==='per')state.per=kind==='per'
 render()
 $('[data-act="'+act+'"]')?.focus({preventScroll:true})
})
$('#compare').onclick=compare
$('#reset').onclick=()=>{
 people.value=2
 syncRooms(rooms,2)
 rooms.value=1
 restore({})
 say('예시의 처음 설정으로 돌아왔어요.')
}
people.onchange=()=>{syncRooms(rooms,+people.value);rooms.onchange()}
rooms.onchange=()=>restore(savePicks(cities,state))
restore(saved)
