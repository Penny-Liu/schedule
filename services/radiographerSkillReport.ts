import type { User } from '../types';
import { RADIOGRAPHER_SKILLS } from './skills';
export const REPORT_SKILL_GROUPS = [
 {label:'R',category:'Routine'}, {label:'MR',category:'MRI'}, {label:'US',category:'Sono'}, {label:'CT',category:'CT'}, {label:'MG',category:'Mammo'},
];
/** Current recorded qualifications only: duplicate/unknown IDs and learning are not counted. */
export function buildSkillReport(user: Pick<User,'unlockedSkills'|'learningSkills'> | undefined) {
 if(!user) return null;
 const qualified=RADIOGRAPHER_SKILLS.filter(skill=>user.unlockedSkills?.includes(skill.id));
 const learning=RADIOGRAPHER_SKILLS.filter(skill=>!qualified.some(q=>q.id===skill.id)&&user.learningSkills?.includes(skill.id));
 return {
  coverage:`${qualified.length}／${RADIOGRAPHER_SKILLS.length}`,
  distribution:REPORT_SKILL_GROUPS.map(group=>`${group.label} ${qualified.filter(s=>s.category===group.category).length}／${RADIOGRAPHER_SKILLS.filter(s=>s.category===group.category).length}`).join('・'),
  learning:learning.map(skill=>`${skill.id} ${skill.name}`).join('、') || '—',
  details:RADIOGRAPHER_SKILLS.map(skill=>({id:skill.id,name:skill.name,category:REPORT_SKILL_GROUPS.find(g=>g.category===skill.category)?.label||skill.category,status:qualified.some(s=>s.id===skill.id)?'已具備':learning.some(s=>s.id===skill.id)?'學習中':'未具備'})),
 };
}
export function contributionPerDay(units: number,days: number): number | null {
 return Number.isFinite(units)&&Number.isFinite(days)&&days>0 ? units/days : null;
}
