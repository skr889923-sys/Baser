'use client';

import { HelpTip } from '@/components/AdminHelp';
import React, { useEffect, useState } from 'react';
import { supabase } from '@/lib/supabase';
import {
  Bar,
  BarChart,
  CartesianGrid,
  Line,
  LineChart,
  ResponsiveContainer,
  Tooltip,
  XAxis,
  YAxis,
} from 'recharts';

const tooltipStyle = {
  borderRadius: 14,
  border: '1px solid #d8e2e7',
  boxShadow: '0 18px 40px rgba(15, 35, 42, 0.12)',
  direction: 'rtl' as const,
  fontSize: 12,
  fontWeight: 700,
};

export default function DashboardCharts({ revision }: { revision: number }) {
  const [history, setHistory] = useState<{ day: string; scans: number }[] | null>(null);
  const [popular, setPopular] = useState<{ name: string; scans: number }[] | null>(null);
  const [loading, setLoading] = useState(true);
  useEffect(() => {
    let current = true;
    setLoading(true);
    const today = new Date();
    today.setHours(0, 0, 0, 0);
    const historyQuery = Promise.all(Array.from({ length: 7 }, async (_, index) => {
      const start = new Date(today);
      start.setDate(start.getDate() - 6 + index);
      const end = new Date(start);
      end.setDate(end.getDate() + 1);
      const { count, error } = await supabase.from('qr_scan_logs').select('id', { count: 'exact', head: true })
        .gte('scanned_at', start.toISOString()).lt('scanned_at', end.toISOString());
      if (error || count === null) throw new Error();
      return { day: start.toLocaleDateString('ar-SA', { weekday: 'short' }), scans: count };
    }));
    const popularQuery = supabase.from('qr_codes').select('id,code_content,scan_count,point:navigation_points(name_ar)')
      .gt('scan_count', 0).order('scan_count', { ascending: false }).limit(5)
      .returns<{ id: string; code_content: string; scan_count: number; point: { name_ar: string } | null }[]>();
    Promise.allSettled([historyQuery, popularQuery]).then(([week, top]) => {
      if (!current) return;
      setHistory(week.status === 'fulfilled' ? week.value : null);
      setPopular(top.status === 'fulfilled' && !top.value.error ? (top.value.data || []).map(row => ({
        name: row.point?.name_ar || row.code_content, scans: row.scan_count,
      })) : null);
      setLoading(false);
    });
    return () => { current = false; };
  }, [revision]);
  const empty = (available: boolean) => <p className="py-7 text-sm text-slate-600" role="status">{loading ? 'جارٍ تحميل النشاط…' : available ? 'لا توجد عمليات مسح مسجّلة.' : 'تعذر تحميل بيانات المسح.'}</p>;
  return (
    <section className="grid grid-cols-1 gap-5 xl:grid-cols-5" aria-label="مؤشرات مسح رموز المواقع">
      <article className="surface-panel xl:col-span-3">
        <div className="mb-6 flex items-start justify-between gap-4">
          <div>
            <p className="eyebrow-label">نشاط المسح</p>
            <h2 className="mt-2 text-lg font-black tracking-tight text-slate-950">مسوحات رموز QR خلال الأسبوع <HelpTip title="مسوحات رموز QR خلال الأسبوع" text="تجمع اللوحة عمليات المسح المسجلة في كل يوم من آخر سبعة أيام. قد يشمل اليوم عدة عمليات مسح للشخص نفسه." /></h2>
          </div>

        </div>
        {!loading && history?.some(row => row.scans > 0) ? <div className="h-72" dir="ltr">
          <ResponsiveContainer width="100%" height="100%">
            <LineChart data={history!} margin={{ top: 8, right: 10, left: -18, bottom: 0 }}>
              <CartesianGrid strokeDasharray="4 7" stroke="#dce6e9" vertical={false} />
              <XAxis dataKey="day" stroke="#70878f" tickLine={false} axisLine={false} fontSize={12} />
              <YAxis stroke="#70878f" tickLine={false} axisLine={false} fontSize={12} />
              <Tooltip contentStyle={tooltipStyle} cursor={{ stroke: '#75bdb7', strokeDasharray: '4 4' }} />
              <Line
                type="monotone"
                dataKey="scans"
                name="عمليات المسح"
                stroke="#23887f"
                strokeWidth={3}
                dot={{ r: 4, fill: '#f8fbfb', strokeWidth: 2 }}
                activeDot={{ r: 6, fill: '#23887f' }}
                animationDuration={550}
              />
            </LineChart>
          </ResponsiveContainer>
        </div> : empty(history !== null)}
      </article>

      <article className="surface-panel xl:col-span-2">
        <div className="mb-6">
          <p className="eyebrow-label">سجل الملصقات</p>
          <h2 className="mt-2 text-lg font-black tracking-tight text-slate-950">الملصقات الأكثر مسحًا <HelpTip title="الملصقات الأكثر مسحًا" text="يعرض الرسم حتى خمسة ملصقات لها أكبر عدد تراكمي من عمليات المسح المسجلة، مع اسم النقطة المرتبطة بكل ملصق." /></h2>
        </div>
        {!loading && popular?.length ? <div className="h-72" dir="ltr">
          <ResponsiveContainer width="100%" height="100%">
            <BarChart data={popular!} layout="vertical" margin={{ top: 0, right: 12, left: 18, bottom: 0 }}>
              <CartesianGrid strokeDasharray="4 7" stroke="#e2eaed" horizontal={false} />
              <XAxis type="number" stroke="#70878f" tickLine={false} axisLine={false} fontSize={11} />
              <YAxis
                type="category"
                dataKey="name"
                width={88}
                stroke="#526971"
                tickLine={false}
                axisLine={false}
                fontSize={11}
              />
              <Tooltip contentStyle={tooltipStyle} cursor={{ fill: '#eef6f5' }} />
              <Bar
                dataKey="scans"
                name="عمليات المسح"
                fill="#75bdb7"
                radius={[0, 8, 8, 0]}
                barSize={20}
                animationDuration={550}
              />
            </BarChart>
          </ResponsiveContainer>
        </div> : empty(popular !== null)}
      </article>
    </section>
  );
}
