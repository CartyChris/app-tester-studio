// Real-browser tests for public/studio.html. No AI provider is contacted: every reply is made up here.
// Run: PLAYWRIGHT_DIR=<folder with playwright installed> node --test tests/studio.test.mjs
import {test,before,after} from 'node:test';
import assert from 'node:assert/strict';
import {spawn} from 'node:child_process';
import {mkdtemp,writeFile,readFile} from 'node:fs/promises';
import {tmpdir} from 'node:os';
import {join} from 'node:path';
import {playwright,serve,sse,say,json} from './lib.mjs';

const engine=process.env.BROWSER||'chromium',preflight={status:204,headers:{'access-control-allow-origin':'*','access-control-allow-headers':'*,authorization','access-control-allow-methods':'*'}};
let browser,server;
before(async()=>{server=await serve();browser=await playwright[engine].launch()});
after(async()=>{await browser?.close();server?.close()});

const app=(body,script='')=>`<!doctype html>\n<html lang="en">\n<head>\n<meta name="viewport" content="width=device-width">\n<title>Demo</title>\n</head>\n<body>\n${body}\n<script>${script}</script>\n</body>\n</html>`;
async function open(t,{phone=false,stored={},session={}}={}){
  const ctx=await browser.newContext(phone?{viewport:{width:390,height:780},hasTouch:true,...(engine==='firefox'?{}:{isMobile:true})}:{viewport:{width:1440,height:900}});
  t.after(()=>ctx.close());
  await ctx.addInitScript(([l,s])=>{if(self!==top||localStorage.__seeded)return;localStorage.__seeded='1';for(const k in l)localStorage[k]=typeof l[k]==='string'?l[k]:JSON.stringify(l[k]);for(const k in s)sessionStorage[k]=s[k]},[stored,session]);
  const page=await ctx.newPage(),problems=[];page.on('pageerror',e=>{if(e.message!=='boom')problems.push(e.message)});
  t.after(()=>assert.deepEqual(problems,[],'the studio itself threw'));
  await page.goto(server.url);await page.frameLocator('#frame').locator('body').waitFor({state:'attached'});
  page.pane=id=>page.click(`.tab[data-pane=${id}]`);
  page.cmd=async c=>{await page.evaluate(c=>{const i=document.querySelector('#terminalInput');i.value=c;i.dispatchEvent(new KeyboardEvent('keydown',{key:'Enter'}))},c)};
  page.term=text=>page.waitForFunction(t=>document.querySelector('#terminalOutput').textContent.includes(t),text);
  page.load=async html=>{await page.evaluate(h=>{const e=document.querySelector('#htmlSource');e.value=h;e.dispatchEvent(new Event('input'))},html);await page.cmd('load');await page.term('Preview loaded.')};
  page.api=async(glob,answers)=>{const seen=[];await page.route(glob,async r=>{const q=r.request();if(q.method()==='OPTIONS')return r.fulfill(preflight);seen.push({url:q.url(),headers:q.headers(),body:q.postDataJSON?.()});const a=answers[Math.min(seen.length,answers.length)-1];return r.fulfill(a)});return seen};
  return page}
const key={session:{'key:openai':'sk-test'}},OPENAI='https://api.openai.com/**';
const agent=async(page,goal='Go')=>{await page.pane('ai');await page.fill('#aiPrompt',goal);await page.click('#startAgentBtn')};
const ended=page=>page.waitForFunction(()=>document.querySelector('#stopAiBtn').disabled&&/Agent: |ERROR/.test(document.querySelector('#chat').lastElementChild?.textContent));

test('the sample app and its test still work',async t=>{const p=await open(t);await p.pane('tests');await p.click('#runTestsBtn');await p.locator('.runsum').waitFor();assert.match(await p.textContent('.runsum'),/All 1 passed/);assert.equal(await p.frameLocator('#frame').locator('#output').textContent(),'Hello, Chris!')});

