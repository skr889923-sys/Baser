import React from 'react';
import Ionicons from '@expo/vector-icons/Ionicons';
import { useNavigationStore } from '../store/useNavigationStore';
import {
  Platform,
  ScrollView,
  StyleSheet,
  TouchableOpacity,
  View,
  ViewStyle,
} from 'react-native';
import { AppText as Text } from './Typography';

export type InterfaceTheme = ReturnType<typeof getInterfaceTheme>;

export function getInterfaceTheme(highContrast: boolean) {
  return {
    highContrast,
    background: highContrast ? '#050505' : '#0c1817',
    backgroundRaised: highContrast ? '#0b0b0b' : '#122722',
    surface: highContrast ? '#111111' : '#172b26',
    raised: highContrast ? '#191919' : '#213a32',
    mutedSurface: highContrast ? '#0a0a0a' : '#13251f',
    border: highContrast ? '#f4e04d' : '#527267',
    borderSoft: highContrast ? '#555018' : '#324b42',
    text: '#f7faf5',
    textMuted: highContrast ? '#f4e04d' : '#c4d3ca',
    textSoft: highContrast ? '#e7e0a2' : '#a1b9ac',
    accent: highContrast ? '#f4e04d' : '#91e9bc',
    accentDark: highContrast ? '#0f0f0f' : '#1d4234',
    accentSoft: highContrast ? '#27240a' : '#254d3b',
    success: highContrast ? '#f4e04d' : '#9ae4bc',
    danger: highContrast ? '#ff6b6b' : '#ff9891',
    dangerSurface: highContrast ? '#2b0b0b' : '#3b2423',
    warning: highContrast ? '#f4e04d' : '#e0b65d',
    shadow: highContrast ? '#000000' : '#02080b',
    buttonText: highContrast ? '#050505' : '#10291d',
  };
}

type ScreenShellProps = {
  children: React.ReactNode;
  highContrast: boolean;
  padded?: boolean;
};

export function ScreenShell({ children, highContrast, padded = true }: ScreenShellProps) {
  const theme = getInterfaceTheme(highContrast);

  const rtl = useNavigationStore(state => state.language === 'ar');
  return (
    <ScrollView
      contentContainerStyle={[
        shellStyles.content,
        { backgroundColor: theme.background },
        padded && shellStyles.padded,
      ]}
      showsVerticalScrollIndicator={false}
      keyboardShouldPersistTaps="handled"
      contentInsetAdjustmentBehavior="automatic"
    >
      <View style={[shellStyles.frame, { direction: rtl ? 'rtl' : 'ltr' }]}>{children}</View>
    </ScrollView>
  );
}

type HeroPanelProps = {
  eyebrow: string;
  title: string;
  subtitle?: string;
  code?: string;
  theme: InterfaceTheme;
};

export function HeroPanel({ eyebrow, title, subtitle, code = 'BASEERA', theme }: HeroPanelProps) {
  const rtl = useNavigationStore(state => state.language === 'ar');
  return (
    <View style={[componentStyles.hero, { backgroundColor: theme.backgroundRaised, borderColor: theme.borderSoft }]}>
      {!theme.highContrast && <View pointerEvents="none" accessible={false} importantForAccessibility="no-hide-descendants"
        accessibilityElementsHidden style={[componentStyles.rings, rtl ? { left: -45 } : { right: -45 }]}>
        {[170, 122, 74].map(size => <View key={size} style={[componentStyles.ring, {
          width: size, height: size, borderRadius: size / 2, borderColor: theme.border,
        }]} />)}
      </View>}
      <View style={componentStyles.heroTop}>
        <Ionicons name={glyphIcons[code] ?? 'navigate-outline'} size={21} color={theme.accent} aria-hidden />
        <Text style={[componentStyles.eyebrow, { color: theme.accent }]}>{eyebrow}</Text>
      </View>
      <Text style={[componentStyles.heroTitle, { color: theme.text }]} accessibilityRole="header">
        {title}
      </Text>
      {subtitle ? (
        <Text style={[componentStyles.heroSubtitle, { color: theme.textMuted }]}>
          {subtitle}
        </Text>
      ) : null}
    </View>
  );
}

type SignalGlyphProps = {
  label: string;
  theme: InterfaceTheme;
  danger?: boolean;
};

