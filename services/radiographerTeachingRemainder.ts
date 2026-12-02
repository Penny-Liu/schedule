/** Manual allocations replace only their own field/amount, never the whole day. */
export function getAutomaticTeachingRemainder(actual:number,manuallyAssigned:number,teacherCount:number):number {
 if(teacherCount<=0)return 0;
 return Number((Math.max(0,actual-manuallyAssigned)/teacherCount).toFixed(10));
}
