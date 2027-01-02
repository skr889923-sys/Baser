const {test} = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const vm = require('node:vm');
const ts = require('typescript');
const navigation = require('../../../.test-build/packages/navigation/src');

const source = fs.readFileSync(__dirname + '/../src/services/voice-commands.ts', 'utf8');
const context = { exports: {}, require: () => navigation };
vm.runInNewContext(ts.transpileModule(source, {
  compilerOptions: { module: ts.ModuleKind.CommonJS, target: ts.ScriptTarget.ES2020 },
}).outputText, context);
const { parseCommand, directoryKey: key, directoryRank: rank, alternativeName } = context.exports;

test('Gulf, Egyptian and English destination questions preserve the actual place name', () => {
  for (const [phrase, place] of [
    ['يا بَصير. ودّني للبوابة الرئيسية لو سَمَحت؟', 'البوابة الرئيسية'],
    ['وين ألقى كلية الهندسة؟', 'كلية الهندسة'],
    ['وين موقع كلية التربية؟', 'كلية التربية'],
    ['أبي كلية الهندسة', 'كلية الهندسة'],
    ['أنا أبحث عن كلية التربية', 'كلية التربية'],
    ['الهندسة', 'الهندسة'],
    ['Engineering', 'Engineering'],
    ['خذني لِلمكتبة', 'المكتبة'],
    ['ممكن توصلني لكلية التربية؟', 'كلية التربية'],
    ['أنا أبغا أروح قاعة ۱۲', 'قاعة ۱۲'],
    ['إزاي أوصل لمبنى باء في كلية الآداب؟', 'مبنى باء في كلية الآداب'],
    ['فين مكان بوابة عثمان؟', 'بوابة عثمان'],
    ['Could you find the Main Gate, please?', 'Main Gate'],
    ['Where’s the Faculty of Engineering?', 'Faculty of Engineering'],
    ['Navigate to Room B12.', 'Room B12'],
  ]) {
    for (const screen of ['home', 'destination']) assert.equal(parseCommand(phrase, screen).query, place, phrase);
    assert.equal(parseCommand(phrase, 'emergency').kind, 'unknown', phrase);
  }
});

test('search result selection, opening and listening controls remain distinct', () => {
  for (const [phrase, kind] of [
    ['النتيجة اللي بعدها', 'next'], ['وريني اللي فاتت', 'previous'], ['هات النتيجة الجاية', 'next'],
    ['افتح لي النتيجة رقم ۲', 'openSecond'], ['نتيجة رقم واحد', 'first'],
    ['Show me the next one', 'next'], ['open result number two', 'openSecond'], ['select the first one', 'first'],
  ]) {
    assert.equal(parseCommand(phrase, 'destination').kind, kind, phrase);
    assert.equal(parseCommand(phrase, 'navigation').kind, 'unknown', phrase);
  }
  for (const phrase of ['سكّر المايك', 'اقفل الميكروفون', 'أنهِ الاستماع', 'End the conversation']) {
    assert.equal(parseCommand(phrase, 'navigation').kind, 'finish', phrase);
  }
  for (const phrase of ['لا تفتح لي النتيجة رقم اثنين', 'Open result one or two', 'افتح الأولى أو الثانية']) {
    assert.equal(parseCommand(phrase, 'destination').kind, 'search', phrase);
  }
});

