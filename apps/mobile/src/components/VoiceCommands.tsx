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
import { parseCommand } from '../services/voice-commands';
import { getInterfaceTheme } from './BlindInterface';
import { AppText as Text } from './Typography';

type Props =
  | { screen: 'home' }
  | { screen: 'test' }
  | { screen:'walk'; mic:(active:boolean)=>void; action:(intent:'repeat'|'reroute'|'stop'|'remaining')=>void }
  | { screen: 'destination'; initial: string; places: string[]; search: (query: string, alternatives?: string[]) => Promise<void>; choose: (kind: 'next' | 'previous' | 'open' | 'first' | 'second' | 'openFirst' | 'openSecond') => Promise<void> | undefined }
  | { screen: 'emergency'; confirm: () => void }
  | { screen: 'navigation'; lost: () => void; report: () => void; stairs: () => string; repeat: () => Promise<void> | undefined; stop: () => void; remaining: () => string; help: () => void };

type Phase = 'idle' | 'preparing' | 'listening' | 'processing' | 'replying';
const hints: Record<Props['screen'], [string, string]> = {
  test: ['قل جملة قصيرة. سيعرض بصير ما سمعه ويردّده إذا كان الصوت مفعّلًا. لن ينفّذ أي أمر.', 'Say a short phrase. Baser shows what it heard and reads it back if unmuted. No commands will run.'],
  walk: ['توقّف قبل الكلام. قل «كم باقي؟»، «كرر»، «أعد حساب المسار» أو «أوقف الرحلة».','Stop before speaking. Say “How far?”, “Repeat”, “Reroute” or “End trip”.'],
  home: ['قل «أين أنا؟» أو «كلية الهندسة» أو «أحتاج إلى مساعدة».', 'Say “Where am I?”, “Go to Engineering” or “I need help”.'],
  destination: ['قل اسم الوجهة، ثم «التالية» أو «السابقة» أو «افتح النتيجة».', 'Say a destination, then “Next”, “Previous” or “Open result”.'],
  navigation: ['قل «ضعت» أو «بلّغ عن عائق» أو «فيه درج بالطريق؟» أو «أعد التعليمات» أو «كم تبقى للوصول؟» أو «أوقف الرحلة» أو «أحتاج إلى مساعدة».', 'Say “I am lost”, “Report obstacle”, “Are there stairs?”, “Repeat instructions”, “How far?”, “Stop navigation” or “I need help”.'],
  emergency: ['للإرسال، اضغط زر الميكروفون ثم قل «أكّد طلب المساعدة».', 'To send, press the microphone and say “Confirm help request”.'],
};

