import {beforeEach,expect,it,vi} from 'vitest';
import {createDiagnosticFetch,readDiagnostics,setReadDiagnostics,clearReadDiagnostics} from './readDiagnostics';
beforeEach(()=>{setReadDiagnostics(false);clearReadDiagnostics();});
it('does not inspect data until enabled and preserves response readability',async()=>{
 const base=vi.fn(async()=>new Response('[{"秘密":"姓名"}]'));
 const fetcher=createDiagnosticFetch(base);
 const result=await fetcher('https://example.com/rest/v1/users?password=secret');
 expect(await result.json()).toEqual([{秘密:'姓名'}]);expect(readDiagnostics().metrics).toEqual([]);
 setReadDiagnostics(true);
 const response=await fetcher('https://example.com/rest/v1/shifts?name=private');
 expect(await response.json()).toHaveLength(1);
 await vi.waitFor(()=>expect(readDiagnostics().metrics).toHaveLength(1));
 const snapshot=JSON.stringify(readDiagnostics());
 expect(snapshot).not.toContain('private');expect(snapshot).not.toContain('秘密');
 expect(readDiagnostics().metrics[0]).toMatchObject({table:'shifts',rows:1,requests:1,failures:0});
 expect(readDiagnostics().metrics[0].bytes).toBeGreaterThan(0);
});
it('ignores writes and auth endpoints and invalidates late measurements on clear',async()=>{
 setReadDiagnostics(true);const fetcher=createDiagnosticFetch(async()=>new Response('[]'));
 await fetcher('https://example.com/auth/v1/user');await fetcher('https://example.com/rest/v1/users',{method:'POST'});
 expect(readDiagnostics().metrics).toEqual([]);
 await fetcher('https://example.com/rest/v1/shifts');clearReadDiagnostics();
 await new Promise(resolve=>setTimeout(resolve,15));expect(readDiagnostics().metrics).toEqual([]);
});
it('counts failed GETs without storing the error text',async()=>{
 setReadDiagnostics(true);const error=new Error('sensitive');
 await expect(createDiagnosticFetch(async()=>{throw error;})('https://example.com/rest/v1/shifts')).rejects.toBe(error);
 expect(readDiagnostics().metrics[0]).toMatchObject({failures:1,requests:1,bytes:0});
 expect(JSON.stringify(readDiagnostics())).not.toContain('sensitive');
});
it('measures only the allowlisted read-only compact RPC and keeps query arguments out of diagnostics',async()=>{
 setReadDiagnostics(true);const fetcher=createDiagnosticFetch(async()=>new Response(JSON.stringify({version:1,columns:['name'],rows:[['private-name']]})));
 await fetcher('https://example.com/rest/v1/rpc/get_exam_duration_rows_compact',{method:'POST',body:JSON.stringify({p_staff_names:['private-name']})});
 await vi.waitFor(()=>expect(readDiagnostics().metrics[0]).toMatchObject({table:'耗時精簡讀取 RPC',requests:1,rows:1}));
 expect(JSON.stringify(readDiagnostics())).not.toContain('private-name');
 await fetcher('https://example.com/rest/v1/rpc/other_function',{method:'POST'});expect(readDiagnostics().metrics).toHaveLength(1);
});
