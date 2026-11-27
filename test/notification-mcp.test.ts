import test from 'node:test';import assert from 'node:assert/strict';import fs from 'node:fs/promises';import os from 'node:os';import path from 'node:path';import {DatabaseSync} from 'node:sqlite';
import {Client} from '@modelcontextprotocol/sdk/client/index.js';import {StdioClientTransport} from '@modelcontextprotocol/sdk/client/stdio.js';
test('real MCP transport verifies notification persistence and explicit human handoff against isolated SQLite',async t=>{
 const root=await fs.mkdtemp(path.join(os.tmpdir(),'notification-mcp-'));t.after(()=>fs.rm(root,{recursive:true,force:true}));
 const file=path.join(root,'test.db'),db=new DatabaseSync(file);t.after(()=>db.close());db.exec(await fs.readFile(new URL('./fixtures/native-schema.sql',import.meta.url),'utf8'));
 function insert(table:string,data:any){const row:any={};for(const c of db.prepare('PRAGMA table_info('+table+')').all())if(c.notnull)row[String(c.name)]=c.type==='text'?'':0;Object.assign(row,data);db.prepare('INSERT INTO '+table+' ('+Object.keys(row)+') VALUES ('+Object.keys(row).map(()=>'?')+')').run(...Object.values(row));}
 insert('Task',{persistentIdentifier:'a',name:'isolated action',inInbox:1,effectiveInInbox:1,plainTextNote:'Original'});
 for(const [id,name] of [['afk','AFK'],['progress','进行中'],['hitl','HITL']])insert('Context',{persistentIdentifier:id,name,allowsNextAction:1});
 insert('TaskToTag',{persistentIdentifier:'afk-link',tag:'afk',task:'a'});
 const cli=path.join(root,'fake-cli.mjs');await fs.writeFile(cli,`
 import {DatabaseSync} from 'node:sqlite';import fs from 'node:fs';
 const {args:a}=JSON.parse(fs.readFileSync(0,'utf8'));const db=new DatabaseSync(process.env.OMNIFOCUS_NATIVE_DATABASE);
 if(a.event==='start')db.prepare("INSERT INTO TaskToTag VALUES ('progress-link',0,0,0,NULL,0,'progress','a')").run();
 else {db.prepare("DELETE FROM TaskToTag WHERE tag='progress'").run();if(a.event!=='notify')db.prepare("INSERT INTO TaskToTag VALUES ('hitl-link',0,0,0,NULL,0,'hitl','a')").run();db.prepare("UPDATE Task SET plainTextNote=? WHERE persistentIdentifier='a'").run(a.before.note+'\\n\\n'+(a.event==='notify'?'完成通知：':a.event==='done'?'交付：':'需要你处理：')+a.reason);}
 db.close();console.log(JSON.stringify({ok:true}));`);
 const client=new Client({name:'isolated-notification',version:'1'});await client.connect(new StdioClientTransport({command:process.execPath,args:[path.resolve('dist/index.js')],env:{...process.env as Record<string,string>,OF_AGENT_STATE_DIR:root,OMNIFOCUS_NATIVE_DATABASE:file,OMNIFOCUS_CLI_PATH:cli,OMNIFOCUS_READ_ONLY:'0'},stderr:'pipe'}));t.after(()=>client.close());
 const tools=await client.listTools();const schema:any=tools.tools.find(x=>x.name==='of_agent_transition')!.inputSchema;assert.ok(schema.properties.event.enum.includes('notify'));assert.ok(schema.properties.humanAction);
 const v2=!!schema.properties.protocolVersion;let sequence=0,revision=0;
 const call=async(event:string,extra:any={})=>{const runId=extra.runId||'r';const args={id:'a',event,runId,reason:'Verified output',...extra,...(v2?{protocolVersion:2,eventId:'event-'+(++sequence),expectedRevision:revision,actor:{platform:'hermes',sessionId:'test',runId}}:{})};const result:any=await client.callTool({name:'of_agent_transition',arguments:args});const body=result.isError?{ok:false,error:result.content[0].text}:JSON.parse(result.content[0].text);if(body.ok&&v2)revision=body.revision;return body;};
 assert.equal((await call('start')).ok,true);
 assert.notEqual((await call('done')).ok,true);assert.equal(db.prepare("SELECT COUNT(*) AS n FROM TaskToTag WHERE tag='progress'").get()!.n,1);
 assert.equal((await call('notify')).ok,true);
 assert.deepEqual(db.prepare('SELECT tag FROM TaskToTag').all().map(x=>x.tag),['afk']);assert.match(String(db.prepare('SELECT plainTextNote FROM Task').get()!.plainTextNote),/完成通知：Verified output/);
 assert.notEqual((await call('start',{runId:'new'})).ok,true);
 assert.equal((await call('start',{runId:'new',resumeAfterRunId:'r'})).ok,true);
 assert.equal((await call('done',{runId:'new',humanAction:{kind:'review',request:'验收导出的文件'}})).ok,true);
 assert.deepEqual(db.prepare('SELECT tag FROM TaskToTag ORDER BY tag').all().map(x=>x.tag),['afk','hitl']);assert.match(String(db.prepare('SELECT plainTextNote FROM Task').get()!.plainTextNote),/需要你验收：验收导出的文件/);
});
