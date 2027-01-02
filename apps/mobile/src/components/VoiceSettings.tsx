import React from 'react';
import { StyleSheet, TouchableOpacity, View } from 'react-native';
import { guidanceAr } from '@baser/navigation';
import { activeVoice, loadVoices, useVoiceCatalog, type Language } from '../services/voice-catalog';
import VoiceService from '../services/VoiceService';
import { useNavigationStore } from '../store/useNavigationStore';
import { VoiceCommands } from './VoiceCommands';
import { ActionTile, PrimaryButton, SectionHeader, type InterfaceTheme } from './BlindInterface';
import { AppText as Text } from './Typography';

const rates = [
  { value: 0.8, ar: 'أبطأ', en: 'Slower' },
  { value: 1, ar: 'عادية', en: 'Normal' },
  { value: 1.25, ar: 'أسرع', en: 'Faster' },
];

const dialects = [
  { value: 'auto', label: 'تلقائي' },
  { value: 'ar-SA', label: 'السعودية' },
  { value: 'ar-EG', label: 'المصرية' },
] as const;

export function VoiceSettings({ language, theme, muted }: {
  language: Language; theme: InterfaceTheme; muted: boolean;
}) {
  const catalog = useVoiceCatalog();
  const { voices, status, rate, selected, fallback } = catalog;
  const voice = activeVoice(catalog);
  const ar = language === 'ar';
  const dialect = useNavigationStore(state => state.speechDialect);
  const preview = (sample = voice) => {
    if (!ar) return void VoiceService.speak('This is a sample of the guidance voice.', 'en');
    if (sample?.clips.has('onboarding.welcome')) {
      void VoiceService.speak(guidanceAr.welcome, 'ar', 'onboarding.welcome');
    } else {
      void VoiceService.speak(guidanceAr.test, 'ar', 'settings.test_success');
    }
  };
  const message = muted ? (ar ? 'الصوت مكتوم. ألغِ الكتم لسماع المعاينة.' : 'Unmute to hear the preview.')
    : status === 'loading' ? (ar ? 'جارٍ تحميل الأصوات…' : 'Loading voices…')
    : status === 'offline' ? (ar ? 'تعذّر تحديث الأصوات. سيقرأ الجهاز العبارات غير المتاحة.' : 'Could not refresh voices. Your device reads unavailable phrases.')
    : !voices.length ? (ar ? 'لا توجد تسجيلات متاحة. سيقرأ الجهاز الإرشادات.' : 'No recordings available. Your device will read the instructions.')
    : ar ? 'اختر صوتًا لسماع عيّنة. يقرأ الجهاز العبارات التي لا يتوفر لها تسجيل مناسب.' : 'Recordings are mainly in Arabic. The device reads phrases without a matching English clip.';

  return (
    <View>
      <SectionHeader theme={theme} title={ar ? 'التعرّف على الكلام' : 'Speech recognition'} />
      {ar && <>
        <Text style={[styles.note, { color: theme.textMuted }]}>
          اختر لهجة التعرّف على كلامك. يتبع الخيار التلقائي لغة الجهاز ولا يغيّر صوت الإرشاد.
        </Text>
        <View style={styles.rates}>
          {dialects.map(({value, label}) => (
            <TouchableOpacity key={value} accessibilityRole="button" accessibilityLabel={'لهجة التعرّف، ' + label}
              accessibilityState={{ selected: dialect === value }}
              style={[styles.rate, { backgroundColor: dialect === value ? theme.accent : theme.surface, borderColor: theme.border }]}
              onPress={() => {
                useNavigationStore.setState({speechDialect: value});
                void VoiceService.speak('لهجة التعرّف، ' + label, 'ar');
              }}>
              <Text style={[styles.rateText, { color: dialect === value ? theme.buttonText : theme.text }]}>{label}</Text>
            </TouchableOpacity>
          ))}
        </View>
      </>}
      <VoiceCommands screen="test" />
      <SectionHeader theme={theme} title={ar ? 'صوت الإرشاد' : 'Guidance voice'} />
      <Text style={[styles.note, { color: theme.textMuted }]} accessibilityLiveRegion="polite">{message}</Text>
      {voices.map(item => {
        const count = ar ? `عدد التسجيلات: ${item.clips.size}` : `Recordings: ${item.clips.size}`;
        return <ActionTile key={item.id} theme={theme} label="VOICE" compact title={item.name}
          subtitle={count} accessibilityLabel={`${item.name}. ${count}`}
          selected={voice?.id === item.id} onPress={() => {
            VoiceService.selectVoice(item.id);
            preview(item);
          }} />;
      })}
      <ActionTile theme={theme} label="DEVICE" compact title={ar ? 'صوت الجهاز' : 'Device voice'}
        accessibilityLabel={ar ? 'استخدام صوت الجهاز فقط' : 'Use device voice only'}
        selected={selected === 'device' || !voice} onPress={() => {
          VoiceService.selectVoice('device');
          void VoiceService.speak(ar ? 'اخترت صوت الجهاز.' : 'Device voice selected.', language);
        }} />
      <SectionHeader theme={theme} title={ar ? 'سرعة الصوت' : 'Voice speed'} />
      <View style={styles.rates}>
        {rates.map(option => <TouchableOpacity key={option.value} accessibilityRole="button"
          accessibilityState={{ selected: rate === option.value }} accessibilityLabel={option[language]}
          style={[styles.rate, { backgroundColor: option.value === rate ? theme.accent : theme.surface, borderColor: theme.border }]}
          onPress={() => { VoiceService.setSpeechRate(option.value); preview(); }}>
          <Text style={[styles.rateText, { color: option.value === rate ? theme.buttonText : theme.text }]}>{option[language]}</Text>
        </TouchableOpacity>)}
      </View>
      <PrimaryButton theme={theme} variant="secondary" disabled={muted} onPress={() => preview()}
        title={ar ? 'معاينة الصوت' : 'Preview voice'} accessibilityLabel={ar ? 'معاينة صوت الإرشاد' : 'Preview guidance voice'} />
      {fallback && !muted && voice && <Text accessibilityLiveRegion="polite" style={[styles.note, { color: theme.warning }]}>
        {ar ? 'تعذّر تشغيل المقطع. استُخدم صوت الجهاز لهذه العبارة.' : 'Playback failed. The device voice was used for this phrase.'}
      </Text>}
      <PrimaryButton theme={theme} variant="ghost" disabled={status === 'loading'} onPress={() => void loadVoices(true)}
        title={ar ? 'تحديث الأصوات' : 'Refresh voices'} accessibilityLabel={ar ? 'تحديث قائمة الأصوات' : 'Refresh voices'} />
    </View>
  );
}

const styles = StyleSheet.create({
  note: { fontSize: 16, lineHeight: 26, marginBottom: 14 },
  rates: { flexDirection: 'row', gap: 8, marginBottom: 12 },
  rate: { flex: 1, minHeight: 52, borderRadius: 14, borderWidth: 1.5, padding: 8, justifyContent: 'center' },
  rateText: { fontSize: 17, fontWeight: '700', lineHeight: 26, textAlign: 'center' },
});
