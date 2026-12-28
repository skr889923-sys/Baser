import { campusWeb } from '../src/lib/field-mode';
import React, { useEffect } from 'react';
import { Platform, StyleSheet, TouchableOpacity, View } from 'react-native';
import { AppText as Text, InterfaceFontsReady, useInterfaceFonts } from '../src/components/Typography';
import Ionicons from '@expo/vector-icons/Ionicons';
import { Stack, usePathname, useRouter } from 'expo-router';
import { StatusBar } from 'expo-status-bar';
import { useNavigationStore } from '../src/store/useNavigationStore';
import { subscribeToJourneys } from '../src/services/journey-analytics';
import { loadNavigationPreferences } from '../src/services/navigation-preferences';
import { loadVoices } from '../src/services/voice-catalog';
import VoiceService from '../src/services/VoiceService';
import { getInterfaceTheme } from '../src/components/BlindInterface';

export default function RootLayout() {
  const { language, isHighContrast, isMuted, toggleMute } = useNavigationStore();
  const path = usePathname();
  const router = useRouter();
  const [ready, setReady] = React.useState(false);
  useEffect(() => { void loadNavigationPreferences().then(() => setReady(true)); }, []);
  useEffect(subscribeToJourneys, []);
  const fontsReady = useInterfaceFonts();
  const theme = getInterfaceTheme(isHighContrast);

  useEffect(() => {
    void loadVoices();
    VoiceService.setVoiceLanguage(language);
  }, [language]);

  useEffect(() => {
    if (Platform.OS !== 'web') return;

    document.title = campusWeb ? (language === 'ar' ? 'بصير | تجربة الجامعة' : 'Baser | Campus trial') : language === 'ar' ? 'بصير | Baser' : 'Baser';
    document.documentElement.lang = language;
    document.documentElement.dir = language === 'ar' ? 'rtl' : 'ltr';
    document.documentElement.style.backgroundColor = theme.background;
    document.body.style.backgroundColor = theme.background;
    document.body.style.margin = '0';

    const ensureHeadLink = (rel: string, href: string) => {
      if (document.querySelector(`link[rel="${rel}"][href="${href}"]`)) return;
      const link = document.createElement('link');
      link.rel = rel;
      link.href = href;
      document.head.appendChild(link);
    };

    const ensureMeta = (name: string, content: string) => {
      const existing = document.querySelector(`meta[name="${name}"]`);
      if (existing) {
        existing.setAttribute('content', content);
        return;
      }
      const meta = document.createElement('meta');
      meta.name = name;
      meta.content = content;
      document.head.appendChild(meta);
    };

    ensureHeadLink('icon', '/icons/icon.svg');
    ensureHeadLink('manifest', campusWeb ? '/field/manifest.webmanifest' : '/manifest.webmanifest');
    ensureHeadLink('apple-touch-icon', '/icons/icon-192.svg');
    ensureMeta('theme-color', theme.background);
    ensureMeta('apple-mobile-web-app-capable', 'yes');
    ensureMeta('apple-mobile-web-app-title', campusWeb ? 'Baser Trial' : 'Baser');
    ensureMeta('apple-mobile-web-app-status-bar-style', 'black-translucent');

    const isLocalhost = ['localhost', '127.0.0.1', '::1'].includes(window.location.hostname);

    if ('serviceWorker' in navigator && isLocalhost) {
      navigator.serviceWorker.getRegistrations()
        .then(registrations => {
          registrations.forEach(registration => registration.unregister());
        })
        .catch(error => {
          console.warn('[Baser Mobile] Service worker cleanup failed:', error);
        });
    }

    if ('serviceWorker' in navigator && process.env.NODE_ENV === 'production' && !isLocalhost) {
      navigator.serviceWorker.register('/sw.js').catch(error => {
        console.warn('[Baser Mobile] Service worker registration failed:', error);
      });
    }
  }, [language, theme.background]);

  if (!ready) return null;
  return (
    <InterfaceFontsReady.Provider value={fontsReady}>
      <StatusBar style="light" />
      <View style={[styles.appFrame, { backgroundColor: theme.background }]}>
        {campusWeb && path !== '/' && <TouchableOpacity accessibilityRole="button"
          style={{backgroundColor:theme.accent, minHeight:46, justifyContent:'center', paddingHorizontal:12}}
          onPress={() => {VoiceService.stop(); router.navigate('/');}}>
          <Text style={{color:theme.buttonText,textAlign:'center',fontSize:16,fontWeight:'700'}}>
            {language === 'ar' ? 'تجربة مع مرافق · العودة إلى سجل الاختبار' : 'Supervised trial · Return to checklist'}
          </Text>
        </TouchableOpacity>}
        <Stack
          screenOptions={{
            headerStyle: {
              backgroundColor: theme.backgroundRaised,
            },
            headerTintColor: theme.text,
            headerTitleStyle: {
              fontWeight: fontsReady ? 'normal' : '700',
              fontFamily: fontsReady ? 'Tajawal_700Bold' : undefined,
              fontSize: 19,
            },
            headerTitleAlign: 'center',
            headerShadowVisible: false,
            animation: 'slide_from_right',
            headerRight: () => (
              <TouchableOpacity
                onPress={toggleMute}
                style={[
                  styles.muteButton,
                  {
                    borderColor: isMuted ? theme.danger : theme.border,
                    backgroundColor: isMuted ? theme.dangerSurface : theme.surface,
                  },
                ]}
                accessible={true}
                accessibilityRole="button"
                accessibilityLabel={language === 'ar' ? (isMuted ? 'إلغاء كتم الصوت' : 'كتم الصوت') : (isMuted ? 'Unmute voice' : 'Mute voice')}
                accessibilityState={{ selected: isMuted }}
              >
                <Ionicons name={isMuted ? 'volume-mute-outline' : 'volume-high-outline'} size={18} color={isMuted ? theme.danger : theme.accent} aria-hidden />
                <Text style={[styles.muteText, { color: isMuted ? theme.danger : theme.accent }]}>
                  {isMuted ? (language === 'ar' ? 'مكتوم' : 'Muted') : (language === 'ar' ? 'الصوت' : 'Voice')}
                </Text>
              </TouchableOpacity>
            ),
          }}
        >
          <Stack.Screen name="index" options={{ headerShown: false }} />
          <Stack.Screen name="permissions" options={{ title: language === 'ar' ? 'صلاحيات التطبيق' : 'App permissions' }} />
          <Stack.Screen name="home" options={{ title: language === 'ar' ? 'الرئيسية' : 'Home' }} />
          <Stack.Screen name="campus" options={{ title: language === 'ar' ? 'الملاحة الخارجية' : 'Outdoor navigation' }} />
          <Stack.Screen name="destination" options={{ title: language === 'ar' ? 'اختر الوجهة' : 'Select Destination' }} />
          <Stack.Screen name="details" options={{ title: language === 'ar' ? 'تفاصيل الوجهة' : 'Destination Details' }} />
          <Stack.Screen name="navigation" options={{ title: language === 'ar' ? 'الإرشاد الملاحي' : 'Navigation' }} />
          <Stack.Screen name="qr-scanner" options={{ title: language === 'ar' ? 'ماسح الموقع' : 'Location scanner' }} />
          <Stack.Screen name="where-am-i" options={{ title: language === 'ar' ? 'أين أنا؟' : 'Where Am I?' }} />
          <Stack.Screen name="emergency" options={{ title: language === 'ar' ? 'الطوارئ' : 'Emergency SOS' }} />
          <Stack.Screen name="report" options={{ title: language === 'ar' ? 'الإبلاغ عن عائق' : 'Report an obstacle' }} />
          <Stack.Screen name="settings" options={{ title: language === 'ar' ? 'الإعدادات' : 'Settings' }} />
        </Stack>
      </View>
    </InterfaceFontsReady.Provider>
  );
}

const styles = StyleSheet.create({
  appFrame: {
    flex: 1,
    width: '100%',
    alignSelf: 'center',
    ...(Platform.OS === 'web' ? {
      minHeight: '100%',
    } : null),
  },
  muteButton: {
    minWidth: 62,
    minHeight: 48,
    flexDirection: 'row',
    gap: 5,
    borderRadius: 14,
    borderWidth: 1.5,
    alignItems: 'center',
    justifyContent: 'center',
    marginHorizontal: 10,
    paddingHorizontal: 10,
  },
  muteText: {
    fontSize: 12,
    fontWeight: '900',
  },
});
