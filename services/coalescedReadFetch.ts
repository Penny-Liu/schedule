/** Coalesce only overlapping identical table GETs, never cache completed results. */
export function createCoalescedReadFetch(base:typeof fetch,origin:string,onCoalesced?:(table:string)=>void):typeof fetch {
 const allowedOrigin=new URL(origin).origin;
 const pending=new Map<string,Promise<Response>>();
 return async(input,init)=>{
  const request=typeof Request!=='undefined'&&input instanceof Request?input:undefined;
  const url=new URL(typeof input==='string'?input:input instanceof URL?input.href:request!.url);
  const method=(init?.method||request?.method||'GET').toUpperCase();
  // Writes/auth changes form a barrier: later readers may not reuse an older read.
  if(url.origin===allowedOrigin&&!['GET','HEAD'].includes(method))pending.clear();
  const table=url.pathname.match(/^\/rest\/v1\/([a-zA-Z0-9_]+)$/)?.[1];
  // Independent abort signals must retain their original cancellation semantics.
  if(method!=='GET'||!table||url.origin!==allowedOrigin||init?.signal||request?.signal)return base(input,init);
  const headers=[...new Headers(init?.headers||request?.headers).entries()].sort(([a],[b])=>a.localeCompare(b));
  // Key is transient, never logged/exported; includes auth, range and representation headers.
  const key=JSON.stringify([url.href,headers,init?.credentials||request?.credentials,init?.cache||request?.cache,init?.mode||request?.mode,init?.redirect||request?.redirect,init?.integrity||request?.integrity]);
  const existing=pending.get(key);
  if(existing){onCoalesced?.(table);return (await existing).clone();}
  const result=Promise.resolve().then(()=>base(input,init));
  pending.set(key,result);
  const clear=()=>{if(pending.get(key)===result)pending.delete(key);};
  void result.then(clear,clear);
  return (await result).clone();
 };
}
