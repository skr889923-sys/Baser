import { campusWeb } from '../src/lib/field-mode';
import { VoiceCommands } from '../src/components/VoiceCommands';
import { alternativeName, directoryKey, directoryRank, recoverSpokenName } from '../src/services/voice-commands';
import { guidanceAr, resultCount, isWaypoint } from '@baser/navigation';
import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { FlatList, StyleSheet, TextInput, TouchableOpacity, View } from 'react-native';
import { AppText as Text } from '../src/components/Typography';
import { useFocusEffect, useLocalSearchParams, useRouter } from 'expo-router';
import { useNavigationStore } from '../src/store/useNavigationStore';
import SupabaseService, { type LocatedPoint } from '../src/services/SupabaseService';
import { NavigationPoint } from '@baser/types';
import VoiceService from '../src/services/VoiceService';
import {
  getInterfaceTheme,
  ScreenShell,
  SignalGlyph,
  StatePanel,
  StatusPill,
  surfaceStyle,
} from '../src/components/BlindInterface';

type CategoryFilter = 'favorites' | 'all' | 'building' | 'restroom' | 'elevator' | 'ramp' | 'services';

const categories: Array<{ key: CategoryFilter; ar: string; en: string }> = [
  { key: 'all', ar: 'الكل', en: 'All' },
  { key: 'favorites', ar: 'المفضلة', en: 'Favorites' },
  { key: 'building', ar: 'داخل المباني', en: 'In buildings' },
  { key: 'elevator', ar: 'المصاعد', en: 'Elevators' },
  { key: 'restroom', ar: 'دورات المياه', en: 'Restrooms' },
  { key: 'ramp', ar: 'المنحدرات', en: 'Ramps' },
  { key: 'services', ar: 'الخدمات', en: 'Services' },
];

function getPointCode(type: string) {
  if (type === 'elevator') return 'LFT';
  if (type === 'restroom') return 'WC';
  if (type === 'ramp') return 'RMP';
  if (type === 'office') return 'OFF';
  if (type === 'intersection') return 'JNC';
  return 'LOC';
}

