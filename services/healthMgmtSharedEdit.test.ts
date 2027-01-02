import {expect,it} from 'vitest';import {hmSharedEditReview,hmSharedDefaultLocation} from './healthMgmtSharedEdit';import type {HealthMgmtStaff,HealthMgmtShift} from '../types';
const person={id:'p',name:'共用同仁',location:'全部',isActive:true} as HealthMgmtStaff;
const shift={id:'s',userId:'p',date:'2027-01-02',station:'A',task:'麻1',location:'大直',revision:'v1'} as HealthMgmtShift;
it('warns Beitou before changing or clearing an existing Dazhi shared assignment',()=>{
 const warning=hmSharedEditReview(person,shift.date,'北投',shift,{station:'H',task:'問診',location:'北投'});expect(warning).toContain('原安排：大直');expect(warning).toContain('調整為：北投');expect(warning).toContain('拒絕舊版本覆寫');
 expect(hmSharedEditReview(person,shift.date,'北投',shift,{station:''})).toContain('未排班／清除');expect(shift.revision).toBe('v1');
});
it('warns Dazhi before changing a Beitou shift or assigning work to another campus',()=>{
 expect(hmSharedEditReview(person,shift.date,'大直',{...shift,location:'北投'},{station:'A',location:'大直'})).toContain('原安排：北投');
 expect(hmSharedEditReview(person,shift.date,'大直',undefined,{station:'A',location:'北投'})).toContain('確認調整嗎');
});
it('requires review for existing work with an unknown campus, including encoded location support',()=>{
 expect(hmSharedEditReview(person,shift.date,'大直',{...shift,location:undefined},{station:'A',location:'大直'})).toContain('院區未標記');
 expect(hmSharedEditReview(person,shift.date,'北投',{...shift,location:undefined,task:'麻1@@大直'},{station:'A',location:'北投'})).toContain('原安排：大直');
});
it('does not repeatedly warn for a same-campus edit or unassigned/off day',()=>{
 expect(hmSharedEditReview(person,shift.date,'大直',shift,{station:'A',location:'大直'})).toBe('');
 expect(hmSharedEditReview(person,shift.date,'大直',undefined,{station:'假',task:'off'})).toBe('');
 expect(hmSharedEditReview({...person,location:'大直'},shift.date,'北投',shift,{station:'H',location:'北投'})).toBe('');
});
it('preserves an existing workplace and selects the editor campus only for new unmarked work',()=>{
 expect(hmSharedDefaultLocation(person,'A',undefined,shift,'北投')).toBe('大直');
 expect(hmSharedDefaultLocation(person,'A',undefined,undefined,'北投')).toBe('北投');
 expect(hmSharedDefaultLocation(person,'假',undefined,shift,'北投')).toBeUndefined();
 expect(hmSharedDefaultLocation(person,'A',undefined,undefined,'全部')).toBeUndefined();expect(person.location).toBe('全部');
});

it('requires review before replacing shared leave and when an all-campus administrator relocates existing work',()=>{
 expect(hmSharedEditReview(person,shift.date,'大直',{...shift,station:'假',task:'特休',location:undefined},{station:'A',location:'大直'})).toContain('特休');
 expect(hmSharedEditReview(person,shift.date,'全部',shift,{station:'A',location:'北投'})).toContain('原安排：大直');
});
