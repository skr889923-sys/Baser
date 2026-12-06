'use client';

import { useMemo, useState } from 'react';
import L from 'leaflet';
import { CircleMarker, MapContainer, Marker, Polyline, TileLayer, Tooltip, useMapEvents } from 'react-leaflet';
import { lineLengthMeters, type CampusNetwork, type EdgeFeature, type Position } from '@baser/navigation';
import { drawWalkway, toMapCoordinates as latLng, toGeoJSONPosition as position } from '@/lib/walkway';
import { SATELLITE_ATTRIBUTION, SATELLITE_URL, STREET_ATTRIBUTION, STREET_URL } from '@/lib/map-basemaps';
import 'leaflet/dist/leaflet.css';

type Sketch = { from: string; to: string; turns: Position[] };
type Props = {
  network: CampusNetwork;
  initialEdge: string;
  busy: boolean;
  published: boolean;
  onDirty: (dirty: boolean) => void;
  onSave: (edge: EdgeFeature) => void;
};

const bendIcon = L.divIcon({ className: 'walkway-bend', iconSize: [20, 20], iconAnchor: [10, 10] });
const control = 'mt-1 w-full rounded-xl border border-slate-300 bg-white p-2.5 text-sm';

function ClickToDraw({ add }: { add: (point: Position) => void }) {
  useMapEvents({ click: e => add(position(e.latlng)) });
  return null;
}

function sketchFor(edge?: EdgeFeature): Sketch {
  return edge
    ? { from: edge.properties.from, to: edge.properties.to, turns: edge.geometry.coordinates.slice(1, -1) }
    : { from: '', to: '', turns: [] };
}

