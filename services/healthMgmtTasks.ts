/** Project work is available at both campuses, independent of optional custom task lists. */
export const HM_REQUIRED_TASKS=['專案'];
export function withHMRequiredTasks(tasks:readonly string[]){return [...new Set([...tasks,...HM_REQUIRED_TASKS])];}
/** Presets follow staff membership; the workplace marker never changes their settings. */
export function hmEditorCampus(home:string|undefined,view:string){
 return ['北投','大直'].includes(home||'')?home!:view;
}

/** Retain a saved custom time alongside the home-campus presets. */
export function hmEditorTimeOptions(originalTimes:readonly string[],selectedTime:string){
 return [...new Set([...originalTimes,selectedTime].map(time=>time.trim()).filter(Boolean))];
}
