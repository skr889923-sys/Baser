'use client';

import { useState } from 'react';
import { MapPin, Minus, Plus, Route, Save, Trash2, Undo2 } from 'lucide-react';
import type { NavigationPoint, PointType } from '@baser/types';
import { supabase } from '@/lib/supabase';
import { connect, mapPayload, percentage, placeOnPlan, readPlan, unplace, validImage } from '@/lib/floor-plan';
import type { Draft, FloorRow, Position } from '@/lib/floor-plan';
import { pointTypes, emptyPointDraft, saveNavigationPoint } from '@/lib/point-editor';

type Props = {
  floor: FloorRow; points: NavigationPoint[];
  onDirty: (dirty: boolean)=>void;
  onSaving: (busy: boolean)=>void;
  onSaved: (message: string)=>void;
};
const input = 'w-full rounded-xl border border-slate-300 bg-white px-3 py-3 text-sm';
const pointLabels = Object.fromEntries(pointTypes);

export default function FloorEditor({floor, points, onDirty, onSaving, onSaved}: Props) {
  const [initial] = useState(()=>readPlan(floor,points));
  const [draft,setDraft] = useState(initial);
  const [history,setHistory] = useState<Draft[]>([]);
  const [selected,setSelected] = useState(points[0]?.id ?? '');
  const [mode,setMode] = useState<'pin'|'path'>('pin');
  const [target,setTarget] = useState('');
  const [zoom,setZoom] = useState(100);
  const [ratio,setRatio] = useState(1.5);
  const [imageFailed,setImageFailed] = useState(false);
  const [url,setUrl] = useState(initial.image);
  const [error,setError] = useState('');
  const [busy,setBusy] = useState(false);
  const placed = points.filter(point=>draft.positions[point.id]);
  const point = points.find(p=>p.id===selected);
  const position = draft.positions[selected];
  const dirty = initial !== draft || floor.map_corridors.length !== initial.paths.length;
  const pendingURL = url.trim() !== draft.image;
  const label = (id:string) => points.find(p=>p.id===id)?.name_ar ?? '';
  const image = validImage(draft.image) && draft.image;

  function change(next: Draft) {
    setHistory(prev=>[...prev.slice(-39),draft]); setDraft(next);
    setError(''); onDirty(true);
  }
  function undo() {
    const prev = history[history.length-1];
    if (!prev) return;
    setHistory(history.slice(0,-1)); setDraft(prev);setUrl(prev.image);
    setError(''); setTarget('');setImageFailed(false); setMode('pin');
    onDirty(prev!==initial);
  }
  function choose(id:string) {
    setSelected(id);setTarget('');setError('');
  }
  function place(value:Position | null) {
    if (!selected || !value || busy) return;
    change({...draft,positions:{...draft.positions,[selected]:value}});
  }
  function join(id: string) {
    try { change(connect(draft,selected,id)); choose(id); }
    catch (e) { setError((e as Error).message); }
  }
  function activate(id:string) {
    if (mode==='path' && position && selected!==id) join(id);
    else choose(id);
  }
  function markSaving(value: boolean) { setBusy(value);onSaving(value); }
  async function save() {
    if (busy || pendingURL) return;
    markSaving(true);setError('');
    try {
      const result = await supabase.rpc('save_indoor_map',mapPayload(floor,points,initial,draft));
      if (result.error?.code==='PT409') throw new Error('تغيّر المخطط أو إحدى نقاطه. احتفظ بتعديلاتك للمراجعة ثم حدّث البيانات.');
      if (result.error || result.data!==floor.map_revision+1) throw new Error('لم يتأكد حفظ المخطط. راجع الممرات والصلاحية وتحديث قاعدة البيانات.');
      onDirty(false);onSaved('حُفظ مخطط '+floor.name_ar+' · الإصدار '+result.data);
    } catch(e) { setError(e instanceof Error ? e.message : 'تعذّر حفظ المخطط.'); }
    finally { markSaving(false); }
  }
  async function addPoint(event:React.FormEvent<HTMLFormElement>) {
    event.preventDefault();
    const form = new FormData(event.currentTarget);
    markSaving(true);setError('');
    try {
      await saveNavigationPoint(supabase,{...emptyPointDraft(),building_id:floor.building_id,floor_id:floor.id,
        name_ar:String(form.get('ar')),name_en:String(form.get('en')),type:form.get('type') as PointType,
        is_active:false,is_accessible:false,is_hazard:form.get('type')==='hazard'},null);
      onSaved('أضيفت نقطة غير نشطة. حدّد موقعها وراجع بياناتها في نقاط التوجيه قبل التفعيل.');
    } catch(e) {setError(e instanceof Error ? e.message : 'تعذّرت إضافة النقطة.');}
    finally {markSaving(false);}
  }
  return <fieldset disabled={busy} className="min-w-0 space-y-4">
    <div className="flex flex-wrap items-center justify-between gap-3">
      <div><h2 className="text-xl font-black">{floor.name_ar}</h2><p className="text-sm text-slate-600">
        {placed.length} من {points.length} نقاط محددة · {draft.paths.length} ممرات · {dirty || pendingURL ? 'تغييرات غير محفوظة' : 'إصدار '+floor.map_revision}</p></div>
      <div className="flex flex-wrap gap-2">
        <button className="secondary-action disabled:opacity-40" disabled={!history.length} onClick={undo}><Undo2 size={17}/>تراجع</button>
        <button className="primary-action disabled:opacity-40" disabled={!dirty || pendingURL || imageFailed} onClick={save}><Save size={16}/>{busy?'جارٍ الحفظ…':'حفظ المخطط'}</button>
      </div>
    </div>
    {error && <p role="alert" className="rounded-xl bg-rose-50 p-3 text-rose-950">{error}</p>}
    {initial.paths.length!==floor.map_corridors.length && <p className="rounded-xl bg-amber-50 p-3 text-amber-950">توجد ممرات فقدت نقاطها بعد تحديث الدليل. سيزيلها حفظ المخطط.</p>}
    <div className="grid min-w-0 items-start gap-4 xl:grid-cols-[minmax(0,1fr)_310px]">
      <div className="min-w-0 overflow-hidden rounded-3xl border border-slate-200 bg-white">
        <div className="flex flex-wrap items-center justify-between gap-2 p-3">
          <div className="flex gap-2">
            <button aria-pressed={mode==='pin'} className={mode==='pin'?'primary-action':'secondary-action'} onClick={()=>setMode('pin')}><MapPin size={16}/>تحديد نقطة</button>
            <button aria-pressed={mode==='path'} className={mode==='path'?'primary-action':'secondary-action'} disabled={placed.length<2}
              onClick={()=>{setMode('path');if(!position)choose(placed[0].id);}}><Route size={16}/>رسم ممر</button>
          </div>
          <div dir="ltr" className="flex items-center gap-2">
            <button aria-label="تصغير" className="secondary-action" disabled={zoom<=100} onClick={()=>setZoom(zoom-25)}><Minus size={15}/></button>
            <span className="text-xs tabular-nums">{zoom}%</span>
            <button aria-label="تكبير" className="secondary-action" disabled={zoom>=300} onClick={()=>setZoom(zoom+25)}><Plus size={15}/></button>
          </div>
        </div>
        <div className="max-h-[65vh] overflow-auto border-y border-slate-200 bg-slate-100 p-5" dir="ltr">
          <div role="group" aria-label="لوحة مخطط الطابق" className="relative cursor-crosshair border border-slate-300 bg-white shadow-sm"
            style={{width:zoom+'%',aspectRatio:image && !imageFailed ? ratio : 1.5,backgroundImage:'radial-gradient(#c7d8dc 1px, transparent 1px)',backgroundSize:'20px 20px'}}
            onClick={event=>{if(mode==='pin')place(placeOnPlan(event.clientX,event.clientY,event.currentTarget.getBoundingClientRect()));}}>
            {image && <img key={image} className="pointer-events-none absolute inset-0 h-full w-full" referrerPolicy="no-referrer"
              alt="مخطط الطابق المرجعي" src={image} draggable={false}
              onLoad={e=>{setRatio(e.currentTarget.naturalWidth/e.currentTarget.naturalHeight);setImageFailed(false);}} onError={()=>setImageFailed(true)}/>}
            <svg aria-hidden="true" className="pointer-events-none absolute inset-0 h-full w-full">
              {draft.paths.map(([a,b])=><line key={a+b} x1={draft.positions[a].x+'%'} y1={draft.positions[a].y+'%'}
                x2={draft.positions[b].x+'%'} y2={draft.positions[b].y+'%'} stroke={[a,b].includes(selected)?'#d97706':'#087870'} strokeWidth={5} strokeLinecap="round"/>)}
            </svg>
            {!placed.length && !image && <span dir="rtl" className="pointer-events-none absolute inset-0 grid place-items-center p-4 text-center text-sm font-bold text-slate-500">{point?'اضغط على المخطط لوضع '+point.name_ar:'أضف نقطة للبدء'}</span>}
            {points.map((p,i)=>{
              const pos=draft.positions[p.id];
              if(!pos)return null;
              return <button key={p.id} title={p.name_ar} aria-label={p.name_ar} aria-pressed={p.id===selected}
                className={'absolute grid h-8 w-8 -translate-x-1/2 -translate-y-1/2 place-items-center rounded-full border-2 border-white text-sm font-black text-white shadow-md focus-visible:ring-4 '+(p.id===selected?'z-10 bg-amber-700 ring-4 ring-amber-300/60':p.is_hazard?'bg-rose-800':'bg-teal-800')}
                style={{left:pos.x+'%',top:pos.y+'%'}} onClick={event=>{event.stopPropagation();activate(p.id);}}>{i+1}</button>;
            })}
          </div>
        </div>
        <div className="space-y-2 p-4 text-sm leading-6">
          <p aria-live="polite" className="font-bold text-teal-900">{!point?'أضف نقاطًا لهذا الطابق.':mode==='path'?'اختر نقطة للربط من «'+point.name_ar+'». يبدأ الممر التالي من النقطة الجديدة.':'اختر نقطة ثم اضغط على المخطط لتحديد موقعها أو نقله.'}</p>
          <p className="text-slate-600">الممرات المرسومة للمراجعة فقط. يتطلب الإرشاد مسارًا بخطوات معتمدة في قسم المسارات.</p>
          <details open={pendingURL || undefined}><summary className="cursor-pointer font-bold">صورة المخطط المرجعية</summary>
            <p className="mt-2 text-xs leading-6 text-slate-600">استخدم صورة مسموحًا بنشرها. رابط الصورة متاح لقرّاء بيانات المبنى. عند تغيير الصورة راجع مواقع النقاط.</p>
            <div className="mt-2 flex flex-wrap gap-2">
              <input type="url" dir="ltr" aria-label="رابط صورة المخطط" className={input+' min-w-0 flex-1'} placeholder="https://…" value={url}
                onChange={e=>{setUrl(e.target.value);onDirty(dirty || e.target.value.trim()!==draft.image);}}/>
              <button className="secondary-action" onClick={()=>{
                if(!validImage(url.trim()))return setError('أدخل رابط صورة صالحًا يبدأ بـ https://');
                setImageFailed(false); change({...draft,image:url.trim()});
              }}>{url.trim()?'تطبيق الصورة':'استخدام الشبكة'}</button>
            </div>
          </details>
          {imageFailed && <p role="alert" className="text-rose-800">تعذّر عرض الصورة. صحّح الرابط أو امسحه واختر استخدام الشبكة.</p>}
        </div>
      </div>
      <aside className="min-w-0 space-y-4 rounded-3xl border bg-white p-4 text-sm">
        <h3 className="font-black">نقاط الطابق</h3>
        {!!points.length && <div className="max-h-56 space-y-1 overflow-auto">
          {points.map((p,i)=><button key={p.id} aria-pressed={p.id===selected} onClick={()=>choose(p.id)}
            className={'flex w-full items-center gap-2 rounded-xl border p-3 text-right '+(p.id===selected?'border-teal-600 bg-teal-50':'border-transparent hover:bg-slate-50')}>
            <span className="font-black text-teal-800">{i+1}</span>
            <span className="min-w-0 flex-1 break-words font-bold">{p.name_ar}<small className="block font-normal text-slate-600">{pointLabels[p.type]}{p.is_active?'':' · غير نشطة'}</small></span>
            <span className="text-xs">{draft.positions[p.id]?'محددة':'دون موضع'}</span>
          </button>)}
        </div>}
        {point && <div className="space-y-3 border-t pt-3">
          <p className="font-bold">{point.name_ar}</p>
          <p className="text-xs text-slate-600">الموضع بالنسبة المئوية من أعلى اليسار</p>
          <div className="grid grid-cols-2 gap-2" dir="ltr">
            {(['x','y'] as const).map(axis=><label key={axis} className="font-bold">{axis.toUpperCase()} %
              <input type="number" min="0" max="100" step="0.01" className={input} value={position?.[axis] ?? ''}
                onChange={e=>{if(Number.isFinite(e.target.valueAsNumber))place({x:position?.x??50,y:position?.y??50,[axis]:percentage(e.target.valueAsNumber)});}}/>
            </label>)}
          </div>
          {position && <button className="text-xs font-bold text-rose-800 underline" onClick={()=>{
            if(!draft.paths.some(pair=>pair.includes(selected)) || window.confirm('إزالة الموضع والممرات المتصلة به من الرسم؟ ستبقى النقطة في الدليل.')){
              change(unplace(draft,selected));setMode('pin');setTarget('');
            }
          }}>إزالة الموضع من الرسم</button>}
          {position && placed.length>1 && <div className="space-y-2">
            <select aria-label="نهاية الممر" value={target} className={input} onChange={e=>setTarget(e.target.value)}>
              <option value="">اختر نهاية الممر</option>
              {placed.filter(p=>p.id!==selected).map(p=><option key={p.id} value={p.id}>{p.name_ar}</option>)}
            </select>
            <button className="secondary-action w-full" disabled={!target} onClick={()=>join(target)}>ربط النقطتين</button>
          </div>}
          <a href={'/points?edit='+point.id} target="_blank" rel="noreferrer" className="block font-bold text-teal-800 underline">مراجعة بيانات النقطة في نافذة جديدة</a>
        </div>}
        <details open={!points.length || undefined} className="border-t pt-3">
          <summary className="cursor-pointer font-bold">إضافة نقطة غير نشطة</summary>
          {(dirty || pendingURL) ? <p className="mt-3">احفظ المخطط قبل إضافة نقطة جديدة.</p> :
            <form onSubmit={addPoint} className="mt-3 space-y-2">
              <input name="ar" aria-label="اسم النقطة بالعربية" className={input} placeholder="الاسم بالعربية" required maxLength={120}/>
              <input name="en" dir="ltr" aria-label="اسم النقطة بالإنجليزية" className={input} placeholder="English name" required maxLength={120}/>
              <select name="type" aria-label="نوع النقطة" className={input}>{pointTypes.map(([type,name])=><option key={type} value={type}>{name}</option>)}</select>
              <button className="secondary-action w-full">إضافة النقطة</button>
            </form>}
        </details>
      </aside>
    </div>
    {!!draft.paths.length && <div className="surface-panel"><h3 className="mb-3 font-black">ممرات الطابق</h3>
      <ul className="grid gap-2 sm:grid-cols-2">{draft.paths.map(([a,b],i)=><li key={a+b} className="flex items-center justify-between gap-2 rounded-xl bg-slate-50 px-4 py-2 text-sm">
        <span>{label(a)} ↔ {label(b)}</span><button className="secondary-action" aria-label={'إزالة الممر بين '+label(a)+' و'+label(b)} onClick={()=>change({...draft,paths:draft.paths.filter((_,index)=>i!==index)})}><Trash2 size={16}/></button>
      </li>)}</ul>
    </div>}
  </fieldset>;
}
