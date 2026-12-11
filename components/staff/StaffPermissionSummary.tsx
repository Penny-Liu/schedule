import React from 'react';
import {PERMISSION_LABELS,type User} from '../../types';
import {summarizePermissions} from '../../services/permissionSummary';
export default function StaffPermissionSummary({user}:{user:Pick<User,'role'|'permissions'|'isRadiographer'|'isHealthMgmt'>}){
 const summary=summarizePermissions(user);
 return <section aria-label="功能權限摘要" className="rounded-xl bg-slate-50 border border-slate-200 p-3 space-y-2"><h5 className="text-sm font-bold text-slate-800">功能權限摘要（儲存後生效）</h5><div className="grid gap-3 sm:grid-cols-3">{([{key:'view',label:'可查看',color:'text-teal-800'},{key:'edit',label:'可編輯／管理',color:'text-indigo-800'},{key:'approve',label:'可核准',color:'text-amber-800'}] as const).map(group=><div key={group.key} className="rounded-lg bg-white p-3"><h6 className={`text-xs font-bold ${group.color}`}>{group.label}・{summary[group.key].length} 項</h6><ul className="mt-2 space-y-1 text-xs text-slate-600">{summary[group.key].map(p=><li key={p}>{PERMISSION_LABELS[p]||p}</li>)}{!summary[group.key].length&&<li>未設定</li>}</ul></div>)}</div><p className="text-xs text-slate-600">超音波醫令數／心超：{summary.ultrasound?'顯示':'隱藏'}。核准依角色決定，編輯權限不等於核准權限；此摘要已包含既有角色與身分自動帶入的功能，院區限制仍適用。</p>{summary.other.length>0&&<p className="text-xs text-slate-500">其他設定：{summary.other.map(p=>PERMISSION_LABELS[p]||p).join('、')}</p>}</section>;
}
