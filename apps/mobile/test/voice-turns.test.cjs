const {test} = require('node:test');
const assert = require('node:assert/strict');
const vm = require('node:vm');
const ts = require('typescript');
const fs = require('node:fs');
const path = require('node:path');

function load(file) {
  const context = { exports: {}, setTimeout: cb => queueMicrotask(cb),
    require: () => require('../../../.test-build/packages/navigation/src') };
  const source = fs.readFileSync(path.join(__dirname, '../src/services', file + '.ts'), 'utf8');
  vm.runInNewContext(ts.transpileModule(source, {
    compilerOptions: { module: ts.ModuleKind.CommonJS, target: ts.ScriptTarget.ES2020 },
  }).outputText, context);
  return context.exports;
}
const { parseCommand } = load('voice-commands');
const { budget, runTurns, transfer, takeTransfer, clearTransfer } = load('voice-turns');

test('follow-ups move through results only in the directory, without starting a trip', () => {
  for (const [word, kind] of [['التالية','next'], ['النتيجة السابقة','previous'], ['افتح النتيجة','open'],
    ['Next result','next'], ['Previous','previous'], ['Open details','open']]) {
    assert.equal(parseCommand(word,'destination').kind,kind);
    assert.equal(parseCommand(word,'navigation').kind,'unknown');
    assert.equal(parseCommand(word,'emergency').kind,'unknown');
  }
  for (const word of ['أوقف الاستماع','خلاص','Stop listening']) {
    assert.equal(parseCommand(word,'navigation').kind,'finish');
    assert.equal(parseCommand(word,'emergency').kind,'unknown');
  }
  assert.equal(parseCommand('أوقف الرحلة','navigation').kind,'stop');
  assert.equal(parseCommand('لا تفتح النتيجة','destination').kind,'search');
});

test('each turn waits for the previous reply and a session never extends its budget', async () => {
  for (const multiple of [false,true]) {
    let turns=0, replying=false;
    await runTurns(budget(multiple), {
      active:()=>true, revision:()=>0,
      hear: async()=>{ assert.equal(replying,false); turns++; return {text:'كم باقي؟'}; },
      respond:async()=>{ replying=true; await Promise.resolve(); replying=false; },
    });
    assert.equal(turns,multiple ? 5 : 1);
  }
});

test('timeout, cancellation, interrupted playback, silence and screen transitions all stop the mic', async () => {
  for (const reason of ['timeout','background','interruption','silence','transition','denied']) {
    const turns=budget(true);
    let reads=0,active=true,revision=0;
    await runTurns(turns, {
      active:()=>active, revision:()=>revision,
      hear:async()=>{reads++; return ['silence','denied'].includes(reason) ? {error:'empty'} : {text:'التالي'};},
      respond:()=>reason==='transition' ? undefined : Promise.resolve().then(()=>{
        if (reason==='timeout') turns.expires=0;
        if (reason==='background') active=false;
        if (reason==='interruption') revision++;
      }),
    });
    assert.equal(reads,1,reason);
  }
});

test('only a live home search can transfer its remaining turns once', async () => {
  const turns=budget(true);
  const cmd=parseCommand('ابحث عن البوابة الرئيسية','home');
  await runTurns(turns,{ active:()=>true,revision:()=>1,hear:async()=>({text:'بحث'}),
    respond:()=>transfer(cmd.query,'ar',turns,1) });
  assert.equal(takeTransfer('البوابة الرئيسية','ar',1).remaining,4);
  assert.equal(takeTransfer(cmd.query,'ar',1),undefined);
  for (const args of [['other','ar',1],[cmd.query,'en',1],[cmd.query,'ar',2]]) {
    transfer(cmd.query,'ar',turns,1);
    assert.equal(takeTransfer(...args),undefined);
  }
  transfer(cmd.query,'ar',turns,1);
  clearTransfer();
  assert.equal(takeTransfer(cmd.query,'ar',1),undefined);
  transfer(cmd.query,'ar',{...turns,expires:0},1);
  assert.equal(takeTransfer(cmd.query,'ar',1),undefined);
});

test('a single press can transfer search suggestions but not reopen the microphone',async()=>{
  const turns=budget(false);
  turns.remaining=0;
  transfer('كلية المهندسة','ar',turns,7,['كلية الهندسة']);
  const next=takeTransfer('كلية المهندسة','ar',7);
  assert.equal(next.remaining,0);
  assert.equal(next.alternatives[0],'كلية الهندسة');
  await runTurns(next,{active:()=>true, revision:()=>7, hear:()=>assert.fail(), respond:()=>assert.fail()},Promise.resolve());
  assert.equal(takeTransfer('كلية المهندسة','ar',7),undefined);
});

test('a safety alert between a final recognition and dispatch supersedes the command',async()=>{
  let revision=0;
  await runTurns(budget(false),{
    active:()=>true, revision:()=>revision,
    hear:()=>{revision++; return Promise.resolve().then(()=>{revision++;return {text:'كرر'};});},
    respond:()=>assert.fail('command would interrupt the alert'),
  });
});
