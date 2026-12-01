import {afterEach,describe,expect,it,vi} from 'vitest';
import {supabase} from './supabaseClient';
import {parseRestoreFile,stageRestoreFile} from './databaseBackup';
const file=()=>({format:'schedule-business-backup',version:1,plan:{id:'old-receipt',mode:'archive',createdAt:'2020-01-01',expiresAt:'2020-01-02',pageSize:500,manifest:{doctor_shifts:{count:501,hashes:['a'.repeat(64),'b'.repeat(64)],category:'physician'}}},tables:{doctor_shifts:Array.from({length:501},(_,id)=>({id}))}});
afterEach(()=>vi.restoreAllMocks());
describe('backup file restore',()=>{
 it('accepts intact saved files even when the original cleanup receipt expired years ago',()=>{
  expect(parseRestoreFile(file()).plan.id).toBe('old-receipt');
 });
 it('rejects unsupported versions, incomplete rows and malformed manifests before sending any data',async()=>{
  const rpc=vi.spyOn(supabase,'rpc');
  const broken=file();broken.tables.doctor_shifts.pop();
  await expect(stageRestoreFile(broken,()=>{})).rejects.toThrow('筆數不符');
  const wrong=file();wrong.version=2;expect(()=>parseRestoreFile(wrong)).toThrow();
  const hashes=file();hashes.plan.manifest.doctor_shifts.hashes=['corrupt'];expect(()=>parseRestoreFile(hashes)).toThrow('摘要不完整');
  const size=file();size.plan.pageSize=1000;expect(()=>parseRestoreFile(size)).toThrow();
  expect(rpc).not.toHaveBeenCalled();
 });
 it('stages every 500-row chunk before requesting a preview',async()=>{
  const rpc=vi.spyOn(supabase,'rpc').mockImplementation((async(_name:string,args:any)=>({data:args.p_action==='prepare'?{id:'restore',expiresAt:'2026-12-02'}:{tables:{},mode:'missing_only'},error:null})) as any);
  await stageRestoreFile(file(),()=>{});
  expect(rpc.mock.calls.every(call=>call[0]==='manage_database_restore')).toBe(true);
  expect(rpc.mock.calls.map(call=>(call[1] as any).p_action)).toEqual(['prepare','upload','upload','preview']);
  expect((rpc.mock.calls[1][1] as any).p_payload.rows).toHaveLength(500);
  expect((rpc.mock.calls[2][1] as any).p_payload.rows).toHaveLength(1);
 });
 it('clears staging when validation or upload fails without executing restore',async()=>{
  const rpc=vi.spyOn(supabase,'rpc').mockResolvedValueOnce({data:{id:'restore'},error:null} as any)
   .mockResolvedValueOnce({data:null,error:{message:'備份檔內容毀損'}} as any).mockResolvedValue({data:{cancelled:true},error:null} as any);
  await expect(stageRestoreFile(file(),()=>{})).rejects.toThrow('毀損');
  expect(rpc.mock.calls.map(call=>(call[1] as any).p_action)).toEqual(['prepare','upload','cancel']);
 });
});
