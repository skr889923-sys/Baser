import { campusWeb } from '../src/lib/field-mode';
import { campusDestinations, metersAr } from '@baser/navigation';
import React, { useEffect, useRef, useState } from 'react';
import { View, TouchableOpacity } from 'react-native';
import { AppText as Text } from '../src/components/Typography';
import { useLocalSearchParams, useRouter } from 'expo-router';
import type { CampusNetwork, NetworkPlan } from '@baser/navigation';
import type { NavigationPoint, RouteType } from '@baser/types';
import SupabaseService from '../src/services/SupabaseService';
import NavigationService from '../src/services/NavigationService';
import CampusNetworkService from '../src/services/CampusNetworkService';
import VoiceService from '../src/services/VoiceService';
import MapWrapper from '../src/components/MapWrapper';
import { useNavigationStore } from '../src/store/useNavigationStore';
import { ScreenShell, PrimaryButton, getInterfaceTheme } from '../src/components/BlindInterface';

import { FieldNotice } from '../src/components/FieldNotice';
export default campusWeb ? FieldNotice : CampusScreen;

function CampusScreen() {
  const router = useRouter();
  const resume = useLocalSearchParams<{ networkId?: string; goal?: string; roomId?: string }>();
  const { language, isHighContrast, routeTypePreference, setRoutePreference, startNavigation } = useNavigationStore();
  const ar = language === 'ar', theme = getInterfaceTheme(isHighContrast);
  const [networks, setNetworks] = useState<CampusNetwork[]>([]);
  const [networkId, setNetworkId] = useState('');
  const [start, setStart] = useState('');
  const [goal, setGoal] = useState('');
  const [plan, setPlan] = useState<NetworkPlan | null>(null);
  const [rooms, setRooms] = useState<NavigationPoint[]>([]);
  const [room, setRoom] = useState<string | null>('');
  const [loadedPlan, setLoadedPlan] = useState<NetworkPlan | null>(null);
  const loadingRooms = !!plan && loadedPlan !== plan;
  const [indoorMessage, setIndoorMessage] = useState('');
  const [message, setMessage] = useState('');
  const [busy, setBusy] = useState(false);
  const epoch = useRef(0);
  const previousPreference = useRef(routeTypePreference);
  const network = networks.find(n => n.id === networkId);
  const destinations = network ? campusDestinations(network) : [];
  const destination = destinations.find(d => d.key === goal);
  useEffect(() => () => { epoch.current++; }, []);
  useEffect(() => {
    let current = true;
    setRooms([]); setRoom(''); setIndoorMessage('');
    const entry = plan?.network.indoorEntry;
    if (!plan) return;
    const retained = resume.networkId === plan.network.id && resume.goal === plan.network.destinationKey && resume.roomId;
    let timeout: ReturnType<typeof setTimeout> | undefined;
    function restore(choices: NavigationPoint[]) {
      if (!current) return;
      current = false;
      clearTimeout(timeout);
      setRooms(choices);
      if (retained && choices.some(p => p.id === retained)) setRoom(retained);
      else if (retained) {
        setRoom(null);
        const text = ar ? 'القاعة السابقة غير متاحة. اختر وجهة أخرى أو أكّد الاكتفاء بالمدخل.' : 'Previous room unavailable. Select another destination or confirm entrance only.';
        setIndoorMessage(text);
        void VoiceService.speak(text, language);
      } else if (entry && !choices.length) {
        setIndoorMessage(ar ? 'الوجهات الداخلية غير متاحة. يمكنك المتابعة إلى المدخل.' : 'Indoor destinations unavailable. You can still travel to the entrance.');
      }
      setLoadedPlan(plan);
    }
    if (entry) {
      timeout = setTimeout(() => restore([]), 12000);
      void SupabaseService.getNavigationPoints().then(points => restore(NavigationService.indoorDestinations(points, entry)))
        .catch(() => restore([]));
    } else restore([]);
    return () => { current = false; clearTimeout(timeout); };
  }, [plan, ar, language, resume.networkId, resume.goal, resume.roomId]);
  const invalidate = () => { epoch.current++; setPlan(null); setMessage(''); setBusy(false); };
  const load = async () => {
    invalidate(); const version = epoch.current; setBusy(true);
    try {
      const data = await CampusNetworkService.list();
      if (epoch.current !== version) return;
      const target = resume.networkId ? data.find(item => item.id === resume.networkId) : data[0];
      const destination = target && campusDestinations(target).find(b => b.key === resume.goal);
      setNetworks(data); setNetworkId(target?.id ?? ''); setStart(''); setGoal(destination?.key ?? '');
      if (resume.networkId && data.length) {
        const prompt = destination
          ? (ar ? 'احتفظنا بالوجهة. اختر نقطة تعرف أنك تقف عندها الآن.' : 'Destination retained. Choose a point you can confirm you are at.')
          : (ar ? 'الوجهة السابقة غير متاحة. تحقّق من موقعك واختر وجهة متاحة.' : 'Previous destination unavailable. Confirm your position and choose an available destination.');
        setMessage(prompt);
        void VoiceService.speak(prompt, language);
      }
      if (!data.length) setMessage(ar ? 'لا تتوفر حاليًا مسارات خارجية معتمدة للحرم الجامعي.' : 'No current field-verified network has been published.');
    } catch (e) { if (epoch.current === version) setMessage(ar && e instanceof Error ? e.message : 'Could not load campus networks.'); }
    finally { if (epoch.current === version) setBusy(false); }
  };
  useEffect(() => { load(); }, [language, resume.networkId, resume.goal]);
  useEffect(() => { if (previousPreference.current !== routeTypePreference) { previousPreference.current = routeTypePreference; invalidate(); } }, [routeTypePreference]);
  const calculate = async (begin: boolean) => {
    if (!networkId || !start || !destination || busy || (begin && (loadingRooms || room === null))) return;
    const version = ++epoch.current; setBusy(true); setMessage(''); if (!begin) setPlan(null);
    try {
      const next = await CampusNetworkService.plan(networkId, start, destination.target, routeTypePreference);
      if (epoch.current !== version) return;
      if (!next) {
        setPlan(null);
        const text = ar ? 'أنت عند الوجهة بالفعل أو لا يوجد مسار مناسب من نقطة البداية المحددة.' : 'No suitable path from this start, or you are already at the destination.';
        setMessage(text); VoiceService.speak(text); return;
      }
      if (!begin) setPlan(next);
      if (begin && (plan?.route.id !== next.route.id || plan.network.indoorEntry !== next.network.indoorEntry)) {
        setPlan(next);
        const changed = ar ? 'تغير المسار. راجع الخطوات الجديدة وأكّد البداية مجددًا.' : 'Route changed. Review the new steps and confirm again.';
        setMessage(changed);
        void VoiceService.speak(changed, language);
        return;
      }
      if (begin) {
        if (room && next.network.indoorEntry) {
          const points = await SupabaseService.getNavigationPoints();
          const entry = next.network.indoorEntry;
          const allowed = NavigationService.indoorDestinations(points, entry).some(p => p.id === room);
          const indoor = allowed && await NavigationService.findGuidance(entry, room, routeTypePreference, points);
          if (epoch.current !== version) return;
          if (!indoor) {
            const text = ar ? 'لا يوجد مسار داخلي متاح لهذه الوجهة. اختر وجهة أخرى أو اكتفِ بالمدخل.' : 'No indoor route available. Choose a different destination or the entrance only.';
            setMessage(text); void VoiceService.speak(text, language); return;
          }
          await CampusNetworkService.checkActive(next.network);
          if (epoch.current !== version) return;
          next.network.indoorDestination = room;
        }
        if (!startNavigation(next.route, next.steps, next.destination, next.network)) throw new Error('تعذر بدء الإرشاد لهذا المسار.');
        router.push('/navigation');
      } else {
        VoiceService.speak(ar ? `المسافة إلى ${next.destination.name_ar} هي ${metersAr(next.route.distance_meters)}.` : `${next.route.distance_meters} ${next.route.distance_meters === 1 ? 'meter' : 'meters'} to ${next.destination.name_en}.`);
      }
    } catch (e) {
      if (epoch.current !== version) return;
      setPlan(null);
      const text = ar ? 'تعذّر التحقق من المسار. راجع الاتصال وحاول مجددًا.' : 'Could not confirm route availability.';
      setMessage(text); VoiceService.speak(text);
    } finally { if (epoch.current === version) setBusy(false); }
  };
  const choice = (id: string, label: string, selected: boolean, action: () => void, affectsRoute = true) => (
    <TouchableOpacity key={id} onPress={() => { if (affectsRoute) invalidate(); action(); }} disabled={busy}
      accessibilityRole="button" accessibilityLabel={label} accessibilityState={{ selected, disabled: busy }}
      style={{ padding: 18, marginVertical: 4, borderRadius: 16, borderWidth: 2, borderColor: selected ? theme.accent : theme.borderSoft, backgroundColor: theme.surface }}>
      <Text style={{ color: theme.text, fontSize: 18 }}>{selected ? '✓ ' : ''}{label}</Text>
    </TouchableOpacity>
  );
  const heading = (text: string) => <Text style={{ color: theme.text, fontSize: 22, fontWeight: '800', marginVertical: 18 }}>{text}</Text>;
  return <ScreenShell highContrast={isHighContrast}>
    <Text style={{ color: theme.textMuted, fontSize: 17, lineHeight: 26 }}>{ar ? 'اختر النقطة التي تقف عندها الآن، ثم اختر المبنى أو بوابة العودة. سنختار المدخل الذي يناسب احتياجاتك.' : 'Choose the point where you are physically standing, then a building or exit gate. We will select a suitable entrance.'}</Text>
    {message ? <Text accessibilityRole="alert" accessibilityLiveRegion="assertive" style={{ color: theme.warning, fontSize: 18, marginVertical: 16 }}>{message}</Text> : null}
    {networks.map(n => choice(n.id, ar ? n.name_ar : n.name_en, n.id === networkId, () => { setNetworkId(n.id); setStart(''); setGoal(''); }))}
    {network ? <>
      {heading(ar ? 'نقطة البداية' : 'I am standing at')}
      {network.nodes.features.filter(n => n.properties.status === 'active' && n.properties.name_ar.trim() && n.properties.name_en.trim()).map(n => choice(n.properties.id, (ar ? n.properties.name_ar : n.properties.name_en) || n.properties.id, start === n.properties.id, () => setStart(n.properties.id)))}
      {heading(ar ? 'الوجهة' : 'Destination')}
      {destinations.map(d => {
        const label = 'nodeId' in d.target ? (ar ? 'العودة إلى ' + d.name_ar : 'Return to ' + d.name_en)
          : (ar ? d.name_ar : d.name_en);
        return choice(d.key, label, goal === d.key, () => setGoal(d.key));
      })}
      {heading(ar ? 'احتياجات المسار' : 'Route needs')}
      {([
        ['safe_accessible', 'مهيّأ للكراسي المتحركة والإرشاد الصوتي', 'Wheelchair and voice guidance'],
        ['wheelchair', 'مناسب للكراسي المتحركة', 'Wheelchair'],
        ['blind_friendly', 'مناسب للمكفوفين وضعاف البصر', 'Blind or low vision'],
        ['fastest', 'أقصر مسار — قد يحتوي على سلالم', 'Shortest route — may include stairs'],
      ] as [RouteType, string, string][]).map(([id, arabic, english]) => choice(id, ar ? arabic : english, routeTypePreference === id, () => setRoutePreference(id)))}
      <PrimaryButton theme={theme} title={busy ? (ar ? 'نتحقق من المسار…' : 'Checking route...') : (ar ? 'عرض المسار' : 'Preview route')}
        accessibilityLabel={ar ? 'حساب المسار المناسب' : 'Calculate suitable route'} disabled={busy || !start || !destination} onPress={() => calculate(false)} />
    </> : null}
    {plan ? <View style={{ marginVertical: 16 }}>
      {heading(ar ? `${plan.destination.name_ar} · ${metersAr(plan.route.distance_meters)}` : `${plan.destination.name_en} · ${plan.route.distance_meters} m`)}
      <View style={{ height: 240, borderRadius: 18, overflow: 'hidden', marginBottom: 16 }}>
        <MapWrapper location={null} destination={plan.destination} segments={plan.network.segments} />
      </View>
      {plan.steps.map(step => <Text key={step.id} style={{ color: theme.text, fontSize: 18, lineHeight: 28, marginBottom: 12 }}>{step.step_order}. {ar ? step.instruction_ar : step.instruction_en}</Text>)}
      {indoorMessage ? <Text style={{color: theme.warning, fontSize: 17}}>{indoorMessage}</Text> : null}
      {loadingRooms && <Text accessibilityLiveRegion="polite" style={{color: theme.text}}>{ar ? 'نتحقق من الوجهات الداخلية…' : 'Checking indoor destinations…'}</Text>}
      {!loadingRooms && (rooms.length > 0 || room === null) && <>
        {heading(ar ? 'وجهة داخلية اختيارية' : 'Optional indoor destination')}
        <Text style={{color: theme.text, fontSize: 17}}>{ar ? 'عند الوصول، امسح رمز المدخل لتأكيد موقعك ومراجعة المسار الداخلي.' : 'Scan the entrance tag on arrival to confirm your position and review the indoor route.'}</Text>
        {choice('entrance', ar ? 'المدخل فقط' : 'Entrance only', room === '', () => { setRoom(''); setMessage(''); setIndoorMessage(''); }, false)}
        {rooms.map(p=>choice(p.id, ar ? p.name_ar : p.name_en, p.id === room, () => { setRoom(p.id); setMessage(''); setIndoorMessage(''); }, false))}
      </>}
      <PrimaryButton theme={theme} title={ar ? 'أنا عند نقطة البداية، ابدأ الإرشاد' : 'I am at the start — begin guidance'}
        accessibilityLabel={ar ? 'تأكيد موقعي عند البداية وبدء الإرشاد' : 'Confirm I am at the start and begin guidance'} disabled={busy || loadingRooms || room === null} onPress={() => calculate(true)} />
    </View> : null}
    <PrimaryButton theme={theme} title={ar ? 'تحديث الشبكات' : 'Refresh networks'} accessibilityLabel={ar ? 'تحديث شبكات الحرم' : 'Refresh campus networks'} disabled={busy} onPress={load} variant="secondary" />
  </ScreenShell>;
}
