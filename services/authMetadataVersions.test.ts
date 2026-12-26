import {expect,it,vi} from 'vitest';
import {refreshVersionedAuthMetadata,readAuthMetadataVersions,type AuthMetadataVersions} from './authMetadataVersions';
const v1={users:'a'.repeat(32),settings:'b'.repeat(32)},v2={...v1,users:'c'.repeat(32)};
function scenario(){return {identity:'actor:auth',baseline:{identity:'actor:auth',version:v1},readVersion:vi.fn(async():Promise<AuthMetadataVersions|null>=>v1),reload:vi.fn(async()=>{}),isCurrent:()=>true,cacheUsable:()=>true};}
it('checks the current version but skips downloading unchanged users/settings',async()=>{
 const s=scenario();expect(await refreshVersionedAuthMetadata(s)).toBe(s.baseline);expect(s.readVersion).toHaveBeenCalledOnce();expect(s.reload).not.toHaveBeenCalled();
});
it.each([v2,{...v1,settings:'d'.repeat(32)}])('reloads when users, credentials, permissions or settings versions change',async version=>{
 const s=scenario();s.readVersion.mockResolvedValue(version);expect(await refreshVersionedAuthMetadata(s)).toEqual({identity:s.identity,version});expect(s.reload).toHaveBeenCalledOnce();expect(s.readVersion).toHaveBeenCalledTimes(2);
});
it('rechecks a write interleaved with the full read before accepting a stable snapshot',async()=>{
 const s=scenario();s.baseline=null as any;s.readVersion.mockResolvedValueOnce(v1).mockResolvedValue(v2);expect(await refreshVersionedAuthMetadata(s)).toEqual({identity:s.identity,version:v2});expect(s.reload).toHaveBeenCalledTimes(2);
});
it('blocks instead of publishing a snapshot when metadata keeps changing',async()=>{
 const s=scenario();s.baseline=null as any;s.readVersion.mockResolvedValueOnce(v1).mockResolvedValueOnce(v2).mockResolvedValueOnce(v1);await expect(refreshVersionedAuthMetadata(s)).rejects.toThrow('正在更新');expect(s.reload).toHaveBeenCalledTimes(2);
});
it('requires a full read for a different account or incomplete/error snapshot',async()=>{
 for(const overrides of [{baseline:{identity:'other',version:v1}},{cacheUsable:()=>false}]){const s={...scenario(),...overrides};await refreshVersionedAuthMetadata(s);expect(s.reload).toHaveBeenCalledOnce();}
});
it('falls back to full reads if the optional function is missing or checking fails',async()=>{
 const s=scenario();s.readVersion.mockResolvedValue(null);expect(await refreshVersionedAuthMetadata(s)).toBeNull();expect(s.reload).toHaveBeenCalledOnce();
 expect(await readAuthMetadataVersions({rpc:async()=>({data:null,error:{code:'PGRST202'}})})).toEqual({version:null,unavailable:true});
 expect(await readAuthMetadataVersions({rpc:async()=>{throw new Error('offline');}})).toEqual({version:null,unavailable:false});
});
it('does not reuse metadata across logout or background cancellation',async()=>{
 const s=scenario();s.isCurrent=()=>false;expect(await refreshVersionedAuthMetadata(s)).toBeNull();expect(s.reload).not.toHaveBeenCalled();
});
it('legacy login and manual full reload paths remain available',async()=>{
 const s=scenario();s.identity=null as any;expect(await refreshVersionedAuthMetadata(s)).toBeNull();expect(s.readVersion).not.toHaveBeenCalled();expect(s.reload).toHaveBeenCalledOnce();
});
