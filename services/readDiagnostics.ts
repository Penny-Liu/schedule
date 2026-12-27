// Local, opt-in diagnostics. Never retain URLs, query values, headers or response bodies.
export interface ReadMetric {table:string;requests:number;rows:number;bytes:number;failures:number;coalesced?:number;}
let enabled=false,generation=0,authVersionChecks=0,authMetadataReuses=0;
const metrics=new Map<string,ReadMetric>();
export const readDiagnostics=()=>({enabled,authVersionChecks,authMetadataReuses,metrics:[...metrics.values()].map(row=>({...row}))});
export function setReadDiagnostics(value:boolean){enabled=value;generation++;}
export function clearReadDiagnostics(){metrics.clear();authVersionChecks=0;authMetadataReuses=0;generation++;}
export function recordAuthVersionCheck(){if(enabled)authVersionChecks++;}
export function recordAuthMetadataReuse(){if(enabled)authMetadataReuses++;}
export function recordCoalescedRead(table:string){
 if(!enabled||!/^[a-zA-Z0-9_]+$/.test(table))return;
 const row=metrics.get(table)||{table,requests:0,rows:0,bytes:0,failures:0};
 row.coalesced=(row.coalesced||0)+1;metrics.set(table,row);
}
export function createDiagnosticFetch(base:typeof fetch):typeof fetch {
 return async(input,init)=>{
  const url=new URL(typeof input==='string'?input:input instanceof URL?input.href:input.url);
  const method=init?.method||(typeof Request!=='undefined'&&input instanceof Request?input.method:'GET');
  const table=url.pathname.match(/^\/rest\/v1\/([a-zA-Z0-9_]+)$/)?.[1];
  const compactRpc=method.toUpperCase()==='POST'&&url.pathname==='/rest/v1/rpc/get_exam_duration_rows_compact';
  const metricTable=compactRpc?'耗時精簡讀取 RPC':table;
  if(!enabled||!metricTable||(!compactRpc&&method.toUpperCase()!=='GET'))return base(input,init);
  const epoch=generation;
  const add=(bytes:number,rows:number,failed:boolean)=>{if(!enabled||epoch!==generation)return;const row=metrics.get(metricTable)||{table:metricTable,requests:0,rows:0,bytes:0,failures:0};row.requests++;row.bytes+=bytes;row.rows+=rows;row.failures+=Number(failed);metrics.set(metricTable,row);};
  try{
   const response=await base(input,init);
   // Opt-in only: sample a clone without changing the response consumed by Supabase.
   try{void response.clone().text().then(body=>{let rows=0;try{const value=JSON.parse(body);rows=Array.isArray(value)?value.length:compactRpc&&Array.isArray(value?.rows)?value.rows.length:0;}catch{}add(new TextEncoder().encode(body).byteLength,rows,!response.ok);}).catch(()=>add(0,0,!response.ok));}catch{add(0,0,!response.ok);}
   return response;
  }catch(error){add(0,0,true);throw error;}
 };
}
