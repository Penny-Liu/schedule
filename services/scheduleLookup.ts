// Preserve Array.find's first-match semantics and Array.filter's source order.
// Multiple assignments on one person/date are intentionally retained.
export function firstById<T extends {id:string}>(rows:readonly T[]):ReadonlyMap<string,T>{
 const result=new Map<string,T>();
 for(const row of rows)if(!result.has(row.id))result.set(row.id,row);
 return result;
}
export function createScheduleLookup<T extends {date:string}>(rows:readonly T[],personId:(row:T)=>string|null|undefined){
 const byDate=new Map<string,T[]>(),byPerson=new Map<string,T[]>(),byPersonDate=new Map<string,Map<string,T[]>>();
 const empty:readonly T[]=[];
 for(const row of rows){
  let dates=byDate.get(row.date);if(!dates){dates=[];byDate.set(row.date,dates);}dates.push(row);
  const person=personId(row);if(person==null)continue;
  let people=byPerson.get(person);if(!people){people=[];byPerson.set(person,people);}people.push(row);
  let personDates=byPersonDate.get(person);if(!personDates){personDates=new Map();byPersonDate.set(person,personDates);}
  let assignments=personDates.get(row.date);if(!assignments){assignments=[];personDates.set(row.date,assignments);}assignments.push(row);
 }
 return {
  forDate:(date:string):readonly T[]=>byDate.get(date)||empty,
  forPerson:(id:string):readonly T[]=>byPerson.get(id)||empty,
  forPersonDate:(id:string,date:string):readonly T[]=>byPersonDate.get(id)?.get(date)||empty,
  first:(id:string,date:string):T|undefined=>byPersonDate.get(id)?.get(date)?.[0],
 };
}