test('every command of the first version is still there',async t=>{const p=await open(t);
  for(const c of['help','load','url','query','inspect','click','type','text','js','run','source','replace-source','ai','agent','ai-stop','provider','model','models','ollama','shell','bridge-test','snapshot','snapshots','restore','export-log','theme','palette','save','export','download','clear','reload','js-read','dom-summary','run-tests'])assert.ok((await p.content()).includes(`case'${c}':`),c);
  await p.cmd('query button');await p.term('1 match(es)');await p.cmd('type #name Ada');await p.term('Typed.');await p.cmd('click #hello');await p.term('Clicked.');await p.cmd('text #output');await p.term('Hello, Ada!');await p.cmd('js 6*7');await p.term('42');await p.cmd('theme bg grid');await p.term('Theme updated');assert.equal(await p.getAttribute('body','data-bganim'),'grid')});

test('saved data from the first version opens',async t=>{const p=await open(t,{stored:{'appProject:Old':{html:app('<h1>Old one</h1>'),tests:'// old'},appTesterSnapshots:[{at:1,label:'manual',html:'<p>snap</p>',tests:'x'}],appTesterTheme:{mode:'light',accent:'#4da3ff',glass:20},appTesterProfiles:{openai:{transport:'proxy',base:'https://api.openai.com/v1',model:'my-model',org:'o1',key:'sk-old'}},appTesterChat:[{role:'user',content:'Hi there\nCURRENT SOURCE:\n<html>'},{role:'assistant',content:'Hello'}]}});
  assert.equal(await p.getAttribute('html','data-mode'),'light');assert.equal(await p.inputValue('#apiKey'),'sk-old');assert.equal(await p.inputValue('#customModel'),'my-model');assert.equal(await p.inputValue('#transport'),'direct');
  assert.deepEqual(await p.locator('#chat .bubble').allTextContents(),['Hi there','Hello']);
  await p.selectOption('#savedProjects','Old');await p.frameLocator('#frame').getByText('Old one').waitFor();assert.equal(await p.inputValue('#testSource'),'// old');
  await p.pane('history');await p.locator('#snapshotList .btn',{hasText:'Restore'}).last().click();await p.frameLocator('#frame').getByText('snap').waitFor()});

test('work survives a reload, and New keeps the last version',async t=>{const p=await open(t);await p.fill('#htmlSource',app('<h1>Mine</h1>'));await p.waitForFunction(()=>localStorage.appTesterDraft?.includes('Mine'));await p.reload();await p.frameLocator('#frame').getByText('Mine').waitFor();await p.click('#newProjectBtn');await p.frameLocator('#frame').getByText('AI App Tester Target').waitFor();assert.ok(await p.evaluate(()=>localStorage.appTesterSnapshots.includes('Mine')))});

test('errors while the app starts are caught with the right line',async t=>{const p=await open(t);await p.load(app('<h1>x</h1>','console.log({a:1});\nthrow new Error("boom")'));await p.waitForFunction(()=>document.querySelector('#errorCount').textContent==='1');await p.term('{"a":1}');assert.match(await p.textContent('#errorList'),engine==='webkit'?/Script error|boom/:/boom \(line 10\)/);assert.equal(await p.evaluate(()=>frame.contentDocument.querySelectorAll('script').length),1)});

test('an app that logs in a loop does not freeze the studio',async t=>{const p=await open(t);await p.load(app('<p>x</p>','for(let i=0;i<20000;i++)console.log("line "+i)'));await p.term('line 19999');assert.ok(await p.locator('#terminalOutput .line').count()<=800)});

test('test report: failures first, timing, hanging tests, new and fixed',async t=>{const p=await open(t);await p.pane('tests');
  await p.fill('#testSource',"const waitFor=()=>1;test('good',()=>assert(waitFor()));test('bad',()=>assertText('#output','Nope'));test('hangs',()=>new Promise(()=>{}),{timeout:200});");await p.click('#runTestsBtn');await p.locator('.result').nth(2).waitFor();
  assert.match(await p.textContent('.runsum'),/2 of 3 failed/);assert.match(await p.locator('.result').first().textContent(),/FAIL.*bad.*ms.*It says: Ready/s);assert.match(await p.textContent('#testResults'),/longer than 0.2s/);
  await p.fill('#testSource',"test('good',()=>assert(false));test('bad',()=>{})");await p.click('#runTestsBtn');await p.getByText('new failure',{exact:true}).waitFor();await p.getByText('fixed',{exact:true}).waitFor();
  const[file]=await Promise.all([p.waitForEvent('download'),p.click('#htmlReportBtn')]);assert.match(await readFile(await file.path(),'utf8'),/1 of 2 failed/);
  await p.click('#fixTestsBtn');assert.match(await p.inputValue('#aiPrompt'),/- good: Assertion failed/)});