export default function WalkwayEditor({ network, initialEdge, busy, published, onDirty, onSave }: Props) {
  const [edgeId, setEdgeId] = useState(initialEdge);
  const edge = network.edges.features.find(f => f.properties.id === edgeId);
  const [sketch, setSketch] = useState(() => sketchFor(edge));
  const [history, setHistory] = useState<Sketch[]>([]);
  const [drag, setDrag] = useState<{ index: number; point: Position } | null>(null);
  const [satellite, setSatellite] = useState(false);
  const [tileError, setTileError] = useState(false);
  const [error, setError] = useState('');
  const nodes = useMemo(() => new Map(network.nodes.features.map(n => [n.properties.id, n])), [network.nodes]);
  const from = nodes.get(sketch.from);
  const to = nodes.get(sketch.to);
  const turns = sketch.turns.map((p, i) => drag?.index === i ? drag.point : p);
  const coordinates = [...(from ? [from.geometry.coordinates] : []), ...turns, ...(to ? [to.geometry.coordinates] : [])];
  const meters = lineLengthMeters(coordinates);
  const dirty = history.length > 0;
  const edit = (next: Sketch) => {
    if (busy) return;
    setHistory([...history, sketch]); setSketch(next); setError(''); onDirty(true);
  };
  const discard = () => {
    setHistory([]); setSketch(sketchFor(edge)); setDrag(null); setError(''); onDirty(false);
  };
  const selectEdge = (id: string) => {
    setEdgeId(id); setSketch(sketchFor(network.edges.features.find(f => f.properties.id === id)));
    setError(''); setDrag(null);
  };
  const undo = () => {
    if (!dirty) return;
    setSketch(history[history.length - 1]); setHistory(history.slice(0, -1)); onDirty(history.length > 1); setError('');
  };
  const chooseNode = (id: string) => {
    if (edge || busy) return;
    if (!sketch.from && id !== sketch.to) edit({ ...sketch, from: id });
    else if (!sketch.to && id !== sketch.from) edit({ ...sketch, to: id });
  };
  const insert = (p: Position, index = sketch.turns.length) => {
    if (!from || busy) return;
    edit({ ...sketch, turns: [...sketch.turns.slice(0, index), p, ...sketch.turns.slice(index)] });
  };
  const replaceTurn = (i: number, p: Position) => {
    setDrag(null);
    const old = sketch.turns[i];
    if (old[0] !== p[0] || old[1] !== p[1]) edit({ ...sketch, turns: sketch.turns.map((v, n) => n === i ? p : v) });
  };
  const save = () => {
    if (!from || !to || !dirty || busy) return;
    try {
      onSave(drawWalkway(from, to, sketch.turns, edge));
    } catch (cause) { setError(cause instanceof Error ? cause.message : 'تعذر إعداد الممر للحفظ.'); }
  };
  const bounds = useMemo(() => L.latLngBounds((edge ? edge.geometry.coordinates : network.nodes.features.map(n => n.geometry.coordinates)).map(latLng)), [edge, network.nodes]);
  const backgroundLines = useMemo(() => network.edges.features.filter(f => f !== edge).map(f =>
    <Polyline key={f.properties.id} positions={f.geometry.coordinates.map(latLng)} interactive={false}
      pathOptions={{ color: '#566a77', opacity: .6, weight: 3 }} />
  ), [network.edges, edge]);
  const nodeName = (id: string) => nodes.get(id)?.properties.name_ar || id;
  return <section aria-label="محرر ممرات المشي" className="space-y-4 rounded-2xl border border-slate-200 bg-white p-4 sm:p-5">
    <div className="flex flex-wrap items-center justify-between gap-3">
      <h2 className="text-xl font-bold">رسم ممر المشي</h2>
      <strong className="rounded-lg bg-teal-50 px-3 py-2 text-sm text-teal-900">طول الممر <output aria-label="طول الممر">{meters > 0 ? Math.max(1, Math.round(meters)) : 0}</output> م</strong>
    </div>
    <fieldset disabled={busy} className="grid gap-3 sm:grid-cols-3">
      <label className="text-sm font-bold">الممر
        <select aria-label="الممر" className={control} value={edgeId} disabled={dirty} onChange={e => selectEdge(e.target.value)}>
          <option value="">ممر جديد</option>
          {network.edges.features.map(({ properties: p }) => <option key={p.id} value={p.id}>{nodeName(p.from)} ← {nodeName(p.to)} · {p.id}</option>)}
        </select>
      </label>
      {(['from', 'to'] as const).map(key => <label key={key} className="text-sm font-bold">{key === 'from' ? 'بداية الممر' : 'نهاية الممر'}
        <select className={control} value={sketch[key]} disabled={!!edge || (key === 'to' && !from)} onChange={e => edit({ ...sketch, [key]: e.target.value })}>
          <option disabled value="">اختر نقطة من الشبكة</option>
          {network.nodes.features.map(({ properties: p }) => <option key={p.id} disabled={p.id === sketch[key === 'from' ? 'to' : 'from']} value={p.id}>{nodeName(p.id)}</option>)}
        </select>
      </label>)}
    </fieldset>
    <div className="flex flex-wrap items-center justify-between gap-2">
      <p className="text-sm leading-6 text-slate-600">{!from ? 'اختر نقطة البداية من الخريطة أو القائمة.' : 'انقر لإضافة الانعطافات بترتيب السير، أو انقر على الخط لإدراج انعطاف بين نقطتين. اسحب الدوائر البيضاء لضبطها.'} {from && !to && 'اختر نقطة من الشبكة لنهاية الممر.'}</p>
      <label className="flex items-center gap-2 text-sm"><input type="checkbox" checked={satellite} onChange={e => { setSatellite(e.target.checked); setTileError(false); }} />قمر صناعي</label>
    </div>
    {tileError && <p role="status" className="text-sm text-amber-800">تعذّر تحميل بعض صور الخريطة. يمكنك تبديل العرض أو متابعة الرسم على نقاط الشبكة.</p>}
    <MapContainer key={edgeId} bounds={bounds} boundsOptions={{ padding: [28, 28], maxZoom: 19 }} maxZoom={21}
      className="admin-editor-map isolate rounded-xl" style={{ height: 'clamp(320px, 55vh, 580px)' }}>
      <TileLayer key={String(satellite)} url={satellite ? SATELLITE_URL : STREET_URL} attribution={satellite ? SATELLITE_ATTRIBUTION : STREET_ATTRIBUTION}
        maxNativeZoom={19} maxZoom={21} eventHandlers={{ tileerror: () => setTileError(true) }} />
      <ClickToDraw add={insert} />
      {backgroundLines}
      {coordinates.slice(1).map((p, i) => <Polyline key={i} positions={[latLng(coordinates[i]), latLng(p)]}
        bubblingMouseEvents={false} pathOptions={{ color: '#0b766c', weight: 6 }} eventHandlers={{ click: e => insert(position(e.latlng), i) }} />)}
      {network.nodes.features.map(n => {
        const id = n.properties.id;
        const endpoint = id === sketch.from || id === sketch.to;
        return <CircleMarker key={id} center={latLng(n.geometry.coordinates)} radius={endpoint ? 9 : 6} bubblingMouseEvents={false}
          pathOptions={{ color: 'white', weight: 2, fillOpacity: 1, fillColor: id === sketch.from ? '#11675f' : id === sketch.to ? '#b45309' : '#46586a' }}
          eventHandlers={{ click: () => chooseNode(id) }}><Tooltip>{nodeName(id)}</Tooltip></CircleMarker>;
      })}
      {turns.map((point, i) => <Marker key={i} position={latLng(point)} icon={bendIcon} draggable={!busy} title={`انعطاف ${i + 1}`}
        bubblingMouseEvents={false} eventHandlers={{
          drag: e => setDrag({ index: i, point: position((e.target as L.Marker).getLatLng()) }),
          dragend: e => replaceTurn(i, position((e.target as L.Marker).getLatLng())),
        }} />)}
    </MapContainer>
    {error && <p role="alert" className="text-red-800">{error}</p>}
    <div className="flex flex-wrap items-center gap-3">
      <button className="primary-action disabled:opacity-50" disabled={busy || !dirty || !from || !to || meters <= 0} onClick={save}>
        {published ? 'حفظ الممر كمسودة وسحب الشبكة من الإرشاد' : 'حفظ الممر في مسودة الشبكة'}
      </button>
      <button className="secondary-action disabled:opacity-50" disabled={busy || !dirty} onClick={undo}>تراجع</button>
      <button className="secondary-action disabled:opacity-50" disabled={busy || !dirty} onClick={discard}>إلغاء التعديلات</button>
    </div>
  </section>;
}
