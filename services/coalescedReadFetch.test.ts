import {expect,it,vi} from 'vitest';
import {createCoalescedReadFetch} from './coalescedReadFetch';
const origin='https://example.supabase.co',url=origin+'/rest/v1/shifts?select=id&date=gte.2026-12-01';
const deferred=()=>{let resolve!:(response:Response)=>void;const promise=new Promise<Response>(done=>{resolve=done;});return {promise,resolve};};
it('turns three overlapping identical reads into one request with independently consumable responses',async()=>{
 const gate=deferred(),base=vi.fn(()=>gate.promise),shared=vi.fn(),fetcher=createCoalescedReadFetch(base as any,origin,shared);
 const options={headers:{Authorization:'Bearer example',Range:'0-999'}};
 const reads=[fetcher(url,options),fetcher(url,options),fetcher(url,options)];await Promise.resolve();
 expect(base).toHaveBeenCalledTimes(1);expect(shared).toHaveBeenCalledTimes(2);expect(shared).toHaveBeenCalledWith('shifts');
 gate.resolve(new Response('[{"id":"a"}]'));const responses=await Promise.all(reads);
 expect(await Promise.all(responses.map(response=>response.json()))).toEqual([[{id:'a'}],[{id:'a'}],[{id:'a'}]]);
 await fetcher(url,options);expect(base).toHaveBeenCalledTimes(2);
});
it.each([{headers:{Authorization:'Bearer other'}},{headers:{Range:'1000-1999'}},{headers:{Accept:'application/vnd.pgrst.object+json'}}])('does not merge a different identity, range or response shape',async options=>{
 const gate=deferred(),base=vi.fn(()=>gate.promise),fetcher=createCoalescedReadFetch(base as any,origin);
 const reads=[fetcher(url),fetcher(url,options)];await Promise.resolve();expect(base).toHaveBeenCalledTimes(2);gate.resolve(new Response('[]'));await Promise.all(reads);
});
it('does not merge different periods or other origins and bypasses independently abortable requests',async()=>{
 const base=vi.fn(async()=>new Response('[]')),fetcher=createCoalescedReadFetch(base as any,origin);
 await Promise.all([fetcher(url),fetcher(url+'&date=lte.2026-12-31'),fetcher(url,{signal:new AbortController().signal}),fetcher(url,{signal:new AbortController().signal}),fetcher('https://other.test/rest/v1/shifts')]);expect(base).toHaveBeenCalledTimes(5);
});
it('starts a new read after a write even while the old read remains pending',async()=>{
 const gate=deferred(),base=vi.fn((_input:any,init?:RequestInit)=>init?.method==='POST'?Promise.resolve(new Response('{}')):gate.promise),fetcher=createCoalescedReadFetch(base as any,origin);
 const old=fetcher(url);await Promise.resolve();await fetcher(origin+'/rest/v1/shifts',{method:'POST',body:'{}'});
 const next=fetcher(url);await Promise.resolve();expect(base).toHaveBeenCalledTimes(3);gate.resolve(new Response('[]'));await Promise.all([old,next]);
});
it('never retains a failed read, allowing immediate retry',async()=>{
 const base=vi.fn().mockRejectedValueOnce(new Error('offline')).mockResolvedValue(new Response('[]')),fetcher=createCoalescedReadFetch(base as any,origin);
 await expect(fetcher(url)).rejects.toThrow('offline');await fetcher(url);expect(base).toHaveBeenCalledTimes(2);
});
it('diagnostics count actual network reads separately from avoided duplicates, without retaining request details',async()=>{
 const {createDiagnosticFetch,recordCoalescedRead,readDiagnostics,setReadDiagnostics,clearReadDiagnostics}=await import('./readDiagnostics');
 clearReadDiagnostics();setReadDiagnostics(true);
 try{
  const gate=deferred(),base=vi.fn(()=>gate.promise),fetcher=createCoalescedReadFetch(createDiagnosticFetch(base as any),origin,recordCoalescedRead);
  const reads=[fetcher(url,{headers:{Authorization:'Bearer private-identity'}}),fetcher(url,{headers:{Authorization:'Bearer private-identity'}}),fetcher(url,{headers:{Authorization:'Bearer private-identity'}})];
  gate.resolve(new Response('[{"id":"private-row"}]'));await Promise.all((await Promise.all(reads)).map(response=>response.json()));
  await vi.waitFor(()=>expect(readDiagnostics().metrics[0]).toMatchObject({table:'shifts',requests:1,coalesced:2,rows:1}));
  const exported=JSON.stringify(readDiagnostics());expect(exported).not.toContain('private-identity');expect(exported).not.toContain('private-row');expect(exported).not.toContain('2026-12-01');
 }finally{setReadDiagnostics(false);clearReadDiagnostics();}
});
