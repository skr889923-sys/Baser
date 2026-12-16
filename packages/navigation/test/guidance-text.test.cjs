const { test } = require('node:test');
const assert = require('node:assert/strict');
const { metersAr, minutesAr, routeSummaryAr, resultCount, searchText } = require('../../../.test-build/packages/navigation/src');

test('route prompts inflect metres and minutes without rounding measurements', () => {
  assert.deepEqual([1, 2, 3, 10, 11, 100, 105, 3.5].map(metersAr),
    ['متر واحد', 'متران', '3 أمتار', '10 أمتار', '11 مترًا', '100 متر', '105 أمتار', '3.5 متر']);
  assert.deepEqual([1, 2, 5, 12].map(minutesAr), ['دقيقة واحدة', 'دقيقتان', '5 دقائق', '12 دقيقة']);
  assert.equal(routeSummaryAr('المكتبة', 15, 2), 'اخترت مسار «المكتبة». المسافة الإجمالية 15 مترًا. المدة المتوقعة دقيقتان.');
});

test('spoken and displayed search totals distinguish zero, singular, dual and plural', () => {
  assert.deepEqual([0, 1, 2, 3, 10, 11, 104].map(n => resultCount(n, 'ar')),
    ['لا توجد نتائج', 'نتيجة واحدة', 'نتيجتان', '3 نتائج', '10 نتائج', '11 نتيجة', '104 نتائج']);
  assert.equal(resultCount(1, 'en'), '1 result');
  assert.equal(resultCount(2, 'en'), '2 results');
});

test('vowel marks and elongation do not hide destinations or scripts from search', () => {
  assert.equal(searchText('  مَـدخل المَكتبة  '), searchText('مدخل المكتبة'));
  assert.equal(searchText('تأكّد'), searchText('تأكد'));
  assert.equal(searchText('Gate B12'), 'gate b12');
});
