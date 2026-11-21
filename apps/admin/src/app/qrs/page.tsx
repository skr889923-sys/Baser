"use client";

import { HelpField, HelpTip } from '@/components/AdminHelp';
import { qrHelp } from '@/lib/navigation-help';
import React, { useEffect, useMemo, useRef, useState } from 'react';
import { qrImage } from '@/lib/qr-image';
import { supabase } from '@/lib/supabase';
import AdminRecordActions from '@/components/AdminRecordActions';
import type { NavigationPoint, QRCode } from '@baser/types';
import { QrCode, Plus, RefreshCw, Printer } from 'lucide-react';

export default function QRsPage() {
  const [qrs, setQrs] = useState<(QRCode & {point?: Pick<NavigationPoint, 'name_ar'> | null})[]>([]);
  const [points, setPoints] = useState<NavigationPoint[]>([]);
  const [loading, setLoading] = useState(true);
  const [saving, setSaving] = useState(false);
  const [saveError, setSaveError] = useState<string | null>(null);

  // Form State
  const [showForm, setShowForm] = useState(false);
  const [formData, setFormData] = useState({
    navigation_point_id: '',
    code_content: '',
    location_description_ar: '',
    location_description_en: ''
  });

  const [readError, setReadError] = useState('');
  const [printError, setPrintError] = useState('');
  const request = useRef(0);
  const images = useMemo(() => new Map(qrs.map(row => [row.code_content, qrImage(row.code_content)])), [qrs]);

  const fetchData = async () => {
    const id = ++request.current;
    setLoading(true);
    const [pointRows, codes] = await Promise.allSettled([
      supabase.from('navigation_points').select('*').order('name_ar'),
      supabase.from('qr_codes').select('*, point:navigation_points(name_ar)').order('created_at', { ascending: false }),
    ]);
    if (id !== request.current) return;
    const pointsOk = pointRows.status === 'fulfilled' && !pointRows.value.error;
    const codesOk = codes.status === 'fulfilled' && !codes.value.error;
    if (pointsOk) setPoints(pointRows.value.data || []);
    if (codesOk) setQrs(codes.value.data || []);
    setReadError(!codesOk ? 'تعذر تحميل رموز المواقع. أعد تحميل القائمة.'
      : !pointsOk ? 'تعذر تحميل النقاط المرتبطة بالرموز. حدّث القائمة قبل التحرير.' : '');
    setLoading(false);
  };
  useEffect(() => { void fetchData(); return () => { request.current++; }; }, []);

  const handleGenerateContent = () => {
    // Generate a random UUID-like string for content
    const randomContent = `BASER-${Math.random().toString(36).substring(2, 10).toUpperCase()}`;
    setFormData({ ...formData, code_content: randomContent });
  };

  const handleSave = async (e: React.FormEvent) => {
    e.preventDefault();
    if (saving || loading || readError) return;
    const payload = {
      navigation_point_id: formData.navigation_point_id,
      code_content: formData.code_content.trim(),
      location_description_ar: formData.location_description_ar.trim(),
      location_description_en: formData.location_description_en.trim(),
    };
    if (Object.values(payload).some(value => !value)) {
      setSaveError('اختر النقطة واكتب محتوى الرمز ووصف الموقع بالعربية والإنجليزية.');
      return;
    }
    if (!qrImage(payload.code_content)) {
      setSaveError('تعذر ترميز هذا المحتوى. استخدم محتوى أقصر.');
      return;
    }
    setSaveError(null);
    setSaving(true);
    try {
      const { data, error } = await supabase.from('qr_codes').insert([payload]).select('*, point:navigation_points(name_ar)').single();
      if (error || !data) {
        setSaveError(error?.code === '23505'
          ? 'هذا الرمز مستخدم بالفعل. اختر محتوى مختلفًا.'
          : 'تعذر تأكيد حفظ الرمز. احتُفظ بالبيانات؛ أعد المحاولة أو راجع صلاحيات الحساب وتهيئة قاعدة البيانات.');
        return;
      }
      setQrs(current => [data, ...current]);
      setShowForm(false);
      setFormData({ navigation_point_id: '', code_content: '', location_description_ar: '', location_description_en: '' });
    } catch {
      setSaveError('تعذر الاتصال لتأكيد الحفظ. احتُفظ بالبيانات؛ حدّث قائمة الرموز قبل إعادة المحاولة.');
    } finally {
      setSaving(false);
    }
  };

  const handlePrint = (content: string) => {
    const src = images.get(content);
    if (!src) return;
    const popup = window.open('', '_blank');
    if (!popup) { setPrintError('اسمح بفتح نافذة الطباعة ثم أعد المحاولة.'); return; }
    setPrintError('');
    popup.opener = null;
    const doc = popup.document;
    doc.documentElement.lang = 'ar';
    doc.documentElement.dir = 'rtl';
    doc.title = 'طباعة ملصق الموقع';
    doc.body.style.cssText = 'text-align:center;font-family:sans-serif;padding:2rem';
    const heading = doc.createElement('h1');
    heading.textContent = 'نظام بصيره';
    const label = doc.createElement('p');
    label.textContent = content;
    label.dir = 'auto';
    const picture = doc.createElement('img');
    picture.width = picture.height = 300;
    picture.alt = 'رمز الموقع';
    picture.onload = () => { popup.focus(); popup.print(); };
    popup.onafterprint = () => popup.close();
    doc.body.append(heading, picture, label);
    picture.src = src;
  };

  return (
    <div className="p-4 md:p-8 max-w-7xl mx-auto w-full">
      <div className="flex flex-wrap gap-4 justify-between items-center mb-8">
        <div>
          <h1 className="text-3xl font-bold text-slate-900 flex items-center gap-3">
            <QrCode className="w-8 h-8 text-emerald-600" />
            ملصقات المواقع <bdi>QR</bdi>
          </h1>
          <p className="text-slate-500 mt-2">إنشاء وإدارة رموز الـ QR لطباعتها وتوزيعها في أرجاء المباني لتمكين المستخدمين من تحديد موقعهم.</p>
        </div>
        <div className="flex gap-3">
          <button onClick={fetchData} disabled={loading || saving} aria-label="تحديث الرموز" className="p-2 border border-slate-300 rounded-lg text-slate-600 hover:bg-slate-50">
            <RefreshCw className={`w-5 h-5 ${loading ? 'animate-spin' : ''}`} />
          </button>
          <button onClick={() => setShowForm(!showForm)} disabled={loading || saving || !!readError} className="bg-emerald-600 text-white px-4 py-2 rounded-lg font-medium flex items-center gap-2 hover:bg-emerald-700">
            <Plus className="w-5 h-5" />
            توليد رمز جديد
          </button>
          <HelpTip title="إنشاء ملصق موقع" text="أضف رمزًا مرتبطًا بنقطة مفعّلة. بعد الحفظ استخدم زر الطباعة في بطاقة الرمز وثبّت الملصق في الموقع الذي اخترته." />
        </div>
      </div>

      {readError && <p role="alert" className="mb-4 rounded-lg bg-amber-50 p-4 text-amber-900">{readError}</p>}
      {printError && <p role="alert" className="mb-4 text-red-700">{printError}</p>}
      {showForm && (
        <div className="bg-white p-6 rounded-2xl shadow-sm border border-slate-200 mb-8">
          <h2 className="text-xl font-bold mb-6">ربط النقطة الملاحية برمز QR <HelpTip title="ربط النقطة الملاحية برمز QR" text="اختر موقع الملصق أولًا ثم أنشئ محتواه وأدخل وصف مكان تثبيته باللغتين. بعد الحفظ تظهر بطاقة الملصق مع زر الطباعة." /></h2>
          <form onSubmit={handleSave} className="grid grid-cols-1 md:grid-cols-2 gap-6">
            {saveError && <p role="alert" className="md:col-span-2 text-red-700 bg-red-50 p-3 rounded-lg">{saveError}</p>}
            <fieldset disabled={saving || loading || !!readError} className="contents">
            <div>
              <HelpField htmlFor="qr-point" className="block text-sm font-medium text-slate-700 mb-1" label="النقطة الملاحية *" help={qrHelp.point} />
              <select id="qr-point" required value={formData.navigation_point_id} onChange={e => setFormData({...formData, navigation_point_id: e.target.value})} className="w-full border border-slate-300 rounded-lg p-2.5 outline-none focus:ring-2 focus:ring-emerald-500">
                <option value="">اختر النقطة...</option>
                {points.filter(p => p.is_active).map(p => <option key={p.id} value={p.id}>{p.name_ar}</option>)}
              </select>
            </div>
            
            <div>
              <div className="mb-1 flex flex-wrap items-center justify-between gap-2">
                <HelpField htmlFor="qr-content" label="محتوى الرمز *" help={qrHelp.content} className="text-sm font-medium text-slate-700" />
                <button type="button" onClick={handleGenerateContent} className="text-emerald-600 text-xs font-bold hover:underline">توليد تلقائي</button>
              </div>
              <input id="qr-content" required value={formData.code_content} onChange={e => setFormData({...formData, code_content: e.target.value})} className="w-full border border-slate-300 rounded-lg p-2.5 outline-none focus:ring-2 focus:ring-emerald-500 font-mono text-left" dir="ltr" placeholder="BASER-XXXX" />
            </div>

            <div>
              <HelpField htmlFor="qr-location-ar" className="block text-sm font-medium text-slate-700 mb-1" label="وصف الموقع بالعربية *" help={qrHelp.location} />
              <textarea id="qr-location-ar" required rows={3} value={formData.location_description_ar} onChange={e => setFormData({...formData, location_description_ar: e.target.value})} className="w-full border border-slate-300 rounded-lg p-2.5 outline-none focus:ring-2 focus:ring-emerald-500" placeholder="صف مكان الرمز بدقة لتسهيل العثور عليه" />
            </div>
            <div>
              <HelpField htmlFor="qr-location-en" className="block text-sm font-medium text-slate-700 mb-1" label="وصف الموقع بالإنجليزية *" help={qrHelp.location} />
              <textarea id="qr-location-en" required rows={3} dir="ltr" value={formData.location_description_en} onChange={e => setFormData({...formData, location_description_en: e.target.value})} className="w-full border border-slate-300 rounded-lg p-2.5 outline-none focus:ring-2 focus:ring-emerald-500" placeholder="Describe the QR location precisely" />
            </div>

            <div className="md:col-span-2 flex justify-end gap-3 mt-4 border-t pt-6">
              <button type="button" onClick={() => setShowForm(false)} className="px-6 py-2.5 border border-slate-300 text-slate-700 rounded-lg hover:bg-slate-50 font-medium">إلغاء</button>
              <button type="submit" disabled={saving} className="px-6 py-2.5 bg-emerald-600 text-white rounded-lg hover:bg-emerald-700 font-medium disabled:opacity-50">
                {saving ? 'جاري الحفظ...' : 'توليد وحفظ الكود'}
              </button>
            </div>
            </fieldset>
          </form>
        </div>
      )}

      <div className="grid grid-cols-1 sm:grid-cols-2 md:grid-cols-3 lg:grid-cols-4 gap-6">
        {loading ? (
          <div className="col-span-full p-8 text-center text-slate-500">جاري التحميل...</div>
        ) : qrs.length === 0 ? (
          <div className="col-span-full p-8 text-center text-slate-500 bg-white rounded-2xl border border-slate-200">{readError ? 'تعذر تأكيد قائمة الرموز.' : 'لا توجد أكواد مسجلة بعد.'}</div>
        ) : (
          qrs.map((qr) => (
            <div key={qr.id} className="bg-white rounded-2xl shadow-sm border border-slate-200 overflow-hidden flex flex-col">
              <div className="p-4 bg-slate-50 border-b border-slate-100 flex justify-center items-center h-48">
                {images.get(qr.code_content) ? <img src={images.get(qr.code_content)!} alt={`رمز موقع ${qr.point?.name_ar || qr.code_content}`} className="w-32 h-32" />
                  : <p className="text-sm text-red-700">تعذر ترميز المحتوى. عدّله قبل الطباعة.</p>}
              </div>
              <div className="p-4 flex-1 flex flex-col">
                <h3 className="font-bold text-slate-800 mb-1">{qr.point?.name_ar || 'نقطة محذوفة'}</h3>
                <p className="text-xs text-slate-500 font-mono truncate" dir="ltr">{qr.code_content}</p>
                {qr.location_description_ar && <p className="text-sm text-slate-600 mt-2">{qr.location_description_ar}</p>}
                
                <div className="mt-auto pt-4 flex flex-wrap items-center gap-2">
                  <button disabled={!images.get(qr.code_content)} onClick={() => handlePrint(qr.code_content)} className="flex-1 bg-slate-100 text-slate-700 hover:bg-slate-200 py-2 rounded-lg text-sm font-bold flex items-center justify-center gap-2 transition-colors">
                    <Printer className="w-4 h-4" />
                    طباعة
                  </button>
                  <HelpTip title="طباعة ملصق الموقع" text="تفتح نافذة طباعة تحتوي على الرمز ومحتواه. بعد تثبيت الملصق، امسحه بتطبيق بصيره وتأكد من اسم النقطة." />
                  <AdminRecordActions table="qr_codes" record={qr} label={qr.code_content} disabled={saving || loading || !!readError} deleteNotice="سيُحذف الرمز وسجل مسحه. تغيير محتواه عند التعديل يتطلب إعادة طباعة الملصق."
                    fields={[{key:'navigation_point_id',label:'نقطة التوجيه',help:qrHelp.point,type:'select',required:true,options:points.filter(point => point.is_active || point.id === qr.navigation_point_id).map(point => [point.id,point.name_ar])},
                      {key:'code_content',label:'محتوى الرمز',help:qrHelp.content,required:true},{key:'location_description_ar',label:'وصف الموقع بالعربية',help:qrHelp.location,type:'textarea',required:true},{key:'location_description_en',label:'وصف الموقع بالإنجليزية',help:qrHelp.location,type:'textarea',required:true}]}
                    onSaved={row => setQrs(current => current.map(item => item.id===row.id?{...item,...row,point:points.find(point => point.id===row.navigation_point_id)}:item))}
                    onDeleted={id => setQrs(current => current.filter(item => item.id!==id))}/>
                </div>
              </div>
            </div>
          ))
        )}
      </div>
    </div>
  );
}
