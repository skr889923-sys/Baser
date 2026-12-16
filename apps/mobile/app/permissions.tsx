import { guidanceAr } from '@baser/navigation';
import React, { useEffect, useState } from 'react';
import { StyleSheet, View } from 'react-native';
import { useRouter } from 'expo-router';
import { useNavigationStore } from '../src/store/useNavigationStore';
import VoiceService from '../src/services/VoiceService';
import * as Location from 'expo-location';
import { useCameraPermissions } from '../src/services/camera-permission';
import {
  ActionTile,
  getInterfaceTheme,
  HeroPanel,
  PrimaryButton,
  ScreenShell,
  StatusPill,
} from '../src/components/BlindInterface';

export default function PermissionsScreen() {
  const router = useRouter();
  const { language, isHighContrast } = useNavigationStore();
  const theme = getInterfaceTheme(isHighContrast);

  const [locationGranted, setLocationGranted] = useState(false);
  const [cameraPermission, requestCameraPermission] = useCameraPermissions();

  const cameraGranted = cameraPermission?.granted ?? false;

  useEffect(() => {
    const msg = language === 'ar'
      ? guidanceAr.permissions
      : 'Allow location access to find nearby places and camera access to scan location tags.';
    VoiceService.speak(msg, language, 'permissions.intro');
  }, [language]);

  const requestLocation = async () => {
    try {
      const { status } = await Location.requestForegroundPermissionsAsync();
      const granted = status === 'granted';
      setLocationGranted(granted);
      VoiceService.speak(
        granted
          ? (language === 'ar' ? 'تم منح صلاحية الموقع بنجاح' : 'Location permission granted successfully')
          : (language === 'ar' ? 'تم رفض صلاحية الموقع' : 'Location permission denied'),
        language, granted ? 'permissions.location_granted' : 'permissions.location_denied'
      );
    } catch (err) {
      console.warn('Location request error', err);
    }
  };

  const requestCamera = async () => {
    try {
      const result = await requestCameraPermission();
      VoiceService.speak(
        result.granted
          ? (language === 'ar' ? 'تم منح صلاحية الكاميرا بنجاح' : 'Camera permission granted successfully')
          : (language === 'ar' ? 'تم رفض صلاحية الكاميرا' : 'Camera permission denied'),
        language, result.granted ? 'permissions.camera_granted' : 'permissions.camera_denied'
      );
    } catch (err) {
      console.warn('Camera request error', err);
    }
  };

  const handleContinue = () => {
    VoiceService.stop();
    router.replace('/home');
  };

  return (
    <ScreenShell highContrast={isHighContrast}>
      <HeroPanel
        theme={theme}
        eyebrow={language === 'ar' ? 'إعداد الوصول' : 'Access setup'}
        title={language === 'ar' ? 'فعّل أدوات الملاحة' : 'Enable navigation tools'}
        subtitle={
          language === 'ar'
            ? 'اختر الصلاحيات التي تريد منحها لتطبيق بصيرة. يمكنك المتابعة وتفعيلها عند الحاجة.'
            : 'Choose which permissions to grant Baseera. You can also continue and grant them later.'
        }
        code="PERM"
      />

      <View style={styles.statusRow}>
        <StatusPill
          theme={theme}
          tone={locationGranted ? 'success' : 'warning'}
          text={locationGranted ? (language === 'ar' ? 'الموقع مفعّل' : 'Location enabled') : (language === 'ar' ? 'الموقع غير مفعّل' : 'Location off')}
        />
        <StatusPill
          theme={theme}
          tone={cameraGranted ? 'success' : 'warning'}
          text={cameraGranted ? (language === 'ar' ? 'الكاميرا مفعّلة' : 'Camera enabled') : (language === 'ar' ? 'الكاميرا غير مفعّلة' : 'Camera off')}
        />
      </View>

      <ActionTile
        title={language === 'ar' ? 'تحديد الموقع' : 'Location access'}
        subtitle={
          language === 'ar'
            ? 'يتيح لك معرفة أقرب نقطة وإرفاق موقعك بطلبات الطوارئ والبلاغات.'
            : 'Used to find the nearest navigation point and attach location to SOS and reports.'
        }
        label="GPS"
        theme={theme}
        selected={locationGranted}
        onPress={requestLocation}
        accessibilityLabel={
          language === 'ar'
            ? `صلاحية الموقع ${locationGranted ? 'ممنوحة' : 'غير مفعّلة'}`
            : `Location permission. Status: ${locationGranted ? 'Granted' : 'Request access'}`
        }
        accessibilityHint={language === 'ar' ? 'اضغط مرتين لمنح صلاحية الموقع' : 'Double tap to grant location access'}
      />

      <ActionTile
        title={language === 'ar' ? 'استخدام الكاميرا' : 'Camera access'}
        subtitle={
          language === 'ar'
            ? 'تحدد موقعك داخل المبنى عند مسح الملصقات الإرشادية.'
            : 'Identifies your indoor position when scanning guidance tags.'
        }
        label="QR"
        theme={theme}
        selected={cameraGranted}
        onPress={requestCamera}
        accessibilityLabel={
          language === 'ar'
            ? `صلاحية الكاميرا ${cameraGranted ? 'ممنوحة' : 'غير مفعّلة'}`
            : `Camera permission. Status: ${cameraGranted ? 'Granted' : 'Request access'}`
        }
        accessibilityHint={language === 'ar' ? 'اضغط مرتين لمنح صلاحية الكاميرا' : 'Double tap to grant camera access'}
      />

      <PrimaryButton
        theme={theme}
        title={language === 'ar' ? 'متابعة إلى القائمة الرئيسية' : 'Continue to main menu'}
        onPress={handleContinue}
        accessibilityLabel={language === 'ar' ? 'متابعة إلى القائمة الرئيسية' : 'Continue to main menu'}
        accessibilityHint={language === 'ar' ? 'اضغط مرتين لفتح القائمة الرئيسية' : 'Double tap to open the main menu'}
      />
    </ScreenShell>
  );
}

const styles = StyleSheet.create({
  statusRow: {
    flexDirection: 'row',
    flexWrap: 'wrap',
    gap: 8,
    marginBottom: 12,
  },
});
