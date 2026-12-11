import {afterEach,describe,expect,it,vi} from 'vitest';
import {ScopedRealtime} from './scopedRealtime';
function fixture(autoReady=true){
 const channels:any[]=[];
 const client={channel:vi.fn(()=>{const channel:any={events:new Map(),on:vi.fn((_:string,filter:any,handler:any)=>{channel.events.set(filter.table,handler);return channel;}),subscribe:vi.fn((status:any)=>{channel.status=status;if(autoReady)status('SUBSCRIBED');return channel;})};channels.push(channel);return channel;}),removeChannel:vi.fn(async()=> 'ok')};
 const payload=vi.fn(),recovered=vi.fn(),lost=vi.fn(),stream=new ScopedRealtime(client,payload,recovered,lost,100);
 return {channels,client,payload,recovered,lost,stream};
}
afterEach(()=>vi.useRealTimers());
describe('scoped realtime channel lifecycle',()=>{
 it('shares a scope, removes its previous channel and ignores old callbacks after a page switch',async()=>{
  const f=fixture();await f.stream.setScope('actor',['settings','health_mgmt_shifts']);
  await f.stream.setScope('actor',['health_mgmt_shifts','settings']);expect(f.client.channel).toHaveBeenCalledTimes(1);
  const old=f.channels[0];await f.stream.setScope('actor',['settings','doctor_shifts']);
  expect(f.client.removeChannel).toHaveBeenCalledWith(old);old.events.get('health_mgmt_shifts')({id:'obsolete'});expect(f.payload).not.toHaveBeenCalled();
  f.channels[1].events.get('doctor_shifts')({id:'fresh'});expect(f.payload).toHaveBeenCalledWith('doctor_shifts',{id:'fresh'});
 });
 it('stops on background/logout and ignores statuses from the previous account',async()=>{
  const f=fixture();await f.stream.setScope('actor-a',['shifts']);const old=f.channels[0];await f.stream.stop();
  old.status('CHANNEL_ERROR');old.status('SUBSCRIBED');expect(f.recovered).not.toHaveBeenCalled();expect(f.lost).not.toHaveBeenCalled();expect(f.stream.isConnected).toBe(false);
  await f.stream.setScope('actor-b',['shifts']);expect(f.client.channel).toHaveBeenCalledTimes(2);
 });
 it('does one catch-up after reconnect, without treating the initial join as a duplicate reload',async()=>{
  const f=fixture();await f.stream.setScope('actor',['shifts']);expect(f.recovered).not.toHaveBeenCalled();
  f.channels[0].status('CHANNEL_ERROR');expect(f.stream.isConnected).toBe(false);
  f.channels[0].status('SUBSCRIBED');f.channels[0].status('SUBSCRIBED');expect(f.recovered).toHaveBeenCalledTimes(1);expect(f.stream.isConnected).toBe(true);
 });
 it('does not block the screen indefinitely when joining is slow, and catches up once it joins',async()=>{
  vi.useFakeTimers();const f=fixture(false),pending=f.stream.setScope('actor',['shifts']);
  await vi.advanceTimersByTimeAsync(100);await pending;expect(f.lost).toHaveBeenCalled();
  f.channels[0].status('SUBSCRIBED');expect(f.recovered).toHaveBeenCalledTimes(1);await f.stream.stop();expect(vi.getTimerCount()).toBe(0);
 });
 it('can recreate a closed channel when the same screen is explicitly rechecked',async()=>{
  const f=fixture();await f.stream.setScope('actor',['shifts']);const old=f.channels[0];old.status('CLOSED');
  await f.stream.setScope('actor',['shifts']);expect(f.client.channel).toHaveBeenCalledTimes(2);expect(f.client.removeChannel).toHaveBeenCalledWith(old);expect(f.stream.isConnected).toBe(true);expect(f.recovered).toHaveBeenCalledTimes(1);
 });
 it('falls back to HTTP availability when the realtime transport throws during setup',async()=>{
  const client={channel:vi.fn(()=>{throw new Error('transport unavailable');}),removeChannel:vi.fn(async()=>{})},lost=vi.fn();
  const stream=new ScopedRealtime(client,vi.fn(),vi.fn(),lost);
  await expect(stream.setScope('actor',['shifts'])).resolves.toBeUndefined();expect(lost).toHaveBeenCalledWith('CHANNEL_ERROR');await stream.stop();
 });
 it('cancels an unfinished join when a newer page replaces it',async()=>{
  vi.useFakeTimers();const f=fixture(false),first=f.stream.setScope('actor',['shifts']);await Promise.resolve();await Promise.resolve();
  const second=f.stream.setScope('actor',['gene_appointments']);await vi.advanceTimersByTimeAsync(100);await Promise.all([first,second]);
  expect(f.client.removeChannel).toHaveBeenCalledTimes(1);expect(f.channels.at(-1).events.has('gene_appointments')).toBe(true);await f.stream.stop();
 });
 it('filters account changes to the signed-in row and keeps the filter when reconnecting',async()=>{
  const f=fixture();await f.stream.setScope('a',['users','shifts'],{users:'id=eq.a'});
  const configs=f.channels[0].on.mock.calls.map((call:any[])=>call[1]);
  expect(configs.find((c:any)=>c.table==='users')).toMatchObject({filter:'id=eq.a',event:'UPDATE'});
  expect(configs.find((c:any)=>c.table==='shifts').filter).toBeUndefined();
  await f.stream.setScope('b',['users'],{users:'id=eq.b'});
  expect(f.channels[1].on.mock.calls[0][1].filter).toBe('id=eq.b');await f.stream.stop();
 });

});
