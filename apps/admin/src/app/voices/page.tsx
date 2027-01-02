'use client';

import { isWaypoint, publicPoint, publicRoute, publicStep, guidanceAr, routeSummaryAr, searchText, recordingStatus, scriptRevision } from '@baser/navigation';
import { HelpTip } from '@/components/AdminHelp';
import React, { useEffect, useMemo, useRef, useState } from 'react';
import { AlertCircle, CheckCircle2, Mic, PlayCircle, RefreshCw, Search, Square, UserPlus } from 'lucide-react';
import { supabase } from '@/lib/supabase';
import AdminRecordActions from '@/components/AdminRecordActions';
import { createRecordingDraft, saveVoiceRecording, type RecordingDraft } from '@/lib/voice-recording';
import {
  Building,
  NavigationPoint,
  Route,
  RouteStep,
  VoiceCharacter,
  VoiceRecording,
} from '@baser/types';

type PhrasePriority = 'critical' | 'standard' | 'optional';
type RecordingFilter = 'review' | 'all' | 'missing' | 'recorded' | 'critical';

type PhraseItem = {
  key: string;
  title: string;
  text: string;
  source: string;
  priority: PhrasePriority;
};

type PhraseGroup = {
  id: string;
  title: string;
  description: string;
  items: PhraseItem[];
};