test('Stop ends a running test',async t=>{const p=await open(t);await p.pane('tests');await p.fill('#testSource',"test('slow',()=>sleep(9000));test('next',()=>{})");await p.click('#runTestsBtn');await p.click('#stopTestsBtn');await p.getByText('Stopped by you').waitFor({timeout:2000});assert.match(await p.textContent('.runsum'),/1 not run/)});

test('a test that ran out of time cannot disturb the next one',async t=>{const p=await open(t);await p.pane('tests');await p.fill('#testSource',"const say=t=>doc().querySelector('#output').textContent=t;test('late',async()=>{await sleep(300);say('late change')},{timeout:100});test('next',async()=>{say('mine');await sleep(500);assertText('#output','mine')})");await p.click('#runTestsBtn');await p.locator('.result').nth(1).waitFor();assert.match(await p.textContent('.runsum'),/1 of 2 failed/);assert.match(await p.locator('.result.pass').textContent(),/next/)});

test('quick check finds real problems and passes a good page',async t=>{const p=await open(t);await p.pane('tests');
  await p.load('<title>t</title><body style="margin:0"><div id="a" style="width:3000px">wide</div><div id="a"></div><input><button></button><img src="data:,">');await p.click('#checkBtn');await p.locator('.result').nth(9).waitFor();const bad=await p.locator('.result.fail b').allTextContents();for(const n of['Has a title and language','Is set up for phones','Does not scroll sideways','Fields have labels','Buttons and links have names','Images have alt text','No repeated ids'])assert.ok(bad.includes(n),n+' in '+bad);
  await p.load(app('<label>Name <input></label><button style="padding:12px">Go</button>'));await p.click('#checkBtn');await p.getByText('All 10 passed').waitFor()});

test('GPT-5 style models: right address, right settings, streamed text',async t=>{const p=await open(t,key),seen=await p.api(OPENAI,[json({error:{message:"Unsupported value: 'temperature' does not support 0.3 with this model."}},400),say('Hello from the model')]);
  await p.pane('ai');await p.fill('#aiPrompt','Hi');await p.click('#sendAiBtn');await p.locator('.bubble.assistant:not(.live)',{hasText:'Hello from the model'}).waitFor();
  assert.equal(seen.length,2);assert.equal(seen[1].url,'https://api.openai.com/v1/chat/completions');assert.equal(seen[1].headers.authorization,'Bearer sk-test');assert.ok(seen[1].body.max_completion_tokens&&!('max_tokens'in seen[1].body)&&!('temperature'in seen[1].body)&&seen[0].body.temperature===.3)});

test('Claude, Gemini and Ollama streams, and model discovery',async t=>{const p=await open(t,{session:{'key:anthropic':'ak','key:gemini':'gk'}});await p.pane('ai');
  const ask=async(id,text)=>{await p.selectOption('#providerSelect',id);await p.fill('#aiPrompt','Hi');await p.click('#sendAiBtn');await p.locator('.bubble.assistant:not(.live)',{hasText:text}).waitFor()};
  const a=await p.api('https://api.anthropic.com/v1/messages',[sse({type:'message_start',message:{}},{type:'content_block_delta',delta:{type:'text_delta',text:'Claude says hi'}},{type:'message_delta',delta:{stop_reason:'end_turn'}},{type:'message_stop'})]);await ask('anthropic','Claude says hi');assert.equal(a[0].headers['x-api-key'],'ak');
  const g=await p.api('https://generativelanguage.googleapis.com/**',[sse({candidates:[{content:{parts:[{text:'thinking',thought:true},{text:'Gemini says hi'}]},finishReason:'STOP'}]})]);await ask('gemini','Gemini says hi');assert.ok(!g[0].url.includes('gk')&&g[0].headers['x-goog-api-key']==='gk','the key stays out of the address');assert.ok(!(await p.locator('.bubble.assistant').last().textContent()).includes('thinking'));
  await p.api('http://127.0.0.1:11434/api/chat',[{status:200,headers:{'content-type':'application/x-ndjson','access-control-allow-origin':'*'},body:'{"message":{"content":"Ollama "},"done":false}\n{"message":{"content":"says hi"},"done":true,"done_reason":"stop"}\n'}]);await ask('ollama','Ollama says hi');
  const m=await p.api('https://api.anthropic.com/v1/models**',[json({data:[{id:'claude-new'}]})]);await p.selectOption('#providerSelect','anthropic');await p.pane('providers');await p.click('#refreshModelsBtn');await p.getByText('Discovered 1 model(s).').first().waitFor();assert.equal(m[0].headers['x-api-key'],'ak');assert.ok((await p.textContent('#modelSelect')).includes('claude-new'))});

