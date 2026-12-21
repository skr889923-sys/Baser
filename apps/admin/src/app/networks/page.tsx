'use client';
import { HelpField, HelpTip } from '@/components/AdminHelp';
import dynamic from 'next/dynamic';
import React, { useEffect, useMemo, useRef, useState } from 'react';
import { CampusNetwork, CampusEdge, CampusNode, EdgeFeature, NetworkPath, NetworkValidationError, parseNetwork, findNetworkPath, campusDestinations } from '@baser/navigation';
import type { RouteType } from '@baser/types';
import { supabase } from '@/lib/supabase';
import JourneySimulator from '@/components/JourneySimulator';
import AdminRecordActions from '@/components/AdminRecordActions';

const WalkwayEditor = dynamic(() => import('@/components/WalkwayEditor'), {
  ssr: false, loading: () => <p role="status">جارٍ تحميل خريطة الممرات…</p>,
});

type Snapshot = { id: string; revision: number; document: CampusNetwork; is_published: boolean };
const inputClass = 'mt-1 w-full rounded-xl border border-slate-300 bg-white p-3 text-sm text-slate-900';
const buttonClass = 'rounded-xl bg-[#12383e] px-5 py-3 font-bold text-white disabled:opacity-40';

const surfaceLabels = { unknown: 'غير معروف', paved: 'مرصوف', tiled: 'بلاط', concrete: 'خرسانة',
  cobblestone: 'حجارة رصف', gravel: 'حصى', sand: 'رمل', grass: 'عشب', dirt: 'تراب' };
const lightingLabels: Record<CampusEdge['lighting'], string> = { unknown: 'غير معروفة', good: 'جيدة', poor: 'ضعيفة', none: 'دون إضاءة' };

const surveyFieldHelp = {
  name_ar: 'اكتب اسمًا يساعد الزائر على تمييز النقطة في دليل الحرم.',
  name_en: 'اكتب الاسم المقابل للنقطة بالإنجليزية.',
  survey_source: 'اكتب مرجع المعاينة الذي يستطيع الفريق الرجوع إليه، مثل رقم استمارة فحص الممر.',
  surveyed_by: 'اكتب معرّف فريق المعاينة الذي تريد إظهاره مع الشبكة المنشورة.',
  surveyed_at: 'أدخل وقت المعاينة مع فرق التوقيت. مثال للتنسيق 2026-11-21T09:30:00+03:00.',
  valid_until: 'أدخل نهاية صلاحية المعاينة مع فرق التوقيت. بعد انقضائها يلزم تجديد التحقق قبل استخدام الشبكة للإرشاد.',
  closure_reason: 'اكتب ما يمنع العبور حاليًا، مثل أعمال صيانة عند المدخل، ليعرف الفريق ما ينبغي التحقق منه قبل إعادة الفتح.',
  steps: 'عدّ درجات هذا المقطع. أدخل صفرًا إذا تحققت من خلوّه من الدرج، واترك الحقل فارغًا إذا كان العدد مجهولًا.',
  width_m: 'قس أضيق موضع صالح للمرور وأدخل عرضه بالمتر. إذا كان عرضه 90 سنتيمترًا، أدخل 0.90.',
  incline_pct: 'أدخل أكبر نسبة ميل قستها في المقطع، سواء كان صاعدًا أو نازلًا. مثال على ميل خمسة بالمئة هو 5.',
  step_height_cm: 'قس ارتفاع الدرجة بالسنتيمتر عند وجود سلم. تساعد القيمة في تقييم إمكانية عبور المقطع.',
};

