import React from 'react';
import type { HealthMgmtShift, HealthMgmtStaff } from '../../types';
import { hmProjectStaffForDate } from '../../services/healthMgmtProject';
export default function HealthMgmtProjectRows({ dates, shifts, staff, isMobile = false }: {
 dates: string[]; shifts: HealthMgmtShift[]; staff: HealthMgmtStaff[]; isMobile?: boolean;
}) {
 const peopleByDate=new Map(dates.map(date=>[date,hmProjectStaffForDate(date,shifts,staff)]));
 const campuses=['北投','大直'];
 if([...peopleByDate.values()].some(people=>people.some(person=>person.locations.some(location=>!campuses.includes(location)))))campuses.push('院區待確認');
 return <>
  <tr className="bg-sky-50 border-b-2 border-sky-200">
   <td colSpan={dates.length + 1} className="px-3 py-2 text-left font-bold text-sky-900">
    <div className="flex items-center gap-2"><span className="h-2.5 w-2.5 rounded-full bg-sky-500" /><span className="text-sm tracking-wide">健管師專區</span></div>
   </td>
  </tr>
  {campuses.map(campus=><tr key={campus} className="bg-sky-50/30 border-b border-sky-100 group hover:bg-sky-50/50 transition-colors">
   <th scope="row" className={`sticky left-0 z-10 bg-sky-50/95 backdrop-blur border-r border-sky-200 shadow-[4px_0_8px_rgba(0,0,0,0.02)] ${isMobile ? 'p-1 w-[85px] min-w-[85px]' : 'p-2'}`}>
    <div className="text-xs font-bold text-sky-800 flex items-center justify-end pr-2 whitespace-nowrap">{campus}・專案</div>
   </th>
   {dates.map(date => {
    const people = (peopleByDate.get(date)||[]).filter(person=>campus==='院區待確認'?person.locations.some(location=>!['北投','大直'].includes(location)):person.locations.includes(campus));
    return <td key={date} className="p-1 border-r border-sky-50 text-center min-w-[44px] md:min-w-[46px]">
     {people.length ? people.map(person => <div key={person.id} title={`${person.name}（${person.locations.join('／')}）`} className="text-[12px] md:text-[13px] font-bold leading-tight whitespace-nowrap tracking-tight py-0.5 text-sky-800">{person.name}</div>) : '-'}
    </td>;
   })}
  </tr>)}
 </>;
}