test('picking a model works after a profile was saved',async t=>{const p=await open(t,key),seen=await p.api(OPENAI,[say('fine')]);await p.pane('providers');await p.click('#saveProfileBtn');await p.pane('ai');await p.selectOption('#modelSelect','gpt-5-mini');await p.fill('#aiPrompt','Hi');await p.click('#sendAiBtn');await p.locator('.bubble.assistant',{hasText:'fine'}).waitFor();assert.equal(seen[0].body.model,'gpt-5-mini')});

test('a busy provider is retried; a refused key is explained and not retried',async t=>{const p=await open(t,key),seen=await p.api(OPENAI,[json({error:{message:'busy'}},503),say('second try')]);await p.pane('ai');await p.fill('#aiPrompt','Hi');await p.click('#sendAiBtn');await p.locator('.bubble.assistant:not(.live)',{hasText:'second try'}).waitFor();assert.equal(seen.length,2);
  await p.unroute(OPENAI);const no=await p.api(OPENAI,[json({error:{message:'Incorrect API key'}},401)]);await p.click('#sendAiBtn');await p.locator('#toast.show',{hasText:'The API key was refused'}).waitFor();assert.equal(no.length,1);assert.equal(await p.isDisabled('#stopAiBtn'),true);assert.equal(await p.textContent('#agentState'),'Failed')});

test('another provider is used only after you choose a backup',async t=>{const p=await open(t,{session:{'key:openai':'a','key:xai':'b'}});await p.api(OPENAI,[json({error:{message:'You exceeded your current quota',code:'insufficient_quota'}},429)]);const x=await p.api('https://api.x.ai/**',[say('Grok here')]);
  await p.pane('ai');await p.fill('#aiPrompt','Hi');await p.click('#sendAiBtn');await p.locator('.bubble.tool',{hasText:'out of credit'}).waitFor();assert.equal(x.length,0);
  await p.pane('providers');assert.equal(await p.inputValue('#backupProvider'),'');await p.selectOption('#backupProvider','xai');await p.pane('ai');await p.click('#sendAiBtn');await p.locator('.bubble.assistant:not(.live)',{hasText:'Grok here'}).waitFor();assert.equal(x.length,1)});

test('stop works while the model is silent',async t=>{/* A real silent server: aborting a request that the test tool itself holds back can crash its WebKit. */const p=await open(t,{stored:{appTesterProfiles:{custom:{transport:'direct',base:new URL('/silent/v1',server.url).href}},appTesterLastProvider:'"custom"'}});await p.pane('ai');await p.fill('#aiPrompt','Hi');await p.click('#sendAiBtn');await p.click('#stopAiBtn');await p.locator('.bubble.tool',{hasText:'Stopped.'}).waitFor();assert.equal(await p.inputValue('#aiPrompt'),'Hi')});

