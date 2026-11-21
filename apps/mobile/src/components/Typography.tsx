import React, { createContext, useContext } from 'react';
import { StyleSheet, Text, type TextProps } from 'react-native';
import { useFonts } from 'expo-font';
import { Tajawal_500Medium } from '@expo-google-fonts/tajawal/500Medium';
import { Tajawal_700Bold } from '@expo-google-fonts/tajawal/700Bold';

const fonts = { Tajawal_500Medium, Tajawal_700Bold };
export function useInterfaceFonts() {
  return useFonts(fonts)[0];
}

export const InterfaceFontsReady = createContext(false);

export function AppText({ style, ...props }: TextProps) {
  const ready = useContext(InterfaceFontsReady);
  const weight = StyleSheet.flatten(style)?.fontWeight;
  const bold = weight === 'bold' || Number(weight) >= 600;
  return <Text {...props} style={[style, ready && {
    fontFamily: bold ? 'Tajawal_700Bold' : 'Tajawal_500Medium',
    fontWeight: 'normal',
  }]} />;
}
