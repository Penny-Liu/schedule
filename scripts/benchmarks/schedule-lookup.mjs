// Synthetic lookup benchmark only; this is not an end-to-end device/UI benchmark.
import assert from 'node:assert/strict';
import {performance} from 'node:perf_hooks';
import {createScheduleLookup} from '../../services/scheduleLookup.ts';
const rows=Array.from({length:80*365},(_,i)=>({doctor:`d${i%80}`,date:new Date(Date.UTC(2026,0,1+Math.floor(i/80))).toISOString().slice(0,10),id:i}));
const queries=Array.from({length:80*42},(_,i)=>({doctor:`d${i%80}`,date:new Date(Date.UTC(2026,10,1+Math.floor(i/80))).toISOString().slice(0,10)}));
let start=performance.now();const expected=queries.map(q=>rows.find(row=>row.doctor===q.doctor&&row.date===q.date));const scanMs=performance.now()-start;
start=performance.now();const lookup=createScheduleLookup(rows,row=>row.doctor);const buildMs=performance.now()-start;
start=performance.now();const actual=queries.map(q=>lookup.first(q.doctor,q.date));const lookupMs=performance.now()-start;
assert.deepEqual(actual,expected);
console.log(JSON.stringify({rows:rows.length,queries:queries.length,linear_ms:+scanMs.toFixed(2),index_build_ms:+buildMs.toFixed(2),indexed_lookup_ms:+lookupMs.toFixed(2),results_match:true,note:'Synthetic lookup only; no UI latency claim.'},null,2));