test('agent: survives mistakes, shows a diff, edits, tests and finishes',async t=>{const p=await open(t,key),T=o=>'```tool\n'+JSON.stringify(o)+'\n```',seen=await p.api(OPENAI,[say(T({command:'click #missing'})),say('```tool\n{broken\n```'),say(T({command:'edit-source',edits:[{find:'>Ready<',replace:'>Set<'}]})),say(T({command:'write-tests'})+"\n```js\ntest('set',()=>assertText('#output','Set'))\n```"),say(T({command:'run-tests'})),say('Changed it. DONE')]);
  await agent(p);await p.locator('#approvalDiff .dadd',{hasText:'Set'}).waitFor();assert.equal(await p.locator('#approvalDiff .dadd').count(),1);await p.click('#approveAllBtn');await ended(p);
  const chat=await p.textContent('#chat');assert.match(chat,/ERROR: No match/);assert.match(chat,/Unreadable tool call/);assert.match(chat,/1\/1 tests passed/);assert.match(chat,/Agent: Done/);assert.equal(seen.length,6);assert.ok((await p.inputValue('#htmlSource')).includes('>Set<'));
  const last=seen[5].body.messages.map(m=>m.content).join('\n');assert.equal(last.split('CURRENT SOURCE').length,2);assert.match(last,/No runtime errors after the reload/);
  await p.pane('history');assert.match(await p.textContent('#snapshotList'),/auto \(before edit-source\)/)});

test('agent: whole-file rewrite keeps every character, and Deny is respected',async t=>{const p=await open(t,key),html=app('<h1>Zoë’s café 日本 $& ✓</h1>');await p.api(OPENAI,[say('```tool\n{"command":"replace-source"}\n```\n```html\n'+html+'\n```'),say('DONE')]);const was=await p.inputValue('#htmlSource');await agent(p);await p.click('#denyBtn');await ended(p);assert.equal(await p.inputValue('#htmlSource'),was);await p.unroute(OPENAI);await p.api(OPENAI,[say('```tool\n{"command":"replace-source"}\n```\n```html\n'+html+'\n```'),say('DONE')]);await agent(p);await p.click('#approveBtn');await ended(p);assert.equal(await p.inputValue('#htmlSource'),html);await p.frameLocator('#frame').getByText('Zoë’s café 日本 $& ✓').waitFor()});

test('agent: code that could reach your keys needs your OK, plain reads do not',async t=>{const p=await open(t,key);const risky=["parent.sessionStorage","window['par'+'ent']","[...document.links, window['par'+'ent']]","document.title='x'","(()=>1)()","document/**/.write/**/('x')","['par'].map(setTimeout)","`${1}`","document.querySelector('a').click()"],plain=["document.title","[...document.querySelectorAll('button')].map(b=>b.textContent)","getComputedStyle(document.body).color","document.querySelector('#name').value.trim()"];
  for(const[code,ask]of[...risky.map(c=>[c,true]),...plain.map(c=>[c,false])]){await p.unroute(OPENAI);await p.api(OPENAI,[say('```tool\n'+JSON.stringify({command:'js-read '+code})+'\n```'),say('DONE')]);await agent(p);if(ask){await p.locator('#approvalModal.show').waitFor({timeout:4000});assert.equal(await p.textContent('#approvalText'),'js-read '+code);await p.keyboard.press('Escape')}await ended(p);const text=await p.textContent('#chat');assert.equal(text.includes('DENIED'),ask,code);await p.click('#clearChatBtn')}});

test('unticking "Auto-run safe tools" asks every time',async t=>{const p=await open(t,key);await p.api(OPENAI,[say('```tool\n{"command":"query button"}\n```'),say('DONE')]);await p.pane('ai');await p.uncheck('#autoSafe');await agent(p);await p.click('#approveBtn');await ended(p);assert.match(await p.textContent('#chat'),/1 match/)});

test('full storage never blocks a change',async t=>{const p=await open(t);await p.evaluate(()=>{let n=4e6;while(n>1000)try{localStorage['x'+n+Math.random()]='y'.repeat(n)}catch{n=n>>1}});await p.cmd('snapshot');await p.term('Snapshot saved (manual).');await p.cmd('save');await p.term('no room left')});

