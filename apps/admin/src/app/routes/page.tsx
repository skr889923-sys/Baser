'use client';

import { metersAr, minutesAr } from '@baser/navigation';
import { HelpField, HelpTip } from '@/components/AdminHelp';
import { routeHelp } from '@/lib/navigation-help';
import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { RefreshCw, Trash2 } from 'lucide-react';
import { supabase } from '@/lib/supabase';
import { requireMapEditorAccess, mapWriteError } from '@/lib/map-permissions';
import { directions, estimateRouteMeters, firstStep, hapticLabels } from '@/lib/route-guidance';
import { saveRouteWithFirstStep } from '@/lib/save-route';
import { deleteRoute, routeWriteError, setRouteStatus } from '@/lib/route-editor';
import RouteEditDialog from '@/components/RouteEditDialog';
import {
  DirectionType,
  NavigationPoint,
  Route,
  RouteStep,
  RouteStatus,
  RouteType,
} from '@baser/types';

type RouteForm = {
  start_point_id: string;
  end_point_id: string;
  name_ar: string;
  name_en: string;
  route_type: RouteType;
  distance_meters: string;
  estimated_minutes: string;
  direction: DirectionType | '';
  instruction_ar: string;
  instruction_en: string;
  has_stairs: boolean;
  has_ramp: boolean;
  wheelchair_accessible: boolean;
  visually_impaired_friendly: boolean;
};

const EMPTY_FORM: RouteForm = {
  start_point_id: '',
  end_point_id: '',
  name_ar: '',
  name_en: '',
  route_type: 'safe_accessible',
  distance_meters: '',
  estimated_minutes: '',
  direction: '',
  instruction_ar: '',
  instruction_en: '',
  has_stairs: false,
  has_ramp: false,
  wheelchair_accessible: true,
  visually_impaired_friendly: true,
};

const routeTypeLabel: Record<RouteType, string> = {
  fastest: 'الأقصر',
  safe_accessible: 'مسار مهيّأ',
  wheelchair: 'كرسي متحرك',
  blind_friendly: 'مهيأ للمكفوفين',
};

const statusLabel: Record<RouteStatus, string> = {
  active: 'نشط',
  closed: 'مغلق',
  maintenance: 'صيانة',
};

