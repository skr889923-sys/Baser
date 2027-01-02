import { campusWeb } from '../lib/field-mode';
import React, { useCallback, useEffect, useRef, useState } from 'react';
import { AppState, Platform, StyleSheet, TouchableOpacity, View } from 'react-native';
import Ionicons from '@expo/vector-icons/Ionicons';
import { useFocusEffect, useRouter } from 'expo-router';
import { useNavigationStore } from '../store/useNavigationStore';
import VoiceService from '../services/VoiceService';
import { budget, clearTransfer, runTurns, takeTransfer, transfer, type TurnBudget } from '../services/voice-turns';
import HapticsService from '../services/HapticsService';
import { listenOnce, supportsVoiceInput, type VoiceInput } from '../services/voice-input';
import { parseCommand, type VoiceContext } from '../services/voice-commands';
import { getInterfaceTheme } from './BlindInterface';
import { AppText as Text } from './Typography';

type Props =
  | { screen: 'home' }
  | { screen:'walk'; mic:(active:boolean)=>void; action:(intent:'repeat'|'reroute'|'stop'|'remaining')=>void }
  | { screen: 'destination'; initial: string; search: (query: string, alternatives?: string[]) => Promise<void>; choose: (kind: 'next' | 'previous' | 'open' | 'first' | 'second' | 'openFirst' | 'openSecond') => Promise<void> | undefined }
  | { screen: 'emergency'; confirm: () => void }
  | { screen: 'navigation'; lost: () => void; report: () => void; stairs: () => string; repeat: () => Promise<void> | undefined; stop: () => void; remaining: () => string; help: () => void };

const hints: Record<VoiceContext, [string, string]> = {
  walk: ['توقّف قبل الكلام. قل «كم باقي؟»، «كرر»، «أعد حساب المسار» أو «أوقف الرحلة».','Stop before speaking. Say “How far?”, “Repeat”, “Reroute” or “End trip”.'],
  home: ['قل «أين أنا؟» أو «كلية الهندسة» أو «أحتاج إلى مساعدة».', 'Say “Where am I?”, “Go to Engineering” or “I need help”.'],
  destination: ['قل اسم الوجهة، ثم «التالية» أو «السابقة» أو «افتح النتيجة».', 'Say a destination, then “Next”, “Previous” or “Open result”.'],
  navigation: ['قل «ضعت» أو «بلّغ عن عائق» أو «فيه درج بالطريق؟» أو «أعد التعليمات» أو «كم تبقى للوصول؟» أو «أوقف الرحلة» أو «أحتاج إلى مساعدة».', 'Say “I am lost”, “Report obstacle”, “Are there stairs?”, “Repeat instructions”, “How far?”, “Stop navigation” or “I need help”.'],
  emergency: ['للإرسال، اضغط زر الميكروفون ثم قل «أكّد طلب المساعدة».', 'To send, press the microphone and say “Confirm help request”.'],
};

