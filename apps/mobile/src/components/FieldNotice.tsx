import { campusWeb } from '../lib/field-mode';
import React, { useEffect } from 'react';
import { useRouter } from 'expo-router';
import { useNavigationStore } from '../store/useNavigationStore';
import VoiceService from '../services/VoiceService';
import { getInterfaceTheme, HeroPanel, PrimaryButton, ScreenShell } from './BlindInterface';

export function fieldMessage(ar: boolean) {
  if (campusWeb) return ar ? 'تجربة ويب مع مرافق. اختر وجهة لتجربة المشي في الخارج. طلبات المساعدة والبلاغات متوقفة.'
    : 'Web trial with a companion. Select a destination for an outdoor walk. Help requests and reports are disabled.';
  return ar ? 'نسخة اختبار فقط. لا ترسل طلبات المساعدة أو البلاغات. استعن بالمرافق عند الحاجة.'
    : 'Test build only. Help requests and reports are disabled. Ask your companion for assistance.';
}

export function FieldNotice() {
  const { language, isHighContrast } = useNavigationStore();
  const router = useRouter();
  const theme = getInterfaceTheme(isHighContrast);
  const ar = language === 'ar';
  const back = ar ? 'العودة' : 'Go back';
  useEffect(() => { void VoiceService.speak(fieldMessage(ar), language); }, [ar, language]);
  return <ScreenShell highContrast={isHighContrast}>
    <HeroPanel theme={theme} eyebrow={ar ? 'بصير التجريبي' : 'Baser pilot'}
      title={ar ? 'لم يُرسل أي طلب' : 'No request sent'} subtitle={fieldMessage(ar)} />
    <PrimaryButton theme={theme} title={back} accessibilityLabel={back}
      onPress={() => router.canGoBack() ? router.back() : router.replace('/home')} />
  </ScreenShell>;
}
