export type RealtimeStatus='SUBSCRIBED'|'CHANNEL_ERROR'|'TIMED_OUT'|'CLOSED'|string;
type RealtimeClient={channel:(name:string)=>any;removeChannel:(channel:any)=>Promise<unknown>};
/** One channel per active data scope. Obsolete callbacks cannot update a new page/account. */
export class ScopedRealtime {
 private revision=0;
 private desired='';
 private connected=false;
 private joining=false;
 private channel:any=null;
 private queue:Promise<void>=Promise.resolve();
 private releaseWait:(()=>void)|undefined;
 get isConnected(){return this.connected;}
 constructor(private client:RealtimeClient,private payload:(table:string,value:any)=>void,private recovered:()=>void,private lost:(status:string)=>void,private waitMs=1500){}
 setScope(identity:string,tables:string[],filters:Record<string,string>={}):Promise<void>{
  const unique=[...new Set(tables)].sort(),desired=unique.length?JSON.stringify([identity,unique,filters]):'';
  if(desired===this.desired&&(!unique.length||this.connected||this.joining))return this.queue;
  const replacingBroken=desired===this.desired&&!!unique.length&&!this.connected&&!this.joining;
  this.desired=desired;this.connected=false;this.joining=unique.length>0;const revision=++this.revision;
  this.releaseWait?.();
  const run=this.queue.catch(()=>{}).then(async()=>{
   if(revision!==this.revision)return;
   const previous=this.channel;this.channel=null;
   if(previous)await this.client.removeChannel(previous).catch(()=>{});
   if(revision!==this.revision||!unique.length)return;
   let finish!:()=>void,settled=false,seenReady=false,gap=replacingBroken;
   const ready=new Promise<void>(resolve=>{finish=()=>{if(!settled){settled=true;resolve();}};});
   this.releaseWait=finish;
   const timer=setTimeout(()=>{if(revision===this.revision){this.joining=false;this.lost('CONNECTING');}finish();},this.waitMs);
   try{
    const channel=this.client.channel(`schedule-page-${revision}`);this.channel=channel;
    const current=()=>revision===this.revision&&this.channel===channel;
    for(const table of unique)channel.on('postgres_changes',{event:table==='users'?'UPDATE':'*',schema:'public',table,...(filters[table]?{filter:filters[table]}:{})},(value:any)=>{if(current())this.payload(table,value);});
    channel.subscribe((status:RealtimeStatus)=>{
     if(!current())return;
     if(status==='SUBSCRIBED'){
      const catchup=gap||settled&&!seenReady;
      this.connected=true;this.joining=false;seenReady=true;gap=false;finish();
      if(catchup)this.recovered();
     }else if(['CHANNEL_ERROR','TIMED_OUT','CLOSED'].includes(status)){
      this.connected=false;this.joining=false;gap=true;finish();this.lost(status);
     }
    });
    await ready;
   }catch{
    if(revision===this.revision){this.connected=false;this.joining=false;this.desired='';this.lost('CHANNEL_ERROR');const failed=this.channel;this.channel=null;if(failed)await this.client.removeChannel(failed).catch(()=>{});}
   }finally{clearTimeout(timer);if(this.releaseWait===finish)this.releaseWait=undefined;}
  });
  this.queue=run;return run;
 }
 stop(){return this.setScope('',[]);}
}
