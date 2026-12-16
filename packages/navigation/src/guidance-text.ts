// Shared by the mobile prompts and the recording scripts. Recording IDs are independent of this text.
export const guidanceAr = {
  welcome: 'مرحبًا بك في تطبيق بصيرة. اختر لغة الإرشاد، ثم اضغط على «ابدأ الإعداد».',
  permissions: 'اسمح للتطبيق بتحديد موقعك لمعرفة أقرب نقطة إليك، وباستخدام الكاميرا لمسح ملصقات الموقع.',
  home: 'الرئيسية. امسح رمز الموقع أو اختر وجهتك. ستجد زر طلب المساعدة الطارئة في نهاية القائمة.',
  destination: 'ابحث عن وجهتك بالاسم أو اختر تصنيفًا، ثم اضغط على الوجهة المطلوبة.',
  noResults: 'لا توجد نتائج مطابقة لبحثك.',
  needStart: 'امسح رمز الموقع لتأكيد نقطة البداية.',
  noRoute: 'لم نجد مسارًا يناسب احتياجاتك ويحتوي على تعليمات كاملة.',
  scan: 'وجّه الكاميرا نحو ملصق الموقع. ستسمع اسم المكان عند التعرّف عليه.',
  unknownCode: 'تمت قراءة الرمز، لكنه غير مرتبط بموقع متاح.',
  scanError: 'تمت قراءة الرمز، لكن تعذّر التحقق من الموقع.',
  deviation: 'تنبيه، ربما خرجت عن المسار المحدد. توقّف وتحقّق من موقعك.',
  arrival: 'وصلت إلى وجهتك. شكرًا لاستخدامك تطبيق بصيرة.',
  elevator: 'تحقّق من وصول المصعد وفتح أبوابه قبل الدخول. بعد الخروج في الطابق المطلوب، أكّد وصولك.',
  stairs: 'انتبه عند استخدام السلالم. أكّد وصولك عند بلوغ الطابق المطلوب.',
  locationPermission: 'اسمح للتطبيق بالوصول إلى موقعك لتحديد أقرب نقطة إليك.',
  locationError: 'تعذّر تحديد موقعك الحالي.',
  emergencyIntro: 'هل تحتاج إلى مساعدة عاجلة؟ صِف مكانك إن أمكن، ثم اضغط على «تأكيد طلب المساعدة».',
  emergencySaved: 'حُفظ طلبك. ننتظر تأكيد استلامه من فريق الأمن.',
  emergencyCancelled: 'أُلغي طلب المساعدة.',
  report: 'اختر نوع المشكلة. يمكنك إضافة وصف مختصر قبل إرسال البلاغ.',
  reportSaved: 'حُفظ بلاغك. احتفظ برقمه للمتابعة.',
  settings: 'يمكنك تغيير اللغة والتباين ونوع المسار، أو اختبار الصوت والاهتزاز.',
  switchedArabic: 'تغيّرت لغة التطبيق إلى العربية.',
  test: 'هذا اختبار للصوت والاهتزاز.',
  accessible: 'اخترت المسار المهيّأ.',
  shortest: 'اخترت أقصر مسار.',
} as const;

// These phrases follow a subject such as «المسافة» or «المدة المتوقعة».
export function metersAr(value: number): string {
  if (value === 1) return 'متر واحد';
  if (value === 2) return 'متران';
  const remainder = value % 100;
  if (!Number.isInteger(value) || remainder < 3) return `${value} متر`;
  return `${value} ${remainder <= 10 ? 'أمتار' : 'مترًا'}`;
}

export function minutesAr(value: number): string {
  if (value === 1) return 'دقيقة واحدة';
  if (value === 2) return 'دقيقتان';
  const remainder = value % 100;
  return `${value} ${Number.isInteger(value) && remainder >= 3 && remainder <= 10 ? 'دقائق' : 'دقيقة'}`;
}

export function routeSummaryAr(name: string, distance: number, minutes: number): string {
  return `اخترت مسار «${name}». المسافة الإجمالية ${metersAr(distance)}. المدة المتوقعة ${minutesAr(minutes)}.`;
}

export function resultCount(count: number, language: 'ar' | 'en'): string {
  if (language === 'en') return count === 1 ? '1 result' : `${count} results`;
  if (count === 0) return 'لا توجد نتائج';
  if (count === 1) return 'نتيجة واحدة';
  if (count === 2) return 'نتيجتان';
  const remainder = count % 100;
  return `${count} ${remainder >= 3 && remainder <= 10 ? 'نتائج' : 'نتيجة'}`;
}

// Ignore Arabic vowel marks and elongation only when comparing search text.
export function searchText(value: string): string {
  return value.trim().toLowerCase().replace(/\u0640|[\u064b-\u0652]|\u0670/g, '');
}
