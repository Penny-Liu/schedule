type Versions=Record<string,string>;
type Client={rpc:(name:string,args:Record<string,unknown>)=>PromiseLike<{data:unknown;error:any}>};
/** A cache proof is reusable only after an unchanged before/after fingerprint. */
export class PageReadVersions {
 private baselines=new Map<string,Versions>();
 private unavailable=false;
 clear(){this.baselines.clear();this.unavailable=false;}
 invalidate(table:string){for(const value of this.baselines.values())delete value[table];}
 async begin(client:Client,identity:string,tables:string[],start:string|null=null,end:string|null=null,enabled=true){
  const key=JSON.stringify([identity,start,end]),baseline=this.baselines.get(key)||{};
  const read=async():Promise<Versions|null>=>{
   if(!enabled||this.unavailable||!tables.length)return null;
   try{
    const {data,error}=await client.rpc('get_page_read_versions',{p_tables:tables,p_start:start,p_end:end});
    if(error){if(['PGRST202','42883'].includes(error.code))this.unavailable=true;return null;}
    if(!data||tables.some(t=>typeof (data as Versions)[t]!=='string'||!/^[a-f0-9]{32}$/.test((data as Versions)[t])))return null;
    return data as Versions;
   }catch{return null;}
  };
  const before=await read();
  return {
   needs:(table:string)=>!before||baseline[table]!==before[table],
   finish:async(current:()=>boolean)=>{
    if(!before||!current()||tables.every(table=>baseline[table]===before[table]))return;
    const after=await read();if(!current())return;
    const stable={...this.baselines.get(key)};
    for(const table of tables){if(after&&before[table]===after[table])stable[table]=after[table];else delete stable[table];}
    this.baselines.set(key,stable);
   },
  };
 }
}
