'use client';

import { useEffect, useRef, useState } from 'react';
import Link from 'next/link';
import { Layers3, Plus, RefreshCw } from 'lucide-react';
import type { Building, NavigationPoint } from '@baser/types';
import { supabase } from '@/lib/supabase';
import type { FloorRow } from '@/lib/floor-plan';
import FloorEditor from '@/components/FloorEditor';

const field = 'mt-1 block w-full rounded-xl border border-slate-300 bg-white px-3 py-3 text-sm text-slate-900';

export default function FloorsPage() {
  const [buildings,setBuildings] = useState<Building[]>([]);
  const [floors,setFloors] = useState<FloorRow[]>([]);
  const [building,setBuilding] = useState('');
  const [level,setLevel] = useState('');
  const [points,setPoints] = useState<NavigationPoint[] | null>(null);
  const [busy,setBusy] = useState(true);
  const [saving,setSaving] = useState(false);
  const [adding,setAdding] = useState(false);
  const [error,setError] = useState('');
  const [notice,setNotice] = useState('');
  const [dirty,setDirty] = useState(false);
  const version = useRef(0);
  const floor = floors.find(f=>f.id===level && f.building_id===building);
  const levels = floors.filter(f=>f.building_id===building);
  const mayLeave = () => !dirty || window.confirm('تجاهل التغييرات التي لم تُحفظ على مخطط الطابق؟');

  async function load(buildingId='', floorId='') {
    const attempt = ++version.current;
    setError(''); setBusy(true); setDirty(false); setPoints(null);
    try {
      const [bs, fs] = await Promise.all([
        supabase.from('buildings').select('id,name_ar').order('name_ar'),
        supabase.from('floors').select('id,building_id,name_ar,name_en,floor_number,map_image_url,map_corridors,map_revision').order('floor_number'),
      ]);
      if (attempt !== version.current) return;
      if (bs.error || fs.error) throw new Error('تعذّر تحميل الطوابق. تحقّق من الاتصال وتطبيق تحديث مخططات الطوابق.');
      const bid = bs.data.some(b=>b.id===buildingId) ? buildingId : bs.data[0]?.id ?? '';
      const options = fs.data.filter(f=>f.building_id===bid);
      const id = options.find(f=>f.id===floorId)?.id ?? options[0]?.id ?? '';
      setBuildings(bs.data as Building[]); setFloors(fs.data as FloorRow[]);
      setBuilding(bid); setLevel(id);
      if (!id) return;
      const result = await supabase.from('navigation_points').select('*',{count:'exact'}).eq('floor_id',id).eq('building_id',bid).order('name_ar');
      if (attempt !== version.current) return;
      if (result.error) throw new Error('تعذّر تحميل نقاط الطابق.');
      if (result.count !== null && result.data.length !== result.count) throw new Error('لم تصل جميع النقاط. أوقفنا التحرير لتجنب فقدان ممرات الطابق.');
      setPoints(result.data);
    } catch (cause) {
      if (attempt === version.current) setError(cause instanceof Error ? cause.message : 'تعذّر تحميل البيانات.');
    } finally { if (attempt === version.current) setBusy(false); }
  }
  useEffect(()=>{void load(); return ()=>{version.current++;};},[]);
  useEffect(()=>{
    if (!dirty && !saving) return;
    const warn = (event: BeforeUnloadEvent) => { event.preventDefault(); event.returnValue=''; };
    const guard = (event: MouseEvent) => {
      const link = event.target instanceof Element ? event.target.closest('a') : null;
      if (!link || link.target === '_blank' || link.hasAttribute('download') || event.ctrlKey ||
          event.metaKey || event.shiftKey || event.altKey || event.button !== 0 || link.pathname === location.pathname) return;
      if (saving || !mayLeave()) {
        event.preventDefault();
        event.stopPropagation();
      }
    };
    window.addEventListener('beforeunload',warn);
    document.addEventListener('click',guard,true);
    return ()=>{
      window.removeEventListener('beforeunload',warn);
      document.removeEventListener('click',guard,true);
    };
  },[dirty,saving]);

  function switchTo(bid: string, id='') {
    if (!mayLeave()) return;
    setNotice(''); setAdding(false);
    void load(bid,id);
  }

  async function create(event: React.FormEvent<HTMLFormElement>) {
    event.preventDefault();
    const form = new FormData(event.currentTarget);
    const number = Number(form.get('number'));
    const ar = String(form.get('ar')).trim(), en = String(form.get('en')).trim();
    if (!ar || !en || !Number.isInteger(number)) return setError('أدخل رقم الطابق واسمه باللغتين.');
    if (levels.some(f=>f.floor_number===number)) return setError('هذا الرقم مسجّل في المبنى. اختر الطابق الموجود.');
    setSaving(true); setError('');
    try {
      const result = await supabase.from('floors').insert({building_id:building,floor_number:number,name_ar:ar,name_en:en}).select('id').single();
      if (result.error || !result.data) throw new Error();
      setAdding(false);setNotice('أُضيف الطابق. أضف النقاط ثم حدّد مواضعها.');
      await load(building,result.data.id);
    } catch { setError('تعذّر إنشاء الطابق. تحقّق من صلاحيتك ثم أعد المحاولة.'); }
    finally { setSaving(false); }
  }
  return <div className="min-w-0 space-y-5" dir="rtl">
    <div className="flex flex-wrap items-center justify-between gap-3">
      <div><p className="eyebrow-label">الملاحة الداخلية</p>
        <h1 className="mt-1 text-3xl font-black text-slate-950">مخططات الطوابق</h1></div>
      <div className="flex flex-wrap gap-2">
        <button className="secondary-action" disabled={busy || saving} onClick={()=>switchTo(building,level)}><RefreshCw size={16}/>تحديث</button>
        <button className="primary-action" disabled={!building || busy || saving || dirty} onClick={()=>setAdding(!adding)}><Plus size={17}/>طابق جديد</button>
      </div>
    </div>
    <fieldset disabled={busy || saving} className="grid gap-3 rounded-2xl border bg-white p-4 sm:grid-cols-2">
      <label className="text-sm font-bold">المبنى<select className={field} value={building} onChange={e=>switchTo(e.target.value)}>
        {buildings.map(b=><option key={b.id} value={b.id}>{b.name_ar}</option>)}</select></label>
      <label className="text-sm font-bold">الطابق<select className={field} value={level} onChange={e=>switchTo(building,e.target.value)}>
        {!levels.length && <option value="">لم تُضف طوابق بعد</option>}
        {levels.map(f=><option key={f.id} value={f.id}>{f.floor_number} · {f.name_ar}</option>)}</select></label>
    </fieldset>
    {adding && <form onSubmit={create} className="surface-panel">
      <fieldset disabled={saving} className="grid items-end gap-3 text-sm font-bold sm:grid-cols-2 xl:grid-cols-4">
        <label>رقم الطابق<input name="number" className={field} type="number" required min="-100" max="1000" defaultValue="0"/></label>
        <label>الاسم بالعربية<input name="ar" className={field} maxLength={120} required /></label>
        <label>الاسم بالإنجليزية<input name="en" dir="ltr" className={field} maxLength={120} required /></label>
        <div className="flex gap-2"><button className="primary-action">إنشاء الطابق</button><button type="button" className="secondary-action" onClick={()=>{setAdding(false);setError('');}}>إلغاء</button></div>
      </fieldset>
    </form>}
    {error && <p role="alert" className="rounded-xl bg-rose-50 p-4 text-rose-900">{error}</p>}
    {notice && <p role="status" className="rounded-xl bg-teal-50 p-3 font-bold text-teal-900">{notice}</p>}
    {busy ? <p role="status">جارٍ تحميل المخطط…</p> : !building && !error ? <Link href="/buildings" className="primary-action">أضف مبنى أولًا</Link>
      : !floor && !error ? <div className="surface-panel text-center"><Layers3 className="mx-auto mb-3 text-teal-700"/><p>أنشئ أول طابق لهذا المبنى باستخدام «طابق جديد».</p></div>
      : floor && points && !adding && <FloorEditor key={floor.id} floor={floor} points={points}
        onDirty={dirty=>{setDirty(dirty);if(dirty)setNotice('');}} onSaving={setSaving}
        onSaved={message=>{setNotice(message);void load(building,level);}} />}
  </div>;
}