test('dialect requests for location, distance, guidance and help cannot confirm a request', () => {
  for (const [phrase, kind] of [
    ['وين موقعي الحين؟', 'locate'], ['أنا فين دلوقتي؟', 'locate'], ["What’s my current location?", 'locate'],
    ['كم متر باقي؟', 'remaining'], ['كم باقي لي وأوصل؟', 'remaining'], ['باقي قد إيه؟', 'remaining'],
    ['ممكن تعيد التعليمات؟', 'repeat'], ['عيدها', 'repeat'], ['Say that again', 'repeat'],
    ['أحتاج للمساعدة', 'help'], ['أنا محتاجة مساعدة', 'help'], ['أبغى مساعدة', 'help'],
    ['أنا ضايعة', 'lost'], ['I’m lost.', 'lost'], ['الطريق فيه سلالم؟', 'stairs'],
    ['ألغِ الملاحة', 'stop'], ['Cancel my trip', 'stop'],
  ]) {
    assert.equal(parseCommand(phrase, 'navigation').kind, kind, phrase);
    assert.equal(parseCommand(phrase, 'emergency').kind, 'unknown', phrase);
  }
  for (const phrase of ['لا. أوقف الرحلة', 'ألغِ الملاحة، لا', 'أنا مو ضايع', 'لا، أنا محتاج مساعدة',
    'أوقف الرحلة وكرر التعليمات', 'Don’t cancel my trip']) {
    assert.equal(parseCommand(phrase, 'navigation').kind, 'unknown', phrase);
  }
  for (const phrase of ['يا بصير، أكّد طلب المساعدة', 'أكد طلب المساعدة لو سمحت', 'أكد. طلب المساعدة',
    'Please confirm help request', 'لا، أكد طلب المساعدة']) {
    assert.equal(parseCommand(phrase, 'emergency').kind, 'unknown', phrase);
  }
});

test('spoken sides and point aliases identify the same public position without leaking into the opposite side', () => {
  const gate = n => {
    const point = navigation.publicNames({name_ar:'البوابة الرئيسية · نقطة '+n, name_en:'Main Gate · Point '+n});
    return [key(point.name_ar), key(point.name_en)];
  };
  for (const phrase of ['بوابة رئيسية رقم اتنين', 'البوابة الرئيسية من جهة الغرب', 'الجهة الغربية', 'البوابة الرئيسة غرب', 'Main Gate number two']) {
    assert.ok(rank(key(phrase), gate(2), '') > 0, phrase);
    assert.equal(rank(key(phrase), gate(1), key(phrase)), 0, phrase);
  }
  assert.equal(key('مبنى باء في كلية الآداب'), key('مبنى ب بكلية الآداب'));
  assert.equal(key('قاعة رقم ۱۲'), key('قاعة ١٢'));
  assert.equal(key('room number 12'), key('Room 12'));
  assert.equal(key('قاعة رقم اثنين'), key('قاعة ٢'));
  assert.equal(key('room number one'), key('Room 1'));
  for (const [query, name] of [['قاعة ١', 'قاعة ١٢'], ['مبنى ب', 'مبنى بحوث'], ['Room 2', 'Room 20'],
    ['Room A1', 'Room A12'], ['Building B', 'Building B3']]) {
    assert.equal(rank(key(query), [key(name)], key(name)), 0, query);
  }
});

test('alternate transcripts may match only a single complete name with compatible identifiers', () => {
  const names = [
    ['كلية الهندسة', 'Faculty of Engineering'], ['كلية التربية', 'Faculty of Education'],
    ['مبنى ب بكلية التربية', 'Faculty of Education, Building B'], ['قاعة ١٢', 'Room 12'],
  ].map(pair => pair.map(key));
  assert.equal(alternativeName('كلية المهندسة', ['كلية هندسة', 'Faculty of Engineering'], names), 'كلية هندسة');
  assert.equal(alternativeName('كلية المهندسة', ['كلية هندسة', 'كلية التربية'], names), undefined);
  assert.equal(alternativeName('كلية المهندسة', ['الهندسة', 'افتح النتيجة'], names), undefined);
  assert.equal(alternativeName('مبنى ألف في كلية التربية', ['مبنى باء في كلية التربية'], names), undefined);
  assert.equal(alternativeName('Room ۲', ['Room 12'], names), undefined);
  assert.equal(alternativeName('Room one', ['Room two'], [[key('Room 2')]]), undefined);
  assert.equal(alternativeName('مابي كلية المهندسة', ['كلية الهندسة'], names), undefined);
  assert.equal(alternativeName('كلية المهندسة', ['كلية الهندسة'], names.concat([names[0]])), undefined);
});
