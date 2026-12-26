export type AuthMetadataVersions={users:string;settings:string};
export type AuthMetadataBaseline={identity:string;version:AuthMetadataVersions};
type Result={data:unknown;error:{code?:string}|null};
export async function readAuthMetadataVersions(client:{rpc:(name:string)=>PromiseLike<Result>}){
 try{
  const {data,error}=await client.rpc('get_auth_metadata_versions');
  if(error)return {version:null,unavailable:['PGRST202','42883','42501'].includes(error.code||'')};
  const value=data as Partial<AuthMetadataVersions>|null;
  if(typeof value?.users!=='string'||typeof value.settings!=='string'||!(/^[0-9a-f]{32}$/.test(value.users)&&/^[0-9a-f]{32}$/.test(value.settings)))return {version:null,unavailable:false};
  return {version:value as AuthMetadataVersions,unavailable:false};
 }catch{return {version:null,unavailable:false};}
}
const equal=(a:AuthMetadataVersions,b:AuthMetadataVersions)=>a.users===b.users&&a.settings===b.settings;
/** Reuse only a complete, stable snapshot for this same account; never use a TTL. */
export async function refreshVersionedAuthMetadata(options:{
 identity:string|null;baseline:AuthMetadataBaseline|null;
 readVersion:()=>Promise<AuthMetadataVersions|null>;reload:()=>Promise<void>;
 isCurrent:()=>boolean;cacheUsable:()=>boolean;onReuse?:()=>void;
}):Promise<AuthMetadataBaseline|null>{
 const {identity,baseline,readVersion,reload,isCurrent,cacheUsable}=options;
 if(!identity){await reload();return null;}
 const before=await readVersion();if(!isCurrent())return null;
 if(before&&baseline?.identity===identity&&cacheUsable()&&equal(before,baseline.version)){options.onReuse?.();return baseline;}
 await reload();if(!isCurrent()||!cacheUsable()||!before)return null;
 const after=await readVersion();
 if(!isCurrent()||!cacheUsable()||!after)return null;
 if(equal(before,after))return {identity,version:after};
 // A known interleaved write may include revoked access: do not publish it as current.
 await reload();if(!isCurrent()||!cacheUsable())return null;
 const final=await readVersion();if(!isCurrent()||!final)return null;
 if(!equal(after,final))throw new Error('人員或設定正在更新，請重新核對後繼續');
 return {identity,version:final};
}
