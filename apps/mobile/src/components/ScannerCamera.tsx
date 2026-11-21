import React, { useEffect, useState } from 'react';
import { StyleSheet } from 'react-native';
import { Camera, CameraView, type BarcodeSettings } from 'expo-camera';
import type { ScannerCameraProps } from './ScannerCamera.types';

const settings: BarcodeSettings = { barcodeTypes: ['qr', 'code128', 'code39', 'ean13', 'ean8'] };

export default function ScannerCamera({ choice, onReady, onError, onRead }: ScannerCameraProps) {
  const [granted, setGranted] = useState(false);
  const facing = choice.facing ?? 'back';

  useEffect(() => {
    let active = true;
    Camera.requestCameraPermissionsAsync().then(permission => {
      if (!active) return;
      if (permission.granted) setGranted(true);
      else onError(permission.canAskAgain ? 'permission' : 'blocked');
    }).catch(() => { if (active) onError('unavailable'); });
    return () => { active = false; };
  }, [onError]);

  if (!granted) return null;
  return (
    <CameraView
      style={StyleSheet.absoluteFill}
      facing={facing}
      barcodeScannerSettings={settings}
      onCameraReady={() => onReady({ current: { facing }, next: { facing: facing === 'back' ? 'front' : 'back' } })}
      onMountError={() => onError('unavailable')}
      onBarcodeScanned={({ data }) => { if (data) onRead(data); }}
    />
  );
}
