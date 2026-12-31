// Local sample selections have their own version and storage namespace.
export const storageKey='tripdesk.example.v1'
const flightVersion='demo-air-1',roomVersion='demo-rooms-1'
export function adapt(data){
 const days=data.dates.map(([d])=>d)
 if(!days.length || new Set(days).size !== days.length) throw Error('일정 확인 필요')
 return data.trips.map((t,i)=>({...t,photo:t.src,plans:Object.fromEntries(days.map((d,index)=>{
  const row=data.cities[i][index]
  const rooms=row.rooms,airs=row.air
  if(airs.some(a=>!rooms.length||a.costs.length!==rooms.length||
   a.costs.some((v,h)=>v[0]!==a.price||v[1]!==rooms[h].price||v.length!==5||!v.every(n=>Number.isSafeInteger(n)&&n>=0))))
    throw Error('여행비 항목 불일치')
  return [d,{rooms,airs,reason:row.reason,index}]
 }))}))
}
export function readPicks(cities,raw){
 const s=raw&&typeof raw==='object'?raw:{}
 const chosen={},airChoices={}
 const index=i=>Number.isInteger(i)&&!!cities[i]
 const entries=Array.isArray(s.comparison)?[...new Set(s.comparison.filter(index))].slice(0,3):[]
 for(const [i,city] of cities.entries())for(const [d,q] of Object.entries(city.plans)){
  const pair=s.picks?.[i+'-'+q.index],key=i+'-'+d
  if(!Array.isArray(pair))continue
  if(s.roomVersion===roomVersion&&Number.isInteger(pair[0])&&q.rooms[pair[0]])chosen[key]=pair[0]
  if(s.flightVersion===flightVersion&&Number.isInteger(pair[1])&&q.airs[pair[1]])airChoices[key]=pair[1]
 }
 const date=Number(Object.keys(cities[0].plans).find(d=>cities[0].plans[d].index===s.d))||Number(Object.keys(cities[0].plans).find(d=>cities[0].plans[d].index===0))
 return {date,ci:index(s.c)?s.c:0,per:s.unit===1,picks:Array.isArray(s.comparison)?entries:[0,1],chosen,airChoices}
}
export function savePicks(cities,{date,ci,per,picks,chosen,airChoices}){
 const entries={}
 for(const [i,city] of cities.entries())for(const [d,q] of Object.entries(city.plans)){
  const k=i+'-'+d,r=chosen[k]||0,a=airChoices[k]||0
  if(r||a)entries[i+'-'+q.index]=[chosen[k]==null&&q.airs[a]?.arrivalOrder?-1:r,a]
 }
 return {roomVersion,flightVersion,picks:entries,comparison:picks,unit:+per,c:ci,d:cities[ci].plans[date].index}
}
export function quote(cities,i,d,chosen,airChoices){
 const city=cities[i],plan=city.plans[d],k=i+'-'+d,rooms=plan.rooms
 const airs=plan.airs
 const airIdx=airChoices[k]??0,a=airs[airIdx]||null
 const manual=a?.arrivals?.[chosen[k]]?.closed?undefined:chosen[k]
 const idx=manual??a?.arrivalOrder?.[0]??0,r=a?.arrivals?.[idx]?.closed?undefined:rooms[idx]
 const v=!plan.reason&&r?a?.costs[idx]:undefined
 return {i,d,city,a,airs,airIdx,idx,r,v,rooms,plan:{...plan,airs,air:a},reason:plan.reason,total:v?v.slice(0,5).reduce((a,b)=>a+b,0):null}
}
