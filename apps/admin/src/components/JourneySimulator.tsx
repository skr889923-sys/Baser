'use client';

import { useEffect, useMemo, useRef, useState } from 'react';
import { ChevronLeft, ChevronRight, Volume2, Square } from 'lucide-react';
import { findNetworkPath, metersAr, previewCoverage, traversalInstruction } from '@baser/navigation';
import type { CampusNetwork, Destination, NetworkPath } from '@baser/navigation';
import type { RouteType } from '@baser/types';
import NetworkDiagram from './NetworkDiagram';

type Props = {
  network: CampusNetwork;
  start: string;
  destination: Destination;
  profile: RouteType;
  path: NetworkPath | null;
  onSelect: (id: string) => void;
};

const button = 'inline-flex items-center justify-center gap-2 rounded-xl border border-slate-300 px-4 py-3 font-bold disabled:opacity-40';

export default function JourneySimulator(props: Props) {
  const { network, start, destination, profile, path, onSelect } = props;
  const [closure, setClosure] = useState<{ path: NetworkPath; edge: string }>();
  const blocked = closure?.path === path ? closure?.edge : undefined;
  const preview = useMemo(() => {
    if (!blocked) return network;
    // Local copy only. Never pass the simulated closure to the editor or save operation.
    const edges = network.edges.features.map(edge => edge.properties.id !== blocked ? edge : {
      ...edge, properties: { ...edge.properties, status: 'closed' as const,
        closure_reason: 'محاكاة', closed_at: new Date().toISOString() },
    });
    return { ...network, edges: { ...network.edges, features: edges } };
  }, [network, blocked]);
  const route = useMemo(() => blocked
    ? findNetworkPath(preview, start, destination, profile, { simulation: true })
    : path, [preview, path, blocked, start, destination, profile]);
  const missing = useMemo(() => previewCoverage(preview, start, profile), [preview, start, profile]);
  const [cursor, setCursor] = useState({ route, index: 0 });
  const index = cursor.route === route ? cursor.index : 0;
  const leg = route?.legs[index];
  const [lang, setLang] = useState<'ar' | 'en'>('ar');
  const [audio, setAudio] = useState('');
  const speaking = useRef<SpeechSynthesisUtterance | null>(null);
  function silence() {
    if (!speaking.current) return;
    speaking.current = null;
    window.speechSynthesis.cancel();
  }
  useEffect(() => {
    setAudio('');
    return silence;
  }, [route, index, lang]);
  const instruction = leg ? traversalInstruction(leg, lang) : '';
  function listen() {
    silence();
    try {
      const utterance = new SpeechSynthesisUtterance(instruction);
      utterance.lang = lang === 'ar' ? 'ar-SA' : 'en-US';
      speaking.current = utterance;
      const finish = (message: string) => {
        if (speaking.current !== utterance) return;
        speaking.current = null;
        setAudio(message);
      };
      utterance.onend = () => finish('');
      utterance.onerror = () => finish('تعذّر النطق. تحقّق من توفر صوت للغة المختارة.');
      setAudio('جارٍ النطق…');
      window.speechSynthesis.speak(utterance);
    } catch {
      speaking.current = null;
      setAudio('النطق غير متاح في هذا المتصفح.');
    }
  }
  return <section aria-label="محاكي رحلة الطالب" className="space-y-4 rounded-2xl border bg-white p-5 text-slate-900">
    <div className="flex flex-wrap items-center justify-between gap-2">
      <h2 className="text-xl font-black">محاكي رحلة الطالب</h2>
      <span className="rounded-lg bg-teal-50 px-3 py-2 font-bold text-teal-900">معاينة محلية فقط</span>
    </div>
    <p className="text-sm text-slate-600">جرّب التعليمات بصوت المتصفح. إغلاق الممر هنا لا يغيّر الشبكة المحفوظة.</p>
    <div className="grid items-start gap-4 xl:grid-cols-2">
      <NetworkDiagram network={preview} path={route} selected={leg?.edge.properties.id ?? ''} onSelect={onSelect}/>
      <div className="min-w-0 space-y-4">
        {blocked && <div className="rounded-xl bg-amber-50 p-3 text-amber-950">
          <p>إغلاق تجريبي للمقطع <bdi>{blocked}</bdi> {route && '· تم حساب البديل من البداية'}</p>
          <button className="mt-2 font-bold underline" onClick={() => setClosure(undefined)}>استعادة المسار الأصلي</button>
        </div>}
        {route && leg ? <>
          <div aria-live="polite" className="space-y-3">
            <p className="font-bold text-teal-800">{metersAr(route.distance_m)} · الوجهة {route.legs.at(-1)?.to.properties.name_ar}</p>
            <progress className="w-full accent-teal-700" aria-label="تقدّم المحاكاة" max={route.legs.length} value={index+1}/>
            <p>الخطوة {index+1} من {route.legs.length} · {metersAr(leg.edge.properties.length_m)}</p>
            <h3 className="font-bold">{leg.from.properties.name_ar} ← {leg.to.properties.name_ar}</h3>
            <p className="rounded-xl bg-slate-100 p-4 text-lg font-bold leading-8" dir={lang==='ar'?'rtl':'ltr'} lang={lang}>{instruction}</p>
            {!!leg.edge.properties.hazards_ar.length && <p className="text-amber-900">تنبيهات المسح · {leg.edge.properties.hazards_ar.join('، ')}</p>}
          </div>
          <div className="flex flex-wrap gap-2">
            <button className={button} disabled={!index} onClick={() => setCursor({route,index:index-1})}><ChevronRight size={18}/>السابق</button>
            <button className={button+' bg-teal-900 text-white'} disabled={index===route.legs.length-1} onClick={() => setCursor({route,index:index+1})}>التالي<ChevronLeft size={18}/></button>
            <button className={button} onClick={() => speaking.current ? (silence(), setAudio('')) : listen()}>
              {speaking.current ? <><Square size={16}/>إيقاف</> : <><Volume2 size={18}/>استمع</>}
            </button>
            <select className="rounded-xl border p-2" aria-label="لغة التعليمات" value={lang} onChange={e=>setLang(e.target.value==='ar'?'ar':'en')}>
              <option value="ar">العربية</option><option value="en">English</option>
            </select>
          </div>
          <p role="status">{audio}</p>
          <div className="flex flex-wrap gap-4 text-sm font-bold underline">
            {!blocked && path && <button onClick={() => setClosure({path,edge:leg.edge.properties.id})}>جرّب إغلاق هذا المقطع</button>}
            <button onClick={() => onSelect(leg.edge.properties.id)}>حدّد المقطع في سجل المسح</button>
          </div>
        </> : <p role="status">{route ? 'أنت عند الوجهة بالفعل.' : 'لا يوجد مسار مطابق. راجع الممرات والمداخل وقياسات الإتاحة.'}</p>}
      </div>
    </div>
    <p className="border-t pt-3 text-sm leading-7" aria-live="polite">من البداية المحددة ووفق احتياجات المسار، يمكن الوصول إلى {preview.buildings.features.length - missing.length} من {preview.buildings.features.length} مبانٍ.
      {missing.length > 0 && <span className="font-bold text-amber-900"> لا يوجد مسار إلى {missing.map(b=>b.name_ar).join('، ')}.</span>}</p>
    {route && route.legs.length > 0 && <details><summary className="cursor-pointer font-bold">كل التعليمات</summary>
      <ol dir={lang==='ar'?'rtl':'ltr'} lang={lang} className="mt-3 list-inside list-decimal space-y-2">{route.legs.map((l,i)=><li key={i}>{traversalInstruction(l, lang)}</li>)}</ol>
    </details>}
  </section>;
}
