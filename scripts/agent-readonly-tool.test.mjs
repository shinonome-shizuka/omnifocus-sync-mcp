import {spawnSync} from 'node:child_process';
import {mkdtempSync,mkdirSync,writeFileSync,readFileSync,rmSync} from 'node:fs';
import {createHash} from 'node:crypto';
import assert from 'node:assert/strict';
const root=mkdtempSync('/private/tmp/of-guard-');
const hash=s=>createHash('sha256').update(s).digest('hex');
try {
 mkdirSync(root+'/sessions');
 mkdirSync(root+'/local-ownership');
 writeFileSync(root+'/sessions/'+hash('test')+'.json',JSON.stringify({bindings:[{id:'example',runId:'original',phase:'start_pending'}]}));
 writeFileSync(root+'/local-ownership/'+hash('example')+'.json.intent','{}');
 const call=cmd=>{
  const r=spawnSync(process.execPath,[new URL('./agent-execution-guard.mjs', import.meta.url).pathname],{input:JSON.stringify({session_id:'test',tool_name:'exec_command',tool_input:{cmd}}),encoding:'utf8',env:{...process.env,OF_AGENT_STATE_DIR:root}});
  assert.equal(r.status,0,r.stderr);
  return JSON.parse(r.stdout);
 };
 assert.deepEqual(call('cat RUNBOOK.md'),{});
 const script = new URL('./agent-session.mjs', import.meta.url).pathname;
 const resolve = 'node ' + script + ' resolve --session test --status blocked --reason "Awaiting explicit recovery"';
 assert.deepEqual(call(resolve), {});
 assert.equal(call(resolve.replace('--session test', '--session another')).hookSpecificOutput?.permissionDecision, 'deny');
 const resolved = spawnSync(process.execPath, [script, 'resolve', '--session', 'test', '--status', 'blocked', '--reason', 'Awaiting explicit recovery'], {encoding:'utf8', env:{...process.env, OF_AGENT_STATE_DIR:root}});
 assert.equal(resolved.status, 0, resolved.stderr);
 const saved = JSON.parse(readFileSync(root+'/sessions/'+hash('test')+'.json', 'utf8'));
 assert.equal(saved.resolution.status, 'blocked');
 assert.equal(saved.bindings[0].phase, 'start_pending');
 for(const cmd of ['touch output','cat RUNBOOK.md > output','cat RUNBOOK.md; touch output','cat $(touch output)','node task.js', 'cat"evil" RUNBOOK.md']){
  assert.equal(call(cmd).hookSpecificOutput?.permissionDecision,'deny',cmd);
 }
 console.log('Read allowed, execution and shell side effects denied');
} finally {rmSync(root,{recursive:true,force:true});}
