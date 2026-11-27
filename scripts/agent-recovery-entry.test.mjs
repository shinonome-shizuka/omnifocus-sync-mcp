import test from 'node:test';
import assert from 'node:assert/strict';
import {spawnSync} from 'node:child_process';
import {mkdtempSync, mkdirSync, writeFileSync, rmSync} from 'node:fs';
import {createHash} from 'node:crypto';

test('pending intent allows recovery and quoted explanations in both host entry points', () => {
  const root = mkdtempSync('/private/tmp/of-recovery-entry-');
  const hash = value => createHash('sha256').update(value).digest('hex');
  try {
    for (const directory of ['sessions', 'local-ownership']) mkdirSync(root + '/' + directory);
    for (const session of ['s', 'hermes:s']) {
      writeFileSync(root + '/sessions/' + hash(session) + '.json',
        JSON.stringify({bindings: [{id: 'fixture', runId: 'r', phase: 'start_pending'}]}));
    }
    writeFileSync(root + '/local-ownership/' + hash('fixture') + '.json.intent', '{}');
    function allowed(host, tool_name, tool_input) {
      const script = host === 'codex' ? 'agent-execution-guard.mjs' : 'hermes-of-guard.mjs';
      const result = spawnSync(process.execPath, [new URL(script, import.meta.url).pathname], {
        input: JSON.stringify({session_id: 's', hook_event_name: host === 'codex' ? 'PreToolUse' : 'pre_tool_call', tool_name, tool_input}),
        encoding: 'utf8', env: {...process.env, OF_AGENT_STATE_DIR: root},
      });
      assert.ok([0, 2].includes(result.status), result.stderr);
      const response = JSON.parse(result.stdout);
      return !response.hookSpecificOutput && response.action !== 'block';
    }
    for (const host of ['codex', 'hermes']) {
      const tool = host === 'codex' ? 'Bash' : 'terminal';
      const session = host === 'codex' ? 's' : 'hermes:s';
      const script = new URL('./agent-session.mjs', import.meta.url).pathname;
      assert.equal(allowed(host, tool, {cmd: 'cat RUNBOOK.md', command: 'cat RUNBOOK.md'}), true);
      const command = 'node ' + script + ' resolve --session ' + session + ' --status blocked --reason "等待授权 (已核验); 尚未执行"';
      assert.equal(allowed(host, tool, {cmd: command, command}), true);
      assert.equal(allowed(host, tool, {cmd: 'cat $(touch output)', command: 'cat $(touch output)'}), false);
    }
    for (const code of [
      'text(await tools.mcp__omnifocus__of_agent_reconcile({id:"fixture",runId:"r",decision:"inspect"}))',
      'text(await tools.exec_command({cmd:"cat RUNBOOK.md"}));',
      'await tools.exec_command({cmd:"head RUNBOOK.md"})',
    ]) assert.equal(allowed('codex', 'functions.exec', {code}), true, code);
    for (const code of [
      'text(await tools.exec_command({cmd:"touch output"}))',
      'text(await tools.mcp__omnifocus__of_agent_reconcile(getArgs()))',
      'text(await tools.exec_command({cmd:"cat RUNBOOK.md"})); await tools.exec_command({cmd:"touch output"})',
      'text(await tools.exec_command({cmd:"cat RUNBOOK.md"})); other()',
      'await tools.exec_command({cmd:process.env.COMMAND})',
    ]) assert.equal(allowed('codex', 'functions.exec', {code}), false, code);
  } finally {
    rmSync(root, {recursive: true, force: true});
  }
});