test('phone: three views, nothing off the edge, comfortable buttons',async t=>{const p=await open(t,{phone:true});
  for(const id of['source','ai','providers','tests','inspect','bridge','history']){await p.pane(id);const wide=await p.evaluate(()=>{const over=[...document.querySelectorAll('.pane.active *,.top *,.mnav *')].filter(e=>!e.closest('.presets')&&e.getClientRects().length&&e.getBoundingClientRect().right>innerWidth+1).map(e=>e.id||e.className||e.tagName);return{over,page:document.documentElement.scrollWidth-innerWidth}});assert.deepEqual(wide,{over:[],page:0},id)}
  const low=await p.evaluate(()=>[...document.querySelectorAll('button,select')].filter(e=>e.getClientRects().length&&!e.closest('.themepanel')&&getComputedStyle(e).visibility==='visible'&&e.getBoundingClientRect().height<36).map(e=>e.id||e.textContent));assert.deepEqual(low,[]);
  await p.click('#mnav [data-view=terminal]');await p.fill('#terminalInput','query button');await p.press('#terminalInput','Enter');await p.term('1 match(es)');
  await p.click('#mnav [data-view=studio]');await p.pane('source');await p.click('#loadBtn');assert.equal(await p.getAttribute('#app','data-view'),'preview');
  await p.selectOption('#deviceSelect','laptop');assert.match(await p.textContent('#viewportStatus'),/Laptop 1280/);assert.equal(await p.evaluate(()=>frame.contentWindow.innerWidth>1270),true);
  await p.click('#paletteBtn');await p.fill('#paletteInput','quick');await p.press('#paletteInput','Enter');await p.locator('.runsum').waitFor();assert.equal(await p.getAttribute('#app','data-view'),'studio')});

test('keyboard: tabs, dialogs and the palette',async t=>{const p=await open(t);await p.focus('#tab-source');await p.keyboard.press('ArrowRight');assert.equal(await p.getAttribute('#tab-ai','aria-selected'),'true');await p.click('#helpBtn');await p.keyboard.press('Escape');assert.equal(await p.locator('.modal.show').count(),0);assert.equal(await p.evaluate(()=>document.activeElement.id),'helpBtn');await p.keyboard.press('Control+k');await p.keyboard.type('goal');await p.keyboard.press('Enter');await p.locator('#goalModal.show').waitFor();
  const nameless=await p.evaluate(()=>[...document.querySelectorAll('input,select,textarea')].filter(e=>!e.labels?.length&&!e.getAttribute('aria-label')).map(e=>e.id));assert.deepEqual(nameless,[])});

test('CLI bridge: makes its own token, runs quoted prompts, refuses the rest',async t=>{const p=await open(t);await p.pane('bridge');const[file]=await Promise.all([p.waitForEvent('download'),p.click('#downloadBridgeBtn')]);const dir=await mkdtemp(join(tmpdir(),'bridge-')),path=join(dir,'bridge.mjs');await writeFile(path,await readFile(await file.path()));
  const port=8900+Math.floor(Math.random()*90),child=spawn(process.execPath,[path],{env:{...process.env,APP_TESTER_BRIDGE_TOKEN:'change-me',APP_TESTER_BRIDGE_PORT:String(port)}});t.after(()=>child.kill());let log='';await new Promise((ok,no)=>{child.stdout.on('data',d=>{log+=d;if(/Token: /.test(log))ok()});child.on('exit',()=>no(Error('bridge stopped: '+log)))});
  const token=log.match(/Token: (\S+)/)[1],url=`http://127.0.0.1:${port}`;assert.equal((await fetch(url+'/health',{headers:{'x-bridge-token':'change-me'}})).status,401);
  const run=command=>fetch(url+'/run',{method:'POST',headers:{'x-bridge-token':token},body:JSON.stringify({command})}).then(r=>r.json());
  const nasty='say "hi" $HOME\n<b class="x">it\'s</b> \\ end';await writeFile(join(dir,'echo.mjs'),'process.stdout.write(process.argv[2])');
  assert.equal((await run('node '+join(dir,'echo.mjs')+' '+JSON.stringify(nasty))).output,nasty);assert.match((await run('rm -rf x')).error,/not allowed/);assert.match((await run('node -e "process.exit(3)"')).output,/exit code 3/);
  assert.equal((await fetch(url+'/v1/models',{headers:{'x-bridge-token':token,'x-upstream-base':'http://169.254.169.254'}})).status,403);
  await p.fill('#bridgeUrl',url);await p.fill('#bridgeToken',token);await p.click('#testBridgeBtn');await p.locator('#toast.show',{hasText:'Bridge connected.'}).waitFor()});
