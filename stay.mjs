export function stayLabel(r){
  if(!r)return ''
  const stays=r.parts||[r]
  const range=key=>{
   const nums=stays.map(x=>x[key]).filter(Number.isFinite)
   return nums.length===stays.length?[...new Set(nums)].sort((a,b)=>a-b).join('~'):''
  }
  const rooms=range('rooms'),beds=range('beds')
  const unit=r.bedrooms?'침실 '+r.bedrooms+'개':rooms&&rooms+'실'
  return [unit,beds&&'침대 '+beds+'개'].filter(Boolean).join(' · ')
 }
