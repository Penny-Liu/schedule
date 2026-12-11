import React from 'react';
import type {User,Shift} from '../../types';
import {canReceiveDutyRole} from '../../services/dutyTaskExchange';
import {isEligibleLeaveSwapCandidate} from '../../services/leaveSwapCandidates';
export default function DutyTransferReview({requestor,target,users,shifts,date,role,showReasons=false}:{requestor:User;target?:User;users:User[];shifts:Shift[];date:string;role:string;showReasons?:boolean}){
 if(!date||!role)return null;
 const from=shifts.find(s=>s.userId===requestor.id&&s.date===date);
 const reason=(user:User)=>{
  if(!isEligibleLeaveSwapCandidate(user,requestor.id,[date]))return '不在可交換的在職範圍';
  const shift=shifts.find(s=>s.userId===user.id&&s.date===date);
  if(!shift||['休假','OFF','SYSTEM_OFF'].includes(shift.station))return '當天沒有上班班表';
  if(!user.capabilities?.includes(role))return `未具備「${role}」資格`;
  if(!canReceiveDutyRole(shift,role))return '會重複任務，或同時兼任輔班及晚班';
  return '';
 };
 const excluded=showReasons?users.filter(u=>u.id!==requestor.id&&u.isRadiographer&&u.isActive!==false).map(user=>({user,reason:reason(user)})).filter(row=>row.reason):[];
 const error=target?reason(target):'';
 const to=target?shifts.find(s=>s.userId===target.id&&s.date===date):undefined;
 return <section aria-label="任務轉交檢查" className="rounded-xl border border-indigo-200 bg-indigo-50 p-3 text-sm space-y-2"><h4 className="font-bold text-indigo-900">任務轉交預覽・{date}</h4>{(!from?.specialRoles.includes(role))?<p role="alert" className="text-red-700">原任務已變更，請重新選擇。</p>:error?<p role="alert" className="text-red-700">{error}</p>:target&&to?<><p>{requestor.name}：{from.specialRoles.join('、')} → {from.specialRoles.filter(r=>r!==role).join('、')||'無特殊任務'}</p><p>{target.name}：{to.specialRoles.join('、')||'無特殊任務'} → {[...to.specialRoles,role].join('、')}</p><p className="text-xs text-slate-600">雙方崗位與工作時間維持原安排；核准時仍會重新核對。</p></>:<p className="text-xs">選擇對象後，會列出雙方任務的變更。</p>}{excluded.length>0&&<details><summary className="cursor-pointer text-xs">為什麼其他同仁不能接班？（{excluded.length} 人）</summary><ul className="mt-2 text-xs space-y-1">{excluded.map(({user,reason})=><li key={user.id}><strong>{user.name}：</strong>{reason}</li>)}</ul></details>}</section>;
}
