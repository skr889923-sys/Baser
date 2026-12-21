'use client';

import { HelpTip } from '@/components/AdminHelp';
import { useEffect, useState } from 'react';
import Link from 'next/link';
import { ArrowUpLeft, Building2, MapPinned, QrCode, RefreshCw, Route, Siren, TriangleAlert } from 'lucide-react';
import { useAdminRole } from '@/components/AdminRoleContext';
import JourneyAnalytics from '@/components/JourneyAnalytics';
import DashboardCharts from '@/components/DashboardCharts';
import { canAccessPage } from '@/lib/admin-access';
import { supabase } from '@/lib/supabase';

const metrics = [
  { href: '/buildings', table: 'buildings', label: 'المباني المسجلة', help: 'يشمل العدد سجلات المباني التي يستطيع حسابك قراءتها. افتح البطاقة لمراجعة موقع كل مبنى وحالة ظهوره.', icon: Building2 },
  { href: '/points', table: 'navigation_points', label: 'النقاط الملاحية', help: 'يشمل العدد نقاط الدليل التي يستطيع حسابك قراءتها. افتح البطاقة لتصفية النقاط حسب المبنى ومراجعة حالتها.', icon: MapPinned },
  { href: '/routes', table: 'routes', label: 'المسارات النشطة', help: 'يُحسب المسار هنا إذا كانت حالته نشطة. عند طلب رحلة يتحقق التطبيق أيضًا من اكتمال الخطوات وملاءمتها لاحتياجات المستخدم.', icon: Route, statuses: ['active'] },
  { href: '/emergency', table: 'emergency_requests', label: 'طلبات المساعدة المفتوحة', help: 'يشمل الطلبات الجديدة وما تم استلامه أو الوصول إلى صاحبه حتى إغلاق الطلب أو إلغائه.', icon: Siren, statuses: ['new', 'contacted', 'arrived'] },
  { href: '/reports', table: 'reports', label: 'البلاغات المفتوحة', help: 'يشمل البلاغات الجديدة والتي ما زالت قيد المعالجة. افتح البطاقة لمراجعة تفاصيلها.', icon: TriangleAlert, statuses: ['new', 'investigating'] },
];

const shortcuts = [
  { href: '/maps', label: 'افتح محرر الخريطة', icon: MapPinned },
  { href: '/qrs', label: 'جهّز ملصقات المواقع', icon: QrCode },
  { href: '/emergency', label: 'افتح غرفة الاستجابة', icon: Siren },
  { href: '/reports', label: 'راجع بلاغات العوائق', icon: TriangleAlert },
];

export default function DashboardPage() {
  const { role } = useAdminRole();
  const [revision, setRevision] = useState(0);
  const [counts, setCounts] = useState<Record<string, number | null>>({});
  const [loading, setLoading] = useState(true);
  useEffect(() => {
    let current = true;
    setLoading(true);
    setCounts({});
    const visible = metrics.filter(metric => canAccessPage(role, metric.href));
    Promise.all(visible.map(async metric => {
      let query = supabase.from(metric.table).select('id', { count: 'exact', head: true });
      if (metric.statuses) query = query.in('status', metric.statuses);
      try {
        const { count, error } = await query;
        return [metric.table, error ? null : count] as const;
      } catch {
        return [metric.table, null] as const;
      }
    })).then(result => { if (current) setCounts(Object.fromEntries(result)); })
      .finally(() => { if (current) setLoading(false); });
    return () => { current = false; };
  }, [role, revision]);

  return <div className="space-y-6">
    <section className="console-hero">
      <h2 className="relative text-3xl font-black text-white">نظرة عامة على الحرم</h2>
      <p className="relative mt-3 text-sm font-semibold text-slate-300">تابع بيانات الملاحة والطلبات المفتوحة ضمن صلاحيات حسابك.</p>
    </section>
    <div className="flex items-center justify-between gap-4">
      <h2 className="text-xl font-black text-slate-950">ملخص التشغيل</h2>
      <button className="secondary-action" disabled={loading} onClick={() => setRevision(value => value + 1)}>
        <RefreshCw className="h-4 w-4" /> تحديث البيانات
      </button>
    </div>
    {Object.values(counts).some(value => value === null) && <p role="alert" className="rounded-xl bg-amber-50 p-4 text-amber-900">تعذر تحميل بعض المؤشرات. حدّث البيانات للمحاولة مجددًا.</p>}
    <section className="grid gap-4 sm:grid-cols-2 xl:grid-cols-3" aria-label="مؤشرات التشغيل" aria-busy={loading}>
      {metrics.filter(metric => canAccessPage(role, metric.href)).map(({href, table, label, help, icon: Icon}) =>
        <article key={table} className="metric-panel">
          <span className="metric-icon bg-[#e5f3f1] text-[#176d66]"><Icon className="h-5 w-5" /></span>
          <Link href={href} className="min-w-0 flex-1">
            <p className="text-sm font-bold text-slate-600">{label}</p>
            <p className="mt-2 text-3xl font-black text-slate-950">{loading ? '…' : counts[table] ?? 'غير متاح'}</p>
          </Link>
          <HelpTip title={label} text={help} />
        </article>)}
    </section>
    {role && ['super_admin', 'university_admin', 'support_agent'].includes(role) && <><JourneyAnalytics revision={revision} /><DashboardCharts revision={revision} /></>}
    <section className="surface-panel">
      <h2 className="mb-4 text-lg font-black">اختصارات العمل</h2>
      <div className="grid gap-2 md:grid-cols-2">{shortcuts.filter(action => canAccessPage(role, action.href)).map(({href, label, icon: Icon}) =>
        <Link key={href} href={href} className="quick-action"><Icon className="h-5 w-5" /><span className="flex-1">{label}</span><ArrowUpLeft className="h-4 w-4" /></Link>
      )}</div>
    </section>
  </div>;
}
