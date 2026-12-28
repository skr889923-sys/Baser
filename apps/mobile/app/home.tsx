import { campusWeb, fieldReadOnly } from '../src/lib/field-mode';
import { fieldMessage } from '../src/components/FieldNotice';
import { VoiceCommands } from '../src/components/VoiceCommands';
import { guidanceAr } from '@baser/navigation';
import React, { useCallback, useRef } from 'react';
import { StyleSheet, View } from 'react-native';
import { useFocusEffect, useLocalSearchParams, useRouter } from 'expo-router';
import { useNavigationStore } from '../src/store/useNavigationStore';
import VoiceService from '../src/services/VoiceService';
import HapticsService from '../src/services/HapticsService';
import { ActionTile, getInterfaceTheme, HeroPanel, ScreenShell, SectionHeader } from '../src/components/BlindInterface';

export default function HomeScreen() {
  const router = useRouter();
  const { cancelled } = useLocalSearchParams<{ cancelled?: string }>();
  const announceCancel = useRef(cancelled === '1');
  const { language, isHighContrast } = useNavigationStore();
  const theme = getInterfaceTheme(isHighContrast);
  const ar = language === 'ar';

  useFocusEffect(useCallback(() => {
    if (announceCancel.current) {
      announceCancel.current = false;
      void VoiceService.speak(ar ? 'أُلغيت الرحلة.' : 'Navigation cancelled', language, 'navigation.cancelled');
      return;
    }
    if (fieldReadOnly) {
      void VoiceService.speak(fieldMessage(ar), language);
      return;
    }
    void VoiceService.speak(ar ? guidanceAr.home
      : 'Home. Scan a location tag or choose a destination. Emergency assistance is at the end of the menu.', language, 'home.intro');
  }, [ar, language]));

  const tools = [
    { path: '/where-am-i', icon: 'GPS', title: ar ? 'أين أنا؟' : 'Where am I?', detail: ar ? 'استمع إلى اسم أقرب نقطة إليك.' : 'Hear the nearest location.' },
    { path: '/campus', icon: 'MAP', title: ar ? 'التنقّل بين المباني' : 'Around campus', detail: ar ? 'اختر مبنى لتوجيهك إلى مدخله.' : 'Find a route to a building entrance.' },
    { path: '/report', icon: 'FIX', title: ar ? 'الإبلاغ عن عائق' : 'Report an obstacle', detail: ar ? 'أبلغ عن ممر مغلق أو مرفق معطّل.' : 'Report a blocked path or facility.' },
    { path: '/settings', icon: 'SET', title: ar ? 'إعدادات الإرشاد' : 'Guidance settings', detail: ar ? 'اضبط اللغة والتباين ونوع المسار.' : 'Adjust language, contrast and routes.' },
  ] as const;

  function open(path: typeof tools[number]['path'] | '/qr-scanner' | '/destination' | '/emergency') {
    HapticsService.trigger('continue');
    VoiceService.stop();
    router.push(path);
  }

  return (
    <ScreenShell highContrast={isHighContrast}>
      <HeroPanel theme={theme} code="NAV" eyebrow={ar ? 'بصير · دليل الحرم' : 'Baser · Campus guide'}
        title={ar ? 'إلى أين تريد الذهاب؟' : 'Where would you like to go?'}
        subtitle={fieldReadOnly ? fieldMessage(ar) : ar ? 'ابدأ من ملصق الموقع داخل المبنى، أو ابحث عن وجهتك.' : 'Start at a tag inside the building, or look up your destination.'} />

      <VoiceCommands screen="home" />
      <ActionTile featured theme={theme} label="QR" title={ar ? 'امسح رمز الموقع' : 'Scan a location tag'}
        subtitle={ar ? 'افتح الكاميرا لتسمع اسم المكان.' : 'Open the camera to hear your location.'}
        accessibilityLabel={ar ? 'امسح رمز الموقع' : 'Scan a location tag'}
        accessibilityHint={ar ? 'يفتح الكاميرا لمسح ملصق الموقع' : 'Opens the camera scanner'} onPress={() => open('/qr-scanner')} />
      <ActionTile theme={theme} label="GO" title={ar ? 'اختر وجهتك' : 'Choose a destination'}
        subtitle={ar ? 'ابحث عن قاعة أو مكتب أو مرفق.' : 'Search for a room, office or facility.'}
        accessibilityLabel={ar ? 'اختر وجهتك' : 'Choose a destination'} onPress={() => open('/destination')} />

      <SectionHeader theme={theme} title={campusWeb ? (ar ? 'أدوات التجربة' : 'Trial tools') : ar ? 'أدوات التنقّل والمساعدة' : 'Navigation and support'} />
      <View style={styles.tools}>
        {tools.filter(tool => (!fieldReadOnly || tool.path !== '/report') && (!campusWeb || tool.path !== '/campus')).map(tool => <View key={tool.path} style={styles.cell}>
          <ActionTile compact theme={theme} label={tool.icon} title={tool.title} subtitle={tool.detail}
            accessibilityLabel={tool.title} accessibilityHint={tool.detail} onPress={() => open(tool.path)} />
        </View>)}
      </View>
      {!fieldReadOnly && <ActionTile danger compact theme={theme} label="SOS" title={ar ? 'مساعدة طارئة' : 'Emergency assistance'}
        subtitle={ar ? 'اطلب المساعدة من فريق الأمن.' : 'Open the emergency assistance screen.'}
        accessibilityLabel={ar ? 'طلب مساعدة طارئة' : 'Emergency assistance'} onPress={() => open('/emergency')} />}
    </ScreenShell>
  );
}

const styles = StyleSheet.create({
  tools: { flexDirection: 'row', flexWrap: 'wrap', columnGap: 12 },
  cell: { flexGrow: 1, flexBasis: 275, minWidth: 0 },
});
