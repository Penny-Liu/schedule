/** Project work is available at both campuses, independent of optional custom task lists. */
export const HM_REQUIRED_TASKS=['專案'];
export function withHMRequiredTasks(tasks:readonly string[]){return [...new Set([...tasks,...HM_REQUIRED_TASKS])];}
export function hmEditorCampus(workplace:string|undefined,view:string,home:string|undefined){
 return workplace||(['北投','大直'].includes(view)?view:home)||view;
}
