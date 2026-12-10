import {useEffect,useState} from 'react';
import type {User} from '../types';
import {canReadGrades,effectiveGrade,type GradeSummaryRecord} from '../services/radiographerGrades';
import {fetchGradeSummary,gradeError} from '../services/radiographerGradeData';
import {useTodayDate} from './useTodayDate';
export function useRadiographerGradeLabels(people:User[],currentUser:User,enabled:boolean,asOf:string){
 const ids=JSON.stringify(people.filter(person=>canReadGrades(currentUser,person.id)).map(p=>p.id).sort());
 const scope=JSON.stringify([ids,currentUser.authUserId,currentUser.role]);
 const [result,setResult]=useState<{scope:string;records:GradeSummaryRecord[];error:string}|null>(null),[refresh,setRefresh]=useState(0);
 useEffect(()=>{if(!enabled)return;const controller=new AbortController();setResult(null);fetchGradeSummary(JSON.parse(ids),currentUser.authUserId,controller.signal).then(records=>{if(!controller.signal.aborted)setResult({scope,records,error:''});}).catch(error=>{if(!controller.signal.aborted)setResult({scope,records:[],error:gradeError(error)});});return()=>controller.abort();},[ids,currentUser.authUserId,currentUser.role,enabled,refresh]);
 useEffect(()=>{const updated=()=>setRefresh(v=>v+1);window.addEventListener('radiographer-grade-changed',updated);return()=>window.removeEventListener('radiographer-grade-changed',updated);},[]);
 const today=useTodayDate();
 return Object.fromEntries(people.map(person=>{
  if(!canReadGrades(currentUser,person.id))return [person.id,'限本人／主管查看'];
  if(!result||result.scope!==scope)return [person.id,'核定資料讀取中'];
  if(result.error)return [person.id,result.error];
  const grade=effectiveGrade(result.records,person.id,asOf);
  return [person.id,grade?`T${grade.level}${grade.effective_date!>today?'（預定）':''}`:'未核定'];
 }));
}
