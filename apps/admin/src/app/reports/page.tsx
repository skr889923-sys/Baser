'use client';

import Link from 'next/link';
import { readSegmentReference } from '@baser/navigation';
import { useAdminRole } from '@/components/AdminRoleContext';
import { canAccessPage } from '@/lib/admin-access';
import { HelpTip } from '@/components/AdminHelp';
import React, { useEffect, useMemo, useRef, useState } from 'react';
import { saveRequestStatus } from '@/lib/request-status';
import { supabase } from '@/lib/supabase';
import AdminRecordActions from '@/components/AdminRecordActions';
import { Building, NavigationPoint, Report, ReportStatus, ReportType } from '@baser/types';

const reportTypeLabel: Record<ReportType, string> = {
  obstacle: 'عائق في الممر',
  closed_door: 'باب مغلق',
  broken_elevator: 'مصعد متعطل',
  maintenance_work: 'أعمال صيانة',
  crowded: 'ازدحام',
  qr_issue: 'مشكلة في رمز الموقع',
  routing_issue: 'مشكلة في المسار',
};

const statusLabel: Record<ReportStatus, string> = {
  new: 'جديد',
  investigating: 'قيد المعالجة',
  resolved: 'تم الحل',
  rejected: 'مرفوض',
};

function reportTitle(report: Report) {
  // Older clients put the raw report type in the title.
  const { title, report_type: type } = report;
  if (!title || title === `بلاغ عائق: ${type}` || title === `Obstacle report: ${type}`) return reportTypeLabel[type];
  return title;
}

function SegmentLink({ description }: { description: string }) {
  const { role } = useAdminRole();
  const reference = readSegmentReference(description);
  if (!reference || !canAccessPage(role, '/networks')) return null;
  return <Link className="font-bold text-teal-800 underline" href={{pathname:'/networks',query:reference}}>مراجعة المقطع المذكور في البلاغ</Link>;
}

