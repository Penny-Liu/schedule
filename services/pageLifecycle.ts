/** Browser events can arrive together; the Store coalesces their recovery requests. */
export function bindPageLifecycle(win:Pick<Window,'addEventListener'|'removeEventListener'>,doc:Pick<Document,'visibilityState'|'addEventListener'|'removeEventListener'>,navigatorState:Pick<Navigator,'onLine'>,callbacks:{activity:(visible:boolean,online:boolean)=>void;recover:()=>void}){
 let nativeActive=true;
 const activity=()=>callbacks.activity(nativeActive&&doc.visibilityState!=='hidden',navigatorState.onLine!==false);
 const focus=()=>{if(nativeActive&&doc.visibilityState!=='hidden'&&navigatorState.onLine!==false)callbacks.recover();};
 const resume=()=>{activity();focus();};
 win.addEventListener('focus',focus);win.addEventListener('online',resume);win.addEventListener('offline',activity);doc.addEventListener('visibilitychange',resume);
 activity();
 return {native:(active:boolean)=>{nativeActive=active;activity();if(active)focus();},dispose:()=>{win.removeEventListener('focus',focus);win.removeEventListener('online',resume);win.removeEventListener('offline',activity);doc.removeEventListener('visibilitychange',resume);}};
}
