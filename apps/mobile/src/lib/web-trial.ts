// No names, transcripts, images, identifiers, positions or device fingerprints.
export const cases = [
  ['audio','الصوت والترحيب','اسمع عبارة الاختبار بالعربية بوضوح.','Welcome audio','Check the spoken welcome and volume.'],
  ['search','البحث بالكتابة','اكتب «البوابه الرئيسيه». تحقق من تمييز الجهة الشرقية عن الغربية.','Typed search','Search for Main Gate and check that both results are distinguishable.'],
  ['voice','الأمر الصوتي','من الرئيسية اضغط «أمر صوتي» وقل «ابحث عن كلية التربية». تحقق من النطق والنتائج.','Voice command','On Home tap Voice command and say “Search for Education”. Check the spoken results.'],
  ['turns','الأوامر المتتابعة','من الرئيسية فعّل «أوامر متتابعة» وقل «ابحث عن البوابة الرئيسية». بعد كل رد انتظر الاستماع ثم قل «التالية»، «السابقة»، «أوقف الاستماع».','Follow-up commands','On Home choose Follow-up commands. Say “Search for Main Gate”, “Next”, “Previous”, then “Stop listening”. Wait for Listening before each command.'],
  ['privacy','إيقاف الميكروفون','أثناء الاستماع انتقل إلى تطبيق آخر ثم عُد. تأكد من توقف الجلسة دون استئناف تلقائي.','Microphone release','Switch apps while listening. Check that listening stops and stays off on return.'],
  ['qr','قراءة بطاقة الاختبار','امسح بطاقة الاختبار من شاشة ثانية. طابق الاسم المنطوق مع البطاقة، ثم غادر وتأكد من إغلاق الكاميرا.','Test card','Scan the test card on a second screen. Match its spoken name, then leave and check that the camera turns off.'],
  ['unknown','رمز غير مسجّل','امسح بطاقة الاختبار السلبية. تحقّق من رفض الرمز وإتاحة إعادة المسح.','Unknown code','Scan the unregistered sample. Check that it is rejected and retry is available.'],
  ['gps','أين أنا؟','وأنت ثابت في مكان معروف ومكشوف، قارن أقرب نقطة باللوحة الفعلية. دوّن أي اختلاف. الموقع تقريبي.','Where am I?','Stay at a known outdoor spot. Compare the approximate nearest point with the site sign.'],
  ['access','إمكانية الوصول','جرّب قارئ الشاشة وكتم الصوت والتباين العالي والبحث بالأزرار دون الميكروفون.','Accessibility','Try the screen reader, mute, high contrast and controls without voice input.'],
  ['recovery','انقطاع الاتصال','بعد فتح الماسح أوقف الإنترنت وامسح البطاقة المعروفة. تحقق من تعذّر التحقق. أعد الاتصال وأعد المحاولة.','Connection recovery','Open the scanner, go offline and scan the known card. Check for an error, reconnect and retry.'],
  ['walk','المشي بالصوت','اختر وجهة خارجية. ثبّت البداية مع المرافق ثم قارن النطق وتغيّر المسافة بالعلامات. أوقف المشي عند أي اختلاف.','GPS walk','Verify the start with a companion. Compare spoken distances with landmarks. Stop on any mismatch.'],
  ['turncue','اليمين واليسار','قارن التنبيه المسبق واتجاه المنعطف بالخريطة والممر الفعلي مع المرافق.','Turn cues','Compare each preview and turn with the map and the actual walkway with a companion.'],
  ['replan','إعادة الحساب','وأنت ثابت اطلب «أعد حساب المسار». راقب عدّاد التحديثات. لا تتعمد الخروج من الممر.','Recalculation','While stationary say “Reroute”. Check the counter. Never deliberately leave the footpath.'],
  ['checkpoint','الاقتراب والوصول','توقف عند النقطة. تحقق من طلب تأكيد المرافق قبل الانتقال أو إنهاء الرحلة.','Checkpoints','Stop at the point. Check that progression and arrival require confirmation.'],
  ['pause','توقف التتبع','وأنت ثابت، غادر الصفحة ثم عُد. تحقق من توقف الإرشاد حتى تعيد تحديد موقعك.','Tracking interruption','While stationary, switch away and return. Check tracking stays off until you locate again.'],
] as const;

export const outcomes = [['','لم يُختبر','Not tested'], ['pass','نجح','Passed'], ['fail','لم ينجح','Failed'], ['blocked','تعذّر الاختبار','Blocked']] as const;
export type Trial = { station:string; device:string; notes:string; results: Record<string,string> };
export function parseTrial(raw:string|null): Trial {
  const state: Trial = { station:'', device:'', notes:'', results:{} };
  try {
    const data = JSON.parse(raw || '{}');
    for (const key of ['station','device','notes'] as const)
      if (typeof data[key]==='string') state[key]=data[key].slice(0,key==='notes'?600:80);
    for(const [id] of cases) {
      const v=data.results?.[id];
      if (outcomes.some(([code])=>code===v)) state.results[id]=v;
    }
  } catch { /* Keep an empty record if the browser storage was corrupted. */ }
  return state;
}

export function trialCsv(state:Trial, ar:boolean, date:string) {
  function cell(s:string){
    const value = /^[\s\u200b]*[=+@-]/.test(s) ? "'"+s : s;
    return '"'+value.replace(/"/g,'""')+'"';
  }
  const header=ar?['تاريخ التصدير','رمز المحطة','الجهاز والمتصفح','الفحص','النتيجة','ملاحظات الجلسة']:
    ['Exported at','Station','Device / browser','Check','Result','Session notes'];
  return '\ufeff'+[header,...cases.map(item=>{
    const result=outcomes.find(([code])=>code===state.results[item[0]])||outcomes[0];
    return [date,state.station,state.device,item[ar?1:3],result[ar?1:2],state.notes];
  })].map(row=>row.map(cell).join(',')).join('\r\n');
}