const CORE_GROUPS: PhraseGroup[] = [
  {
    id: 'onboarding',
    title: 'البدء واللغة',
    description: 'الترحيب بالمستخدم واختيار لغة الإرشاد وبدء الإعداد.',
    items: [
      { key: 'onboarding.welcome', title: 'رسالة الترحيب الرئيسية', text: guidanceAr.welcome, source: 'شاشة الترحيب', priority: 'critical' },
      { key: 'onboarding.language_ar_enabled', title: 'تفعيل العربية', text: 'تم تفعيل اللغة العربية', source: 'اختيار اللغة', priority: 'standard' },
      { key: 'onboarding.language_en_enabled', title: 'تفعيل الإنجليزية', text: 'English language activated', source: 'اختيار اللغة', priority: 'optional' },
      { key: 'onboarding.start_application', title: 'بدء الاستخدام', text: 'ابدأ الإعداد', source: 'زر البدء', priority: 'standard' },
    ],
  },
  {
    id: 'permissions',
    title: 'الصلاحيات',
    description: 'طلب إذن الوصول إلى الموقع والكاميرا وبيان نتيجة كل طلب.',
    items: [
      { key: 'permissions.intro', title: 'مقدمة الصلاحيات', text: guidanceAr.permissions, source: 'شاشة الصلاحيات', priority: 'critical' },
      { key: 'permissions.location_granted', title: 'منح صلاحية الموقع', text: 'تم منح صلاحية الموقع بنجاح', source: 'صلاحية الموقع', priority: 'critical' },
      { key: 'permissions.location_denied', title: 'رفض صلاحية الموقع', text: 'تم رفض صلاحية الموقع', source: 'صلاحية الموقع', priority: 'critical' },
      { key: 'permissions.camera_granted', title: 'منح صلاحية الكاميرا', text: 'تم منح صلاحية الكاميرا بنجاح', source: 'صلاحية الكاميرا', priority: 'critical' },
      { key: 'permissions.camera_denied', title: 'رفض صلاحية الكاميرا', text: 'تم رفض صلاحية الكاميرا', source: 'صلاحية الكاميرا', priority: 'critical' },
      { key: 'permissions.continue', title: 'المتابعة إلى الرئيسية', text: 'متابعة إلى القائمة الرئيسية', source: 'زر المتابعة', priority: 'standard' },
    ],
  },
  {
    id: 'home',
    title: 'القائمة الرئيسية',
    description: 'الرسائل التي يسمعها المستخدم عند فتح القائمة أو الانتقال بين الوظائف.',
    items: [
      { key: 'home.intro', title: 'تعريف القائمة الرئيسية', text: guidanceAr.home, source: 'الرئيسية', priority: 'critical' },
      { key: 'home.open_destination', title: 'اختيار الوجهة', text: 'اختر وجهتك', source: 'الرئيسية', priority: 'standard' },
      { key: 'home.open_qr', title: 'مسح رمز الموقع', text: 'امسح رمز الموقع', source: 'الرئيسية', priority: 'standard' },
      { key: 'home.open_where_am_i', title: 'فتح شاشة «أين أنا؟»', text: 'أين أنا؟', source: 'الرئيسية', priority: 'standard' },
      { key: 'home.open_emergency', title: 'فتح الطوارئ', text: 'طلب مساعدة طارئة', source: 'الرئيسية', priority: 'critical' },
      { key: 'home.open_report', title: 'فتح البلاغات', text: 'الإبلاغ عن عائق', source: 'الرئيسية', priority: 'standard' },
      { key: 'home.open_settings', title: 'فتح الإعدادات', text: 'إعدادات الإرشاد', source: 'الرئيسية', priority: 'standard' },
    ],
  },
  {
    id: 'destination',
    title: 'اختيار الوجهة وتفاصيل المسار',
    description: 'البحث، النتائج، ملخص الوجهة، وتفضيلات المسار.',
    items: [
      { key: 'destination.intro', title: 'مقدمة اختيار الوجهة', text: guidanceAr.destination, source: 'اختيار الوجهة', priority: 'critical' },
      { key: 'destination.results_found', title: 'العثور على نتائج', text: 'عثرنا على نتائج مطابقة لبحثك.', source: 'البحث', priority: 'standard' },
      { key: 'destination.no_results', title: 'لا توجد نتائج', text: guidanceAr.noResults, source: 'البحث', priority: 'standard' },
      { key: 'destination.need_start_point', title: 'تأكيد نقطة البداية', text: guidanceAr.needStart, source: 'تفاصيل الوجهة', priority: 'critical' },
      { key: 'destination.no_route', title: 'لا يوجد مسار', text: guidanceAr.noRoute, source: 'تفاصيل الوجهة', priority: 'critical' },
      { key: 'destination.summary_template', title: 'مراجعة تفاصيل المسار', text: 'راجع المسافة والمدة المتوقعة، ثم اضغط على «ابدأ الإرشاد الصوتي».', source: 'تفاصيل الوجهة', priority: 'critical' },
      { key: 'destination.start_navigation', title: 'بدء الإرشاد', text: 'ابدأ الإرشاد الصوتي', source: 'تفاصيل الوجهة', priority: 'critical' },
      { key: 'destination.preference_accessible', title: 'تفضيل المسار المهيّأ', text: guidanceAr.accessible, source: 'تفضيلات المسار', priority: 'standard' },
      { key: 'destination.preference_fastest', title: 'تفضيل أقصر مسار', text: guidanceAr.shortest, source: 'تفضيلات المسار', priority: 'standard' },
    ],
  },
  {
    id: 'qr',
    title: 'مسح رمز الموقع داخل المبنى',
    description: 'تشغيل الكاميرا وقراءة الرمز وتحديد نقطة البداية من الملصق.',
    items: [
      { key: 'qr.intro', title: 'مقدمة مسح QR', text: guidanceAr.scan, source: 'مسح QR', priority: 'critical' },
      { key: 'qr.camera_permission_required', title: 'صلاحية الكاميرا مطلوبة', text: 'اسمح للتطبيق باستخدام الكاميرا لمسح رمز الموقع.', source: 'مسح QR', priority: 'critical' },
      { key: 'qr.unknown_code', title: 'رمز غير معروف', text: guidanceAr.unknownCode, source: 'مسح QR', priority: 'critical' },
      { key: 'qr.scan_error', title: 'خطأ في المسح', text: guidanceAr.scanError, source: 'مسح QR', priority: 'critical' },
      { key: 'qr.success_template', title: 'نجاح التعرف على الموقع', text: 'تم تحديد موقعك.', source: 'نتيجة QR', priority: 'critical' },
      { key: 'qr.ready_again', title: 'جاهز للمسح مجددًا', text: 'جاهز للمسح مجددًا.', source: 'إعادة المسح', priority: 'standard' },
      { key: 'qr.route_from_here', title: 'ابدأ من هذه النقطة', text: 'اعرض المسار من هنا', source: 'نتيجة QR', priority: 'critical' },
      { key: 'qr.choose_destination', title: 'اختيار وجهة جديدة', text: 'اختر وجهتك', source: 'نتيجة QR', priority: 'standard' },
    ],
  },
  {
    id: 'navigation',
    title: 'الإرشاد الملاحي النشط',
    description: 'بدء الرحلة، تكرار التوجيه، الانحراف، الطوابق، الوصول، والإلغاء.',
    items: [
      { key: 'navigation.start_template', title: 'بدء الرحلة', text: 'بدأ الإرشاد الصوتي. استمع إلى تعليمات الخطوة الأولى.', source: 'الملاحة', priority: 'critical' },
      { key: 'navigation.no_active_session', title: 'لا توجد رحلة نشطة', text: 'لا توجد رحلة نشطة حاليًا.', source: 'الملاحة', priority: 'standard' },
      { key: 'navigation.repeat_audio', title: 'إعادة المقطع الصوتي', text: 'أعد التعليمات الصوتية', source: 'الملاحة', priority: 'standard' },
      { key: 'navigation.no_previous_instruction', title: 'لا توجد تعليمات سابقة', text: 'لا توجد تعليمات سابقة لتكرارها', source: 'الصوت', priority: 'standard' },
      { key: 'navigation.deviation_warning', title: 'تحذير الانحراف', text: guidanceAr.deviation, source: 'الملاحة', priority: 'critical' },
      { key: 'navigation.arrival', title: 'الوصول إلى الوجهة', text: guidanceAr.arrival, source: 'الملاحة', priority: 'critical' },
      { key: 'navigation.cancelled', title: 'إلغاء الرحلة', text: 'أُلغيت الرحلة.', source: 'الملاحة', priority: 'critical' },
      { key: 'navigation.floor_confirmed', title: 'تأكيد الطابق الجديد', text: 'أكّدت وصولك إلى الطابق المطلوب. تابع الإرشادات.', source: 'المصعد والسلالم', priority: 'critical' },
      { key: 'navigation.elevator_notice', title: 'تنبيه المصعد', text: guidanceAr.elevator, source: 'المصعد', priority: 'critical' },
      { key: 'navigation.stairs_notice', title: 'تنبيه السلالم', text: guidanceAr.stairs, source: 'السلالم', priority: 'critical' },
      { key: 'navigation.previous_step', title: 'الخطوة السابقة', text: 'الخطوة السابقة', source: 'الملاحة', priority: 'optional' },
      { key: 'navigation.next_step', title: 'الخطوة التالية', text: 'الخطوة التالية', source: 'الملاحة', priority: 'optional' },
    ],
  },
  {
    id: 'where_am_i',
    title: 'أين أنا؟',
    description: 'تحديد أقرب نقطة وإعادة قراءة تفاصيلها ومعالجة تعذّر تحديد الموقع.',
    items: [
      { key: 'where.location_permission_required', title: 'إذن الموقع مطلوب', text: guidanceAr.locationPermission, source: 'أين أنا', priority: 'critical' },
      { key: 'where.database_failed', title: 'تعذّر الاتصال بقاعدة البيانات', text: 'تعذّر الاتصال بقاعدة البيانات لتحديد أقرب نقطة.', source: 'أين أنا', priority: 'critical' },
      { key: 'where.gps_failed', title: 'تعذّر تحديد الموقع', text: guidanceAr.locationError, source: 'أين أنا', priority: 'critical' },
      { key: 'where.location_template', title: 'مقدمة تسبق اسم أقرب نقطة', text: 'أقرب نقطة مسجّلة هي', source: 'أين أنا', priority: 'critical' },
      { key: 'where.repeat_location', title: 'إعادة قراءة الموقع', text: 'أعِد قراءة تفاصيل الموقع', source: 'أين أنا', priority: 'standard' },
      { key: 'where.plan_route_from_here', title: 'تأكيد نقطة البداية', text: 'أكّد نقطة البداية بالرمز', source: 'أين أنا', priority: 'standard' },
      { key: 'where.need_help', title: 'رابط الطوارئ السريع', text: 'طلب مساعدة طارئة', source: 'أين أنا', priority: 'critical' },
    ],
  },
  {
    id: 'emergency',
    title: 'الطوارئ SOS',
    description: 'طلب المساعدة ومتابعة حالة الطلب والتنبيه بالاهتزاز وإلغاء الطلب.',
    items: [
      { key: 'emergency.intro', title: 'مقدمة الطوارئ', text: guidanceAr.emergencyIntro, source: 'الطوارئ', priority: 'critical' },
      { key: 'emergency.confirm_button', title: 'تأكيد طلب المساعدة', text: 'تأكيد طلب المساعدة', source: 'الطوارئ', priority: 'critical' },
      { key: 'emergency.sent', title: 'حفظ طلب المساعدة', text: guidanceAr.emergencySaved, source: 'الطوارئ', priority: 'critical' },
      { key: 'emergency.beacon_active', title: 'تفعيل الاهتزاز', text: 'التنبيه بالاهتزاز مفعّل.', source: 'تنبيه الطوارئ', priority: 'critical' },
      { key: 'emergency.beacon_description', title: 'كيفية عمل الاهتزاز', text: 'يتكرّر الاهتزاز ما دام الطلب مفتوحًا وأنت على هذه الشاشة. عند العودة إلى الرئيسية، يتوقف الاهتزاز ويبقى الطلب مفتوحًا.', source: 'تنبيه الطوارئ', priority: 'critical' },
      { key: 'emergency.cancelled', title: 'إلغاء طلب الطوارئ', text: guidanceAr.emergencyCancelled, source: 'الطوارئ', priority: 'critical' },
      { key: 'emergency.stop_beacon', title: 'إيقاف الاهتزاز وإلغاء الطلب', text: 'ألغِ طلب المساعدة وأوقف الاهتزاز.', source: 'تنبيه الطوارئ', priority: 'critical' },
    ],
  },
  {
    id: 'reports',
    title: 'بلاغات العوائق',
    description: 'تحديد نوع البلاغ، وصفه، وإرساله للإدارة.',
    items: [
      { key: 'report.intro', title: 'مقدمة البلاغ', text: guidanceAr.report, source: 'البلاغات', priority: 'standard' },
      { key: 'report.selected_template', title: 'تم اختيار نوع البلاغ', text: 'تم اختيار نوع البلاغ.', source: 'البلاغات', priority: 'standard' },
      { key: 'report.obstacle', title: 'عائق في الممر', text: 'عائق في الممر', source: 'نوع البلاغ', priority: 'standard' },
      { key: 'report.closed_door', title: 'باب مغلق', text: 'باب مغلق', source: 'نوع البلاغ', priority: 'standard' },
      { key: 'report.broken_elevator', title: 'مصعد متعطّل', text: 'مصعد متعطّل', source: 'نوع البلاغ', priority: 'critical' },
      { key: 'report.maintenance_work', title: 'أعمال صيانة', text: 'أعمال صيانة', source: 'نوع البلاغ', priority: 'standard' },
      { key: 'report.submit_success', title: 'نجاح إرسال البلاغ', text: guidanceAr.reportSaved, source: 'البلاغات', priority: 'critical' },
      { key: 'report.default_description', title: 'بلاغ دون تفاصيل', text: 'بلاغ دون تفاصيل إضافية', source: 'البلاغات', priority: 'optional' },
    ],
  },
  {
    id: 'settings',
    title: 'الإعدادات والتفضيلات',
    description: 'اللغة، التباين، اختبار الصوت والاهتزاز، وتفضيلات المسار.',
    items: [
      { key: 'settings.intro', title: 'مقدمة الإعدادات', text: guidanceAr.settings, source: 'الإعدادات', priority: 'standard' },
      { key: 'settings.switched_ar', title: 'التبديل إلى العربية', text: guidanceAr.switchedArabic, source: 'الإعدادات', priority: 'standard' },
      { key: 'settings.switched_en', title: 'التبديل إلى الإنجليزية', text: 'Application switched to English', source: 'الإعدادات', priority: 'optional' },
      { key: 'settings.high_contrast_enabled', title: 'تفعيل التباين', text: 'تم تفعيل وضع التباين العالي', source: 'الإعدادات', priority: 'standard' },
      { key: 'settings.high_contrast_disabled', title: 'تعطيل التباين', text: 'تم تعطيل وضع التباين العالي', source: 'الإعدادات', priority: 'standard' },
      { key: 'settings.test_success', title: 'اختبار الصوت والاهتزاز', text: guidanceAr.test, source: 'الإعدادات', priority: 'standard' },
      { key: 'settings.route_accessible', title: 'تفضيل المسار المهيّأ', text: guidanceAr.accessible, source: 'الإعدادات', priority: 'standard' },
      { key: 'settings.route_fastest', title: 'تفضيل أقصر مسار', text: guidanceAr.shortest, source: 'الإعدادات', priority: 'standard' },
    ],
  },
  {
    id: 'system',
    title: 'النظام والصوت',
    description: 'حالات عامة يستعملها محرك الصوت في أكثر من شاشة.',
    items: [
      { key: 'system.voice_enabled', title: 'تفعيل الصوت', text: 'تم تفعيل الصوت', source: 'نظام الصوت', priority: 'standard' },
      { key: 'system.voice_muted', title: 'كتم الصوت', text: 'تم كتم الصوت', source: 'نظام الصوت', priority: 'standard' },
      { key: 'system.meters', title: 'وحدة المسافة', text: 'مترًا', source: 'وحدات القياس', priority: 'optional' },
      { key: 'system.minutes', title: 'وحدة الزمن', text: 'دقيقة', source: 'وحدات القياس', priority: 'optional' },
      { key: 'system.near_prefix', title: 'مقدمة القرب من نقطة', text: 'أنت الآن بالقرب من', source: 'نظام الموقع', priority: 'standard' },
    ],
  },
];

