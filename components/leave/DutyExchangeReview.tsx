import React from 'react';
import type {User,Shift} from '../../types';
import {dutyExchangeInput,reviewDutyExchange,explainDutyExchangeCandidate} from '../../services/dutyExchangeReview';
export default function DutyExchangeReview({requestor,target,users,shifts,start,end,role,targetRole,showReasons=false}:{requestor:User;target?:User;users:User[];shifts:Shift[];start:string;end:string;role:string;targetRole:string;showReasons?:boolean}){
 if(!start||!end||!role)return null;
 const review=target&&targetRole?reviewDutyExchange(dutyExchangeInput(requestor,target,shifts,start,end,role,targetRole)):null;
 const excluded=showReasons?users.filter(u=>u.id!==requestor.id&&u.isRadiographer&&u.isActive!==false).map(user=>({user,reason:explainDutyExchangeCandidate(requestor,user,shifts,start,end,role)})).filter(row=>row.reason):[];
 return <section aria-label="任務互換檢查" className="rounded-xl border border-indigo-200 bg-indigo-50 p-3 text-sm space-y-2">
  <h4 className="font-bold text-indigo-900">交換結果預覽</h4>
  {!review&&<p className="text-xs text-slate-600">選擇對象與對方任務後，會列出雙方各日完整任務。</p>}
  {review?.error&&<p role="alert" className="text-red-700">{review.error}</p>}
  {review&&!review.error&&<><div className="overflow-x-auto"><table className="w-full text-xs text-left"><thead><tr><th className="p-2">日期／人員</th><th>交換前</th><th>交換後</th></tr></thead><tbody>{review.rows.map(row=><tr key={row.userId+row.date} className="border-t border-indigo-100"><td className="p-2 whitespace-nowrap">{row.date}<br/>{users.find(u=>u.id===row.userId)?.name||row.userId}・{row.station}</td><td>{row.before.join('、')||'無特殊任務'}</td><td className="font-bold text-indigo-800">{row.after.join('、')||'無特殊任務'}</td></tr>)}</tbody></table></div><p className="text-xs text-slate-600">此為目前班表預覽；對方同意、主管核准時仍會重新核對。</p></>}
  {excluded.length>0&&<details><summary className="cursor-pointer text-xs">為什麼其他同仁不能交換？（{excluded.length} 人）</summary><ul className="mt-2 space-y-2 text-xs">{excluded.map(({user,reason})=><li key={user.id}><strong>{user.name}：</strong>{reason}</li>)}</ul></details>}
 </section>;
}
