import { fieldReadOnly } from '../src/lib/field-mode';
import { guidanceAr } from '@baser/navigation';
import React, { useEffect } from 'react';
import { StyleSheet, View } from 'react-native';
import { AppText as Text } from '../src/components/Typography';
import { useRouter } from 'expo-router';
import { useNavigationStore } from '../src/store/useNavigationStore';
import { saveAnalyticsConsent } from '../src/services/navigation-preferences';
import { VoiceSettings } from '../src/components/VoiceSettings';
import VoiceService from '../src/services/VoiceService';
import HapticsService from '../src/services/HapticsService';
import {
  ActionTile,
  getInterfaceTheme,
  HeroPanel,
  PrimaryButton,
  ScreenShell,
  StatusPill,
} from '../src/components/BlindInterface';

export default function SettingsScreen() {
  const router = useRouter();
  const {
    language,
    setLanguage,
    isHighContrast,
    toggleHighContrast,
    routeTypePreference,
    setRoutePreference,
    isMuted,
    analyticsEnabled,
  } = useNavigationStore();
  const [savingConsent,setSavingConsent] = React.useState(false);
  const [consentError,setConsentError] = React.useState('');
  const theme = getInterfaceTheme(isHighContrast);

  useEffect(() => {
    VoiceService.speak(
      language === 'ar'
        ? guidanceAr.settings
        : 'Settings screen. You can change language, contrast, route preference, or test voice and haptics.', language, 'settings.intro'
    );
  }, []);

  const toggleLanguage = () => {
    const nextLang = language === 'ar' ? 'en' : 'ar';
    setLanguage(nextLang);
    VoiceService.setVoiceLanguage(nextLang);
    VoiceService.speak(nextLang === 'ar' ? guidanceAr.switchedArabic : 'Application switched to English',
      nextLang, nextLang === 'ar' ? 'settings.switched_ar' : 'settings.switched_en');
  };

  async function share(enabled:boolean) {
    if (savingConsent) return;
    setSavingConsent(true);setConsentError('');
    try {
      await saveAnalyticsConsent(enabled);
      void VoiceService.speak(language === 'ar' ? (enabled ? 'تم تفعيل مشاركة إحصاءات الرحلات القادمة.' : 'توقفت مشاركة الإحصاءات.')
        : (enabled ? 'Sharing enabled for future journeys.' : 'Statistics off.'),language);
    } catch {
      const message = language === 'ar' ? 'تعذر حفظ اختيارك. المشاركة متوقفة لهذه الجلسة فقط. أعد محاولة حفظ الإيقاف قبل إغلاق التطبيق.'
        : 'Unable to save. Sharing is off for this session only. Retry saving the opt-out before closing the app.';
      setConsentError(message);
      void VoiceService.speak(message, language);
    } finally { setSavingConsent(false); }
  }

  const handleTestFeatures = () => {
    HapticsService.trigger('arrived');
    VoiceService.speak(
      language === 'ar'
        ? guidanceAr.test
        : 'This is a speech and vibration test.', language, 'settings.test_success'
    );
  };

  const handleBack = () => {
    HapticsService.trigger('continue');
    router.replace('/home');
  };

  return (
    <ScreenShell highContrast={isHighContrast}>
      <HeroPanel
        theme={theme}
        eyebrow={language === 'ar' ? 'إمكانية الوصول' : 'Accessibility settings'}
        title={language === 'ar' ? 'خصّص الإرشاد' : 'Guidance settings'}
        subtitle={
          language === 'ar'
            ? 'اختر اللغة والتباين ونوع المسار بما يناسب طريقة استخدامك اليومية.'
            : 'Choose language, contrast, and route behavior for your daily use.'
        }
        code="SET"
      />

      <View style={styles.statusRow}>
        <StatusPill theme={theme} text={language === 'ar' ? 'العربية' : 'English'} />
        <StatusPill theme={theme} tone={isHighContrast ? 'success' : 'normal'} text={isHighContrast ? (language === 'ar' ? 'تباين عالٍ' : 'High contrast') : (language === 'ar' ? 'تباين عادي' : 'Standard contrast')} />
        <StatusPill theme={theme} tone={isMuted ? 'danger' : 'success'} text={isMuted ? (language === 'ar' ? 'صامت' : 'Muted') : (language === 'ar' ? 'الصوت نشط' : 'Voice on')} />
      </View>

      <Text style={[styles.sectionTitle, { color: theme.text }]}>
        {language === 'ar' ? 'التشغيل' : 'Operation'}
      </Text>

      <ActionTile
        title={language === 'ar' ? 'لغة التطبيق' : 'Application language'}
        subtitle={language === 'ar' ? 'اللغة الحالية هي العربية. اضغط للتبديل إلى الإنجليزية.' : 'Current: English. Tap to switch to Arabic.'}
        label="LANG"
        theme={theme}
        compact
        onPress={toggleLanguage}
        accessibilityLabel={language === 'ar' ? 'لغة التطبيق هي العربية. اضغط للتبديل إلى الإنجليزية' : 'Current language English. Tap to switch to Arabic'}
      />

      <ActionTile
        title={language === 'ar' ? 'التباين العالي' : 'High contrast'}
        subtitle={isHighContrast ? (language === 'ar' ? 'نشط لتحسين وضوح النصوص والحدود.' : 'Enabled for clearer text and borders.') : (language === 'ar' ? 'اضغط لتفعيل ألوان عالية التباين.' : 'Tap to enable high contrast colors.')}
        label="VIEW"
        theme={theme}
        selected={isHighContrast}
        compact
        onPress={() => {
          toggleHighContrast();
          HapticsService.trigger('continue');
          VoiceService.speak(
            language === 'ar'
              ? `تم ${!isHighContrast ? 'تفعيل' : 'تعطيل'} وضع التباين العالي`
              : `High contrast mode ${!isHighContrast ? 'enabled' : 'disabled'}`,
            language, !isHighContrast ? 'settings.high_contrast_enabled' : 'settings.high_contrast_disabled'
          );
        }}
        accessibilityLabel={language === 'ar' ? `وضع التباين العالي: ${isHighContrast ? 'نشط' : 'غير نشط'}` : `High contrast mode: ${isHighContrast ? 'On' : 'Off'}`}
      />

      {fieldReadOnly ? <Text style={{color:theme.text,fontSize:17}}>
        {language === 'ar' ? 'مشاركة الرحلات معطّلة في نسخة الاختبار.' : 'Journey sharing is disabled in this test build.'}
      </Text> : <ActionTile theme={theme} label="STAT" compact selected={analyticsEnabled}
        title={language === 'ar' ? 'مشاركة إحصاءات الرحلات' : 'Share journey statistics'}
        subtitle={language === 'ar'
          ? (analyticsEnabled ? 'مفعّلة. ' : 'متوقفة. ') + 'مشاركة نوع الإرشاد والنتيجة والمدة ورقم الخطوة عند الانتهاء، دون الموقع أو الصوت. يسري التفعيل على الرحلات القادمة.'
          : (analyticsEnabled ? 'On. ' : 'Off. ') + 'Share mode, outcome, duration and final step for future journeys. No locations or audio.'}
        accessibilityLabel={language === 'ar' ? 'مشاركة إحصاءات الرحلات، ' + (analyticsEnabled ? 'مفعلة' : 'متوقفة') + '، نوع الإرشاد والنتيجة والمدة ورقم الخطوة فقط'
          : 'Share mode, outcome, duration and final step. ' + (analyticsEnabled ? 'On' : 'Off')}
        disabled={savingConsent} onPress={()=>void share(!analyticsEnabled)} />}
      {!!consentError && <>
        <Text accessibilityRole="alert" style={{color:theme.warning,fontSize:16}}>{consentError}</Text>
        <PrimaryButton theme={theme} title={language==='ar'?'إعادة حفظ إيقاف المشاركة':'Retry saving opt-out'}
          accessibilityLabel={language==='ar'?'إعادة حفظ إيقاف المشاركة':'Retry saving opt-out'} onPress={()=>void share(false)} />
      </>}

      <VoiceSettings language={language} theme={theme} muted={isMuted} />

      <Text style={[styles.sectionTitle, { color: theme.text }]}>
        {language === 'ar' ? 'تفضيل المسار' : 'Route preference'}
      </Text>

      <View style={styles.preferenceGrid}>
        <ActionTile
          title={language === 'ar' ? 'مسار مهيّأ' : 'Accessible'}
          subtitle={language === 'ar' ? 'مسار بلا سلالم، مناسب للمكفوفين ومستخدمي الكراسي المتحركة.' : 'Step-free routes for blind users and wheelchair users.'}
          label="SAFE"
          theme={theme}
          selected={routeTypePreference === 'safe_accessible'}
          compact
          onPress={() => {
            setRoutePreference('safe_accessible');
            HapticsService.trigger('continue');
            VoiceService.speak(language === 'ar' ? guidanceAr.accessible : 'Accessible route preference selected', language, 'settings.route_accessible');
          }}
          accessibilityLabel={language === 'ar' ? 'تفضيل المسار المهيّأ' : 'Prefer accessible route'}
        />
        <ActionTile
          title={language === 'ar' ? 'الأقصر' : 'Shortest'}
          subtitle={language === 'ar' ? 'يختار أقصر مسار متاح، وقد يتضمّن سلالم.' : 'Chooses the shortest available route, which may include stairs.'}
          label="FAST"
          theme={theme}
          selected={routeTypePreference === 'fastest'}
          compact
          onPress={() => {
            setRoutePreference('fastest');
            HapticsService.trigger('continue');
            VoiceService.speak(language === 'ar' ? guidanceAr.shortest : 'Shortest route preference selected', language, 'settings.route_fastest');
          }}
          accessibilityLabel={language === 'ar' ? 'تفضيل أقصر مسار' : 'Prefer shortest route'}
        />
      </View>

      <PrimaryButton
        theme={theme}
        title={language === 'ar' ? 'اختبر الصوت والاهتزاز' : 'Test speech and haptics'}
        onPress={handleTestFeatures}
        variant="secondary"
        accessibilityLabel={language === 'ar' ? 'بدء اختبار الصوت والاهتزاز' : 'Test speech and haptics feedback'}
      />

      <PrimaryButton
        theme={theme}
        title={language === 'ar' ? 'العودة إلى الرئيسية' : 'Return home'}
        onPress={handleBack}
        accessibilityLabel={language === 'ar' ? 'العودة إلى الرئيسية' : 'Return home'}
      />
    </ScreenShell>
  );
}

const styles = StyleSheet.create({
  statusRow: {
    flexDirection: 'row',
    flexWrap: 'wrap',
    gap: 8,
    marginBottom: 14,
  },
  sectionTitle: {
    fontSize: 18,
    fontWeight: '900',
    marginBottom: 12,
    marginTop: 4,
  },
  preferenceGrid: {
    gap: 12,
    marginBottom: 4,
  },
});