const priorityLabel: Record<PhrasePriority, string> = {
  critical: 'أساسي',
  standard: 'مهم',
  optional: 'اختياري',
};

export default function VoicesPage() {
  const [characters, setCharacters] = useState<VoiceCharacter[]>([]);
  const [buildings, setBuildings] = useState<Building[]>([]);
  const [points, setPoints] = useState<NavigationPoint[]>([]);
  const [routes, setRoutes] = useState<Route[]>([]);
  const [steps, setSteps] = useState<RouteStep[]>([]);
  const [recordings, setRecordings] = useState<VoiceRecording[]>([]);
  const [activeCharId, setActiveCharId] = useState<string | null>(null);
  const [activeGroupId, setActiveGroupId] = useState('onboarding');
  const [recordingFilter, setRecordingFilter] = useState<RecordingFilter>('all');
  const [searchTerm, setSearchTerm] = useState('');
  const [loading, setLoading] = useState(true);
  const [recordingsLoading, setRecordingsLoading] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [message, setMessage] = useState<string | null>(null);
  const [characterSaving, setCharacterSaving] = useState(false);

  const [newCharName, setNewCharName] = useState('');
  const [newCharGender, setNewCharGender] = useState<VoiceCharacter['gender']>('female');

  const [isRecording, setIsRecording] = useState<string | null>(null);
  const [recordingTime, setRecordingTime] = useState(0);
  const [starting, setStarting] = useState(false);
  const [uploading, setUploading] = useState(false);
  const [pending, setPending] = useState<RecordingDraft | null>(null);
  const mediaRecorderRef = useRef<MediaRecorder | null>(null);
  const streamRef = useRef<MediaStream | null>(null);
  const recordingLock = useRef(false);
  const uploadLock = useRef(false);
  const characterLock = useRef(false);
  const mounted = useRef(true);
  const recordingsRequest = useRef(0);
  const timerRef = useRef<NodeJS.Timeout | null>(null);
  const recordingBusy = Boolean(isRecording || starting || uploading || pending);

  const fetchData = async () => {
    setLoading(true);
    setError(null);
    try {
      const results = await Promise.all([
        supabase.from('voice_characters').select('*').order('created_at', { ascending: true }),
        supabase.from('buildings').select('*').order('name_ar', { ascending: true }),
        supabase.from('navigation_points').select('*').order('name_ar', { ascending: true }),
        supabase.from('routes').select('*').order('name_ar', { ascending: true }),
        supabase.from('route_steps').select('*').order('step_order', { ascending: true }),
      ]);
      if (results.some(result => result.error)) throw new Error('تعذر تحميل قائمة الأصوات كاملًا. أعد تحديث القائمة.');
      const [{ data: chars }, { data: bldgs }, { data: pts }, { data: rts }, { data: routeSteps }] = results;
      const loadedCharacters = (chars || []) as VoiceCharacter[];
      setCharacters(loadedCharacters);
      setBuildings((bldgs || []) as Building[]);
      setPoints(((pts || []) as NavigationPoint[]).map(publicPoint));
      setRoutes(((rts || []) as Route[]).map(publicRoute));
      setSteps(((routeSteps || []) as RouteStep[]).map(publicStep));

      setActiveCharId(current => current && loadedCharacters.some(character => character.id === current)
        ? current : loadedCharacters[0]?.id || null);
    } catch (cause) {
      setError(cause instanceof Error ? cause.message : 'تعذر الاتصال لتحميل قائمة الأصوات.');
    } finally { setLoading(false); }
  };

  const fetchRecordings = async (charId: string) => {
    const request = ++recordingsRequest.current;
    setRecordingsLoading(true); setRecordings([]);
    try {
      const { data, error: readError } = await supabase.from('voice_recordings').select('*').eq('character_id', charId);
      if (readError) throw new Error('تعذر تحميل تسجيلات الشخصية. حدّث القائمة قبل التسجيل.');
      if (mounted.current && request === recordingsRequest.current) setRecordings((data || []) as VoiceRecording[]);
    } catch (cause) {
      if (mounted.current && request === recordingsRequest.current) setError(cause instanceof Error ? cause.message : 'تعذر تحميل التسجيلات.');
    } finally {
      if (mounted.current && request === recordingsRequest.current) setRecordingsLoading(false);
    }
  };

  useEffect(() => {
    fetchData();
  }, []);

  useEffect(() => {
    if (activeCharId) {
      fetchRecordings(activeCharId);
    } else {
      recordingsRequest.current++;
      setRecordings([]);
      setRecordingsLoading(false);
    }
  }, [activeCharId]);

  useEffect(() => {
    mounted.current = true;
    return () => {
      mounted.current = false;
      recordingsRequest.current++;
      if (timerRef.current) clearInterval(timerRef.current);
      const recorder = mediaRecorderRef.current;
      if (recorder) {
        recorder.onstop = null; recorder.ondataavailable = null; recorder.onerror = null;
        if (recorder.state !== 'inactive') recorder.stop();
      }
      streamRef.current?.getTracks().forEach(track => track.stop());
    };
  }, []);

  const dynamicGroups = useMemo<PhraseGroup[]>(() => {
    const destinations = new Map(points.filter(p => !isWaypoint(p)).map(p => [p.id, p.name_ar]));
    const routeById = Object.fromEntries(routes.map(route => [route.id, route]));

    return [
      {
        id: 'buildings',
        title: 'المباني والمرافق',
        description: 'أسماء المباني ووصفها الصوتي كما تظهر للمستخدم.',
        items: buildings.flatMap(building => [
          {
            key: `building.${building.id}.name`,
            title: `اسم المبنى: ${building.name_ar}`,
            text: building.name_ar,
            source: 'المباني',
            priority: 'standard' as const,
          },
          {
            key: `building.${building.id}.description`,
            title: `وصف المبنى: ${building.name_ar}`,
            text: building.description_ar || building.name_ar,
            source: 'المباني',
            priority: 'optional' as const,
          },
        ]),
      },
      {
        id: 'points',
        title: 'النقاط الملاحية',
        description: 'أسماء النقاط وأوصافها والتعليمات التي يسمعها المستخدم عند مسح رمز الموقع.',
        items: points.flatMap(point => [
          {
            key: `point.${point.id}.name`,
            title: `اسم النقطة: ${point.name_ar}`,
            text: point.name_ar,
            source: 'النقاط',
            priority: 'critical' as const,
          },
          {
            key: `point.${point.id}.description`,
            title: `وصف النقطة: ${point.name_ar}`,
            text: point.description_ar || point.name_ar,
            source: 'النقاط',
            priority: 'standard' as const,
          },
          {
            key: `point.${point.id}.instruction`,
            title: `تعليمات النقطة: ${point.name_ar}`,
            text: point.audio_instruction_ar || point.description_ar || point.name_ar,
            source: 'النقاط',
            priority: 'critical' as const,
          },
        ]),
      },
      {
        id: 'routes_dynamic',
        title: 'المسارات المحفوظة',
        description: 'أسماء المسارات وملخصات الرحلات المسجلة من لوحة التحكم.',
        items: routes.flatMap(route => {
          const name = route.name_ar || route.name_en || 'مسار دون اسم';
          return [
          {
            key: `route.${route.id}.name`,
            title: `اسم المسار: ${name}`,
            text: name,
            source: 'المسارات',
            priority: 'standard' as const,
          },
          {
            key: `route.${route.id}.summary`,
            title: `ملخص المسار: ${name}`,
            text: routeSummaryAr(destinations.get(route.end_point_id) || 'الوجهة', route.distance_meters, route.estimated_minutes),
            source: 'المسارات',
            priority: 'standard' as const,
          },
          ];
        }),
      },
      {
        id: 'route_steps',
        title: 'خطوات المسارات',
        description: 'التعليمات الصوتية لكل خطوة في المسار.',
        items: steps.map(step => {
          const route = routeById[step.route_id];
          return {
            key: `route_step.${step.id}.instruction`,
            title: `الخطوة ${step.step_order}${route ? ` — ${route.name_ar || route.name_en || 'مسار دون اسم'}` : ''}`,
            text: step.instruction_ar,
            source: 'خطوات المسار',
            priority: 'critical' as const,
          };
        }),
      },
    ];
  }, [buildings, points, routes, steps]);

  const groups = useMemo(() => [...CORE_GROUPS, ...dynamicGroups], [dynamicGroups]);
  const allItems = useMemo(() => groups.flatMap(group => group.items), [groups]);
  const recordingsByKey = useMemo(() => Object.fromEntries(recordings.map(recording => [recording.phrase_key, recording])), [recordings]);

  const extraRecordings = useMemo(() => {
    const known = new Set(allItems.map(item => item.key));
    return recordings.filter(recording => !known.has(recording.phrase_key));
  }, [allItems, recordings]);

  const totalCount = allItems.length;
  const recordedCount = allItems.filter(item => recordingsByKey[item.key]).length;
  const criticalCount = allItems.filter(item => item.priority === 'critical').length;
  const missingCriticalCount = allItems.filter(item => item.priority === 'critical' && !recordingsByKey[item.key]).length;
  const completionPercent = totalCount > 0 ? Math.round((recordedCount / totalCount) * 100) : 0;

  const normalizedSearch = searchText(searchTerm);
  const visibleGroups = groups
    .map(group => {
      const filteredItems = group.items.filter(item => {
        const hasRecording = Boolean(recordingsByKey[item.key]);
        const matchesSearch = !normalizedSearch ||
          [item.title, item.text, item.source].some(value => searchText(value).includes(normalizedSearch));

        const matchesFilter =
          recordingFilter === 'all' ||
          (recordingFilter === 'review' && hasRecording && recordingStatus(item.key, recordingsByKey[item.key].audio_url, item.text) !== 'current') ||
          (recordingFilter === 'missing' && !hasRecording) ||
          (recordingFilter === 'recorded' && hasRecording) ||
          (recordingFilter === 'critical' && item.priority === 'critical' && !hasRecording);

        return matchesSearch && matchesFilter;
      });

      return { ...group, items: filteredItems };
    })
    .filter(group => group.id === activeGroupId && group.items.length > 0);

  const activeGroup = groups.find(group => group.id === activeGroupId) || groups[0];

  const handleAddCharacter = async (event: React.FormEvent) => {
    event.preventDefault();
    if (!newCharName.trim() || characterLock.current || recordingLock.current) return;
    characterLock.current = true; setCharacterSaving(true); setError(null); setMessage(null);
    try {
      const { data, error: saveError } = await supabase.from('voice_characters').insert({
        name: newCharName.trim(), gender: newCharGender,
      }).select('*').maybeSingle();
      if (saveError || !data?.id) throw new Error('تعذر تأكيد إنشاء الشخصية. احتُفظ بالاسم؛ حدّث القائمة قبل إعادة المحاولة.');
      setCharacters(current => [...current, data as VoiceCharacter]);
      setActiveCharId(data.id); setNewCharName(''); setMessage('تم حفظ الشخصية الصوتية.');
    } catch (cause) {
      setError(cause instanceof Error ? cause.message : 'تعذر تأكيد حفظ الشخصية.');
    } finally { characterLock.current = false; setCharacterSaving(false); }
  };

  const uploadRecording = async (draft: RecordingDraft) => {
    if (uploadLock.current) return;
    uploadLock.current = true; setUploading(true); setError(null); setMessage(null);
    try {
      const row = await saveVoiceRecording(supabase, draft);
      if (!mounted.current) return;
      setRecordings(current => [...current.filter(item => item.phrase_key !== row.phrase_key), row]);
      setPending(null); recordingLock.current = false;
      setMessage('تم تأكيد حفظ التسجيل. يمكنك تشغيله للتحقق من الصوت.');
    } catch (cause) {
      if (mounted.current) setError(cause instanceof Error ? cause.message : 'تعذر تأكيد الحفظ. المقطع متاح لإعادة المحاولة أو التنزيل.');
    } finally {
      uploadLock.current = false;
      if (mounted.current) setUploading(false);
    }
  };

  const startRecording = async (item: PhraseItem) => {
    const phraseKey = item.key;
    if (!activeCharId || recordingLock.current || loading || recordingsLoading || characterLock.current) return;
    if (recordingsByKey[phraseKey] && !window.confirm('عند إيقاف التسجيل سيصبح المقطع الجديد هو المستخدم لهذه العبارة. سيبقى الملف السابق في التخزين. هل تريد المتابعة؟')) return;
    const characterId = activeCharId;
    recordingLock.current = true; setStarting(true); setIsRecording(phraseKey); setError(null); setMessage(null);
    try {
      const stream = await navigator.mediaDevices.getUserMedia({ audio: true });
      if (!mounted.current) { stream.getTracks().forEach(track => track.stop()); return; }
      streamRef.current = stream;
      const mimeType = ['audio/webm;codecs=opus', 'audio/mp4', 'audio/ogg;codecs=opus']
        .find(mime => MediaRecorder.isTypeSupported(mime));
      const recorder = new MediaRecorder(stream, mimeType ? { mimeType } : undefined);
      mediaRecorderRef.current = recorder;
      const chunks: Blob[] = [];
      let failed = false;
      recorder.ondataavailable = event => { if (event.data.size > 0) chunks.push(event.data); };
      recorder.onerror = () => { failed = true; stream.getTracks().forEach(track => track.stop()); };
      recorder.onstop = () => {
        stream.getTracks().forEach(track => track.stop()); streamRef.current = null;
        if (timerRef.current) clearInterval(timerRef.current);
        if (!mounted.current) return;
        setIsRecording(null); setStarting(false);
        try {
          if (failed) throw new Error('تعذر إكمال التسجيل. تحقق من الميكروفون وسجّل مجددًا.');
          const blob = new Blob(chunks, { type: recorder.mimeType || chunks[0]?.type || '' });
          const draft = createRecordingDraft(characterId, phraseKey, blob, scriptRevision(item.text));
          setPending(draft);
          void uploadRecording(draft);
        } catch (cause) {
          recordingLock.current = false;
          setError(cause instanceof Error ? cause.message : 'تعذر تجهيز المقطع للحفظ.');
        }
      };
      recorder.start(); setStarting(false); setRecordingTime(0);
      timerRef.current = setInterval(() => setRecordingTime(previous => previous + 1), 1000);
    } catch {
      streamRef.current?.getTracks().forEach(track => track.stop()); streamRef.current = null;
      recordingLock.current = false;
      if (mounted.current) {
        setStarting(false); setIsRecording(null);
        setError('تعذّر الوصول إلى الميكروفون. تحقّق من الإذن واستخدم متصفحًا يدعم التسجيل.');
      }
    }
  };

  const stopRecording = () => {
    const recorder = mediaRecorderRef.current;
    if (recorder?.state === 'recording') {
      recorder.stop();
      streamRef.current?.getTracks().forEach(track => track.stop());
      if (timerRef.current) clearInterval(timerRef.current);
    }
  };
  const downloadPending = () => {
    if (!pending) return;
    const url = URL.createObjectURL(pending.blob);
    const link = document.createElement('a');
    link.href = url; link.download = pending.path.split('/').pop() || 'recording';
    link.click(); setTimeout(() => URL.revokeObjectURL(url), 1000);
  };
  const discardPending = () => {
    if (uploadLock.current) return;
    setPending(null); recordingLock.current = false; setError(null);
    if (activeCharId) void fetchRecordings(activeCharId);
  };

  const formatTime = (seconds: number) => {
    const mins = Math.floor(seconds / 60);
    const secs = seconds % 60;
    return `${mins}:${secs.toString().padStart(2, '0')}`;
  };

  const renderPhraseItem = (item: PhraseItem) => {
    const recording = recordingsByKey[item.key];
    const status = recording && recordingStatus(item.key, recording.audio_url, item.text);
    const isThisRecording = isRecording === item.key;

    return (
      <div key={item.key} className="bg-white border border-slate-200 rounded-xl shadow-sm p-4 hover:border-sky-200 transition-colors">
        <div className="flex flex-col xl:flex-row xl:items-start gap-4">
          <div className="flex-1 min-w-0">
            <div className="flex flex-wrap items-center gap-2 mb-2">
              <h4 className="break-words font-bold text-slate-900">{item.title}</h4>
              <HelpTip title="تسجيل العبارة" text="اسمح باستخدام الميكروفون، ثم اقرأ النص الظاهر. اضغط «إيقاف التسجيل» لرفع المقطع. بعد الحفظ تستطيع الاستماع إليه أو إعادة تسجيله للشخصية نفسها." />
              <span className={`text-[11px] px-2 py-0.5 rounded-full font-bold border ${
                item.priority === 'critical' ? 'bg-red-50 text-red-700 border-red-100' :
                item.priority === 'standard' ? 'bg-sky-50 text-sky-700 border-sky-100' :
                'bg-slate-50 text-slate-500 border-slate-200'
              }`}>
                {priorityLabel[item.priority]}
              </span>
              <span className="text-[11px] px-2 py-0.5 rounded-full font-bold bg-slate-100 text-slate-500">
                {item.source}
              </span>
              {recording ? (
                <span className="text-[11px] px-2 py-0.5 rounded-full font-bold bg-emerald-50 text-emerald-700 border border-emerald-100 flex items-center gap-1">
                  <CheckCircle2 className="w-3 h-3" />
                  مسجّل
                </span>
              ) : (
                <span className="text-[11px] px-2 py-0.5 rounded-full font-bold bg-amber-50 text-amber-700 border border-amber-100 flex items-center gap-1">
                  <AlertCircle className="w-3 h-3" />
                  غير مسجّل
                </span>
              )}
            </div>
            <p dir="auto" className="break-words whitespace-pre-wrap text-sm text-slate-600 leading-7 bg-slate-50 border border-slate-100 rounded-lg p-3">
              {item.text}
            </p>
            {recording && status !== 'current' && (
              <p className="mt-2 text-sm leading-6 text-amber-800">
                {status === 'legacy' ? 'تسجيل سابق بلا نسخة نصية موثّقة. استمع إليه لمطابقته مع العبارة.'
                  : status === 'changed' ? 'تغيّر النص بعد التسجيل. يحتفظ النظام بالمقطع ويقرأ النص الجديد آليًا.'
                  : 'تسجيل سابق يحتاج إلى مراجعة. يقرأ التطبيق النص الحالي آليًا إلى أن تُسجّل العبارة المحدّثة.'}
              </p>
            )}
            <p className="break-all text-[11px] text-slate-500 mt-2 font-mono text-left" dir="ltr">{item.key}</p>
          </div>

          <div className="w-full xl:w-72 flex flex-col gap-3 shrink-0">
            {recording && !isThisRecording && (
              <audio src={recording.audio_url} controls preload="none" aria-label={item.title} className="w-full h-9" />
            )}
            {recording && <AdminRecordActions table="voice_recordings" record={recording} label={`تسجيل ${item.title}`} disabled={recordingBusy || characterSaving || recordingsLoading}
              fields={[{key:'audio_url',label:'رابط الملف الصوتي (HTTPS)',help:'أدخل رابط HTTPS مباشرًا للملف الذي تريد تشغيله لهذه العبارة والشخصية.',required:true}]}
              deleteNotice="سيُزال ربط العبارة بالتسجيل. يبقى الملف المرفوع لحماية أي مراجع أخرى تستخدمه."
              onSaved={row => setRecordings(current => current.map(value => value.id===row.id?row as unknown as VoiceRecording:value))}
              onDeleted={id => setRecordings(current => current.filter(value => value.id!==id))}/>}

            {isThisRecording ? (
              <button
                onClick={stopRecording}
                disabled={starting}
                className="w-full flex items-center justify-center gap-2 px-4 py-2.5 bg-red-100 text-red-700 rounded-lg font-bold hover:bg-red-200 animate-pulse"
              >
                <Square className="w-4 h-4" />
                {starting ? 'جارٍ طلب إذن الميكروفون…' : `إيقاف التسجيل (${formatTime(recordingTime)})`}
              </button>
            ) : (
              <button
                onClick={() => startRecording(item)}
                disabled={!activeCharId || recordingBusy || loading || recordingsLoading || characterSaving}
                className={`w-full flex items-center justify-center gap-2 px-4 py-2.5 rounded-lg font-bold transition-all ${
                  recordingBusy || !activeCharId || loading || recordingsLoading || characterSaving
                    ? 'bg-slate-100 text-slate-400 cursor-not-allowed'
                    : recording
                      ? 'bg-slate-900 text-white hover:bg-slate-800'
                      : 'bg-sky-600 text-white hover:bg-sky-700'
                }`}
              >
                {recording ? <RefreshCw className="w-4 h-4" /> : <Mic className="w-4 h-4" />}
                {recording ? 'إعادة التسجيل' : 'تسجيل'}
              </button>
            )}
          </div>
        </div>
      </div>
    );
  };

  return (
    <div className="max-w-7xl mx-auto space-y-8 pb-12">
      <div className="flex flex-col lg:flex-row lg:items-end lg:justify-between gap-4">
        <div>
          <h1 className="text-3xl font-bold text-slate-900">إدارة التعليق الصوتي</h1>
          <p className="text-slate-500 mt-2">سجّل رسائل التطبيق وأسماء المواقع وتعليمات المسارات. قد يختلف النص الحالي عمّا تسمعه في تسجيل سابق.</p>
        </div>
        <button
          onClick={() => { void fetchData(); if (activeCharId) void fetchRecordings(activeCharId); }}
          disabled={recordingBusy || characterSaving || loading || recordingsLoading}
          className="inline-flex items-center justify-center gap-2 px-4 py-2.5 rounded-xl border border-slate-200 bg-white text-slate-700 font-bold hover:bg-slate-50"
        >
          <RefreshCw className={`w-4 h-4 ${loading ? 'animate-spin' : ''}`} />
          تحديث القائمة
        </button>
      </div>

      {error && <p role="alert" className="border border-red-200 bg-red-50 text-red-800 rounded-xl p-4">{error}</p>}
      {message && <p role="status" className="bg-emerald-50 text-emerald-800 rounded-xl p-4">{message}</p>}
      {pending && <div className="border border-sky-200 bg-sky-50 rounded-xl p-4 space-y-3">
        <p role="status">{uploading ? 'جارٍ رفع المقطع وتأكيد حفظه…' : 'المقطع محفوظ مؤقتًا في هذه الصفحة. نزّله للاحتفاظ به قبل إغلاقها.'}</p>
        <p className="text-sm text-slate-600">الشخصية: {characters.find(character => character.id === pending.characterId)?.name} · العبارة: {allItems.find(item => item.key === pending.phraseKey)?.title || pending.phraseKey}</p>
        <div className="flex flex-wrap gap-3">
          <button disabled={uploading} onClick={() => void uploadRecording(pending)} className="px-4 py-2 rounded-lg bg-sky-700 text-white disabled:opacity-50">إعادة محاولة الحفظ</button>
          <button onClick={downloadPending} className="px-4 py-2 rounded-lg border border-sky-300">تنزيل المقطع</button>
          <button disabled={uploading} onClick={discardPending} className="px-4 py-2 rounded-lg border border-slate-300 disabled:opacity-50">تجاهل المقطع المؤقت</button> <HelpTip title="خيارات المقطع المؤقت" text="أعد محاولة الحفظ لربط المقطع بالعبارة، أو نزّله للاحتفاظ بنسخة. «تجاهل» يزيل المقطع المؤقت من هذه الصفحة." />
        </div>
      </div>}
      {recordingsLoading && <p role="status" className="text-slate-500">جارٍ تحميل تسجيلات الشخصية…</p>}

      {extraRecordings.length > 0 && !loading && !recordingsLoading && (
        <details className="rounded-2xl border border-slate-200 bg-white p-5">
          <summary className="cursor-pointer font-bold">تسجيلات بمفاتيح سابقة ({extraRecordings.length})</summary>
          {extraRecordings.map(recording => (
            <div key={recording.id} className="mt-4 flex flex-wrap items-center justify-between gap-3">
              <span className="break-all">{recording.phrase_key === 'voice_enabled'
                ? 'تفعيل الصوت (تسجيل سابق)' : recording.phrase_key}</span>
              <audio controls preload="none" aria-label={recording.phrase_key} src={recording.audio_url} className="max-w-full" />
            </div>
          ))}
        </details>
      )}

      <div className="grid grid-cols-1 md:grid-cols-4 gap-4">
        <div className="bg-white border border-slate-200 rounded-2xl p-5 shadow-sm">
          <span className="text-xs font-bold text-slate-400 block mb-2">إجمالي العبارات</span>
          <strong className="text-3xl text-slate-900">{totalCount}</strong>
        </div>
        <div className="bg-white border border-slate-200 rounded-2xl p-5 shadow-sm">
          <span className="text-xs font-bold text-slate-400 block mb-2">العبارات المسجّلة</span>
          <strong className="text-3xl text-emerald-700">{recordedCount}</strong>
        </div>
        <div className="bg-white border border-slate-200 rounded-2xl p-5 shadow-sm">
          <span className="text-xs font-bold text-slate-400 block mb-2">عبارات أساسية غير مسجّلة <HelpTip title="عبارات أساسية غير مسجّلة" text="عدد العبارات ذات الأولوية الأساسية التي ينقصها تسجيل للشخصية المختارة. استخدم مرشح «الأساسية غير المسجّلة» للوصول إليها." /></span>
          <strong className="text-3xl text-red-700">{missingCriticalCount}</strong>
          <span className="text-xs text-slate-400 mr-2">من {criticalCount}</span>
        </div>
        <div className="bg-white border border-slate-200 rounded-2xl p-5 shadow-sm">
          <span className="text-xs font-bold text-slate-400 block mb-2">اكتمال تسجيلات الشخصية <HelpTip title="اكتمال تسجيلات الشخصية" text="النسبة هي عدد العبارات المسجّلة لهذا الصوت من مجموع العبارات المطلوبة. تتغير عند تبديل الشخصية." /></span>
          <div className="flex items-center gap-3">
            <strong className="text-3xl text-sky-700">{completionPercent}%</strong>
            <div className="h-2 flex-1 rounded-full bg-slate-100 overflow-hidden">
              <div className="h-full bg-sky-600" style={{ width: `${completionPercent}%` }} />
            </div>
          </div>
        </div>
      </div>

      <div className="grid grid-cols-1 lg:grid-cols-4 gap-8">
        <aside className="space-y-6">
          <div className="bg-white rounded-2xl shadow-sm border border-slate-200 p-6">
            <h3 className="font-bold text-lg text-slate-800 mb-4">الشخصيات الصوتية <HelpTip title="الشخصيات الصوتية" text="اختر الشخصية التي تريد تسجيل عباراتها. لكل شخصية مجموعة تسجيلات مستقلة، حتى عند قراءة النص نفسه." /></h3>
            <div className="space-y-2 mb-6">
              {characters.map(character => (
                <div key={character.id} className="space-y-2">
                <button
                  disabled={recordingBusy || characterSaving}
                  onClick={() => setActiveCharId(character.id)}
                  className={`w-full text-right px-4 py-3 rounded-xl font-bold transition-all ${
                    activeCharId === character.id
                      ? 'bg-sky-50 text-sky-700 border border-sky-200'
                      : 'bg-white text-slate-600 hover:bg-slate-50 border border-transparent'
                  }`}
                >
                  <span className="block">{character.name}</span>
                  <span className="text-xs text-slate-400 font-semibold">{character.gender === 'female' ? 'صوت أنثى' : 'صوت ذكر'}</span>
                </button>
                <AdminRecordActions table="voice_characters" record={character} label={character.name} disabled={recordingBusy || characterSaving || recordingsLoading}
                  fields={[{key:'name',label:'اسم الشخصية',required:true},{key:'gender',label:'نوع الصوت',type:'select',required:true,options:[['female','أنثى'],['male','ذكر']]}]}
                  deleteNotice="ستُحذف الشخصية وروابط تسجيلاتها. لن تُحذف ملفات صوتية قد تستخدمها مراجع أخرى."
                  onSaved={row => setCharacters(current=>current.map(value=>value.id===row.id?row as unknown as VoiceCharacter:value))}
                  onDeleted={async id => { if(activeCharId===id){setActiveCharId(null);setRecordings([]);} await fetchData(); }}/>
                </div>
              ))}
              {characters.length === 0 && (
                <p className="text-sm text-slate-500 text-center py-4">لا توجد شخصيات. أضف شخصية للبدء.</p>
              )}
            </div>

            <form onSubmit={handleAddCharacter} className="pt-6 border-t border-slate-100 space-y-3">
              <fieldset disabled={recordingBusy || characterSaving} className="space-y-3">
              <h4 className="text-sm font-bold text-slate-700">إضافة شخصية جديدة <HelpTip title="إضافة شخصية جديدة" text="اكتب اسمًا يسهل على الفريق تمييزه وحدّد نوع الصوت. بعد الإضافة، اختر الشخصية لتبدأ تسجيل عباراتها." /></h4>
              <input
                type="text"
                aria-label="اسم الشخصية الصوتية"
                placeholder="مثال: صوت سارة"
                className="w-full px-3 py-2 bg-slate-50 border border-slate-200 rounded-lg text-sm"
                value={newCharName}
                onChange={event => setNewCharName(event.target.value)}
                required
              />
              <select
                aria-label="نوع صوت الشخصية"
                className="w-full px-3 py-2 bg-slate-50 border border-slate-200 rounded-lg text-sm"
                value={newCharGender}
                onChange={event => setNewCharGender(event.target.value as VoiceCharacter['gender'])}
              >
                <option value="female">صوت أنثى</option>
                <option value="male">صوت ذكر</option>
              </select>
              <button type="submit" className="w-full bg-sky-600 text-white font-bold py-2.5 rounded-lg text-sm hover:bg-sky-700 flex items-center justify-center gap-2">
                <UserPlus className="w-4 h-4" />
                {characterSaving ? 'جارٍ الحفظ…' : 'إضافة'}
              </button>
              </fieldset>
            </form>
          </div>

          <div className="bg-white rounded-2xl shadow-sm border border-slate-200 p-4">
            <h3 className="font-bold text-slate-800 mb-3">الأقسام <HelpTip title="الأقسام" text="اختر مجموعة العبارات المرتبطة بالمهمة. يبيّن العداد عدد العبارات المسجلة لهذه الشخصية من إجمالي عبارات المجموعة." /></h3>
            <div className="space-y-1">
              {groups.map(group => {
                const groupRecorded = group.items.filter(item => recordingsByKey[item.key]).length;
                return (
                  <button
                    key={group.id}
                    disabled={Boolean(isRecording)}
                    onClick={() => setActiveGroupId(group.id)}
                    className={`w-full text-right px-3 py-2.5 rounded-xl text-sm font-bold transition-colors ${
                      activeGroupId === group.id ? 'bg-slate-900 text-white' : 'text-slate-600 hover:bg-slate-50'
                    }`}
                  >
                    <span className="block">{group.title}</span>
                    <span className={`text-[11px] ${activeGroupId === group.id ? 'text-slate-300' : 'text-slate-400'}`}>
                      {groupRecorded} / {group.items.length}
                    </span>
                  </button>
                );
              })}
            </div>
          </div>
        </aside>

        <section aria-label="عبارات التعليق الصوتي" className="lg:col-span-3 space-y-5">
          {!activeCharId ? (
            <div className="bg-slate-50 rounded-2xl border border-slate-200 border-dashed p-12 text-center">
              <Mic className="w-10 h-10 text-slate-400 mx-auto" />
              <h3 className="text-lg font-bold text-slate-700 mt-4">اختر شخصية صوتية أو أضف شخصية جديدة لبدء التسجيل.</h3>
            </div>
          ) : (
            <>
              <div className="bg-white border border-slate-200 rounded-2xl p-5 shadow-sm space-y-4">
                <div>
                  <h2 className="text-xl font-bold text-slate-900">{activeGroup?.title}</h2>
                  <p className="text-sm text-slate-500 mt-1">{activeGroup?.description}</p>
                </div>

                <div className="grid grid-cols-1 xl:grid-cols-[1fr_auto] gap-3">
                  <div className="relative">
                    <Search className="w-4 h-4 absolute right-3 top-3.5 text-slate-400" />
                    <input
                      value={searchTerm}
                      disabled={Boolean(isRecording)}
                      onChange={event => setSearchTerm(event.target.value)}
                      placeholder="ابحث في عنوان العبارة أو النص أو المصدر…"
                      className="w-full bg-slate-50 border border-slate-200 rounded-xl py-3 pr-10 pl-4 text-sm focus:outline-none focus:border-sky-500"
                    />
                  </div>
                  <div className="flex flex-wrap items-center gap-2">
                    <HelpTip title="بحث العبارات وتصفيتها" text="اكتب جزءًا من العنوان أو النص أو المصدر داخل المجموعة. اختر «تحتاج إلى مراجعة» لرؤية التسجيلات القديمة والعبارات التي تغيّر نصها، أو «غير المسجّل» لعرض ما لم تسجله هذه الشخصية." />
                    {[
                      { key: 'all', label: 'الكل' },
                      { key: 'review', label: 'تحتاج إلى مراجعة' },
                      { key: 'missing', label: 'غير المسجّل' },
                      { key: 'recorded', label: 'المسجّل' },
                      { key: 'critical', label: 'الأساسية غير المسجّلة' },
                    ].map(filter => (
                      <button
                        key={filter.key}
                        disabled={Boolean(isRecording)}
                        onClick={() => setRecordingFilter(filter.key as RecordingFilter)}
                        className={`px-3 py-2 rounded-xl text-sm font-bold ${
                          recordingFilter === filter.key ? 'bg-sky-600 text-white' : 'bg-slate-100 text-slate-600 hover:bg-slate-200'
                        }`}
                      >
                        {filter.label}
                      </button>
                    ))}
                  </div>
                </div>
              </div>

              {visibleGroups.length > 0 ? (
                visibleGroups.map(group => (
                  <div key={group.id} className="space-y-3">
                    {group.items.map(renderPhraseItem)}
                  </div>
                ))
              ) : (
                <div className="bg-white border border-slate-200 rounded-2xl p-12 text-center text-slate-500">
                  لا توجد عبارات تطابق البحث أو التصفية الحالية.
                </div>
              )}
            </>
          )}
        </section>
      </div>
    </div>
  );
}