export default function NetworksPage() {
  const [entries, setEntries] = useState<{id: string; name_ar: string; building: {name_ar:string}}[]>([]);
  const [entryError, setEntryError] = useState(false);
  const [records, setRecords] = useState<Snapshot[]>([]);
  const [network, setNetwork] = useState<CampusNetwork | null>(null);
  const [saved, setSaved] = useState<Snapshot | null>(null);
  const [selected, setSelected] = useState('');
  const [start, setStart] = useState('');
  const [goal, setGoal] = useState('');
  const destinations = useMemo(() => network ? campusDestinations(network) : [], [network]);
  const destination = destinations.find(d => d.key === goal)?.target;
  const [profile, setProfile] = useState<RouteType>('wheelchair');
  const [message, setMessage] = useState('');
  const [busy, setBusy] = useState(false);
  const [dirty, setDirty] = useState(false);
  const [drawing, setDrawing] = useState(false);
  const [editorVersion, setEditorVersion] = useState(0);
  const [initialEdge, setInitialEdge] = useState('');
  const [readError, setReadError] = useState('');
  const load = async () => {
    const {data,error}=await supabase.from('campus_networks').select('id,revision,document,is_published').order('updated_at',{ascending:false});
    if(error){setReadError('تعذر تحميل الشبكات المحفوظة. تأكد من تسجيل الدخول وتطبيق ترحيل قاعدة البيانات. يمكنك معاينة ملف محلي الآن.');return;}
    setReadError(''); setRecords(data ?? []);
  };
  useEffect(()=>{
    load();
    supabase.from('navigation_points').select('id,name_ar,building:buildings!inner(name_ar,is_active)')
      .eq('is_active', true).eq('type', 'entrance').eq('building.is_active', true).order('name_ar')
      .returns<typeof entries>().then(({ data, error }) => {
        setEntries(data ?? []);
        setEntryError(!!error);
      });
  },[]);
  const choose = (n: CampusNetwork, record: Snapshot | null, edgeId = '') => {
    setEditorVersion(v => v + 1); setDrawing(false); setInitialEdge(edgeId);
    setNetwork(n);setSaved(record);setDirty(!record);setSelected(edgeId || n.edges.features[0].properties.id);
    setStart(n.nodes.features.find(f=>f.properties.type==='campus_gate')?.properties.id ?? n.nodes.features[0].properties.id);
    setGoal('building:' + n.buildings.features[0].properties.id);setMessage('');
  };
  const reviewed = useRef(false);
  useEffect(() => {
    if (reviewed.current || network || !records.length) return;
    reviewed.current = true;
    const params = new URLSearchParams(window.location.search);
    const id = params.get('network'), edge = params.get('edge');
    if (!id || !edge) return;
    const record = records.find(r => r.id === id);
    if (!record || String(record.revision) !== params.get('revision')) {
      setMessage('تعذّر مطابقة إصدار الشبكة مع البلاغ. راجع الشبكة الحالية يدويًا.');
      return;
    }
    try {
      const document = parseNetwork(record.document);
      if (!document.edges.features.some(e => e.properties.id === edge)) throw new Error();
      choose(document, record, edge);
      setMessage('حُدّد المقطع المذكور في البلاغ بسجل المسح. تحقّق منه ميدانيًا قبل تعديل حالته.');
    } catch { setMessage('لم نعثر على المقطع في الشبكة. راجع البلاغ يدويًا.'); }
  }, [network, records]);
  const importFile = async (file?: File) => {
    if(!file)return;
    try {
      if(file.size>10_000_000)throw new Error('الحد الأقصى للملف 10 ميغابايت.');
      const n=parseNetwork(JSON.parse(await file.text()));
      choose(n,null);
    }catch(e){setMessage(e instanceof Error ? e.message : 'تعذر قراءة الملف.');}
  };
  const preview = useMemo(()=>{
    if(!network)return {path:null as NetworkPath|null,errors:[] as string[],publication:[] as string[]};
    let errors:string[]=[],publication:string[]=[],path:NetworkPath|null=null;
    try {parseNetwork(network);if(destination)path=findNetworkPath(network,start,destination,profile,{simulation:true});}
    catch(e){errors=e instanceof NetworkValidationError?e.issues:[String(e)];}
    try {parseNetwork(network,{live:true});}catch(e){publication=e instanceof NetworkValidationError?e.issues:[String(e)];}
    return {path,errors,publication};
  },[network,start,destination,profile]);
  const feature = network?.edges.features.find(f=>f.properties.id===selected) ?? network?.nodes.features.find(f=>f.properties.id===selected);
  const properties=feature?.properties;
  const isEdge=!!properties && 'from' in properties;
  const patch = (values: Partial<CampusEdge & CampusNode>) => {
    if(!network)return;
    const next=structuredClone(network);
    const f=next.edges.features.find(f=>f.properties.id===selected) ?? next.nodes.features.find(f=>f.properties.id===selected);
    if(f)Object.assign(f.properties,values);
    setNetwork(next);setDirty(true);
  };
  const save = async (publish: boolean, document = network, edgeId = '') => {
    if(!document || busy)return;setBusy(true);setMessage('');
    try {
      const next={...document,revision:saved?saved.revision+1:1};
      parseNetwork(next,{live:publish});
      let result;
      if(saved){result=await supabase.from('campus_networks').update({document:next,revision:next.revision,is_published:publish}).eq('id',saved.id).eq('revision',saved.revision).select('id,revision,document,is_published').maybeSingle();}
      else {result=await supabase.from('campus_networks').insert({id:next.id,document:next,revision:1,is_published:publish}).select('id,revision,document,is_published').single();}
      if(result.error)throw result.error;
      if(!result.data)throw new Error('عدّل مستخدم آخر هذه الشبكة. حمّل أحدث نسخة قبل الحفظ.');
      choose(parseNetwork(result.data.document),result.data,edgeId);await load();setMessage(publish?'تم نشر النسخة الميدانية. ستتوقف الرحلات القديمة عند إعادة التحقق لتستخدم النسخة الجديدة.':'حُفظت المسودة. هذه الشبكة غير متاحة للإرشاد العام.');
    }catch(e){setMessage(e instanceof Error?e.message:(e as {message?:string})?.message ?? 'تعذر الحفظ.');}
    finally{setBusy(false);}
  };
  const saveWalkway = (edge: EdgeFeature) => {
    if (!network) return;
    const features = network.edges.features;
    const exists = features.some(item => item.properties.id === edge.properties.id);
    const edges = exists ? features.map(item => item.properties.id === edge.properties.id ? edge : item) : [...features, edge];
    void save(false, { ...network, edges: { ...network.edges, features: edges } }, edge.properties.id);
  };
  const download = () => {
    if(!network)return;const url=URL.createObjectURL(new Blob([JSON.stringify(network,null,2)],{type:'application/json'}));
    const a=document.createElement('a');a.href=url;a.download=`${network.id}.json`;a.click();URL.revokeObjectURL(url);
  };
  const field = (label:string,key:keyof typeof surveyFieldHelp,value:string|number|null|undefined,kind='text') => <HelpField className="block text-sm font-bold text-slate-700" label={label} help={surveyFieldHelp[key]}>
    <input type={kind} className={inputClass} value={value ?? ''} onChange={e=>patch({[key]:kind==='number'?(e.target.value===''?null:Number(e.target.value)):(e.target.value||null)})} />
  </HelpField>;
  return <div dir="rtl" className="space-y-6">
    <div><p className="text-sm font-bold text-teal-700">المسح والمراجعة</p><h1 className="mt-2 text-3xl font-black text-slate-900">شبكات الحرم</h1>
      <p className="mt-3 max-w-3xl leading-7 text-slate-600">استورد شبكة الممرات، راجع المداخل وأدلة المسح وتعليمات الاتجاهين، ثم انشر النسخة المتحققة. البيانات المصطنعة متاحة للمعاينة فقط.</p></div>
    <div id="walkways" className="flex scroll-mt-4 flex-wrap items-center gap-3 rounded-2xl border border-slate-200 bg-white p-5">
      <HelpField className="font-bold" label="استيراد ملف الشبكة" help="اختر ملف JSON للشبكة لفتح نسخة قابلة للمراجعة. يعرض «تنزيل نموذج الاختبار» مثالًا للتجربة. يبدأ النشر بعد مراجعة البيانات الميدانية.">
              <input aria-label="استيراد ملف الشبكة" type="file" accept=".json,application/json" disabled={busy || drawing} onChange={e=>importFile(e.target.files?.[0])} className="mr-3 text-sm" /></HelpField>
      <a href="/fixtures/campus-network.json" download className="rounded-xl border border-slate-300 px-4 py-3 font-bold text-slate-700">تنزيل نموذج الاختبار المصطنع</a>
      <button onClick={load} className="rounded-xl border border-slate-300 px-4 py-3" disabled={busy}>تحديث المحفوظات</button>
    </div>
    {readError && <p role="alert" className="rounded-xl bg-red-50 p-4 text-red-800">{readError}</p>}
    {message?<p role="alert" className="whitespace-pre-wrap rounded-xl border border-amber-200 bg-amber-50 p-4 text-sm leading-7 text-amber-950">{message}</p>:null}
    {records.length>0?<HelpField className="block max-w-xl font-bold" label="الشبكات المحفوظة" help="اختر اسم الشبكة ورقم إصدارها لتحميل بياناتها في المحرر. احفظ تعديلاتك الحالية أو صدّرها قبل فتح شبكة أخرى.">
              <select className={inputClass} value={saved?.id??''} disabled={busy || drawing} onChange={e=>{
      const r=records.find(r=>r.id===e.target.value);if(r)try{choose(parseNetwork(r.document),r);}catch(error){setMessage(String(error));}
    }}><option value="">اختر شبكة</option>{records.map(r=><option key={r.id} value={r.id}>{r.document.name_ar} · {r.is_published?'منشورة':'مسودة'} · إصدار {r.revision}</option>)}</select></HelpField>:null}
    {network?<>
      <div className="flex flex-wrap items-center justify-between gap-4 rounded-2xl bg-[#12383e] p-5 text-white">
        <div><h2 className="text-xl font-black">{network.name_ar}</h2><p className="mt-2 text-sm">{network.nodes.features.length} نقطة · {network.edges.features.length} مقطع · {network.buildings.features.length} مبانٍ · {network.fixture?'بيانات مصطنعة — ليست موقعًا حقيقيًا':saved?.is_published?'نسخة منشورة':'مسودة ميدانية'}{dirty?' · تغييرات غير محفوظة':''}</p></div>
        <button onClick={download} className="rounded-xl border border-white/40 px-4 py-2">تصدير نسخة للمراجعة</button> <HelpTip title="تصدير الشبكة" text="ينزّل ملف JSON بالبيانات الموجودة في المحرر، بما فيها التعديلات الحالية. يمكنك استيراد الملف لاحقًا للمراجعة." />
      </div>
      {saved && <AdminRecordActions table="campus_networks" record={saved} label={network.name_ar} disabled={busy || drawing} deleteNotice="سيُحذف كامل مخطط الشبكة وستتوقف إتاحته للإرشاد. صدّر نسخة قبل الحذف إذا احتجت الاحتفاظ بها."
        onDeleted={async id => { setRecords(current=>current.filter(record=>record.id!==id)); setNetwork(null);setSaved(null);setDirty(false);setMessage('تم حذف الشبكة.'); }}/ >}
      <fieldset disabled={busy} className="grid gap-4 rounded-xl border bg-white p-4 md:grid-cols-2">{(['name_ar','name_en'] as const).map(key => <label key={key} className="text-sm font-bold">{key==='name_ar'?'اسم الشبكة بالعربية':'اسم الشبكة بالإنجليزية'}<input required className={inputClass} value={network[key]} onChange={event=>{setNetwork(current=>current?{...current,[key]:event.target.value}:current);setDirty(true);}}/></label>)}</fieldset>
      <WalkwayEditor key={editorVersion} initialEdge={initialEdge} network={network} busy={busy} published={!!saved?.is_published}
        onDirty={setDrawing} onSave={saveWalkway} />
      <div className="grid gap-5 rounded-2xl border border-slate-200 bg-white p-5 md:grid-cols-3">
        <HelpField className="font-bold" label="بداية المعاينة" help="اختر النقطة التي تريد تجربة الرحلة منها. يتغير المسار المعروض عند تغيير نقطة البداية.">
              <select className={inputClass} value={start} onChange={e=>setStart(e.target.value)}>{network.nodes.features.map(n=><option key={n.properties.id} value={n.properties.id}>{n.properties.name_ar||n.properties.id}</option>)}</select></HelpField>
        <HelpField className="font-bold" label="وجهة المعاينة" help="اختر المبنى أو بوابة العودة. ابدأ من مدخل المبنى لتجربة الاتجاه العكسي.">
              <select className={inputClass} value={goal} onChange={e=>setGoal(e.target.value)}>{destinations.map(b=><option key={b.key} value={b.key}>{b.name_ar}</option>)}</select></HelpField>
        <HelpField className="font-bold" label="احتياجات المسار" help="جرّب احتياجات المستخدم. خيار الكرسي يتطلب خصائص عبور مناسبة، وخيار التوجيه الصوتي يعتمد على التعليمات المسجلة. قارن النتيجة عند تغيير الاختيار.">
              <select className={inputClass} value={profile} onChange={e=>setProfile(e.target.value as RouteType)}><option value="wheelchair">كرسي متحرك</option><option value="safe_accessible">مهيّأ للكراسي المتحركة والإرشاد الصوتي</option><option value="blind_friendly">مناسب للمكفوفين وضعاف البصر</option><option value="fastest">الأقصر وقد يحتوي على سلالم</option></select></HelpField>
      </div>
      {!preview.errors.length && destination && <JourneySimulator network={network} path={preview.path}
        start={start} destination={destination} profile={profile} onSelect={setSelected} />}
      <fieldset disabled={busy} className="space-y-5 rounded-2xl border border-slate-200 bg-white p-5">
        <h2 className="text-xl font-black">سجل المسح والإغلاق <HelpTip title="سجل المسح والإغلاق" text="اختر المكان أو الممر أولًا. سجّل ما عاينته وتاريخه، ثم حدّث الإتاحة عند حصول تغيير في الموقع." /></h2>
        <HelpField className="block font-bold" label="النقطة أو المقطع" help="النقطة مكان محدد مثل بوابة، والمقطع هو الممر الواصل بين نقطتين. اختر العنصر لتعديل قياساته وحالته.">
              <select className={inputClass} value={selected} onChange={e=>setSelected(e.target.value)}>
          <optgroup label="المقاطع">{network.edges.features.map(e=><option key={e.properties.id} value={e.properties.id}>{e.properties.id} · {e.properties.from} ← {e.properties.to}</option>)}</optgroup>
          <optgroup label="النقاط">{network.nodes.features.map(n=><option key={n.properties.id} value={n.properties.id}>{n.properties.id} · {n.properties.name_ar}</option>)}</optgroup>
        </select></HelpField>
        {properties?<div className="grid gap-4 md:grid-cols-2 lg:grid-cols-3">
          {!isEdge ? <>{field('اسم النقطة بالعربية','name_ar',(properties as CampusNode).name_ar)}{field('اسم النقطة بالإنجليزية','name_en',(properties as CampusNode).name_en)}</> : null}
          {!isEdge && (properties as CampusNode).type === 'building_entrance' &&
            <HelpField className="font-bold" label="مدخل المبنى الداخلي" help="اربط المدخل بنقطة داخلية تحمل ملصق QR بعد التأكد في الموقع من تطابق البابين. لا تربط نقطة واحدة بأكثر من مدخل.">
              <select className={inputClass} disabled={entryError} value={(properties as CampusNode).indoor_point_id ?? ''}
                onChange={e=>patch({ indoor_point_id: e.target.value || null })}>
                <option value="">{entryError ? 'تعذّر تحميل المداخل' : 'دون ربط'}</option>
                {(properties as CampusNode).indoor_point_id && !entries.some(e=>e.id===(properties as CampusNode).indoor_point_id) &&
                  <option value={(properties as CampusNode).indoor_point_id!}>المدخل المرتبط غير متاح</option>}
                {entries.map(entry=><option key={entry.id} value={entry.id}>{entry.building.name_ar} · {entry.name_ar}</option>)}
              </select>
            </HelpField>}
          <HelpField className="font-bold" label="حالة المسح" help="اختر «مرسوم من صورة» للمعلومات المستقاة من الخريطة، و«تمت المعاينة الميدانية» بعد زيارة الموقع وتسجيل المرجع والتاريخ.">
              <select className={inputClass} value={properties.survey_status} onChange={e=>patch({survey_status:e.target.value as CampusNode['survey_status']})}><option value="unknown">غير معروف</option><option value="imagery">مرسوم من صورة</option><option value="verified">تمت المعاينة الميدانية</option></select></HelpField>
          {field('مصدر المسح / رقم الاستمارة','survey_source',properties.survey_source)}
          {field('معرّف فريق المسح (سيظهر مع البيانات المنشورة)','surveyed_by',properties.surveyed_by)}
          {field('تاريخ المسح مع المنطقة الزمنية (ISO)','surveyed_at',properties.surveyed_at)}
          {field('موعد انتهاء صلاحية المراجعة (ISO)','valid_until',properties.valid_until)}
          <HelpField className="font-bold" label="مراجع الصور — كل مرجع في سطر" help="اكتب مرجع كل صورة توثّق هذا العنصر في سطر مستقل، مثل رقم صورة في سجل المعاينة.">
              <textarea className={inputClass} value={properties.photo_refs.join('\n')} onChange={e=>patch({photo_refs:e.target.value ? e.target.value.split('\n').map(s=>s.trim()) : []})}/></HelpField>
          <HelpField className="font-bold" label="الإتاحة الحالية" help="حدّد إن كان يمكن عبور المكان الآن. استعمل «صيانة» أو «مغلق مؤقتًا» عند تعذر المرور، وأعد فتحه بعد التحقق.">
              <select className={inputClass} value={properties.status} onChange={e=>patch({status:e.target.value as CampusNode['status'],closed_at:['closed','maintenance'].includes(e.target.value)?new Date().toISOString():null,closure_reason:e.target.value==='active'?null:properties.closure_reason})}><option value="unknown">لم يتم التحقق</option><option value="active">مفتوح</option><option value="closed">مغلق مؤقتًا</option><option value="maintenance">صيانة</option></select></HelpField>
          {field('سبب الإغلاق أو الصيانة','closure_reason',properties.closure_reason)}
          <HelpField className="font-bold" label="إتاحة الكرسي المتحرك" help="اختر «مهيأ» إذا تحقق الفريق من إمكان العبور. اختر «محدودة» إذا احتاج المستخدم إلى مساعدة، و«غير معروفة» إذا لم تُفحص.">
              <select className={inputClass} value={properties.wheelchair} onChange={e=>patch({wheelchair:e.target.value as CampusNode['wheelchair']})}><option value="unknown">غير معروفة</option><option value="yes">مهيأ</option><option value="limited">محدودة / يحتاج مساعدة</option><option value="no">غير مهيأ</option></select></HelpField>
          {isEdge?(()=>{const e=properties as CampusEdge;return <>
            <label className="flex items-center gap-2 text-sm font-bold"><input type="checkbox" checked={e.oneway} onChange={v=>patch({oneway:v.target.checked})} />ممر باتجاه واحد من البداية إلى النهاية</label>
            {field('عدد درجات السلم — فارغ يعني غير معروف','steps',e.steps,'number')}
            {field('أضيق عرض بالمتر','width_m',e.width_m,'number')}
            {field('أقصى ميل مطلق بالنسبة المئوية','incline_pct',e.incline_pct,'number')}
            {field('ارتفاع الدرجة بالسنتيمتر','step_height_cm',e.step_height_cm,'number')}
            <HelpField className="font-bold" label="السطح" help="اختر مادة أرضية المقطع التي وجدتها في الموقع، مثل البلاط أو الحصى. اتركها غير معروفة إذا لم تُعاين.">
              <select className={inputClass} value={e.surface} onChange={v=>patch({surface:v.target.value})}>{Object.entries(surfaceLabels).map(([value, label]) => <option key={value} value={value}>{label}</option>)}</select></HelpField>
            <HelpField className="font-bold" label="الإضاءة" help="سجّل مستوى الإضاءة الذي عاينه الفريق على طول الممر.">
              <select className={inputClass} value={e.lighting} onChange={v=>patch({lighting:v.target.value as CampusEdge['lighting']})}>{Object.entries(lightingLabels).map(([value, label]) => <option key={value} value={value}>{label}</option>)}</select></HelpField>
            <HelpField className="font-bold" label="الدرابزين" help="سجّل وجود مسند يد على السلم أو غيابه بحسب المعاينة. اختر «غير معروف» عند غياب المعلومة.">
              <select className={inputClass} value={e.handrail===null?'unknown':String(e.handrail)} onChange={v=>patch({handrail:v.target.value==='unknown'?null:v.target.value==='true'})}><option value="unknown">غير معروف</option><option value="true">موجود</option><option value="false">غير موجود</option></select></HelpField>
            {(['guidance_forward','guidance_reverse'] as const).map(key=><div key={key} className="space-y-3 md:col-span-2 lg:col-span-3">
              <p className="font-bold">{key==='guidance_forward'?`تعليمات من ${e.from} إلى ${e.to}`:`تعليمات العودة من ${e.to} إلى ${e.from}${e.oneway?' — غير مستخدمة لأن المقطع باتجاه واحد':''}`}</p>
              <HelpTip title={key === 'guidance_forward' ? 'تعليمات الذهاب' : 'تعليمات العودة'} text="قف عند بداية الاتجاه المقصود واكتب الانعطافات والمعالم بترتيب مرور الماشي بها. في العودة يتبدّل موضع المعالم بالنسبة إليه." />
              <p className="text-sm text-slate-500">سجّل التحذيرات قبل العائق، والانعطافات والمعالم بالنسبة لهذا الاتجاه. لا تنسخ يمين ويسار من الاتجاه الآخر.</p>
              {(['ar','en'] as const).map(lang=><label className="block text-sm" key={lang}>{lang==='ar'?'العربية':'English'}<textarea className={inputClass} dir={lang==='ar'?'rtl':'ltr'} value={e[key]?.[`instruction_${lang}`]??''} onChange={v=>patch({[key]:{instruction_ar:e[key]?.instruction_ar??'',instruction_en:e[key]?.instruction_en??'',[`instruction_${lang}`]:v.target.value}})} /></label>)}
            </div>)}
          </>})():null}
        </div>:null}
      </fieldset>
      <section className="rounded-2xl border border-slate-200 bg-white p-5">
        <h2 className="text-xl font-black">مراجعة قبل النشر <HelpTip title="مراجعة قبل النشر" text="افتح قائمة المشكلات لمعرفة الحقول التي تحتاج إلى تصحيح. تحقّق من صلاحية المعاينات والتعليمات في اتجاهي السير قبل النشر." /></h2>
        <p className="my-3 text-slate-600">يلزم مسح موثّق وساري لكل نقطة ومقطع، وقياسات مكتملة وتعليمات باللغتين لكل اتجاه مسموح. إعادة فتح مقطع مغلق تتم يدويًا بعد التحقق.</p>
        {drawing && <p className="my-2 text-sm text-teal-800">احفظ رسم الممر في المسودة أو ألغِ تعديلاته لإكمال مراجعة الشبكة.</p>}
        <details open={preview.errors.length>0}><summary className="cursor-pointer font-bold">{preview.errors.length} مشكلة في بنية البيانات · {preview.publication.length} مانع للنشر</summary>
          <ul dir="ltr" className="my-4 max-h-64 list-inside list-disc overflow-auto text-left text-sm leading-6 text-amber-900">{Array.from(new Set([...preview.errors,...preview.publication])).map(e=><li key={e}>{e}</li>)}</ul>
        </details>
        <div className="mt-5 flex flex-wrap gap-3">
          <button className={buttonClass} disabled={busy||drawing||preview.errors.length>0} onClick={()=>save(false)}>حفظ مسودة{saved?.is_published?' وسحب الشبكة من الإرشاد':''}</button> <HelpTip title="حفظ مسودة" text="يحفظ التغييرات للمراجعة داخل الإدارة. إذا كانت الشبكة منشورة، فإن حفظها مسودة يسحبها من الإرشاد العام." />
          <button className={buttonClass} disabled={busy||drawing||preview.publication.length>0} onClick={()=>save(true)}>{saved?.is_published?'نشر التحديث':'نشر الشبكة المتحققة'}</button> <HelpTip title="نشر الشبكة" text="يتيح الإصدار المتحقق منه للإرشاد في التطبيق. يحتاج مستخدمو الإصدار السابق إلى إعادة حساب المسار عند التحقق من التحديث." />
        </div>
      </section>
    </>:<div className="rounded-2xl border border-dashed border-slate-300 p-10 text-center text-slate-500">اختر شبكة محفوظة أو استورد ملف شبكة الحرم الذي يحتوي على المداخل ونقاط المشي، ثم ارسم الممر بينها.</div>}
  </div>;
}
