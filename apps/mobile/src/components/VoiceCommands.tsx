import React, { useCallback, useEffect, useRef, useState } from 'react';
import { AppState, Platform, StyleSheet, TouchableOpacity, View } from 'react-native';
import Ionicons from '@expo/vector-icons/Ionicons';
import { useFocusEffect, useRouter } from 'expo-router';
import { useNavigationStore } from '../store/useNavigationStore';
import VoiceService from '../services/VoiceService';
import { listenOnce, supportsVoiceInput } from '../services/voice-input';
import { parseCommand, type VoiceContext } from '../services/voice-commands';
import { getInterfaceTheme } from './BlindInterface';
import { AppText as Text } from './Typography';

type Props =
  | { screen: 'home' }
  | { screen: 'destination'; search: (query: string) => void }
  | { screen: 'emergency'; confirm: () => void }
  | { screen: 'navigation'; lost: () => void; report: () => void; stairs: () => string; repeat: () => void; stop: () => void; remaining: () => string; help: () => void };

const hints: Record<VoiceContext, [string, string]> = {
  home: ['قل «أين أنا؟» أو «أريد الذهاب إلى المكتبة» أو «أحتاج إلى مساعدة».', 'Say “Where am I?”, “Go to the library” or “I need help”.'],
  destination: ['قل اسم الوجهة للبحث عنها.', 'Say a destination name to search.'],
  navigation: ['قل «ضعت» أو «بلّغ عن عائق» أو «فيه درج بالطريق؟» أو «أعد التعليمات» أو «كم تبقى للوصول؟» أو «أوقف الرحلة» أو «أحتاج إلى مساعدة».', 'Say “I am lost”, “Report obstacle”, “Are there stairs?”, “Repeat instructions”, “How far?”, “Stop navigation” or “I need help”.'],
  emergency: ['للإرسال، اضغط زر الميكروفون ثم قل «أكّد طلب المساعدة».', 'To send, press the microphone and say “Confirm help request”.'],
};

export function VoiceCommands(props: Props) {
  const router = useRouter();
  const ar = useNavigationStore(state => state.language === 'ar');
  const theme = getInterfaceTheme(useNavigationStore(state => state.isHighContrast));
  const [available, setAvailable] = useState(false);
  const [listening, setListening] = useState(false);
  const [message, setMessage] = useState('');
  const session = useRef<AbortController | null>(null);
  const latest = useRef(props);
  latest.current = props;
  useEffect(() => setAvailable(supportsVoiceInput()), []);
  useFocusEffect(useCallback(() => {
    setMessage('');
    const cancel = () => session.current?.abort();
    const listener = AppState.addEventListener('change', state => { if (state === 'background' || (Platform.OS !== 'ios' && state !== 'active')) cancel(); });
    return () => { listener.remove(); cancel(); };
  }, [ar]));
  if (!available) return Platform.OS === 'web' ? null : (
    <Text style={[styles.notice, { color: theme.textSoft }]}>
      {ar ? 'التعرّف الصوتي غير متاح على هذا الجهاز. استخدم الأزرار.' : 'Speech recognition unavailable on this device. Use the buttons.'}
    </Text>
  );

  const hint = hints[props.screen][ar ? 0 : 1];
  const title = listening ? (ar ? 'جارٍ الاستماع… اضغط للإلغاء' : 'Listening… Tap to cancel')
    : props.screen === 'destination' ? (ar ? 'البحث بالصوت' : 'Voice search')
    : props.screen === 'emergency' ? (ar ? 'التأكيد بالصوت' : 'Confirm by voice')
    : (ar ? 'أمر صوتي' : 'Voice command');
  const announce = (text: string) => {
    setMessage(text);
    void VoiceService.speak(text, ar ? 'ar' : 'en');
  };

  function toggle() {
    if (session.current) { session.current.abort(); return; }
    const current = VoiceService.beginListening();
    session.current = current;
    setMessage('');
    setListening(true);
    current.signal.addEventListener('abort', () => {
      session.current = null;
      setListening(false);
    }, { once: true });
    listenOnce(ar ? 'ar' : 'en', current.signal, result => {
      current.abort();
      if ('error' in result) {
        if (result.error === 'denied') return announce(ar ? 'لم يُسمح باستخدام الميكروفون. يمكنك استخدام الأزرار.' : 'Microphone access denied. Use the buttons instead.');
        if (result.error === 'unavailable') return announce(ar ? 'تعذّر التعرّف على الصوت. استخدم الأزرار أو حاول مجددًا.' : 'Voice input unavailable. Use the buttons or try again.');
        return announce(ar ? 'لم أسمع الأمر. حاول مرة أخرى.' : 'No speech detected. Try again.');
      }
      const actions = latest.current;
      const command = parseCommand(result.text, actions.screen);
      switch (command.kind) {
        case 'help': return actions.screen === 'navigation' ? actions.help() : router.push('/emergency');
        case 'locate': return router.push('/where-am-i');
        case 'repeat': return actions.screen === 'navigation' ? actions.repeat() : VoiceService.repeatLastInstruction();
        case 'search':
          if (actions.screen === 'destination') return actions.search(command.query);
          useNavigationStore.setState({ pendingDestination: command.query });
          return router.push('/destination');
        case 'confirm': if (actions.screen === 'emergency') return actions.confirm(); break;
        case 'lost': if (actions.screen === 'navigation') return actions.lost(); break;
        case 'report': if (actions.screen === 'navigation') return actions.report(); break;
        case 'stairs': if (actions.screen === 'navigation') return announce(actions.stairs()); break;
        case 'remaining': if (actions.screen === 'navigation') return announce(actions.remaining()); break;
        case 'stop': if (actions.screen === 'navigation') return actions.stop(); break;
      }
      if (actions.screen === 'emergency') {
        return announce(ar ? 'لم يتم تأكيد الطلب بالصوت.' : 'The request was not confirmed by voice.');
      }
      announce((ar ? 'لم أفهم الأمر. ' : 'Command not recognized. ') + hint);
    });
  }

  return (
    <View style={styles.group}>
      <TouchableOpacity onPress={toggle} accessibilityRole="button" accessibilityLabel={title}
        accessibilityHint={listening ? undefined : hint}
        style={[styles.button, { backgroundColor: listening ? theme.accent : theme.accentSoft, borderColor: theme.accent }]}>
        <Ionicons name={listening ? 'stop-circle' : 'mic'} size={24} color={listening ? theme.accentDark : theme.accent} />
        <Text style={[styles.label, { color: listening ? theme.accentDark : theme.text }]}>{title}</Text>
      </TouchableOpacity>
      {message ? <Text accessibilityLiveRegion="polite" style={[styles.note, { color: theme.text }]}>{message}</Text> : null}
      <Text style={[styles.note, { color: theme.textMuted }]}>{hint}</Text>
      {!listening && <Text style={[styles.notice, { color: theme.textSoft }]}>
        {Platform.OS !== 'web'
          ? (ar ? 'قد يرسل نظام الهاتف صوتك إلى خدمة التعرّف على الكلام عند الضغط على الميكروفون.' : 'Your device may send audio to its speech service when you press the microphone.')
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
