'use client';

import { useRef, useState } from 'react';
import { isAdministrator } from '@/lib/administration';
import { requireMapEditorAccess } from '@/lib/map-permissions';
import { supabase } from '@/lib/supabase';
import { applyWaypoints, previewWaypoints } from '@/lib/waypoint-upgrade';
import { useAdminRole } from './AdminRoleContext';

export default function WaypointUpgrade({ refresh }: { refresh: () => Promise<void> }) {
  const { role } = useAdminRole();
  const [preview, setPreview] = useState<Awaited<ReturnType<typeof previewWaypoints>>>();
  const [message, setMessage] = useState('');
  const [busy, setBusy] = useState(false);
  const lock = useRef(false);
  if (!isAdministrator(role)) return null;

  async function run(apply: boolean) {
    if (lock.current) return;
    lock.current = true;
    setBusy(true);
    setMessage('جارٍ التحقق من الدليل…');
    try {
      await requireMapEditorAccess(supabase);
      if (apply && preview) {
        await applyWaypoints(supabase, preview, done => setMessage('تم تأكيد ' + done + ' من ' + preview.length));
      }
      const rows = await previewWaypoints(supabase);
      setPreview(rows);
      setMessage(rows.length ? 'راجع التعديلات قبل الحفظ.' : 'اكتمل التحقق. لا توجد تعديلات متبقية.');
    } catch (error) {
      setPreview(undefined);
      setMessage((error instanceof Error ? error.message : 'تعذّر إتمام العملية.') + ' أعد المعاينة للتحقق مما تبقّى.');
    } finally {
      if (apply) await refresh();
      lock.current = false;
      setBusy(false);
    }
  }
  return <details className="rounded-xl bg-white border p-4">
    <summary className="cursor-pointer font-bold">مراجعة أسماء نقاط التوجيه وتعليمات المسارات</summary>
    <p className="my-3">تختصر المعاينة تعليمات السير بالعربية والإنجليزية إلى الحركة والمسافة، وتُبقي أسماء النقاط للمراجعة الإدارية. راجع المعالم ميدانيًا قبل اعتمادها للمشي. تبقى الروابط والمسافات والاتجاهات والتنبيهات كما هي.</p>
    <button type="button" disabled={busy} className="secondary-action" onClick={() => run(false)}>معاينة التعديلات</button>
    <p role="status" className="my-2">{message}</p>
    {preview && preview.length > 0 && <>
      <p>النقاط {preview.filter(c => c.table === 'navigation_points').length} · المسارات {preview.filter(c => c.table === 'routes').length} · التعليمات {preview.filter(c => c.table === 'route_steps').length}</p>
      <div className="max-h-64 overflow-auto my-3">
        <table className="w-full text-right"><thead><tr><th>قبل</th><th>بعد</th><th lang="en">English</th></tr></thead>
          <tbody>{preview.map(c => <tr key={c.table + c.match.id} className="border-t">
            <td>{c.before}</td><td>{c.after}</td><td dir="ltr">{c.patch.name_en || c.patch.instruction_en}</td>
          </tr>)}</tbody>
        </table>
      </div>
      <p>يُحفظ كل سجل على حدة. عند انقطاع الاتصال أعد المعاينة لاستكمال الباقي.</p>
      <button type="button" disabled={busy} className="primary-action mt-3" onClick={() => run(true)}>تطبيق التعديلات المعروضة على الدليل</button>
    </>}
  </details>;
}
