/** Shared, quiet category colors for today's cards and the station overview. */
export function hmGroupStyle(group: string): string {
 const styles: Record<string,string> = {
  H: 'border-indigo-100 bg-indigo-50 text-indigo-800',
  HA: 'border-slate-200 bg-slate-100 text-slate-700',
  G: 'border-emerald-100 bg-emerald-50 text-emerald-800',
  A: 'border-rose-100 bg-rose-50 text-rose-800',
  R: 'border-amber-100 bg-amber-50 text-amber-800',
  D: 'border-sky-100 bg-sky-50 text-sky-800',
  M: 'border-violet-100 bg-violet-50 text-violet-800',
  P: 'border-teal-100 bg-teal-50 text-teal-800',
  UNPLANNED: 'border-amber-200 bg-amber-50 text-amber-800',
  OFF: 'border-slate-200 bg-slate-100 text-slate-600',
 };
 return styles[group] || 'border-slate-200 bg-slate-50 text-slate-700';
}

/** Task colors are independent of the broader department section. */
export function hmTaskStyle(task:string,group:string):string {
 const palette:Record<string,string>={
  其它:'border-slate-200 bg-slate-50 text-slate-700',
  專案:'border-violet-200 bg-violet-50 text-violet-800',
  問診:'border-emerald-200 bg-emerald-50 text-emerald-800',
  抽血:'border-rose-200 bg-rose-50 text-rose-800',
  基礎:'border-cyan-200 bg-cyan-50 text-cyan-800',
  外流動:'border-orange-200 bg-orange-50 text-orange-800',
  主控:'border-blue-200 bg-blue-50 text-blue-800',
  輔控:'border-teal-200 bg-teal-50 text-teal-800',
  診1:'border-blue-200 bg-blue-50 text-blue-800',
  診2:'border-teal-200 bg-teal-50 text-teal-800',
  診4:'border-violet-200 bg-violet-50 text-violet-800',
  洗滌:'border-indigo-200 bg-indigo-50 text-indigo-800',
  流動:'border-orange-200 bg-orange-50 text-orange-800',
  POR:'border-purple-200 bg-purple-50 text-purple-800',
  麻1:'border-rose-200 bg-rose-50 text-rose-800',
  麻2:'border-pink-200 bg-pink-50 text-pink-800',
  麻3:'border-fuchsia-200 bg-fuchsia-50 text-fuchsia-800',
  早班:'border-amber-200 bg-amber-50 text-amber-800',
  中班:'border-orange-200 bg-orange-50 text-orange-800',
  晚班:'border-indigo-200 bg-indigo-50 text-indigo-800',
  營1:'border-sky-200 bg-sky-50 text-sky-800',
  營2:'border-lime-200 bg-lime-50 text-lime-800',
  營3:'border-violet-200 bg-violet-50 text-violet-800',
  未排班人員:'border-amber-200 bg-amber-50 text-amber-800',
 };
 return palette[task]||hmGroupStyle(group);
}
