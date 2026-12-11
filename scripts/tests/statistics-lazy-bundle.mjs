// Run after `npm run build -- --manifest`; validates emitted dependency graphs.
import {readFile} from 'node:fs/promises';
import {resolve,join} from 'node:path';
import assert from 'node:assert/strict';
import {gzipSync} from 'node:zlib';
const output=resolve(process.argv[2]||'dist');
const manifest=JSON.parse(await readFile(join(output,'.vite/manifest.json'),'utf8'));
const stats=Object.keys(manifest).find(key=>manifest[key].name==='StatisticsPage');
assert.ok(stats,'StatisticsPage chunk missing');
const staticGraph=(key,seen=new Set())=>{if(seen.has(key))return seen;seen.add(key);for(const dependency of manifest[key]?.imports||[])staticGraph(dependency,seen);return seen;};
const initial=staticGraph(stats);
const targets=['pages/RadiographerWorkloadPage.tsx','components/dashboard/ExamDurationAnalysis.tsx','components/dashboard/PhysicianWorkloadAnalysis.tsx','components/dashboard/EquipmentDemandAnalysis.tsx'];
for(const target of targets){
 assert.ok(manifest[target],`${target} has no separate output`);
 assert.ok((manifest[stats].dynamicImports||[]).includes(target),`${target} is not a dynamic import`);
 assert.ok(!initial.has(target),`${target} is eagerly loaded by the default statistics tab`);
}
let total=0;for(const key of initial){const file=manifest[key]?.file;if(file?.endsWith('.js'))total+=gzipSync(await readFile(join(output,file))).byteLength;}
const statsBytes=gzipSync(await readFile(join(output,manifest[stats].file))).byteLength;
let baseline={};
if(process.argv[3]){
 const directory=resolve(process.argv[3]);const previous=JSON.parse(await readFile(join(directory,'.vite/manifest.json'),'utf8'));const entry=Object.keys(previous).find(key=>previous[key].name==='StatisticsPage');
 const seen=new Set();const walk=key=>{if(seen.has(key))return;seen.add(key);for(const child of previous[key]?.imports||[])walk(child);};walk(entry);
 let bytes=0;for(const key of seen){const file=previous[key]?.file;if(file?.endsWith('.js'))bytes+=gzipSync(await readFile(join(directory,file))).byteLength;}
 baseline={baseline_statistics_gzip_bytes:gzipSync(await readFile(join(directory,previous[entry].file))).byteLength,baseline_static_graph_gzip_bytes:bytes};
}
console.log(JSON.stringify({...baseline,statistics_chunk:manifest[stats].file,statistics_gzip_bytes:statsBytes,static_graph_gzip_bytes:total,features:targets,all_features_deferred:true},null,2));
