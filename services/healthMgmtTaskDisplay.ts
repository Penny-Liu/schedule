/** Separate only standalone custom numbers; digits inside task names remain tasks. */
export function hmTaskDisplay(task:string|undefined){
 const labels=(task||'').split(/[,，、]/).map(label=>label.trim()).filter(Boolean);
 const numeric=(label:string)=>/^[0-9０-９]+$/.test(label);
 return {numbers:[...new Set(labels.filter(numeric))],tasks:labels.filter(label=>!numeric(label)).join('、')};
}

export function hmLeaveTaskParts(task:string|undefined,leaveTypes:string[]){
 const parts=(task||'').split(/[,，、]/).map(part=>part.trim()).filter(Boolean);
 const leave=parts.find(part=>leaveTypes.includes(part)||part.toLowerCase()==='off')||'';
 return {leave,custom:parts.filter(part=>part!==leave).join(',')};
}
export function hmLeaveTask(leave:string,custom:string){
 return [...new Set([leave,...custom.split(/[,，、]/)].map(part=>part.trim()).filter(Boolean))].join(',')||undefined;
}
