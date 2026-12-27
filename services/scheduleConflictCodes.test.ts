import {expect,it} from 'vitest';
import {shiftWriteError,ShiftWriteConflictError} from './versionedShiftWrites';
import {departmentWriteError} from './departmentShiftWrites';
it.each(['PT409','40001'])('keeps radio conflict details and no-overwrite instructions for %s',code=>{
 const error=shiftWriteError({code,message:'過期版本',details:JSON.stringify({date:'2026-12-27',userId:'fixture',current:null})});
 expect(error).toBeInstanceOf(ShiftWriteConflictError);expect(error.message).toContain('未覆寫');expect(error.message).toContain('重新讀取');
});
it.each(['PT409','40001'])('keeps department conflict instructions for %s',code=>{
 const error=departmentWriteError({code,message:'班表已被其他人更新'});
 expect(error.message).toContain('班表已被其他人更新');expect(error.message).toContain('未覆寫');expect(error.message).toContain('重新讀取');
});
