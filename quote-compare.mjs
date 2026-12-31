// Recalculate a trial quote without replacing the selected prices.
export function quoteComparison(quote,custom=[]){
 const original=quote.v
 if(!original)return null
 const values=original.map((n,i)=>custom[i]??n)
 const delta=values.reduce((sum,n,i)=>sum+n-original[i],0)
 return {original,values,delta,total:quote.total+delta}
}

export function parseQuoteAmount(value){
 const raw=String(value).trim()
 if(!raw)return null
 if(!/^(?:[1-9]\d{0,7}|[1-9]\d{0,2}(?:,\d{3}){1,2})$/.test(raw))return NaN
 const n=Number(raw.replaceAll(',',''))
 return n<=99999999?n:NaN
}
