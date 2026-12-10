import {describe,it,expect,vi} from 'vitest';
import {bindPageLifecycle} from './pageLifecycle';
class Surface extends EventTarget{visibilityState='visible';}
describe('browser and native page activity',()=>{
 it('does not resume hidden views, handles online/native return, and removes all listeners',()=>{
  const win=new Surface(),doc=new Surface(),nav={onLine:true},activity=vi.fn(),recover=vi.fn();
  const life=bindPageLifecycle(win as any,doc as any,nav,{activity,recover});expect(activity).toHaveBeenLastCalledWith(true,true);
  doc.visibilityState='hidden';doc.dispatchEvent(new Event('visibilitychange'));win.dispatchEvent(new Event('focus'));expect(activity).toHaveBeenLastCalledWith(false,true);expect(recover).not.toHaveBeenCalled();
  doc.visibilityState='visible';doc.dispatchEvent(new Event('visibilitychange'));expect(recover).toHaveBeenCalledTimes(1);
  nav.onLine=false;win.dispatchEvent(new Event('offline'));expect(activity).toHaveBeenLastCalledWith(true,false);
  nav.onLine=true;win.dispatchEvent(new Event('online'));expect(recover).toHaveBeenCalledTimes(2);
  life.native(false);win.dispatchEvent(new Event('focus'));expect(activity).toHaveBeenLastCalledWith(false,true);expect(recover).toHaveBeenCalledTimes(2);
  life.native(true);expect(recover).toHaveBeenCalledTimes(3);life.dispose();win.dispatchEvent(new Event('focus'));doc.dispatchEvent(new Event('visibilitychange'));expect(recover).toHaveBeenCalledTimes(3);
 });
});