export function VoiceCommands(props: Props) {
  const router = useRouter();
  const ar = useNavigationStore(state => state.language === 'ar');
  const dialect = useNavigationStore(state => state.speechDialect);
  const theme = getInterfaceTheme(useNavigationStore(state => state.isHighContrast));
  const [available, setAvailable] = useState(false);
  const [phase, setPhase] = useState<Phase>('idle');
  const phaseRef = useRef(phase);
  phaseRef.current = phase;
  const [preview, setPreview] = useState('');
  const finishSpeech = useRef<() => void>();
  const listening = phase === 'listening';
  const [multiple, setMultiple] = useState(false);
  // A single reply can be interrupted with the next mic press. In a
  // conversation the same button must still let the user end the session.
  const canInterrupt = phase === 'replying' && !multiple && (props.screen === 'home' || props.screen === 'destination');
  const pending = phase !== 'idle' && !canInterrupt;
  const followUps = props.screen !== 'test' && props.screen !== 'emergency' && props.screen !== 'walk' && (campusWeb || Platform.OS !== 'web');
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

  useFocusEffect(useCallback(() => {
    setAvailable(supportsVoiceInput());
    setMessage('');
    const listener = AppState.addEventListener('change', state => {
      if (state === 'active') setAvailable(supportsVoiceInput());
      const permissionSheet = Platform.OS === 'ios' && state === 'inactive' && phaseRef.current === 'preparing';
      if (state !== 'active' && !permissionSheet) {
        clearTransfer();
        cancel();
        setHeard('');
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
  }, [ar, dialect]));

  const initial = props.screen === 'destination' ? props.initial : '';
  useEffect(() => {
    if (!initial || latest.current.screen !== 'destination') return;
    const turns = takeTransfer(initial, language, VoiceService.revision);
    if (AppState.currentState !== 'active') return;
    const reply = latest.current.search(initial, turns?.alternatives);
    if (turns?.remaining && supportsVoiceInput()) begin(turns, reply);
  }, [initial, language]);

  if (!available) return (
    <Text style={[styles.notice, { color: theme.textSoft }]}>
      {ar ? 'التعرّف الصوتي غير متاح على هذا الجهاز. استخدم الأزرار.' : 'Speech recognition unavailable on this device. Use the buttons.'}
    </Text>
  );

  const title = listening ? (ar ? 'جارٍ الاستماع… اضغط للإلغاء' : 'Listening… Tap to cancel')
    : phase === 'preparing' ? (ar ? 'تجهيز الميكروفون… اضغط للإلغاء' : 'Starting microphone… Tap to cancel')
    : phase === 'processing' ? (ar ? 'جارٍ التعرّف… اضغط للإلغاء' : 'Recognizing… Tap to cancel')
    : pending ? (ar ? 'إنهاء الجلسة الصوتية' : 'End voice session')
    : props.screen === 'test' ? (ar ? 'اختبر الميكروفون' : 'Test microphone')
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
      if (result.error === 'language') return announce(ar ? 'لهجة التعرّف غير متاحة. جرّب لهجة أخرى من إعدادات الإرشاد.' : 'English speech recognition unavailable. Use the buttons.');
      if (result.error === 'denied') return announce(ar ? 'تحقّق من إذن الميكروفون والتعرّف على الكلام في الإعدادات.' : 'Check microphone and speech recognition permissions in settings.');
      if (result.error === 'unclear') return announce(ar ? 'لم يتّضح الكلام. اضغط الميكروفون وكرّر العبارة.' : 'Speech was unclear. Tap the microphone and try again.');
      if (result.error === 'unavailable') return announce(ar ? 'تعذّر التعرّف على الصوت. استخدم الأزرار أو حاول مجددًا.' : 'Voice input unavailable. Use the buttons or try again.');
      return announce(ar ? 'لم أسمع الأمر. حاول مرة أخرى.' : 'No speech detected. Try again.');
    }
    const actions = latest.current;
    setMessage('');
    if (actions.screen !== 'emergency') setHeard(result.text.slice(0,140));
    if (actions.screen === 'test') {
      if (!session.current) return;
      return VoiceService.readBack((ar ? 'سمعت، ' : 'I heard, ') + result.text.slice(0,140), language, session.current.signal);
    }
    const command = parseCommand(result.text, actions.screen);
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
    if (session.current) {
      cancel();
      if (!canInterrupt) { VoiceService.stop(); return; }
    }
    const owner = new AbortController();
    session.current = owner;
    setMessage('');
    setHeard('');
    setPhase(initialReply ? 'replying' : 'preparing');
    setMultiple(turns.remaining > 1 || !!initialReply);
    const timeout = setTimeout(() => owner.abort(), Math.max(0, turns.expires - Date.now()));
    owner.signal.addEventListener('abort', () => {
      clearTimeout(timeout);
      session.current = null;
      setPhase('idle');
      setPreview('');
      finishSpeech.current = undefined;
      setMultiple(false);
    }, { once: true });
    const active = () => !owner.signal.aborted && AppState.currentState === 'active';
    void runTurns(turns, {
      active, respond, revision: () => VoiceService.revision,
      hear: () => new Promise(resolve => {
        const mic = VoiceService.beginListening();
        const listeningScreen=latest.current;
        setPhase('preparing');
        setMessage('');
        setHeard('');
        if(listeningScreen.screen==='walk') listeningScreen.mic(true);
        const close = () => mic.abort();
        owner.signal.addEventListener('abort', close, { once: true });
        mic.signal.addEventListener('abort', () => {
          owner.signal.removeEventListener('abort', close);
          if(listeningScreen.screen==='walk') listeningScreen.mic(false);
          setPreview('');
          finishSpeech.current = undefined;
          if (active()) setPhase('replying');
          resolve(undefined);
        }, { once: true });
        const deliver = (input: VoiceInput) => {
          resolve(input);
          mic.abort();
        };
        const start = (ready: boolean) => {
          if (mic.signal.aborted || !active()) return close();
          if (!ready) return deliver({error:'microphone'});
          const screen = listeningScreen.screen;
          const search = screen === 'destination' || screen === 'home';
          finishSpeech.current = listenOnce(language, mic.signal, deliver, () => {
            if (!active()) return close();
            setPhase('listening');
            void HapticsService.trigger('continue');
          }, search, {
            screen, dialect,
            places: listeningScreen.screen === 'destination' ? listeningScreen.places : undefined,
            onPreview: screen === 'emergency' ? undefined : setPreview,
            onProcessing: () => setPhase('processing'),
          });
        };
        // Native playback can be releasing the audio route. Keep browser
        // starts synchronous with the button press when nothing is pending.
        const silence = VoiceService.waitForSilence();
        if (silence) void silence.then(start, () => start(false));
        else start(true);
      }),
    }, initialReply).catch(() => {
      if (active()) setMessage(ar ? 'تعذّر إكمال الجلسة.' : 'Session interrupted.');
    }).finally(() => owner.abort());
  }

  return (
    <View style={styles.group}>
      <TouchableOpacity onPress={() => begin(budget(false))} accessibilityRole="button" accessibilityLabel={title}
        accessibilityHint={pending ? undefined : hint}
        style={[styles.button, { backgroundColor: listening ? theme.accent : theme.accentSoft, borderColor: theme.accent }]}>
        <Ionicons name={pending ? 'stop-circle' : 'mic'} size={24} color={listening ? theme.accentDark : theme.accent} />
        <Text style={[styles.label, { color: listening ? theme.accentDark : theme.text }]}>{title}</Text>
      </TouchableOpacity>
      {listening && props.screen !== 'emergency' && finishSpeech.current && (
        <TouchableOpacity accessibilityRole="button" accessibilityLabel={ar ? 'انتهيت من الكلام' : 'Done speaking'}
          onPress={() => finishSpeech.current?.()} style={[styles.button, { borderColor: theme.accent }]}>
          <Ionicons name="checkmark-circle-outline" size={24} color={theme.accent} />
          <Text style={[styles.label, { color: theme.text }]}>{ar ? 'انتهيت من الكلام' : 'Done speaking'}</Text>
        </TouchableOpacity>
      )}
      {!!preview && <Text accessibilityLiveRegion="none" style={[styles.note, {color:theme.textSoft}]}>
        {ar ? '… ' + preview : preview + ' …'}
      </Text>}
      {followUps && !pending && (
        <TouchableOpacity accessibilityRole="button" accessibilityLabel={ar ? 'أوامر متتابعة' : 'Follow-up commands'} style={[styles.button, { borderColor: theme.accent }]}
          onPress={() => begin(budget(true))}>
          <Ionicons name="chatbubbles-outline" size={22} color={theme.accent} />
          <Text style={[styles.label, { color: theme.text }]}>{ar ? 'أوامر متتابعة' : 'Follow-up commands'}</Text>
        </TouchableOpacity>
      )}
      {followUps && (!pending || multiple) &&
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
      {!preview && <Text style={[styles.note, { color: theme.textMuted }]}>{hint}</Text>}
      {!pending && <Text style={[styles.notice, { color: theme.textSoft }]}>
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
