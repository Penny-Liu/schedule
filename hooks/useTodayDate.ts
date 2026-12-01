import {useEffect,useState} from 'react';
import {toLocalISOString} from '../services/utils';

/** Refresh date-based labels at midnight and when a sleeping tab resumes. */
export function useTodayDate():string {
 const [today,setToday]=useState(()=>toLocalISOString(new Date()));
 useEffect(()=>{
  let timer:ReturnType<typeof setTimeout>;
  const refresh=()=>{
   const now=new Date();setToday(toLocalISOString(now));
   clearTimeout(timer);
   const midnight=new Date(now);midnight.setHours(24,0,0,0);
   timer=setTimeout(refresh,Math.max(1,midnight.getTime()-now.getTime()));
  };
  const onVisible=()=>{if(document.visibilityState==='visible')refresh();};
  refresh();window.addEventListener('focus',refresh);document.addEventListener('visibilitychange',onVisible);
  return ()=>{clearTimeout(timer);window.removeEventListener('focus',refresh);document.removeEventListener('visibilitychange',onVisible);};
 },[]);
 return today;
}