type IconName = React.ComponentProps<typeof Ionicons>['name'];
const glyphIcons: Record<string, IconName | undefined> = {
  VOICE: 'mic-outline', DEVICE: 'phone-portrait-outline',
  B01: 'compass-outline', NAV: 'compass-outline', GO: 'navigate-outline', MAP: 'map-outline',
  GPS: 'locate-outline', QR: 'qr-code-outline', FIX: 'flag-outline', SET: 'options-outline',
  SOS: 'call-outline', OK: 'checkmark-circle-outline', ERR: 'alert-circle-outline',
  AR: 'language-outline', EN: 'language-outline', LANG: 'language-outline', VIEW: 'contrast-outline',
  PERM: 'key-outline', PATH: 'footsteps-outline', SAFE: 'accessibility-outline', FAST: 'timer-outline',
  RPT: 'flag-outline', OBS: 'warning-outline', MNT: 'construct-outline', DOR: 'exit-outline',
  LFT: 'swap-vertical-outline', WC: 'people-outline', RMP: 'trending-up-outline',
  OFF: 'briefcase-outline', JNC: 'git-branch-outline', LOC: 'location-outline',
  UTURN: 'return-up-back-outline', LEFT: 'arrow-back-outline', RGHT: 'arrow-forward-outline', FWD: 'arrow-up-outline',
  STUP: 'trending-up-outline', STDN: 'trending-down-outline', ELUP: 'arrow-up-circle-outline',
  ELDN: 'arrow-down-circle-outline', SYNC: 'sync-outline', ZERO: 'search-outline',
};

export function SignalGlyph({ label, theme, danger = false }: SignalGlyphProps) {
  return (
    <View accessible={false} accessibilityElementsHidden importantForAccessibility="no-hide-descendants"
      aria-hidden style={[componentStyles.glyph, { backgroundColor: danger ? theme.dangerSurface : theme.accentSoft }]}>
      <Ionicons name={glyphIcons[label] ?? 'location-outline'} size={25} color={danger ? theme.danger : theme.accent} />
    </View>
  );
}

type ActionTileProps = {
  title: string;
  subtitle?: string;
  label: string;
  theme: InterfaceTheme;
  onPress: () => void;
  accessibilityLabel: string;
  accessibilityHint?: string;
  selected?: boolean;
  danger?: boolean;
  compact?: boolean;
  featured?: boolean;
  disabled?: boolean;
};

export function ActionTile({
  title,
  subtitle,
  label,
  theme,
  onPress,
  accessibilityLabel,
  accessibilityHint,
  selected = false,
  danger = false,
  compact = false,
  featured = false,
  disabled = false,
}: ActionTileProps) {
  const rtl = useNavigationStore(state => state.language === 'ar');
  const borderColor = featured ? theme.accent : danger ? theme.danger : selected ? theme.accent : theme.borderSoft;
  const backgroundColor = featured ? theme.accent : danger ? theme.dangerSurface : selected ? theme.accentDark : theme.surface;

  return (
    <TouchableOpacity
      style={[
        componentStyles.tile,
        compact && componentStyles.compactTile,
        {
          backgroundColor,
          borderColor,
        },
        disabled && componentStyles.disabled,
      ]}
      onPress={onPress}
      disabled={disabled}
      accessible={true}
      accessibilityRole="button"
      accessibilityLabel={accessibilityLabel}
      accessibilityHint={accessibilityHint}
      accessibilityState={{ selected, disabled }}
      activeOpacity={0.8}
    >
      <SignalGlyph label={label} theme={theme} danger={danger} />
      <View style={componentStyles.tileCopy}>
        <Text style={[componentStyles.tileTitle, { color: featured ? theme.buttonText : theme.text }]}>{title}</Text>
        {subtitle && <Text style={[componentStyles.tileSubtitle, { color: featured ? theme.buttonText : theme.textMuted }]}>{subtitle}</Text>}
      </View>
      <Ionicons aria-hidden name={selected ? 'checkmark-circle' : rtl ? 'chevron-back' : 'chevron-forward'}
        size={21} color={featured ? theme.buttonText : danger ? theme.danger : theme.accent} />
    </TouchableOpacity>
  );
}

type PrimaryButtonProps = {
  title: string;
  theme: InterfaceTheme;
  onPress: () => void;
  accessibilityLabel: string;
  accessibilityHint?: string;
  variant?: 'primary' | 'secondary' | 'danger' | 'ghost';
  disabled?: boolean;
};