export default function ReportsPage() {
  const [reports, setReports] = useState<Report[]>([]);
  const [points, setPoints] = useState<Pick<NavigationPoint, 'id' | 'name_ar'>[]>([]);
  const [buildings, setBuildings] = useState<Pick<Building, 'id' | 'name_ar'>[]>([]);
  const [activeFilter, setActiveFilter] = useState<'all' | ReportStatus>('all');
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState('');
  const [saving, setSaving] = useState(false);
  const writing = useRef(false);
  const request = useRef(0);
  const [readError, setReadError] = useState('');

  const pointsById = useMemo(() => Object.fromEntries(points.map(point => [point.id, point])), [points]);
  const buildingsById = useMemo(() => Object.fromEntries(buildings.map(building => [building.id, building])), [buildings]);

  const fetchData = async () => {
    setLoading(true);
    const id = ++request.current;
    const [reportRows, pointRows, buildingRows] = await Promise.allSettled([
      supabase.from('reports').select('*').order('created_at', { ascending: false }),
      supabase.from('navigation_points').select('id,name_ar'),
      supabase.from('buildings').select('id,name_ar'),
    ]);
    if (id !== request.current) return;
    const reportsOk = reportRows.status === 'fulfilled' && !reportRows.value.error;
    const pointsOk = pointRows.status === 'fulfilled' && !pointRows.value.error;
    const buildingsOk = buildingRows.status === 'fulfilled' && !buildingRows.value.error;
    if (reportsOk) setReports(reportRows.value.data || []);
    setPoints(pointsOk ? pointRows.value.data || [] : []);
    setBuildings(buildingsOk ? buildingRows.value.data || [] : []);
    setReadError(!reportsOk ? 'تعذر تحميل البلاغات. حدّث البيانات للتحقق من القائمة.'
      : !pointsOk || !buildingsOk ? 'تعذر تحميل بعض أسماء المواقع المرتبطة بالبلاغات. يمكنك تحديث البيانات.' : '');
    setError('');
    setLoading(false);
  };

  useEffect(() => { void fetchData(); return () => { request.current++; }; }, []);

  const updateStatus = async (id: string, status: ReportStatus) => {
    const previous = reports.find(report => report.id === id);
    if (writing.current || !previous) return;
    writing.current = true;
    setSaving(true); setError('');
    try {
      const saved = await saveRequestStatus(supabase, 'reports', id, previous.status, status);
      setReports(items => items.map(report => report.id === id ? saved as Report : report));
    } catch (cause) { setError(cause instanceof Error ? cause.message : 'تعذر تأكيد التحديث.'); }
    finally { writing.current = false; setSaving(false); }
  };

  const filteredReports = reports.filter(report => activeFilter === 'all' || report.status === activeFilter);

  const getReportLocation = (report: Report) => {
    const point = report.navigation_point_id ? pointsById[report.navigation_point_id] : null;
    const building = report.building_id ? buildingsById[report.building_id] : null;

    if (point?.name_ar && building?.name_ar) return `${point.name_ar} - ${building.name_ar}`;
    if (point?.name_ar) return point.name_ar;
    if (building?.name_ar) return building.name_ar;
    if (report.latitude != null && report.longitude != null) return `${report.latitude.toFixed(5)}, ${report.longitude.toFixed(5)}`;
    return report.building_id || report.navigation_point_id ? 'اسم الموقع غير متاح' : 'غير محدد';
  };

  return (
    <div className="space-y-6">
      {readError && <p role="alert" className="rounded-xl bg-amber-50 p-4 text-amber-900">{readError}</p>}
      {error ? <p role="alert" className="rounded-xl bg-red-50 p-4 text-red-800">{error}</p> : null}
      <div className="flex items-center justify-between">
        <div>
          <h3 className="text-2xl font-bold text-slate-800">بلاغات العوائق والمخاطر</h3>
          <p className="text-sm text-slate-500 mt-1">مراجعة بلاغات الطلاب والزوار الميدانية وتحديث حالتها لفريق الصيانة والأمن.</p>
        </div>
        <button onClick={fetchData} disabled={loading || saving} className="bg-white border border-slate-200 text-slate-700 font-bold px-4 py-2 rounded-xl text-sm hover:bg-slate-50">
          تحديث البيانات
        </button>
      </div>

      <div className="flex flex-wrap items-center gap-2 border-b border-slate-200 pb-3">
        {[
          { key: 'all', label: 'الكل' },
          { key: 'new', label: 'جديد' },
          { key: 'investigating', label: 'قيد المعالجة' },
          { key: 'resolved', label: 'تم الحل' },
          { key: 'rejected', label: 'مرفوض' },
        ].map(filter => (
          <button
            key={filter.key}
            onClick={() => setActiveFilter(filter.key as 'all' | ReportStatus)}
            className={`px-4 py-2 rounded-xl text-sm font-bold transition-all ${activeFilter === filter.key ? 'bg-sky-600 text-white shadow-sm' : 'text-slate-500 hover:bg-slate-100'}`}
          >
            {filter.label}
          </button>
        ))}
      </div> <HelpTip title="تصفية البلاغات" text="اختر حالة لعرض البلاغات التي تحملها. «قيد المعالجة» تعني أن الفريق يتابع العائق، و«الكل» يعيد عرض جميع الحالات." />

      <div className="grid grid-cols-1 gap-4">
        {loading ? (
          <div className="text-center py-20 bg-white rounded-2xl border border-slate-200 text-slate-500">جارٍ تحميل البلاغات…</div>
        ) : filteredReports.length > 0 ? (
          filteredReports.map(report => (
            <div key={report.id} className="bg-white p-6 rounded-2xl shadow-sm border border-slate-200 flex flex-col md:flex-row md:items-center justify-between gap-6">
              <div className="space-y-3 flex-1">
                <div className="flex items-center gap-3">
                  <span className={`text-xs font-bold px-3 py-1 rounded-full ${
                    report.status === 'new' ? 'bg-red-50 text-red-700 border border-red-200' :
                    report.status === 'investigating' ? 'bg-amber-50 text-amber-700 border border-amber-200' :
                    report.status === 'resolved' ? 'bg-green-50 text-green-700 border border-green-200' :
                    'bg-slate-100 text-slate-600 border border-slate-200'
                  }`}>
                    {statusLabel[report.status]}
                  </span>
                  <span className="text-xs text-slate-400 font-semibold">
                    {new Date(report.created_at).toLocaleString('ar-SA')}
                  </span>
                </div>
                <h4 className="text-lg font-bold text-slate-800">{reportTitle(report)}</h4>
                <p className="text-sm text-slate-600 leading-6">{report.description}</p>
                <SegmentLink description={report.description ?? ''} />
                <div className="text-xs text-slate-500 font-semibold flex items-center gap-2">
                  <span>موقع البلاغ:</span>
                  <span className="text-slate-700 font-bold">{getReportLocation(report)}</span>
                </div>
                {report.admin_note && (
                  <div className="text-xs text-slate-500 bg-slate-50 border border-slate-100 rounded-xl p-3">
                    ملاحظة الإدارة: {report.admin_note}
                  </div>
                )}
              </div>

              <div className="flex flex-wrap md:flex-col gap-2 shrink-0 justify-end">
                <HelpTip title="إجراءات معالجة البلاغ" text="«بدء معالجة البلاغ» يسجّل البلاغ قيد المعالجة. اختر «تم حل المشكلة» بعد إزالة العائق، أو «رفض البلاغ» عند إغلاقه دون معالجة، ودوّن السبب عند تحرير البلاغ." />
                <AdminRecordActions table="reports" record={report} label={reportTitle(report)} disabled={saving} deleteNotice="سيُحذف البلاغ نهائيًا ولن يظهر في متابعة صاحبه."
                  fields={[{key:'title',label:'العنوان',required:true},{key:'description',label:'الوصف',type:'textarea',required:true},
                    {key:'report_type',label:'نوع البلاغ',help:'اختر الفئة التي تصف المشكلة، مثل مصعد متعطل أو خلل في ملصق الموقع.',type:'select',required:true,options:Object.entries(reportTypeLabel)},
                    {key:'status',label:'الحالة',help:'تظهر الحالة المحفوظة في متابعة البلاغ. اختر «قيد المعالجة» أثناء العمل و«تم الحل» بعد إزالة العائق.',type:'select',required:true,options:Object.entries(statusLabel)},{key:'admin_note',label:'ملاحظة الإدارة',help:'دوّن نتيجة المراجعة أو سبب الإغلاق ليبقى مرتبطًا بسجل البلاغ.',type:'textarea'}]}
                  onSaved={row => setReports(current => current.map(item => item.id===row.id?row as unknown as Report:item))}
                  onDeleted={id => setReports(current => current.filter(item => item.id!==id))}/>
                {report.status === 'new' && (
                  <button
                    disabled={saving}
                    onClick={() => updateStatus(report.id, 'investigating')}
                    className="bg-amber-500 text-slate-950 font-bold px-4 py-2 rounded-xl text-xs hover:bg-amber-600 transition-colors"
                  >
                    بدء معالجة البلاغ
                  </button>
                )}
                {report.status !== 'resolved' && (
                  <button
                    disabled={saving}
                    onClick={() => updateStatus(report.id, 'resolved')}
                    className="bg-emerald-600 text-white font-bold px-4 py-2 rounded-xl text-xs hover:bg-emerald-700 transition-colors"
                  >
                    تم حل المشكلة
                  </button>
                )}
                {report.status !== 'rejected' && (
                  <button
                    disabled={saving}
                    onClick={() => updateStatus(report.id, 'rejected')}
                    className="bg-slate-100 text-slate-700 font-bold px-4 py-2 rounded-xl text-xs hover:bg-slate-200 transition-colors"
                  >
                    رفض البلاغ
                  </button>
                )}
              </div>
            </div>
          ))
        ) : (
          <div className="text-center py-20 bg-white rounded-2xl border border-slate-200 text-slate-400">
            {readError ? 'لم يتسنّ تأكيد جميع بيانات القائمة.' : 'لا توجد بلاغات تطابق التصفية المحددة حاليًا.'}
          </div>
        )}
      </div>
    </div>
  );
}
