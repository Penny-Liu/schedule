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
 };
 return styles[group] || 'border-slate-200 bg-slate-50 text-slate-700';
}