export function VoiceCommands(props: Props) {
  const router = useRouter();
  const ar = useNavigationStore(state => state.language === 'ar');
  const theme = getInterfaceTheme(useNavigationStore(state => state.isHighContrast));
  const [available, setAvailable] = useState(false);
  const [listening, setListening] = useState(false);
  const [multiple, setMultiple] = useState(false);
  const [pending, setPending] = useState(false);
  const [heard, setHeard] = useState('');
  useEffect(() => {
    if (!heard) return;
    const timeout = setTimeout(() => setHeard(''), 12000);
    return () => clearTimeout(timeout);
  }, [heard]);
  const [message, setMessage] = useState('');
  const session = useRef<AbortController | null>(null);
  const latest = useRef(props);
  latest.current = props;
  const language = ar ? 'ar' : 'en';
  const hint = campusWeb && props.screen === 'home'
    ? (ar ? 'قل «ابحث عن البوابة الرئيسية» أو «أين أنا؟».' : 'Say “Search for Main Gate” or “Where am I?”.')
    : hints[props.screen][ar ? 0 : 1];
  const cancel = () => session.current?.abort();

  useEffect(() => setAvailable(supportsVoiceInput()), []);
  useFocusEffect(useCallback(() => {
    setMessage('');
    const listener = AppState.addEventListener('change', state => {
      if (state === 'background' || (Platform.OS !== 'ios' && state !== 'active')) {
        clearTransfer();
        cancel();
      }
    });
    const leave=()=>{clearTransfer();cancel();setHeard('');};
    const visibility=()=>{if(document.hidden) leave();};
    if(Platform.OS==='web'){
      window.addEventListener('pagehide',leave);
      document.addEventListener('visibilitychange',visibility);
    }
    return () => {
      if(Platform.OS==='web'){
        window.removeEventListener('pagehide',leave);
        document.removeEventListener('visibilitychange',visibility);
      }
      listener.remove(); cancel(); setHeard('');
    };
  }, [ar]));

  const initial = props.screen === 'destination' ? props.initial : '';
  useEffect(() => {
    if (!initial || latest.current.screen !== 'destination') return;
    const turns = takeTransfer(initial, language, VoiceService.revision);
    const reply = latest.current.search(initial, turns?.alternatives);
    if (turns?.remaining && supportsVoiceInput() && AppState.currentState === 'active') begin(turns, reply);
  }, [initial, language]);

  if (!available) return (
    <Text style={[styles.notice, { color: theme.textSoft }]}>
      {ar ? 'التعرّف الصوتي غير متاح على هذا الجهاز. استخدم الأزرار.' : 'Speech recognition unavailable on this device. Use the buttons.'}
    </Text>
  );

  const title = listening ? (ar ? 'جارٍ الاستماع… اضغط للإلغاء' : 'Listening… Tap to cancel')
    : pending ? (ar ? 'إنهاء الجلسة الصوتية' : 'End voice session')
    : props.screen === 'destination' ? (ar ? 'البحث بالصوت' : 'Voice search')
    : props.screen === 'emergency' ? (ar ? 'التأكيد بالصوت' : 'Confirm by voice')
    : (ar ? 'أمر صوتي' : 'Voice command');

  function announce(text: string) {
    setMessage(text);
    return VoiceService.speak(text, language);
  }

  function respond(result: VoiceInput, turns: TurnBudget) {
    if ('error' in result) {
      if (result.error === 'network') return announce(ar ? 'تعذّر الاتصال بخدمة التعرّف على الكلام. تحقّق من الإنترنت أو استخدم الأزرار.' : 'Speech service unreachable. Check your connection or use the buttons.');
      if (result.error === 'busy') return announce(ar ? 'خدمة التعرّف مشغولة. انتظر قليلًا ثم حاول مرة أخرى.' : 'Speech service busy. Wait a moment and try again.');
      if (result.error === 'microphone') return announce(ar ? 'تعذّر تشغيل الميكروفون. أغلق أي تطبيق يستخدمه ثم حاول مجددًا.' : 'Microphone unavailable. Close other apps using it and try again.');
      if (result.error === 'language') return announce(ar ? 'لغة التعرّف غير متاحة على هذا الجهاز. استخدم الأزرار.' : 'Recognition language unavailable. Use the buttons.');
      if (result.error === 'denied') return announce(ar ? 'لم يُسمح باستخدام الميكروفون. يمكنك استخدام الأزرار.' : 'Microphone access denied. Use the buttons instead.');
      if (result.error === 'unavailable') return announce(ar ? 'تعذّر التعرّف على الصوت. استخدم الأزرار أو حاول مجددًا.' : 'Voice input unavailable. Use the buttons or try again.');
      return announce(ar ? 'لم أسمع الأمر. حاول مرة أخرى.' : 'No speech detected. Try again.');
    }
    if (props.screen==='home' || props.screen==='destination' || props.screen==='walk') setHeard(result.text.slice(0,140));
    const actions = latest.current;
    const command = parseCommand(result.text, actions.screen);
    setMessage('');
    if(actions.screen==='walk' && command.kind!=='finish'){
      switch(command.kind){
        case 'stop': case 'remaining': case 'reroute': case 'repeat': actions.action(command.kind);return;
        default:return announce(hint);
      }
    }
    switch (command.kind) {
      case 'finish':
        void announce(ar ? 'انتهى الاستماع.' : 'Listening stopped.');
        return;
      case 'help':
        if (actions.screen === 'navigation') actions.help(); else router.push('/emergency');
        return;
      case 'locate': router.push('/where-am-i'); return;
      case 'repeat': return actions.screen === 'navigation' ? actions.repeat() : VoiceService.repeatLastInstruction();
      case 'search':
        if (actions.screen === 'destination') return actions.search(command.query, result.alternatives);
        if (actions.screen === 'home') transfer(command.query, language, turns, VoiceService.revision, result.alternatives);
        useNavigationStore.setState({ pendingDestination: command.query });
        router.push('/destination');
        return;
      case 'next': case 'previous': case 'open': case 'first': case 'second': case 'openFirst': case 'openSecond':
        if (actions.screen === 'destination') return actions.choose(command.kind);
        break;
      case 'confirm': if (actions.screen === 'emergency') actions.confirm(); return;
      case 'lost': if (actions.screen === 'navigation') actions.lost(); return;
      case 'report': if (actions.screen === 'navigation') actions.report(); return;
      case 'stairs': if (actions.screen === 'navigation') return announce(actions.stairs()); break;
      case 'remaining': if (actions.screen === 'navigation') return announce(actions.remaining()); break;
      case 'stop': if (actions.screen === 'navigation') actions.stop(); return;
    }
    if (actions.screen === 'emergency') return announce(ar ? 'لم يتم تأكيد الطلب بالصوت.' : 'The request was not confirmed by voice.');
    return announce((ar ? 'لم أفهم الأمر. ' : 'Command not recognized. ') + hint);
  }

  function begin(turns: TurnBudget, initialReply?: Promise<void>) {
    if (session.current) { cancel(); VoiceService.stop(); return; }
    const owner = new AbortController();
    session.current = owner;
    setMessage('');
    setHeard('');
    setPending(true);
    setMultiple(turns.remaining > 1 || !!initialReply);
    const timeout = setTimeout(() => owner.abort(), Math.max(0, turns.expires - Date.now()));
    owner.signal.addEventListener('abort', () => {
      clearTimeout(timeout);
      session.current = null;
      setListening(false);
      setPending(false);
      setMultiple(false);
    }, { once: true });
    const active = () => !owner.signal.aborted && AppState.currentState === 'active';
    void runTurns(turns, {
      active, respond, revision: () => VoiceService.revision,
      hear: () => new Promise(resolve => {
        const mic = VoiceService.beginListening();
        const listeningScreen=latest.current;
        if(listeningScreen.screen==='walk') listeningScreen.mic(true);
        const close = () => mic.abort();
        owner.signal.addEventListener('abort', close, { once: true });
        mic.signal.addEventListener('abort', () => {
          owner.signal.removeEventListener('abort', close);
          if(listeningScreen.screen==='walk') listeningScreen.mic(false);
          setListening(false);
          resolve(undefined);
        }, { once: true });
        listenOnce(language, mic.signal, input => {
          resolve(input);
          mic.abort();
        }, () => {
          if (!active()) return close();
          setListening(true);
          void HapticsService.trigger('continue');
        }, listeningScreen.screen==='destination' || listeningScreen.screen==='home');
      }),
    }, initialReply).catch(() => {
      if (active()) setMessage(ar ? 'تعذّر إكمال الجلسة.' : 'Session interrupted.');
    }).finally(() => owner.abort());
  }

  return (
    <View style={styles.group}>
      <TouchableOpacity onPress={() => begin(budget(false))} accessibilityRole="button" accessibilityLabel={title}
        accessibilityHint={listening ? undefined : hint}
        style={[styles.button, { backgroundColor: listening ? theme.accent : theme.accentSoft, borderColor: theme.accent }]}>
        <Ionicons name={listening ? 'stop-circle' : 'mic'} size={24} color={listening ? theme.accentDark : theme.accent} />
        <Text style={[styles.label, { color: listening ? theme.accentDark : theme.text }]}>{title}</Text>
      </TouchableOpacity>
      {campusWeb && pending && !listening && !message && !heard &&
        <Text style={[styles.notice,{color:theme.textSoft}]}>{ar ? 'انتظر ظهور «جارٍ الاستماع» قبل الكلام.' : 'Wait for Listening before speaking.'}</Text>}
      {props.screen !== 'emergency' && props.screen !== 'walk' && !pending && (campusWeb || Platform.OS !== 'web') && (
        <TouchableOpacity accessibilityRole="button" accessibilityLabel={ar ? 'أوامر متتابعة' : 'Follow-up commands'} style={[styles.button, { borderColor: theme.accent }]}
          onPress={() => begin(budget(true))}>
          <Ionicons name="chatbubbles-outline" size={22} color={theme.accent} />
          <Text style={[styles.label, { color: theme.text }]}>{ar ? 'أوامر متتابعة' : 'Follow-up commands'}</Text>
        </TouchableOpacity>
      )}
      {props.screen !== 'emergency' && props.screen !== 'walk' && (campusWeb || Platform.OS !== 'web') && (!pending || multiple) &&
        <Text style={[styles.notice, { color: theme.textSoft }]}>
          {campusWeb ? (ar ? 'حتى ٥ أوامر في دقيقة. انتظر «جارٍ الاستماع». قل «أوقف الاستماع» للإنهاء.'
            : '5 commands per minute. Wait for Listening. Say “Stop listening” to finish.')
            : ar ? 'حتى ٥ أوامر خلال دقيقة. انتظر الاهتزاز بعد كل رد. قل «أوقف الاستماع» للإنهاء.'
            : 'Up to 5 commands in one minute. Wait for the vibration after each reply. Say “Stop listening” to finish.'}
        </Text>}
      {heard && <Text style={[styles.note,{color:theme.accent}]}>
        {ar ? 'سمعت «'+heard+'»' : 'Heard “'+heard+'”'}
      </Text>}
      {message ? <Text accessibilityLiveRegion="polite" style={[styles.note, { color: theme.text }]}>{message}</Text> : null}
      <Text style={[styles.note, { color: theme.textMuted }]}>{hint}</Text>
      {!listening && <Text style={[styles.notice, { color: theme.textSoft }]}>
        {Platform.OS !== 'web'
          ? (ar ? 'قد يرسل نظام الهاتف صوتك إلى خدمة التعرّف على الكلام أثناء الاستماع.' : 'Your device may send audio to its speech service while listening.')
          : ar ? 'قد يرسل المتصفح صوتك إلى خدمة التعرّف على الكلام.' : 'Your browser may send audio to a speech recognition service.'}
      </Text>}
    </View>
  );
}

const styles = StyleSheet.create({
  group: { gap: 6, marginVertical: 12, alignSelf: 'stretch' },
  button: { flexDirection: 'row', alignItems: 'center', justifyContent: 'center', minHeight: 56, padding: 12, gap: 8, borderWidth: 1.5, borderRadius: 18 },
  label: { fontSize: 18, fontWeight: '800', flexShrink: 1 },
  note: { fontSize: 16, fontWeight: '600', lineHeight: 23 },
  notice: { fontSize: 14, lineHeight: 20 },
});
