import {afterEach,describe,expect,it,vi} from 'vitest';
import {supabase} from './supabaseClient';
import {downloadBackupData,validateBackupFile,verifyBackupFile,type BackupPlan} from './databaseBackup';
const plan:BackupPlan={id:'job',mode:'archive',createdAt:'2026-12-01',expiresAt:'2026-12-02',requestedBefore:'2026-01-01',effectiveBefore:'2025-12-29',pageSize:500,manifest:{doctor_shifts:{count:501,hashes:['one','two'],category:'physician'},settings:{count:0,hashes:[],category:null}}};
afterEach(()=>vi.restoreAllMocks());
describe('verified backup workflow',()=>{
 it('includes empty tables and every paginated row',async()=>{
  const rpc=vi.spyOn(supabase,'rpc').mockImplementation((async(_name:string,args:any)=>({data:args.p_payload.page===0?Array.from({length:500},(_,i)=>({id:i})):[{id:500}],error:null})) as any);
  const file=await downloadBackupData(plan,()=>{});
  expect(file.tables.doctor_shifts).toHaveLength(501);expect(file.tables.settings).toEqual([]);
  expect(rpc).toHaveBeenCalledTimes(2);expect(()=>validateBackupFile(file,plan)).not.toThrow();
 });
 it('rejects missing tables, wrong receipt and partial files before requesting verification',async()=>{
  const rpc=vi.spyOn(supabase,'rpc');
  const file={format:'schedule-business-backup',version:1,plan,tables:{doctor_shifts:[]}};
  await expect(verifyBackupFile(file,plan,()=>{})).rejects.toThrow('不完整');
  await expect(verifyBackupFile({...file,plan:{...plan,id:'different'}},plan,()=>{})).rejects.toThrow('本次');
  await expect(verifyBackupFile({...file,tables:{doctor_shifts:[],settings:[]}},plan,()=>{})).rejects.toThrow('筆數');
  expect(rpc).not.toHaveBeenCalled();
 });
 it('only seals a backup after all file chunks are accepted by the server',async()=>{
  const rpc=vi.spyOn(supabase,'rpc').mockResolvedValue({data:{ok:true},error:null} as any);
  const file={format:'schedule-business-backup',version:1,plan,tables:{doctor_shifts:Array.from({length:501},(_,id)=>({id})),settings:[]}};
  await verifyBackupFile(file,plan,()=>{});
  expect(rpc.mock.calls.map(call=>(call[1] as any).p_action)).toEqual(['verify_page','verify_page','seal']);
  rpc.mockReset().mockResolvedValueOnce({data:null,error:{message:'備份內容不符'}} as any);
  await expect(verifyBackupFile(file,plan,()=>{})).rejects.toThrow('備份內容不符');
  expect(rpc).toHaveBeenCalledTimes(1);
 });
});
