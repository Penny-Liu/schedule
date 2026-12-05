export interface MonthlyOrderRow { id: string; name: string; groupName?: string; groupId?: string; age: number | null; tenure: string; points: number; }
export function applyMonthlyOrder<T>(rows: T[], order: string[], id: (row: T) => string, fallback: (a: T,b: T) => number): T[] {
 const ranks = new Map(order.map((value,index)=>[value,index]));
 return [...rows].sort((a,b)=> {
  const ar=ranks.get(id(a)),br=ranks.get(id(b));
  if(ar!==undefined || br!==undefined) return (ar ?? Number.MAX_SAFE_INTEGER)-(br ?? Number.MAX_SAFE_INTEGER);
  return fallback(a,b);
 });
}
export function readMonthlyOrder(key: string): string[] {
 try { const value=JSON.parse(localStorage.getItem(key)||'[]'); return Array.isArray(value)?[...new Set(value.filter((v: unknown): v is string=>typeof v==='string'))]:[]; } catch { return []; }
}

/** Categories always take priority; manual order only affects people within each category. */
export function applyMonthlyClassOrder<T>(rows: T[], order: string[], id: (row: T) => string, categoryRank: (row: T) => number, fallback: (a: T,b: T) => number): T[] {
 return applyMonthlyOrder(rows, order, id, fallback).sort((a,b)=>categoryRank(a)-categoryRank(b));
}
