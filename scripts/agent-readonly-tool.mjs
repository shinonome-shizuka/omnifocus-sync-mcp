import {fileURLToPath} from 'node:url';
import {wrappedRecovery} from './agent-wrapped-recovery.mjs';
/** Recognize read-only entry points without evaluating shell or JavaScript. */
export function readOnlyTool(payload) {
  const name = String(payload.tool_name || '').replace(/^functions[._]/, '');
  if (name === 'exec') return wrappedRecovery(payload, readOnlyTool);
  if (['read_file', 'view_image'].includes(name)) return true;
  if (!['exec_command', 'terminal', 'Bash'].includes(name)) return false;
  const command = payload.tool_input?.cmd ?? payload.tool_input?.command;
  if (typeof command !== 'string') return false;
  // Quotes protect punctuation, but double quotes still allow shell substitution.
  const tokenPattern = /"[^"\\$`]*"|'[^']*'|[^\s"'\\$`;|&<>(){}]+/gy;
  const tokens = [];
  let offset = 0;
  while (offset < command.length) {
    while (command[offset] === ' ' || command[offset] === '\t') offset++;
    if (offset === command.length) break;
    tokenPattern.lastIndex = offset;
    const match = tokenPattern.exec(command);
    if (!match) return false;
    tokens.push(match[0]);
    offset = tokenPattern.lastIndex;
    if (offset < command.length && !/[ \t]/.test(command[offset])) return false;
  }
  const executable = (tokens[0] || '').replace(/^(['"])(.*)\1$/, '$2');
  if (/^(?:(?:\/usr)?\/bin\/)?(?:cat|head|tail|ls|pwd|wc)$/.test(executable)) return true;
  // The session resolver records an explanation while preserving pending bindings.
  const argv = tokens.map(token => token.replace(/^(['"])(.*)\1$/, '$2'));
  const script = fileURLToPath(new URL('./agent-session.mjs', import.meta.url));
  if (!['node', '/opt/homebrew/opt/node/bin/node', '/usr/bin/node'].includes(executable) ||
      argv[1] !== script || argv[2] !== 'resolve' || argv.length !== 9) return false;
  const options = new Map();
  for (let index = 3; index < argv.length; index += 2) {
    if (options.has(argv[index])) return false;
    options.set(argv[index], argv[index + 1]);
  }
  const session = payload.session_id || payload.sessionId || process.env.CODEX_THREAD_ID;
  return Boolean(session) && options.get('--session') === session &&
    ['no_match', 'diagnostic', 'not_actionable', 'blocked'].includes(options.get('--status')) &&
    Boolean(options.get('--reason')?.trim());

}