export function PrimaryButton({
  title,
  theme,
  onPress,
  accessibilityLabel,
  accessibilityHint,
  variant = 'primary',
  disabled = false,
}: PrimaryButtonProps) {
  const buttonStyle = {
    primary: { backgroundColor: theme.accent, borderColor: theme.accent },
    secondary: { backgroundColor: theme.raised, borderColor: theme.border },
    danger: { backgroundColor: theme.danger, borderColor: theme.danger },
    ghost: { backgroundColor: 'transparent', borderColor: theme.border },
  }[variant];

  const textColor = variant === 'primary' || variant === 'danger' ? theme.buttonText : theme.text;

  return (
    <TouchableOpacity
      style={[
        componentStyles.button,
        buttonStyle,
        disabled && componentStyles.disabled,
      ]}
      onPress={onPress}
      disabled={disabled}
      accessible={true}
      accessibilityRole="button"
      accessibilityLabel={accessibilityLabel}
      accessibilityHint={accessibilityHint}
      accessibilityState={{ disabled }}
      activeOpacity={0.8}
    >
      <Text style={[componentStyles.buttonText, { color: textColor }]}>{title}</Text>
    </TouchableOpacity>
  );
}

type MetricCardProps = {
  label: string;
  value: string;
  theme: InterfaceTheme;
  tone?: 'normal' | 'warning' | 'danger' | 'success';
};

export function MetricCard({ label, value, theme, tone = 'normal' }: MetricCardProps) {
  const color = tone === 'danger'
    ? theme.danger
    : tone === 'warning'
      ? theme.warning
      : tone === 'success'
        ? theme.success
        : theme.accent;

  return (
    <View style={[componentStyles.metric, surfaceStyle(theme), { borderColor: color }]}>
      <Text style={[componentStyles.metricValue, { color }]}>{value}</Text>
      <Text style={[componentStyles.metricLabel, { color: theme.textMuted }]}>{label}</Text>
    </View>
  );
}

type StatusPillProps = {
  text: string;
  theme: InterfaceTheme;
  tone?: 'normal' | 'success' | 'danger' | 'warning';
};

export function StatusPill({ text, theme, tone = 'normal' }: StatusPillProps) {
  const color = tone === 'danger'
    ? theme.danger
    : tone === 'warning'
      ? theme.warning
      : tone === 'success'
        ? theme.success
        : theme.accent;

  return (
    <View style={[componentStyles.pill, { borderColor: color, backgroundColor: theme.mutedSurface }]}>
      <View style={[componentStyles.pillDot, { backgroundColor: color }]} />
      <Text style={[componentStyles.pillText, { color }]}>{text}</Text>
    </View>
  );
}

type SectionHeaderProps = {
  title: string;
  eyebrow?: string;
  meta?: string;
  theme: InterfaceTheme;
};

export function SectionHeader({ title, eyebrow, meta, theme }: SectionHeaderProps) {
  return (
    <View style={componentStyles.sectionHeader}>
      <View style={componentStyles.sectionCopy}>
        {eyebrow ? (
          <Text style={[componentStyles.sectionEyebrow, { color: theme.accent }]}>
            {eyebrow}
          </Text>
        ) : null}
        <Text style={[componentStyles.sectionTitle, { color: theme.text }]} accessibilityRole="header">
          {title}
        </Text>
      </View>
      {meta ? (
        <Text style={[componentStyles.sectionMeta, { color: theme.textSoft }]}>
          {meta}
        </Text>
      ) : null}
    </View>
  );
}

type StatePanelProps = {
  code: string;
  title: string;
  description: string;
  theme: InterfaceTheme;
  tone?: 'normal' | 'danger' | 'warning';
  actionTitle?: string;
  actionLabel?: string;
  onAction?: () => void;
};

export function StatePanel({
  code,
  title,
  description,
  theme,
  tone = 'normal',
  actionTitle,
  actionLabel,
  onAction,
}: StatePanelProps) {
  const danger = tone === 'danger';
  const toneColor = danger ? theme.danger : tone === 'warning' ? theme.warning : theme.accent;

  return (
    <View
      style={[
        componentStyles.statePanel,
        surfaceStyle(theme),
        { borderColor: toneColor },
      ]}
      accessibilityRole={danger ? 'alert' : undefined}
    >
      <SignalGlyph label={code} theme={theme} danger={danger} />
      <Text style={[componentStyles.stateTitle, { color: theme.text }]}>{title}</Text>
      <Text style={[componentStyles.stateDescription, { color: theme.textMuted }]}>
        {description}
      </Text>
      {actionTitle && actionLabel && onAction ? (
        <PrimaryButton
          title={actionTitle}
          theme={theme}
          onPress={onAction}
          variant="secondary"
          accessibilityLabel={actionLabel}
        />
      ) : null}
    </View>
  );
}

export function surfaceStyle(theme: InterfaceTheme): ViewStyle {
  return {
    backgroundColor: theme.surface,
    borderColor: theme.borderSoft,
  };
}

