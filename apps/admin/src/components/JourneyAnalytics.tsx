'use client';
import { useEffect, useState } from 'react';
import { BarChart, Bar, CartesianGrid, ResponsiveContainer, XAxis, YAxis, Tooltip } from 'recharts';
import { supabase } from '@/lib/supabase';
import { summarizeJourneys, type JourneyDay } from '@/lib/journey-metrics';

export default function JourneyAnalytics({ revision }: {revision: number}) {
  const [days, setDays] = useState(7);
  const [mode, setMode] = useState<'all' | JourneyDay['mode']>('all');
  const [rows, setRows] = useState<JourneyDay[] | null>();
  useEffect(() => {
    const controller = new AbortController();
    setRows(undefined);
    async function read() {
      try {
        const response = await supabase.rpc('journey_summary',{period_days:days}).abortSignal(controller.signal);
        if (!controller.signal.aborted) setRows(response.error ? null : response.data);
      } catch { if (!controller.signal.aborted) setRows(null); }
    }
    void read();
    return () => controller.abort();
  }, [days,revision]);
  const result = summarizeJourneys(rows ?? [],days,mode);
  const select = 'min-h-11 rounded-xl border border-slate-300 bg-white px-3 text-sm font-bold';
  return <section className="surface-panel space-y-5" aria-label="تحليلات الرحلات">
    <header className="flex flex-wrap items-center justify-between gap-4">
      <div><p className="eyebrow-label">نتائج الإرشاد</p><h2 className="mt-1 text-xl font-black text-slate-950">تحليلات الرحلات</h2></div>
      <div className="flex flex-wrap gap-2">
        <select aria-label="نوع الإرشاد" className={select} value={mode} onChange={e=>setMode(e.target.value as typeof mode)}>
          <option value="all">كل الرحلات</option><option value="campus">بين المباني</option><option value="indoor">داخل المبنى</option>
        </select>
        <select aria-label="فترة التحليل" className={select} value={days} onChange={e=>setDays(Number(e.target.value))}>
          {[7,30,90].map(d=><option value={d} key={d}>آخر {d} {d===7?'أيام':'يومًا'}</option>)}
        </select>
      </div>
    </header>
    {!rows || !result.total ? <p className="rounded-xl bg-slate-50 p-5 text-sm" role="status">{rows === undefined ? 'نحمّل نتائج الرحلات…' : rows === null ? 'تعذّر تحميل التحليلات. تحقّق من الصلاحية وتحديث قاعدة البيانات ثم حدّث الصفحة.' : 'لم تصل نتائج رحلات ضمن هذه الفترة والتصفية.'}</p> : <>
      <dl className="grid grid-cols-2 gap-3 lg:grid-cols-4">
        {[['النتائج المسجّلة',result.total],['وصول مؤكّد',result.arrived],['نسبة الوصول',result.rate+'٪'],
          ['متوسط زمن الوصول',result.averageSeconds === null ? '—' : result.averageSeconds+' ث']].map(([label,value])=>
          <div key={label} className="rounded-2xl bg-[#eff7f6] p-4"><dt className="text-xs font-bold text-teal-900">{label}</dt>
            <dd className="mt-2 text-2xl font-black tabular-nums text-slate-950">{value}</dd></div>)}
      </dl>
      <div className="flex flex-wrap gap-5 text-sm font-bold"><span className="text-teal-800">● وصول مؤكّد</span><span className="text-amber-800">● توقّف أو إلغاء</span></div>
      <div className="h-52" dir="ltr">
        <ResponsiveContainer width="100%" height="100%"><BarChart data={result.series} margin={{left:-25,right:8}}>
          <CartesianGrid vertical={false} strokeDasharray="3 5" stroke="#dce6e9"/>
          <XAxis dataKey="day" tickFormatter={value=>value.slice(5)} minTickGap={20} fontSize={11}/>
          <YAxis allowDecimals={false} fontSize={12}/><Tooltip contentStyle={{direction:'rtl',borderRadius:12}}/>
          <Bar name="وصول" dataKey="arrived" fill="#16746b" stackId="outcome" maxBarSize={40}/>
          <Bar name="توقّف" dataKey="stopped" fill="#d49333" stackId="outcome" maxBarSize={40}/>
        </BarChart></ResponsiveContainer>
      </div>
      <p className="text-sm font-bold leading-7">إلغاء {result.cancelled} · توقّف للتحقق من الموقع {result.location} · تعذّر تأكيد المسار {result.availability} · متوسط رقم الخطوة الأخيرة {result.meanFinalStep}</p>
    </>}
    <p className="text-xs leading-6 text-slate-600">تشمل النتائج المرسلة بموافقة المستخدم فقط. يُحتسب كل جزء داخلي أو خارجي على حدة بحسب يوم الاستلام بتوقيت UTC. نسبة الوصول هي عدد تأكيدات الوصول من مجموع النتائج المستلمة. إغلاق التطبيق قبل الإرسال قد يستبعد الرحلة.</p>
  </section>;
}
