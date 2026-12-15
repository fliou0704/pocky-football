import test from 'node:test';
import assert from 'node:assert/strict';
import worker,{dispatch} from '../src/worker.mjs';

const enabled = {SCHEDULER_ENABLED:'true', GITHUB_DISPATCH_TOKEN:'fixture',
 TARGETS:[{repository:'sample/one',slug:'first'}]};
test('disabled cron does not dispatch; no public dispatch endpoint',async()=>{
 let calls=0;assert.deepEqual(await dispatch({},()=>{calls++;}),{status:'disabled'});
 assert.equal(calls,0);assert.equal(worker.fetch().status,404);
});
test('constructs one auto dispatch to football main only',async()=>{
 let calls=0;
 const result=await dispatch(enabled,async(url,options)=>{
  calls++;assert.equal(url,'https://api.github.com/repos/sample/one/actions/workflows/pages.yml/dispatches');
  assert.equal(options.method,'POST');assert.equal(options.redirect,'error');
  assert.deepEqual(JSON.parse(options.body),{ref:'main',inputs:{mode:'auto',expected_league:'first'}});
  assert.equal(options.headers.Authorization,'Bearer fixture');return {status:204};
 });
 assert.equal(calls,1);assert.equal(result.status,'accepted');
});
test('errors are not treated as successful dispatches',async()=>{
 for (const status of [401,403,422,429,500]) {
  await assert.rejects(dispatch(enabled,async()=>({status})),/dispatch failed for first/);
 }
 await assert.rejects(dispatch({SCHEDULER_ENABLED:'true'}),/Missing/);
});

test('a failed target does not block the other deployment', async () => {
 const sent=[];
 const targets=[...enabled.TARGETS,{repository:'sample/two',slug:'second'}];
 await assert.rejects(dispatch({...enabled,TARGETS:targets},async(url,options)=>{
   sent.push(JSON.parse(options.body).inputs.expected_league);
   if(url.includes('/one/')) throw Error('sensitive upstream details');
   return {status:204};
 }), /^Error: GitHub dispatch failed for first$/);
 assert.deepEqual(sent,['first','second']);
});
test('invalid or duplicate targets fail before dispatch', async () => {
 let calls=0;
 for(const TARGETS of [[],[...enabled.TARGETS,...enabled.TARGETS],[{repository:'../bad',slug:'bad'}]]) {
   await assert.rejects(dispatch({...enabled,TARGETS},()=>{calls++;}),/Invalid/);
 }
 assert.equal(calls,0);
});
