import {roomOccupancy} from './occupancy.mjs'
import {rankedHotels} from './comparison.mjs'

export const periods = [[1,'5월 4일 – 6일'],[2,'5월 11일 – 13일'],[3,'5월 20일 – 22일']]
export const categories = ['왕복 항공','숙박','식비','현지 교통','관광']
const destinations = [
 ['haeon','해온','바다와 해변','모래길 산책','등대와 바다 수영장','해안 기차',128,108,26,16,27],
 ['soldam','솔담','숲과 계곡','편백 숲길','계곡 트레킹과 숲속 찻집','산마을 장터',102,94,28,20,18],
 ['dalpo','달포','항구와 섬','저녁 어시장','여객선과 작은 섬 탐방','항구 산책',119,81,31,24,23],
 ['onyu','온유','온천과 휴식','노천 족욕장','온천 마을과 공예 체험','정원 산책',108,118,26,18,32],
 ['nuri','누리','도시와 야경','강변 전망대','시립 미술관과 야시장','구도심 카페',89,124,35,19,30],
 ['saebom','새봄','꽃과 정원','벚꽃 터널','수목원과 꽃시장','자전거 여행',142,86,24,12,21]
]
export function buildSample(people=2,roomCount=1){
 const allocation=roomOccupancy(people,roomCount)
 if(!allocation || people>8) throw Error('객실 배정을 확인하세요')
 const trips=destinations.map(([code,name,tag,...rest])=>({
  code,name,tag,src:'images/'+code+'.svg',days:rest.slice(0,3)
 }))
 const cities=destinations.map(([code,name,,,,,fare,rate,food,transport,activity],i)=>
  periods.map(([id],j)=>{
   const multiplier=1000*people
   const hotels=['마을 여관','파크 호텔','가든 스위트'].map((label,h)=>({
    title:name+' '+label,rooms:roomCount,beds:Math.max(roomCount,people),currencyCode:'KRW',
    price:{amountPerNight:1000*(rate+((i+2*j)%5)*6+[0,31,75][h]+Math.max(0,allocation[0]-2)*22)}
   }))
   const rooms=rankedHotels({hotels}).map(h=>({...h,price:h.price.amountPerNight*roomCount*2}))
   const air=['오전 도착','늦은 밤 도착'].map((title,k)=>{
    const price=(fare+((2*i+3*j)%7)*9-k*38)*multiplier
    const arrivals=rooms.map((_,r)=>({closed:k===1&&r===0}))
    return {title,price,time:k?'23:20':'10:40',arrivals,
     arrivalOrder:rooms.map((_,r)=>r).filter(r=>!arrivals[r].closed),
     costs:rooms.map(r=>[price,r.price,(food*3-12*k)*multiplier,(transport+6*k)*multiplier,activity*multiplier])}
   })
   return {rooms,air}
  }))
 return {dates:periods,trips,cities,allocation}
}