export default function DestinationScreen() {
  const router = useRouter();
  const params = useLocalSearchParams();
  const startPointId = campusWeb ? undefined : params.startPointId as string | undefined;
  const { language, isHighContrast, favorites, toggleFavorite } = useNavigationStore();
  const theme = getInterfaceTheme(isHighContrast);

  const [searchQuery, setSearchQuery] = useState(() => useNavigationStore.getState().pendingDestination);
  // A delayed directory load may complete while another mic press or alert
  // is active. Only the still-current search may announce its results.
  const [voiceSearch, setVoiceSearch] = useState<{revision: number; alternatives?: string[]} | null>(
    () => searchQuery ? {revision: VoiceService.revision} : null);
  const [selectedCategory, setSelectedCategory] = useState<CategoryFilter>('all');
  const [points, setPoints] = useState<LocatedPoint[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState('');

  const request = useRef(0);
  const [cursor, setCursor] = useState<number | null>(null);
  const list = useRef<FlatList<LocatedPoint>>(null);
  useFocusEffect(useCallback(() => () => setVoiceSearch(null), []));
  const loadPoints = useCallback(async () => {
    const version = ++request.current;
    setLoading(true);
    setError('');
    try {
      const data = await SupabaseService.getNavigationPoints();
      if (version === request.current) setPoints(data.filter(point => !isWaypoint(point)));
    } catch (loadError) {
      if (version !== request.current) return;
      setPoints([]);
      setError(language === 'ar' ? 'تعذر تحميل الوجهات.' : 'Could not load destinations.');
    } finally {
      if (version === request.current) setLoading(false);
    }
  }, [language]);

  useEffect(() => {
    useNavigationStore.setState({ pendingDestination: '' });
    void loadPoints();
    return () => { request.current++; };
  }, [loadPoints]);

  useEffect(() => {
    if (voiceSearch) return;
    VoiceService.speak(
      language === 'ar'
        ? guidanceAr.destination
        : 'Destination selection screen. Use search or select a category, then choose a destination.', language, 'destination.intro'
    );
  }, [language]);

  const indexed=useMemo(()=>points.map(point=>({point,
    names:[directoryKey(point.name_ar),directoryKey(point.name_en)],
    key: directoryKey([
        point.name_ar,
        point.name_en,
        point.building?.name_ar, point.building?.name_en, point.building?.code,
        point.description_ar || '',
        point.description_en || '',
      ].join(' ')),

  })),[points]);
  const spokenNames = useMemo(() => points.map(point => language === 'ar' ? point.name_ar : point.name_en), [points, language]);
  const filterPoints = (text: string, category: CategoryFilter) => {
    const query = directoryKey(text);
    return indexed.flatMap(({point,names,key}) => {
      const categoryMatch =
        category === 'all' ||
        (category === 'favorites' && favorites.includes(point.id)) ||
        (category === 'building' && Boolean(point.building_id)) ||
        (category === 'restroom' && point.type === 'restroom') ||
        (category === 'elevator' && point.type === 'elevator') ||
        (category === 'ramp' && point.type === 'ramp') ||
        (category === 'services' && (point.type === 'office' || point.type === 'hall'));

      const rank = categoryMatch ? directoryRank(query,names,key) : 0;
      return rank ? [{point,rank}] : [];
    }).sort((a,b)=>b.rank-a.rank).map(hit=>hit.point);
  };
  const filteredPoints = useMemo(() => filterPoints(searchQuery, selectedCategory), [points, searchQuery, selectedCategory, favorites]);
  const countText = resultCount(filteredPoints.length, language);
  const ar = language === 'ar';
  const announceResults = (results: LocatedPoint[], index?: number) => {
    if (loading || error) return VoiceService.speak(error || (ar ? 'جارٍ تحميل الوجهات' : 'Loading destinations'), language);
    if (!results.length) {
      if (index !== undefined) return VoiceService.speak(ar
        ? 'لم أجد وجهة بهذا الاسم. جرّب البحث بالصوت مرة أخرى وقل اسم المكان فقط.'
        : 'No matching destination. Try voice search again and say just the place name.', language);
      return VoiceService.speak(ar ? guidanceAr.noResults : 'No matching results.', language, 'destination.no_results');
    }
    const point = index === undefined ? null : results[index];
    return VoiceService.speakParts([
      { text: resultCount(results.length, language) + '.' },
      ...(point ? [
        { text: results.length > 1 ? (ar ? 'النتيجة رقم ' : 'Result ') + (index! + 1) : '' },
        { key: `point.${point.id}.name`, text: ar ? point.name_ar : point.name_en },
      ] : []),
    ], language);
  };
  function search(query: string, alternatives?: string[]) {
    if (query === searchQuery && voiceSearch?.revision === VoiceService.revision) {
      alternatives ??= voiceSearch.alternatives;
    }
    let results = filterPoints(query, 'all');
    if (!results.length && points.length) {
      const match = recoverSpokenName(query, points.map(point => point.name_ar))
        ?? (alternatives?.length ? alternativeName(query, alternatives, indexed.map(hit=>hit.names)) : undefined);
      if (match) {
        query = match;
        results = filterPoints(query, 'all');
      }
    }
    setSearchQuery(query);
    setSelectedCategory('all');
    setCursor(results.length ? 0 : null);
    list.current?.scrollToOffset({ offset: 0, animated: false });
    const reply = announceResults(results, 0);
    setVoiceSearch(loading ? {revision: VoiceService.revision, alternatives} : null);
    return reply;
  }
  function choose(kind: 'next' | 'previous' | 'open' | 'first' | 'second' | 'openFirst' | 'openSecond') {
    const current=cursor??(searchQuery.trim() && filteredPoints.length?0:null);
    if (current === null || !filteredPoints[current]) {
      return VoiceService.speak(ar ? 'ابحث عن وجهة أولًا.' : 'Search for a destination first.', language);
    }
    if (kind === 'open' || kind==='openFirst' || kind==='openSecond') {
      const target=filteredPoints[kind==='openFirst'?0:kind==='openSecond'?1:current];
      if(!target) return VoiceService.speak(ar?'لا توجد نتيجة ثانية.':'No second result.',language);
      handleSelectPoint(target);
      return;
    }
    const index = kind==='first'?0:kind==='second'?1:current + (kind === 'next' ? 1 : -1);
    if (!filteredPoints[index]) return VoiceService.speak(index < 0
      ? (ar ? 'هذه أول نتيجة.' : 'This is the first result.')
      : (ar ? 'هذه آخر نتيجة.' : 'This is the last result.'), language);
    setCursor(index);
    list.current?.scrollToIndex({ index, viewPosition: 0.4 });
    return announceResults(filteredPoints, index);
  }

  const handleSelectPoint = (point: NavigationPoint) => {
    VoiceService.stop();
    router.push({
      pathname: '/details',
      params: startPointId ? { pointId: point.id, startPointId } : { pointId: point.id },
    });
  };

  return (
    <ScreenShell highContrast={isHighContrast} padded={false}>
      <View style={[styles.header, { backgroundColor: theme.background }]}>
        <Text style={[styles.eyebrow, { color: theme.accent }]}>
          {campusWeb ? (language === 'ar' ? 'المشي بالصوت وGPS' : 'Voice & GPS walk') : language === 'ar' ? 'فهرس الوجهات' : 'Destination index'}
        </Text>
        <Text style={[styles.title, { color: theme.text }]}>
          {language === 'ar' ? 'إلى أين تريد الذهاب؟' : 'Where do you want to go?'}
        </Text>
        <View style={styles.statusRow}>
          {!loading && !error && <StatusPill theme={theme} text={countText} />}
          {startPointId ? (
            <StatusPill theme={theme} tone="success" text={language === 'ar' ? 'حُدّدت البداية بالرمز' : 'QR start point'} />
          ) : null}
        </View>
        <TextInput
          style={[
            styles.searchInput,
            {
              backgroundColor: theme.surface,
              color: theme.text,
              borderColor: theme.border,
              direction: language === 'ar' ? 'rtl' : 'ltr',
              textAlign: language === 'ar' ? 'right' : 'left',
            },
          ]}
          placeholder={language === 'ar' ? 'ابحث عن مبنى أو قاعة أو مكتب…' : 'Search for a building, room or office…'}
          placeholderTextColor={theme.textSoft}
          value={searchQuery}
          onFocus={() => VoiceService.stop()}
          onChangeText={value => { setCursor(null); setVoiceSearch(null); setSearchQuery(value); }}
          onSubmitEditing={() => void announceResults(filteredPoints)}
          returnKeyType="search"
          accessible={true}
          accessibilityLabel={language === 'ar' ? 'حقل البحث عن الوجهة' : 'Destination search field'}
          accessibilityHint={language === 'ar' ? 'اكتب اسم الوجهة ثم اضغط إدخال لسماع عدد النتائج' : 'Type a destination and press enter to hear result count'}
        />
        <VoiceCommands screen="destination" initial={voiceSearch?.revision === VoiceService.revision && !loading ? searchQuery : ''} places={spokenNames}
          search={search} choose={choose} />
      </View>

      <View style={[styles.categories, { backgroundColor: theme.background }]}>
        {categories.map(category => {
          const selected = selectedCategory === category.key;
          return (
            <TouchableOpacity
              key={category.key}
              style={[
                styles.categoryButton,
                {
                  backgroundColor: selected ? theme.accentDark : theme.surface,
                  borderColor: selected ? theme.accent : theme.borderSoft,
                },
              ]}
              onPress={() => { VoiceService.stop(); setCursor(null); setSelectedCategory(category.key); }}
              accessible={true}
              accessibilityRole="button"
              accessibilityLabel={language === 'ar' ? `تصنيف ${category.ar}` : `${category.en} category`}
              accessibilityState={{ selected }}
              activeOpacity={0.82}
            >
              <Text style={[styles.categoryText, { color: theme.text }]}>
                {language === 'ar' ? category.ar : category.en}
              </Text>
            </TouchableOpacity>
          );
        })}
      </View>

      {loading ? (
        <View
          style={styles.skeletonList}
          accessible={true}
          accessibilityLabel={language === 'ar' ? 'جارٍ تحميل الوجهات' : 'Loading destinations'}
        >
          {[0, 1, 2].map(item => (
            <View key={item} style={[styles.skeletonItem, { backgroundColor: theme.surface, borderColor: theme.borderSoft }]}>
              <View style={[styles.skeletonGlyph, { backgroundColor: theme.accentSoft }]} />
              <View style={styles.skeletonCopy}>
                <View style={[styles.skeletonLineStrong, { backgroundColor: theme.raised }]} />
                <View style={[styles.skeletonLine, { backgroundColor: theme.mutedSurface }]} />
              </View>
            </View>
          ))}
          <Text style={[styles.loadingLabel, { color: theme.textMuted }]}>
            {language === 'ar' ? 'نجهّز فهرس الوجهات' : 'Preparing destination index'}
          </Text>
        </View>
      ) : error ? (
        <StatePanel
          code="ERR"
          tone="danger"
          theme={theme}
          title={language === 'ar' ? 'تعذر الوصول إلى الوجهات' : 'Destinations are unavailable'}
          description={language === 'ar' ? 'تحقق من الاتصال ثم أعد المحاولة. سيبقى نص البحث كما هو.' : 'Check the connection and try again. Your current search will be preserved.'}
          actionTitle={language === 'ar' ? 'إعادة المحاولة' : 'Try again'}
          actionLabel={language === 'ar' ? 'إعادة تحميل الوجهات' : 'Reload destinations'}
          onAction={loadPoints}
        />
      ) : (
        <FlatList
          ref={list}
          extraData={cursor}
          onScrollToIndexFailed={({ index, averageItemLength }) => list.current?.scrollToOffset({ offset: index * averageItemLength })}
          data={filteredPoints}
          keyExtractor={item => item.id}
          contentContainerStyle={[styles.listContainer, { backgroundColor: theme.background }]}
          renderItem={({ item, index }) => (
            <View style={[styles.pointItem, surfaceStyle(theme), cursor === index && { borderColor: theme.accent, borderWidth: 2 }]}>
            <TouchableOpacity
              style={{flex: 1, flexDirection: 'row', alignItems: 'center'}}
              onPress={() => handleSelectPoint(item)}
              accessible={true}
              accessibilityRole="button"
              accessibilityLabel={language === 'ar' ? item.name_ar : item.name_en}
              accessibilityHint={
                language === 'ar'
                  ? `اضغط مرتين لعرض تفاصيل المسار إلى ${item.name_ar}`
                  : `Double tap to open route details for ${item.name_en}`
              }
              activeOpacity={0.85}
            >
              <SignalGlyph label={getPointCode(item.type)} theme={theme} />
              <View style={styles.pointTitleCol}>
                <Text style={[styles.pointName, { color: theme.text }]}>
                  {language === 'ar' ? item.name_ar : item.name_en}
                </Text>
                <Text style={[styles.pointDescription, { color: theme.textMuted }]} numberOfLines={2}>
                  {[language === 'ar' ? item.building?.name_ar : item.building?.name_en, language === 'ar' ? item.description_ar : item.description_en].filter(Boolean).join(' · ')}
                </Text>
              </View>
            </TouchableOpacity>
            <TouchableOpacity accessibilityRole="button" accessibilityState={{selected: favorites.includes(item.id)}}
              accessibilityLabel={language === 'ar'
                ? (favorites.includes(item.id) ? 'إزالة من المفضلة، ' : 'إضافة للمفضلة، ') + item.name_ar
                : (favorites.includes(item.id) ? 'Remove from favorites, ' : 'Add to favorites, ') + item.name_en}
              style={{minWidth: 48, minHeight: 48, alignItems: 'center', justifyContent: 'center'}}
              onPress={() => {
                const remove = favorites.includes(item.id);
                if (favorites.length >= 24 && !remove) {
                  void VoiceService.speak(language === 'ar' ? 'المفضلة ممتلئة. أزل وجهة أولًا.' : 'Favorites full. Remove a destination first.', language);
                  return;
                }
                toggleFavorite(item.id);
                void VoiceService.speak(language === 'ar' ? (remove ? 'أُزيلت من المفضلة.' : 'أُضيفت للمفضلة.')
                  : (remove ? 'Removed from favorites.' : 'Added to favorites.'), language);
              }}>
              <Text style={{color: theme.accent, fontSize: 32}}>{favorites.includes(item.id) ? '★' : '☆'}</Text>
            </TouchableOpacity>
            </View>
          )}
          ListEmptyComponent={
            <StatePanel
              code={searchQuery || selectedCategory !== 'all' ? 'ZERO' : 'SYNC'}
              tone={searchQuery || selectedCategory !== 'all' ? 'normal' : 'warning'}
              theme={theme}
              title={
                searchQuery || selectedCategory !== 'all'
                  ? (language === 'ar' ? 'لا توجد نتائج مطابقة' : 'No matching results')
                  : (language === 'ar' ? 'لا توجد وجهات متاحة الآن' : 'No destinations are available')
              }
              description={
                selectedCategory === 'favorites' && !searchQuery
                  ? (language === 'ar' ? 'اضغط على النجمة بجانب الوجهة لإضافتها إلى المفضلة.' : 'Use the star beside a destination to save it here.')
                  : searchQuery || selectedCategory !== 'all'
                  ? (language === 'ar' ? 'غيّر عبارة البحث أو اعرض جميع التصنيفات.' : 'Change the search phrase or show every category.')
                  : campusWeb ? (language === 'ar' ? 'حدّث قائمة الوجهات.' : 'Refresh the directory.') : (language === 'ar' ? 'حدّث قائمة الوجهات أو امسح رمز الموقع لتحديد نقطة البداية.' : 'Refresh campus data or use a QR tag to set your position.')
              }
              actionTitle={
                searchQuery || selectedCategory !== 'all'
                  ? (language === 'ar' ? 'مسح البحث والتصنيف' : 'Clear filters')
                  : (language === 'ar' ? 'تحديث الوجهات' : 'Refresh destinations')
              }
              actionLabel={
                searchQuery || selectedCategory !== 'all'
                  ? (language === 'ar' ? 'مسح البحث والتصنيف' : 'Clear search and category')
                  : (language === 'ar' ? 'إعادة تحميل بيانات الوجهات' : 'Reload destination data')
              }
              onAction={() => {
                if (searchQuery || selectedCategory !== 'all') {
                  setCursor(null);
                  setSearchQuery('');
                  setSelectedCategory('all');
                  return;
                }
                loadPoints();
              }}
            />
          }
        />
      )}
    </ScreenShell>
  );
}

const styles = StyleSheet.create({
  header: {
    padding: 18,
    paddingBottom: 12,
  },
  eyebrow: {
    fontSize: 12,
    fontWeight: '900',
    textTransform: 'uppercase',
    marginBottom: 8,
  },
  title: {
    fontSize: 30,
    lineHeight: 36,
    fontWeight: '900',
    marginBottom: 14,
  },
  statusRow: {
    flexDirection: 'row',
    flexWrap: 'wrap',
    gap: 8,
    marginBottom: 14,
  },
  searchInput: {
    borderWidth: 1.5,
    borderRadius: 20,
    paddingVertical: 17,
    paddingHorizontal: 18,
    fontSize: 18,
    fontWeight: '800',
  },
  categories: {
    flexDirection: 'row',
    flexWrap: 'wrap',
    gap: 8,
    paddingHorizontal: 18,
    paddingBottom: 16,
  },
  categoryButton: {
    borderWidth: 1.5,
    borderRadius: 16,
    paddingHorizontal: 12,
    paddingVertical: 10,
    minWidth: 96,
    minHeight: 44,
    justifyContent: 'center',
  },
  categoryText: {
    fontSize: 14,
    fontWeight: '900',
  },
  listContainer: {
    paddingHorizontal: 18,
    paddingBottom: 28,
  },
  pointItem: {
    flexDirection: 'row',
    alignItems: 'center',
    borderWidth: 1.5,
    borderRadius: 22,
    padding: 16,
    marginBottom: 12,
  },
  pointTitleCol: {
    flex: 1,
    paddingHorizontal: 12,
  },
  pointName: {
    fontSize: 19,
    lineHeight: 24,
    fontWeight: '900',
    marginBottom: 5,
  },
  pointDescription: {
    fontSize: 14,
    lineHeight: 20,
    fontWeight: '600',
  },
  skeletonList: {
    paddingHorizontal: 18,
    paddingTop: 10,
    paddingBottom: 28,
  },
  skeletonItem: {
    flexDirection: 'row',
    alignItems: 'center',
    minHeight: 94,
    padding: 16,
    borderWidth: 1.5,
    borderRadius: 22,
    marginBottom: 12,
    opacity: 0.82,
  },
  skeletonGlyph: {
    width: 60,
    height: 48,
    borderRadius: 16,
  },
  skeletonCopy: {
    flex: 1,
    paddingHorizontal: 12,
    gap: 10,
  },
  skeletonLineStrong: {
    width: '68%',
    height: 15,
    borderRadius: 8,
  },
  skeletonLine: {
    width: '92%',
    height: 11,
    borderRadius: 6,
  },
  loadingLabel: {
    marginTop: 6,
    fontSize: 14,
    lineHeight: 20,
    fontWeight: '800',
    textAlign: 'center',
  },
});