const shellStyles = StyleSheet.create({
  content: {
    flexGrow: 1,
    minHeight: '100%',
    position: 'relative',
    overflow: 'hidden',
  },
  padded: {
    paddingHorizontal: 18,
    paddingTop: 22,
    paddingBottom: 34,
  },
  frame: {
    width: '100%',
    alignSelf: 'center',
    ...(Platform.OS === 'web' ? { maxWidth: 820 } : null),
  },

});

const componentStyles = StyleSheet.create({
  hero: {
    borderWidth: 1,
    borderRadius: 22,
    padding: 24,
    marginBottom: 18,
    overflow: 'hidden',
  },
  rings: {
    position: 'absolute', top: -72, width: 190, height: 190,
    alignItems: 'center', justifyContent: 'center', opacity: 0.4,
  },
  ring: { position: 'absolute', borderWidth: 1 },
  heroTop: { flexDirection: 'row', alignItems: 'center', gap: 9, marginBottom: 18 },
  eyebrow: { flexShrink: 1, fontSize: 15, lineHeight: 22, fontWeight: '700' },
  heroTitle: { fontSize: 34, lineHeight: 47, fontWeight: '800' },
  heroSubtitle: { marginTop: 8, maxWidth: 575, fontSize: 17, lineHeight: 28 },
  glyph: {
    width: 46, height: 46, borderRadius: 14, flexShrink: 0,
    alignItems: 'center', justifyContent: 'center',
  },
  tile: {
    width: '100%', flexDirection: 'row', alignItems: 'center', gap: 14,
    borderWidth: 1, borderRadius: 18, padding: 18, marginBottom: 12, minHeight: 106,
  },
  compactTile: { minHeight: 100, padding: 15, gap: 10 },
  tileCopy: { flex: 1, minWidth: 0 },
  tileTitle: { fontSize: 21, lineHeight: 30, fontWeight: '700' },
  tileSubtitle: { marginTop: 3, fontSize: 15, lineHeight: 24 },
  button: {
    width: '100%',
    minHeight: 56,
    borderRadius: 14,
    borderWidth: 1.5,
    paddingHorizontal: 18,
    paddingVertical: 16,
    alignItems: 'center',
    justifyContent: 'center',
    marginBottom: 12,
  },
  buttonText: {
    fontSize: 19,
    lineHeight: 24,
    fontWeight: '900',
    textAlign: 'center',
  },
  disabled: {
    opacity: 0.42,
  },
  metric: {
    flex: 1,
    borderWidth: 1.5,
    borderRadius: 20,
    padding: 16,
    marginHorizontal: 5,
    minHeight: 104,
    justifyContent: 'center',
  },
  metricValue: {
    fontSize: 27,
    lineHeight: 32,
    fontWeight: '900',
    textAlign: 'center',
  },
  metricLabel: {
    marginTop: 6,
    fontSize: 13,
    lineHeight: 18,
    fontWeight: '800',
    textAlign: 'center',
  },
  pill: {
    maxWidth: '100%',
    alignSelf: 'flex-start',
    flexDirection: 'row',
    alignItems: 'center',
    gap: 7,
    borderWidth: 1,
    borderRadius: 10,
    paddingHorizontal: 11,
    paddingVertical: 7,
  },
  pillDot: {
    width: 8,
    height: 8,
    borderRadius: 4,
  },
  pillText: {
    flexShrink: 1,
    fontSize: 14,
    lineHeight: 20,
    fontWeight: '900',
  },
  sectionHeader: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    alignItems: 'flex-end',
    gap: 12,
    marginTop: 10,
    marginBottom: 14,
  },
  sectionCopy: {
    flex: 1,
  },
  sectionEyebrow: {
    fontSize: 11,
    lineHeight: 14,
    fontWeight: '900',
    marginBottom: 5,
  },
  sectionTitle: {
    fontSize: 21,
    lineHeight: 27,
    fontWeight: '900',
    textAlign: 'auto',
  },
  sectionMeta: {
    fontSize: 12,
    lineHeight: 16,
    fontWeight: '800',
    textAlign: 'auto',
  },
  statePanel: {
    borderWidth: 1.5,
    borderRadius: 26,
    padding: 22,
    alignItems: 'center',
    marginHorizontal: 18,
    marginTop: 16,
    marginBottom: 24,
  },
  stateTitle: {
    marginTop: 18,
    fontSize: 24,
    lineHeight: 30,
    fontWeight: '900',
    textAlign: 'center',
  },
  stateDescription: {
    marginTop: 9,
    marginBottom: 18,
    maxWidth: 430,
    fontSize: 15,
    lineHeight: 24,
    fontWeight: '600',
    textAlign: 'center',
  },
});
