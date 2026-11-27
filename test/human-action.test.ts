import test from 'node:test';
import assert from 'node:assert/strict';
import {validateHumanAction} from '../src/humanAction.js';
import {validateLegacyTransition} from '../src/workflowWrites.js';
import {handoffReason} from '../src/handoffLink.js';
import {reduce,guard} from '../scripts/session-state.mjs';
const live={id:'a',tags:['AFK','进行中'],note:'',available:true,completed:false,dropped:false};
const active={id:'a',runId:'r',event:'start'};
test('HITL requires a concrete human decision, material or review; completion is notification',()=>{
 for(const event of ['done','needs_human'])for(const humanAction of [undefined,{kind:'retry',request:'try again'},{kind:'review',request:' '}])assert.throws(()=>validateHumanAction({event,humanAction}),/humanAction/);
 for(const kind of ['decision','material','review'])assert.doesNotThrow(()=>validateHumanAction({event:'needs_human',humanAction:{kind,request:'具体需要你的行动'}}));
 assert.throws(()=>validateHumanAction({event:'done',humanAction:{kind:'decision',request:'choose'}}),/review/);
 assert.doesNotThrow(()=>validateHumanAction({event:'notify'}));
 assert.throws(()=>validateHumanAction({event:'notify',humanAction:{kind:'review',request:'check'}}),/only/);
 assert.throws(()=>validateLegacyTransition({id:'a',runId:'r',event:'done',reason:'all tests passed'},active,live),/humanAction/);
});
test('notified work requires explicit reauthorization and historical handoffs retain replay semantics',()=>{
 const request={id:'a',runId:'r',event:'notify',reason:'verified'};
 assert.equal(validateLegacyTransition(request,active,live),null);
 const previous={...request};const after={...live,tags:['AFK']};
 assert.equal(validateLegacyTransition(request,previous,after)?.replayed,true);
 assert.throws(()=>validateLegacyTransition({...request,event:'start',runId:'new'},previous,after),/reauthorization/);
 assert.equal(validateLegacyTransition({...request,event:'start',runId:'new',resumeAfterRunId:'r'},previous,after),null);
 assert.equal(validateLegacyTransition({...request,event:'start',runId:'planned-new',scheduled:true},previous,after),null);
 const old={...request,event:'done'};assert.equal(validateLegacyTransition(old,old,{...after,tags:['AFK','HITL']})?.replayed,true);
 assert.throws(()=>validateLegacyTransition({...old,humanAction:{kind:'review',request:'new'}},old,after),/payload differs/);
});
test('notification prefix deduplicates and confirmed hook receipts release Stop without HITL',()=>{
 assert.equal(handoffReason('完成通知：完成通知：verified',{event:'notify'}),'verified');
 const s:any={bindings:[]};const tool_name='mcp__omnifocus__of_agent_transition';
 for(const event of ['start','notify']){const args={id:'a',runId:'r',event,reason:'verified'};reduce(s,{hook_event_name:'PreToolUse',tool_name,tool_input:args});
 if(event==='notify')assert.equal(guard(s,{}).decision,'block');
 reduce(s,{hook_event_name:'PostToolUse',tool_name,tool_input:args,tool_response:{ok:true,...args}});}
 assert.equal(s.bindings[0].confirmedEvent,'notify');assert.deepEqual(guard(s,{}),{});
});
