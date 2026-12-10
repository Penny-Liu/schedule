import {useEffect,useRef} from 'react';
import {db} from '../services/store';
/** Re-read the mounted view's current filters without remounting or losing its draft. */
export function usePageRecovery(run:()=>Promise<unknown>,allowed:()=>boolean=()=>true){
 const current=useRef({run,allowed});current.current={run,allowed};
 useEffect(()=>db.registerPageRefresher(()=>current.current.run(),()=>current.current.allowed()),[]);
}
