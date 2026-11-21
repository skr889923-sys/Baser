import React, { useEffect } from 'react';
import { StyleSheet, View } from 'react-native';
import { useRouter } from 'expo-router';
import { useNavigationStore } from '../src/store/useNavigationStore';
import VoiceService from '../src/services/VoiceService';
import HapticsService from '../src/services/HapticsService';
import { ActionTile, getInterfaceTheme, HeroPanel, ScreenShell, SectionHeader } from '../src/components/BlindInterface';

export default function HomeScreen() {
  const router = useRouter();
  const { language, isHighContrast } = useNavigationStore();
  const theme = getInterfaceTheme(isHighContrast);
  const ar = language === 'ar';

  useEffect(() => {
    void VoiceService.speak(ar ? 'الرئيسية. امسح ملصق الموقع، أو اختر وجهتك. تتوفر المساعدة والطوارئ أسفل القائمة.'
      : 'Home. Scan a location tag or choose a destination. Help and emergency assistance follow.');
  }, [ar]);

  const tools = [
    { path: '/where-am-i', icon: 'GPS', title: ar ? 'أين أنا؟' : 'Where am I?', detail: ar ? 'اسمع اسم أقرب نقطة إليك.' : 'Hear the nearest location.' },
    { path: '/campus', icon: 'MAP', title: ar ? 'بين مباني الحرم' : 'Around campus', detail: ar ? 'اختر مبنى لتوجيهك إلى مدخله.' : 'Find a route to a building entrance.' },
    { path: '/report', icon: 'FIX', title: ar ? 'الإبلاغ عن عائق' : 'Report an obstacle', detail: ar ? 'أبلغ عن ممر مغلق أو مرفق معطّل.' : 'Report a blocked path or facility.' },
    { path: '/settings', icon: 'SET', title: ar ? 'إعدادات الإرشاد' : 'Guidance settings', detail: ar ? 'اضبط اللغة والتباين ونوع المسار.' : 'Adjust language, contrast and routes.' },
  ] as const;

  function open(path: typeof tools[number]['path'] | '/qr-scanner' | '/destination' | '/emergency') {
    HapticsService.trigger('continue');
    router.push(path);
  }

  return (
    <ScreenShell highContrast={isHighContrast}>
      <HeroPanel theme={theme} code="NAV" eyebrow={ar ? 'بصيره · دليل الحرم' : 'Baseera · Campus guide'}
        title={ar ? 'إلى أين تريد الذهاب؟' : 'Where would you like to go?'}
        subtitle={ar ? 'ابدأ من ملصق الموقع داخل المبنى، أو ابحث عن وجهتك.' : 'Start at a tag inside the building, or look up your destination.'} />

      <ActionTile featured theme={theme} label="QR" title={ar ? 'امسح رمز الموقع' : 'Scan a location tag'}
        subtitle={ar ? 'افتح الكاميرا لتسمع اسم المكان.' : 'Open the camera to hear your location.'}
        accessibilityLabel={ar ? 'امسح رمز الموقع' : 'Scan a location tag'}
        accessibilityHint={ar ? 'يفتح كاميرا قراءة الملصقات' : 'Opens the camera scanner'} onPress={() => open('/qr-scanner')} />
      <ActionTile theme={theme} label="GO" title={ar ? 'اختر وجهتك' : 'Choose a destination'}
        subtitle={ar ? 'ابحث عن قاعة أو مكتب أو مرفق.' : 'Search for a room, office or facility.'}
        accessibilityLabel={ar ? 'اختر وجهتك' : 'Choose a destination'} onPress={() => open('/destination')} />

      <SectionHeader theme={theme} title={ar ? 'أدوات التنقّل والمساعدة' : 'Navigation and support'} />
      <View style={styles.tools}>
        {tools.map(tool => <View key={tool.path} style={styles.cell}>
          <ActionTile compact theme={theme} label={tool.icon} title={tool.title} subtitle={tool.detail}
            accessibilityLabel={tool.title} accessibilityHint={tool.detail} onPress={() => open(tool.path)} />
        </View>)}
      </View>
      <ActionTile danger compact theme={theme} label="SOS" title={ar ? 'مساعدة طارئة' : 'Emergency assistance'}
        subtitle={ar ? 'افتح شاشة طلب النجدة من فريق الأمن.' : 'Open the emergency assistance screen.'}
        accessibilityLabel={ar ? 'طلب مساعدة طوارئ' : 'Emergency assistance'} onPress={() => open('/emergency')} />
    </ScreenShell>
  );
}

const styles = StyleSheet.create({
  tools: { flexDirection: 'row', flexWrap: 'wrap', columnGap: 12 },
  cell: { flexGrow: 1, flexBasis: 275, minWidth: 0 },
});
