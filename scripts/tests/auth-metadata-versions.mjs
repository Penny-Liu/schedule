// Isolated in-memory PostgreSQL; never connects to Supabase.
import {resolve} from 'node:path';
import {pathToFileURL} from 'node:url';
import {readFile} from 'node:fs/promises';
import assert from 'node:assert/strict';
if(!process.env.PGLITE_MODULE)throw new Error('PGLITE_MODULE is required; this test never connects to Supabase.');
const {PGlite}=await import(pathToFileURL(resolve(process.env.PGLITE_MODULE)).href);
const db=new PGlite();
try{
 await db.exec(`create role authenticated;create role anon;create schema auth;
 create function auth.uid() returns uuid language sql stable as $$select nullif(current_setting('request.jwt.claim.sub',true),'')::uuid$$;
 grant usage on schema auth to authenticated,anon;
 create table public.users(id text primary key,password text,permissions jsonb,campus text);
 create table public.settings(id int primary key,data jsonb);
 insert into public.users values('own','original-secret','[]','大直'),('foreign','foreign-secret','[]','北投');
 insert into public.settings values(1,'{}');
 alter table public.users enable row level security;alter table public.settings enable row level security;
 grant select on public.users,public.settings to authenticated;
 create policy own_campus on public.users for select to authenticated using(campus='大直');
 create policy settings_read on public.settings for select to authenticated using(true);`);
 await db.exec(await readFile(new URL('../../supabase/migrations/20261226115550_auth_metadata_read_versions.sql',import.meta.url),'utf8'));
 const actor='11111111-1111-4111-8111-111111111111';
 const versions=async()=>{
  await db.exec(`set role authenticated;set request.jwt.claim.sub='${actor}';`);
  try{return (await db.query('select public.get_auth_metadata_versions() as value')).rows[0].value;}
  finally{await db.exec('reset role');}
 };
 const before=await versions();assert.deepEqual(await versions(),before);assert(!JSON.stringify(before).includes('secret'));
 await db.exec("update public.users set password='new-secret' where id='own'");const password=await versions();assert.notEqual(password.users,before.users);assert.equal(password.settings,before.settings);
 await db.exec("update public.users set permissions='[\"health_mgmt_edit\"]' where id='own'");const permissions=await versions();assert.notEqual(permissions.users,password.users);
 await db.exec("update public.settings set data='{\"updated\":true}' where id=1");const settings=await versions();assert.notEqual(settings.settings,permissions.settings);assert.equal(settings.users,permissions.users);
 await db.exec("update public.users set password='different-foreign-secret' where id='foreign'");assert.deepEqual(await versions(),settings);
 await db.exec("insert into public.users values('new','secret','[]','大直')");const added=await versions();assert.notEqual(added.users,settings.users);
 await db.exec("delete from public.users where id='new'");assert.notEqual((await versions()).users,added.users);
 await db.exec('set role anon');await assert.rejects(db.query('select public.get_auth_metadata_versions()'),error=>error.code==='42501');await db.exec('reset role');
 await db.exec("set role authenticated;set request.jwt.claim.sub=''");await assert.rejects(db.query('select public.get_auth_metadata_versions()'),error=>error.code==='42501');await db.exec('reset role');
 const info=(await db.query("select prosecdef,proconfig from pg_proc where oid='public.get_auth_metadata_versions()'::regprocedure")).rows[0];assert.equal(info.prosecdef,false);assert(info.proconfig.some(value=>value.includes('search_path')));
 console.log('PASS: unchanged versions stable; credential/permission/settings changes, inserts/deletes detected; RLS honored; anon/unauthenticated rejected; security invoker and empty search_path.');
}finally{await db.close();}
