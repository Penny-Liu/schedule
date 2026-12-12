-- Disposable local fixture only. Never execute against an application database.
create role anon;create role authenticated;create schema auth;
create function auth.uid() returns uuid language sql stable as $$select nullif(current_setting('test.actor',true),'')::uuid$$;
create table users(id text primary key,name text,auth_user_id uuid,role text,is_active boolean,"isActive" boolean,permissions text[],is_health_mgmt boolean,health_mgmt_location text);
create table health_mgmt_staff(id uuid primary key,name text,alias text,role text,location text,designation text,is_active boolean);
create table anesthesia_staff(id uuid primary key,name text,alias text,role text,is_active boolean);
create table doctors(id uuid primary key,is_part_time boolean);
create table settings(id text primary key,data jsonb);
create table health_mgmt_shifts(id uuid primary key,"userId" uuid,date date,station text,task text,time text,"updatedAt" timestamptz,unique("userId",date));
create table doctor_shifts(id uuid primary key,doctor_id uuid,date text,station text,scheduled_station text,work_time text,note text,task text,location text,explanation_task_type text,is_auto_generated boolean);
create table cloud_schedule_entries(id uuid primary key,doctor_id text,date text,assistant_ids jsonb,proofreader_user_id text);
create function stamp_schedule_revision() returns trigger language plpgsql set search_path='' as $$begin new.revision:=gen_random_uuid();return new;end$$;
insert into users values('admin','Admin','11111111-1111-4111-8111-111111111111','SYSTEM_ADMIN',true,true,'{}',false,null),('admin2','Admin2','22222222-2222-4222-8222-222222222222','SYSTEM_ADMIN',true,true,'{}',false,null),('dazhi','Dazhi','33333333-3333-4333-8333-333333333333','HM_SUPERVISOR',true,true,'{health_mgmt_edit}',true,'大直'),('beitou','Beitou','44444444-4444-4444-8444-444444444444','HM_SUPERVISOR',true,true,'{health_mgmt_edit}',true,'北投'),('viewer','Viewer','55555555-5555-4555-8555-555555555555','VIEWER',true,true,'{}',false,null),('supervisor','Supervisor','66666666-6666-4666-8666-666666666666','SUPERVISOR',true,true,'{}',false,null);
insert into health_mgmt_staff values('aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa','A','A','STAFF','大直',null,true),('bbbbbbbb-bbbb-4bbb-8bbb-bbbbbbbbbbbb','B','B','STAFF','北投',null,true);
insert into doctors values('aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa',false),('bbbbbbbb-bbbb-4bbb-8bbb-bbbbbbbbbbbb',true);
select set_config('test.actor','11111111-1111-4111-8111-111111111111',false);