export default function RoutesPage() {
  const [routes, setRoutes] = useState<Route[]>([]);
  const [points, setPoints] = useState<NavigationPoint[]>([]);
  const [stepsByRoute, setStepsByRoute] = useState<Record<string, RouteStep[]>>({});
  const [selectedRouteId, setSelectedRouteId] = useState<string>('');
  const [showAddForm, setShowAddForm] = useState(false);
  const [form, setForm] = useState<RouteForm>(EMPTY_FORM);
  const [loading, setLoading] = useState(true);
  const [saving, setSaving] = useState(false);
  const [deletingId, setDeletingId] = useState<string | null>(null);
  const [editingRoute, setEditingRoute] = useState<Route | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [message, setMessage] = useState<string | null>(null);
  const busy = useRef(false);
  const request = useRef(0);

  const pointsById = useMemo(() => {
    return Object.fromEntries(points.map(point => [point.id, point]));
  }, [points]);

  const selectedRouteSteps = selectedRouteId ? stepsByRoute[selectedRouteId] || [] : [];

  const fetchData = useCallback(async () => {
    const currentRequest = ++request.current;
    setLoading(true);
    setError(null);
    try {
      const [pointsResult, routesResult, stepsResult] = await Promise.all([
        supabase.from('navigation_points').select('*').order('name_ar', { ascending: true }),
        supabase.from('routes').select('*').order('created_at', { ascending: false }),
        supabase.from('route_steps').select('*').order('step_order', { ascending: true }),
      ]);
      if (currentRequest !== request.current) return;
      if (pointsResult.error || routesResult.error || stepsResult.error) {
        throw new Error('تعذر تحميل المسارات وخطواتها. أعد المحاولة؛ لم تُغيّر البيانات المعروضة.');
      }
      const loadedRoutes = (routesResult.data || []) as Route[];
      setPoints((pointsResult.data || []) as NavigationPoint[]);
      setRoutes(loadedRoutes);

      const groupedSteps = ((stepsResult.data || []) as RouteStep[]).reduce<Record<string, RouteStep[]>>((acc, step) => {
        acc[step.route_id] = [...(acc[step.route_id] || []), step];
        return acc;
      }, {});
      setStepsByRoute(groupedSteps);

      setSelectedRouteId(current => loadedRoutes.some(route => route.id === current) ? current : loadedRoutes[0]?.id || '');
    } catch (cause) {
      if (currentRequest === request.current) setError(routeWriteError(cause));
    } finally {
      if (currentRequest === request.current) setLoading(false);
    }
  }, []);

  useEffect(() => {
    void fetchData();
    return () => { request.current++; };
  }, [fetchData]);

  const getPointName = (id: string) => pointsById[id]?.name_ar || 'نقطة غير معروفة';

  const handleAddRoute = async (event: React.FormEvent) => {
    event.preventDefault();
    if (busy.current || loading) return;
    if (!form.start_point_id || !form.end_point_id || form.start_point_id === form.end_point_id) {
      setError('يرجى اختيار نقطتي بداية ونهاية مختلفتين.');
      return;
    }

    busy.current = true;
    setSaving(true); setError(null); setMessage(null);
    try {
      const start = pointsById[form.start_point_id];
      const end = pointsById[form.end_point_id];
      if (!start?.is_active || !end?.is_active) throw new Error('اختر نقطتين مفعّلتين.');
      const distance = form.distance_meters ? Number(form.distance_meters) : estimateRouteMeters(start, end);
      if (distance == null || !Number.isFinite(distance) || distance <= 0) throw new Error('أدخل مسافة المسار بالمتر. تعذر حسابها من إحداثيات النقطتين.');
      if (!form.direction) throw new Error('اختر اتجاه الخطوة الأولى.');
      const estimatedMinutes = form.estimated_minutes
        ? Number(form.estimated_minutes)
        : Math.max(1, Math.round(distance / 84));

      if (!Number.isInteger(estimatedMinutes) || estimatedMinutes < 1) throw new Error('أدخل زمن المسار بالدقائق الكاملة.');
      await requireMapEditorAccess(supabase);
      const hasStairs = form.has_stairs || form.direction.startsWith('stairs_');
      const routePayload = {
        start_point_id: form.start_point_id,
        end_point_id: form.end_point_id,
        name_ar: form.name_ar || `من ${start?.name_ar || 'نقطة البداية'} إلى ${end?.name_ar || 'نقطة النهاية'}`,
        name_en: form.name_en || `From ${start?.name_en || 'start'} to ${end?.name_en || 'destination'}`,
        route_type: form.route_type,
        distance_meters: distance,
        estimated_minutes: estimatedMinutes,
        has_stairs: hasStairs,
        has_ramp: form.has_ramp,
        wheelchair_accessible: form.wheelchair_accessible,
        visually_impaired_friendly: form.visually_impaired_friendly,
        status: 'active' as RouteStatus,
      };

      const stepPayload = firstStep(form.direction, end, distance, hasStairs);
      if (form.instruction_ar.trim()) stepPayload.instruction_ar = form.instruction_ar.trim();
      if (form.instruction_en.trim()) stepPayload.instruction_en = form.instruction_en.trim();

      const routeData = await saveRouteWithFirstStep(supabase, routePayload, stepPayload);

      setForm(EMPTY_FORM);
      setShowAddForm(false);
      setSelectedRouteId(routeData.id);
      await fetchData();
      setMessage('تم حفظ المسار.');
    } catch (error) {
      setError(mapWriteError(error));
    } finally {
      busy.current = false;
      setSaving(false);
    }
  };

  const updateRouteStatus = async (route: Route, status: RouteStatus) => {
    if (busy.current || loading || status === route.status) return;
    busy.current = true; setSaving(true); setError(null); setMessage(null);
    try {
      await requireMapEditorAccess(supabase);
      const saved = await setRouteStatus(supabase, route, status);
      setRoutes(current => current.map(item => item.id === saved.id ? saved : item));
      setMessage('تم تغيير حالة المسار.');
    } catch (cause) { setError(routeWriteError(cause)); }
    finally { busy.current = false; setSaving(false); }
  };

  const handleDeleteRoute = async (route: Route) => {
    if (busy.current || loading) return;
    if (!window.confirm(`هل تريد حذف المسار «${route.name_ar || route.name_en || route.id}» نهائيًا؟ سيُحذف معه جميع خطوات التوجيه وسجلات الرحلات المرتبطة به. ستبقى نقاط التوجيه ورموز QR. لا يمكن التراجع عن الحذف.`)) return;
    busy.current = true; setSaving(true); setDeletingId(route.id); setError(null); setMessage(null);
    try {
      await requireMapEditorAccess(supabase);
      const id = await deleteRoute(supabase, route);
      setRoutes(current => current.filter(item => item.id !== id));
      setStepsByRoute(current => {
        const remaining = { ...current };
        delete remaining[id];
        return remaining;
      });
      setSelectedRouteId(current => current === id ? routes.find(item => item.id !== id)?.id || '' : current);
      setMessage('تم حذف المسار وخطواته المرتبطة بنجاح.');
    } catch (cause) { setError(routeWriteError(cause)); }
    finally { busy.current = false; setSaving(false); setDeletingId(null); }
  };

  return (
    <div className="space-y-6">
      {editingRoute && <RouteEditDialog route={editingRoute} points={points} onClose={() => setEditingRoute(null)} onSaved={snapshot => {
        setRoutes(current => current.map(item => item.id===snapshot.route.id?snapshot.route:item));
        setStepsByRoute(current => ({ ...current,[snapshot.route.id]:snapshot.steps }));
        setSelectedRouteId(snapshot.route.id); setEditingRoute(null); setMessage('تم حفظ المسار وخطواته.');
      }}/>}
      <div className="flex flex-col sm:flex-row sm:items-center sm:justify-between gap-4">
        <div>
          <h3 className="text-2xl font-bold text-slate-800">إدارة المسارات الملاحية</h3>
          <p className="text-sm text-slate-500 mt-1">ربط نقاط الخريطة بمسارات قابلة للاستخدام مباشرة في تطبيق الجوال.</p>
        </div>
        <div className="flex gap-3">
          <button onClick={fetchData} disabled={loading || saving} aria-label="تحديث المسارات" className="p-2.5 border border-slate-200 rounded-xl text-slate-600 disabled:opacity-50"><RefreshCw className={`w-5 h-5 ${loading ? 'animate-spin' : ''}`} /></button>
          <button
            disabled={loading || saving}
            onClick={() => setShowAddForm(!showAddForm)}
            className="w-full sm:w-auto bg-sky-600 text-white font-bold px-5 py-2.5 rounded-xl hover:bg-sky-700 transition-colors shadow-sm text-sm disabled:opacity-50"
          >
            {showAddForm ? 'إلغاء الإضافة' : 'إضافة مسار جديد'}
          </button>
          <HelpTip title="إضافة مسار" text="ابدأ بنقطتين مفعّلتين وسجّل اتجاه الخطوة الأولى ومسافتها. افتح المسار المحفوظ من «تعديل» لإضافة الخطوات اللازمة لبقية الانعطافات." />
        </div>
      </div>

      {error && <p role="alert" className="rounded-xl border border-red-200 bg-red-50 p-4 text-sm text-red-800">{error}</p>}
      {message && <p role="status" className="rounded-xl border border-emerald-200 bg-emerald-50 p-4 text-sm text-emerald-800">{message}</p>}

      {showAddForm && (
        <form onSubmit={handleAddRoute} className="bg-white p-6 rounded-2xl shadow-sm border border-slate-200 grid grid-cols-1 lg:grid-cols-4 gap-4">
          <fieldset disabled={saving || loading} className="contents">
          <div>
            <HelpField htmlFor="route-start_point_id" className="block text-xs font-bold text-slate-500 mb-1.5" label="نقطة البداية" help={routeHelp.start_point_id} />
            <select id="route-start_point_id"
              required
              value={form.start_point_id}
              onChange={e => setForm({ ...form, start_point_id: e.target.value })}
              className="w-full bg-slate-50 border border-slate-200 rounded-xl px-4 py-2.5 text-sm focus:outline-none focus:border-sky-500"
            >
              <option value="">اختر نقطة…</option>
              {points.filter(point => point.is_active).map(point => <option key={point.id} value={point.id}>{point.name_ar}</option>)}
            </select>
          </div>

          <div>
            <HelpField htmlFor="route-end_point_id" className="block text-xs font-bold text-slate-500 mb-1.5" label="نقطة النهاية" help={routeHelp.end_point_id} />
            <select id="route-end_point_id"
              required
              value={form.end_point_id}
              onChange={e => setForm({ ...form, end_point_id: e.target.value })}
              className="w-full bg-slate-50 border border-slate-200 rounded-xl px-4 py-2.5 text-sm focus:outline-none focus:border-sky-500"
            >
              <option value="">اختر نقطة…</option>
              {points.filter(point => point.is_active).map(point => <option key={point.id} value={point.id}>{point.name_ar}</option>)}
            </select>
          </div>

          <div>
            <HelpField htmlFor="route-route_type" className="block text-xs font-bold text-slate-500 mb-1.5" label="نوع المسار" help={routeHelp.route_type} />
            <select id="route-route_type"
              value={form.route_type}
              onChange={e => setForm({ ...form, route_type: e.target.value as RouteType })}
              className="w-full bg-slate-50 border border-slate-200 rounded-xl px-4 py-2.5 text-sm focus:outline-none focus:border-sky-500"
            >
              <option value="safe_accessible">مسار مهيّأ</option>
              <option value="blind_friendly">مهيأ للمكفوفين</option>
              <option value="wheelchair">كرسي متحرك</option>
              <option value="fastest">الأقصر</option>
            </select>
          </div>

          <div>
            <HelpField htmlFor="route-direction" className="block text-xs font-bold text-slate-500 mb-1.5" label="الاتجاه" help={routeHelp.direction} />
            <select id="route-direction"
              value={form.direction}
              onChange={e => setForm({ ...form, direction: e.target.value as DirectionType })}
              className="w-full bg-slate-50 border border-slate-200 rounded-xl px-4 py-2.5 text-sm focus:outline-none focus:border-sky-500"
            >
              <option value="">اختر اتجاه الخطوة الأولى</option>
              {Object.entries(directions).map(([value, [label]]) => <option key={value} value={value}>{label}</option>)}
            </select>
          </div>

          <div>
            <HelpField htmlFor="route-name_ar" className="block text-xs font-bold text-slate-500 mb-1.5" label="اسم المسار بالعربية" help={routeHelp.name} />
            <input id="route-name_ar"
              value={form.name_ar}
              onChange={e => setForm({ ...form, name_ar: e.target.value })}
              className="w-full bg-slate-50 border border-slate-200 rounded-xl px-4 py-2.5 text-sm focus:outline-none focus:border-sky-500"
              placeholder="اختياري"
            />
          </div>

          <div>
            <HelpField htmlFor="route-name_en" className="block text-xs font-bold text-slate-500 mb-1.5" label="اسم المسار بالإنجليزية" help={routeHelp.name} />
            <input id="route-name_en"
              value={form.name_en}
              onChange={e => setForm({ ...form, name_en: e.target.value })}
              className="w-full bg-slate-50 border border-slate-200 rounded-xl px-4 py-2.5 text-sm focus:outline-none focus:border-sky-500"
              placeholder="Optional"
            />
          </div>

          <div>
            <HelpField htmlFor="route-distance_meters" className="block text-xs font-bold text-slate-500 mb-1.5" label="المسافة بالمتر" help={routeHelp.distance_meters} />
            <input id="route-distance_meters"
              type="number"
              min="0" step="any"
              value={form.distance_meters}
              onChange={e => setForm({ ...form, distance_meters: e.target.value })}
              className="w-full bg-slate-50 border border-slate-200 rounded-xl px-4 py-2.5 text-sm focus:outline-none focus:border-sky-500"
              placeholder="تحسب من الإحداثيات إن توفرت"
            />
          </div>

          <div>
            <HelpField htmlFor="route-estimated_minutes" className="block text-xs font-bold text-slate-500 mb-1.5" label="الزمن بالدقائق" help={routeHelp.estimated_minutes} />
            <input id="route-estimated_minutes"
              type="number"
              min="1"
              step="1"
              value={form.estimated_minutes}
              onChange={e => setForm({ ...form, estimated_minutes: e.target.value })}
              className="w-full bg-slate-50 border border-slate-200 rounded-xl px-4 py-2.5 text-sm focus:outline-none focus:border-sky-500"
              placeholder="يحسب تلقائياً"
            />
          </div>

          <div className="lg:col-span-2">
            <HelpField htmlFor="route-instruction_ar" className="block text-xs font-bold text-slate-500 mb-1.5" label="تعليمات الخطوة بالعربية" help={routeHelp.instruction} />
            <textarea id="route-instruction_ar"
              value={form.instruction_ar}
              onChange={e => setForm({ ...form, instruction_ar: e.target.value })}
              rows={2}
              className="w-full bg-slate-50 border border-slate-200 rounded-xl px-4 py-2.5 text-sm focus:outline-none focus:border-sky-500"
              placeholder="اتركها فارغة لتوليد نص تلقائي"
            />
          </div>

          <div className="lg:col-span-2">
            <HelpField htmlFor="route-instruction_en" className="block text-xs font-bold text-slate-500 mb-1.5" label="تعليمات الخطوة بالإنجليزية" help={routeHelp.instruction} />
            <textarea id="route-instruction_en"
              value={form.instruction_en}
              onChange={e => setForm({ ...form, instruction_en: e.target.value })}
              rows={2}
              className="w-full bg-slate-50 border border-slate-200 rounded-xl px-4 py-2.5 text-sm focus:outline-none focus:border-sky-500"
              placeholder="Leave blank to auto-generate"
            />
          </div>

          <div className="lg:col-span-3 flex flex-wrap gap-4 items-center text-sm font-semibold text-slate-700">
            <span className="inline-flex items-center gap-1"><label className="flex items-center gap-2">
              <input type="checkbox" checked={form.has_stairs} onChange={e => setForm({ ...form, has_stairs: e.target.checked })} />
              يحتوي على سلالم
            </label><HelpTip title="السلالم" text={routeHelp.has_stairs} /></span>
            <span className="inline-flex items-center gap-1"><label className="flex items-center gap-2">
              <input type="checkbox" checked={form.has_ramp} onChange={e => setForm({ ...form, has_ramp: e.target.checked })} />
              يحتوي على منحدر
            </label><HelpTip title="المنحدر" text={routeHelp.has_ramp} /></span>
            <span className="inline-flex items-center gap-1"><label className="flex items-center gap-2">
              <input type="checkbox" checked={form.wheelchair_accessible} onChange={e => setForm({ ...form, wheelchair_accessible: e.target.checked })} />
              مناسب للكراسي المتحركة
            </label><HelpTip title="إتاحة الكرسي المتحرك" text={routeHelp.wheelchair_accessible} /></span>
            <span className="inline-flex items-center gap-1"><label className="flex items-center gap-2">
              <input type="checkbox" checked={form.visually_impaired_friendly} onChange={e => setForm({ ...form, visually_impaired_friendly: e.target.checked })} />
              مناسب للمكفوفين
            </label><HelpTip title="الإرشاد للمكفوفين" text={routeHelp.visually_impaired_friendly} /></span>
          </div>

          <button
            type="submit"
            disabled={saving}
            className="bg-emerald-600 text-white font-bold py-3 rounded-xl hover:bg-emerald-700 transition-colors disabled:opacity-50"
          >
            {saving ? 'جارٍ الحفظ…' : 'حفظ المسار'}
          </button>
          </fieldset>
        </form>
      )}

      <div className="grid grid-cols-1 xl:grid-cols-3 gap-8">
        <div className="xl:col-span-2 space-y-6">
          <div className="bg-white rounded-2xl shadow-sm border border-slate-200 overflow-hidden">
            <div className="md:hidden divide-y divide-slate-100">
              {loading ? (
                <div className="p-6 text-center text-sm text-slate-500">جارٍ التحميل…</div>
              ) : routes.length === 0 ? (
                <div className="p-6 text-center text-sm text-slate-500">لا توجد مسارات محفوظة بعد.</div>
              ) : routes.map(route => (
                <div
                  key={route.id}
                  onClick={() => setSelectedRouteId(route.id)}
                  className={`p-4 cursor-pointer transition-colors ${
                    selectedRouteId === route.id ? 'bg-sky-50/70 border-r-4 border-sky-600' : 'hover:bg-slate-50'
                  }`}
                >
                  <div className="flex items-start justify-between gap-3">
                    <div className="min-w-0">
                      <h4 className="font-bold text-slate-800 truncate">{route.name_ar}</h4>
                      <p className="text-xs text-slate-400 font-semibold mt-1 truncate">{route.name_en}</p>
                    </div>
                    <span className="shrink-0 bg-slate-100 text-slate-700 px-2.5 py-1 rounded-full text-xs font-bold">
                      {routeTypeLabel[route.route_type]}
                    </span>
                  </div>

                  <div className="mt-4 grid grid-cols-1 gap-3 text-sm">
                    <div className="rounded-xl bg-slate-50 p-3">
                      <div className="text-xs font-bold text-slate-500 mb-1">النقاط</div>
                      <div className="font-semibold text-slate-700 truncate">{getPointName(route.start_point_id)}</div>
                      <div className="text-xs text-slate-500 mt-1 truncate">إلى: {getPointName(route.end_point_id)}</div>
                    </div>

                    <div className="grid grid-cols-2 gap-3">
                      <div className="rounded-xl bg-slate-50 p-3">
                        <div className="text-xs font-bold text-slate-500 mb-1">المسافة</div>
                        <div className="font-bold text-slate-800">{route.distance_meters} م</div>
                        <div className="text-xs text-slate-500 mt-1">{minutesAr(route.estimated_minutes)}</div>
                      </div>

                      <div className="rounded-xl bg-slate-50 p-3">
                        <label className="text-xs font-bold text-slate-500 block mb-1">الحالة</label> <HelpTip title="حالة المسار" text={routeHelp.status} />
                        <select
                          disabled={saving || loading}
                          aria-label={`حالة ${route.name_ar || route.id}`}
                          value={route.status}
                          onClick={event => event.stopPropagation()}
                          onChange={event => updateRouteStatus(route, event.target.value as RouteStatus)}
                          className="w-full bg-white border border-slate-200 rounded-lg px-2 py-1.5 text-xs font-bold"
                        >
                          <option value="active">{statusLabel.active}</option>
                          <option value="maintenance">{statusLabel.maintenance}</option>
                          <option value="closed">{statusLabel.closed}</option>
                        </select>
                      </div>
                    </div>
                  </div>
                  <button type="button" disabled={saving || loading} onClick={event => { event.stopPropagation(); setEditingRoute(route); }} aria-label={`تعديل ${route.name_ar || route.id}`} className="secondary-action mt-3 w-full">تعديل المسار وخطواته</button>
                  <button type="button" disabled={saving || loading} title="حذف المسار" aria-label={`حذف ${route.name_ar || route.id}`}
                    onClick={event => { event.stopPropagation(); void handleDeleteRoute(route); }}
                    className="mt-4 flex min-h-11 w-full items-center justify-center gap-2 rounded-xl border border-red-200 px-3 py-2 text-sm font-semibold text-red-700 hover:bg-red-50 disabled:opacity-50">
                    <Trash2 className="h-4 w-4" aria-hidden="true" />{deletingId === route.id ? 'جارٍ الحذف…' : 'حذف المسار'}
                  </button>
                </div>
              ))}
            </div>

            <div className="hidden md:block overflow-x-auto">
              <table className="w-full text-right border-collapse">
                <thead>
                  <tr className="bg-slate-50 text-slate-700 font-semibold border-b border-slate-200">
                    <th className="p-4">اسم المسار</th>
                    <th className="p-4">النقاط</th>
                    <th className="p-4">التصنيف</th>
                    <th className="p-4">المسافة</th>
                    <th className="p-4">الحالة <HelpTip title="حالة المسار" text={routeHelp.status} /></th>
                    <th className="p-4">الإجراءات <HelpTip title="إجراءات المسار" text="يفتح «تعديل» بيانات المسار وخطواته. يحذف «حذف» المسار وخطواته وسجلات الرحلات المرتبطة به بعد التأكيد." /></th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-slate-100 text-sm">
                {loading ? (
                  <tr><td colSpan={6} className="p-8 text-center text-slate-500">جارٍ التحميل…</td></tr>
                ) : routes.length === 0 ? (
                  <tr><td colSpan={6} className="p-8 text-center text-slate-500">{error ? 'تعذر تأكيد بيانات المسارات.' : 'لا توجد مسارات محفوظة بعد.'}</td></tr>
                ) : routes.map(route => (
                  <tr
                    key={route.id}
                    onClick={() => setSelectedRouteId(route.id)}
                    className={`cursor-pointer hover:bg-slate-50/50 transition-colors ${selectedRouteId === route.id ? 'bg-sky-50/60 border-r-4 border-sky-600' : ''}`}
                  >
                    <td className="p-4">
                      <div className="font-bold text-slate-800">{route.name_ar}</div>
                      <div className="text-xs text-slate-400 font-semibold mt-1">{route.name_en}</div>
                    </td>
                    <td className="p-4 text-slate-600">
                      <div>{getPointName(route.start_point_id)}</div>
                      <div className="text-xs text-slate-400 mt-1">إلى: {getPointName(route.end_point_id)}</div>
                    </td>
                    <td className="p-4">
                      <span className="bg-slate-100 text-slate-700 px-2.5 py-1 rounded-full text-xs font-bold">
                        {routeTypeLabel[route.route_type]}
                      </span>
                    </td>
                    <td className="p-4 text-slate-600">
                      <div>{route.distance_meters} م</div>
                      <div className="text-xs text-slate-400 mt-1">{minutesAr(route.estimated_minutes)}</div>
                    </td>
                    <td className="p-4">
                      <select
                        disabled={saving || loading}
                        aria-label={`حالة ${route.name_ar || route.id}`}
                        value={route.status}
                        onClick={event => event.stopPropagation()}
                        onChange={event => updateRouteStatus(route, event.target.value as RouteStatus)}
                        className="bg-slate-50 border border-slate-200 rounded-lg px-2 py-1 text-xs font-bold"
                      >
                        <option value="active">{statusLabel.active}</option>
                        <option value="maintenance">{statusLabel.maintenance}</option>
                        <option value="closed">{statusLabel.closed}</option>
                      </select>
                    </td>
                    <td className="p-4">
                      <button type="button" disabled={saving || loading} onClick={event => { event.stopPropagation(); setEditingRoute(route); }} aria-label={`تعديل ${route.name_ar || route.id}`} className="secondary-action">تعديل</button>
                      <button type="button" disabled={saving || loading} title="حذف المسار" aria-label={`حذف ${route.name_ar || route.id}`}
                        onClick={event => { event.stopPropagation(); void handleDeleteRoute(route); }}
                        className="inline-flex min-h-11 items-center gap-2 rounded-lg px-3 py-2 font-semibold text-red-700 hover:bg-red-50 disabled:opacity-50">
                        <Trash2 className="h-4 w-4" aria-hidden="true" />{deletingId === route.id ? 'جارٍ الحذف…' : 'حذف'}
                      </button>
                    </td>
                  </tr>
                ))}
                </tbody>
              </table>
            </div>
          </div>
        </div>

        <div className="bg-white p-6 rounded-2xl shadow-sm border border-slate-200 h-fit">
          <h4 className="text-base font-bold text-slate-800 mb-6">الخطوات التفصيلية <HelpTip title="الخطوات التفصيلية" text={routeHelp.steps} /></h4>
          {selectedRouteSteps.length > 0 ? (
            <div className="space-y-4">
              {selectedRouteSteps.map(step => (
                <div key={step.id} className="p-4 rounded-xl border border-slate-100 bg-slate-50/60">
                  <div className="flex items-center justify-between mb-2">
                    <span className="w-8 h-8 rounded-full bg-sky-600 text-white font-bold flex items-center justify-center">
                      {step.step_order}
                    </span>
                    <span className="text-xs text-slate-600">{directions[step.direction]?.[0] ?? 'اتجاه غير محدد'} · الاهتزاز {hapticLabels[step.haptic_pattern] ?? 'غير محدد'}</span>
                  </div>
                  <p className="text-sm font-bold text-slate-800 leading-6">{step.instruction_ar}</p>
                  <p className="text-xs text-slate-500 mt-2">{metersAr(step.distance_meters)}</p>
                </div>
              ))}
            </div>
          ) : (
            <div className="text-center py-10 bg-slate-50 rounded-xl border border-dashed border-slate-200 text-slate-400">
              اختر مساراً لعرض خطواته، أو أضف مساراً جديداً.
            </div>
          )}
        </div>
      </div>
    </div>
  );
}
