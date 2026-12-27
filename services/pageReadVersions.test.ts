import {expect,it,vi} from 'vitest';
import {PageReadVersions} from './pageReadVersions';
const a='a'.repeat(32),b='b'.repeat(32);
it('reuses only stable before/after rows; skips unchanged tables and reloads changed ones',async()=>{
 const cache=new PageReadVersions(),client={rpc:vi.fn(async()=>({data:{shifts:a,leaves:a},error:null}))};
 let proof=await cache.begin(client,'actor',['shifts','leaves'],'2026-11-27','2026-12-31');expect(proof.needs('shifts')).toBe(true);await proof.finish(()=>true);
 proof=await cache.begin(client,'actor',['shifts','leaves'],'2026-11-27','2026-12-31');expect(proof.needs('shifts')).toBe(false);await proof.finish(()=>true);expect(client.rpc).toHaveBeenCalledTimes(3);
 client.rpc.mockResolvedValue({data:{shifts:b,leaves:a},error:null});proof=await cache.begin(client,'actor',['shifts','leaves'],'2026-11-27','2026-12-31');expect(proof.needs('shifts')).toBe(true);expect(proof.needs('leaves')).toBe(false);
});
it('does not trust changed/interleaved or failed proofs and isolates ranges/accounts',async()=>{
 const cache=new PageReadVersions(),client={rpc:vi.fn().mockResolvedValueOnce({data:{shifts:a},error:null}).mockResolvedValue({data:{shifts:b},error:null})};
 const proof=await cache.begin(client,'actor',['shifts'],'2026-12-01','2026-12-31');await proof.finish(()=>true);
 expect((await cache.begin(client,'actor',['shifts'],'2026-12-01','2026-12-31')).needs('shifts')).toBe(true);
 client.rpc.mockResolvedValue({data:{shifts:a},error:null});const p=await cache.begin(client,'actor',['shifts']);await p.finish(()=>true);
 expect((await cache.begin(client,'other',['shifts'])).needs('shifts')).toBe(true);cache.invalidate('shifts');expect((await cache.begin(client,'actor',['shifts'])).needs('shifts')).toBe(true);
});
it('falls back to complete reads without a migration or verified login',async()=>{
 const cache=new PageReadVersions(),client={rpc:vi.fn(async()=>({data:null,error:{code:'PGRST202'}}))};
 let p=await cache.begin(client,'actor',['shifts']);expect(p.needs('shifts')).toBe(true);await p.finish(()=>true);
 p=await cache.begin(client,'actor',['shifts']);expect(p.needs('shifts')).toBe(true);expect(client.rpc).toHaveBeenCalledTimes(1);
 cache.clear();await cache.begin(client,'actor',['shifts'],null,null,false);expect(client.rpc).toHaveBeenCalledTimes(1);
});
it('never stores a proof after a page/account switch',async()=>{
 const cache=new PageReadVersions(),client={rpc:vi.fn(async()=>({data:{shifts:a},error:null}))};let p=await cache.begin(client,'old',['shifts']);await p.finish(()=>false);p=await cache.begin(client,'old',['shifts']);expect(p.needs('shifts')).toBe(true);
});
