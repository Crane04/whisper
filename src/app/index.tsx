import { Link, Stack, router, useFocusEffect } from 'expo-router';
import { useCallback, useState } from 'react';
import { Alert, FlatList, Image, Pressable, StyleSheet, Text, View } from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { Ionicons } from '@expo/vector-icons';
import { formatTime } from '@/lib/quality';
import { deleteLecture, listLectures } from '@/lib/storage';
import { c, f } from '@/lib/theme';
import type { Lecture } from '@/lib/types';

export default function Home() {
  const [lectures, setLectures] = useState<Lecture[]>([]);
  const insets = useSafeAreaInsets();
  const load = useCallback(() => {
    listLectures().then(setLectures);
  }, []);
  useFocusEffect(load);

  const confirmDelete = (l: Lecture) =>
    Alert.alert('Delete this lecture?', 'The audio and notes will be removed from this phone.', [
      { text: 'Cancel', style: 'cancel' },
      {
        text: 'Delete',
        style: 'destructive',
        onPress: () => {
          deleteLecture(l.id);
          load();
        },
      },
    ]);

  return (
    <View style={styles.page}>
      <Stack.Screen
        options={{
          headerRight: () => (
            <Link href="/settings" asChild>
              <Pressable hitSlop={12} style={styles.settings}>
                <Ionicons name="settings-outline" color={c.ink} size={22} />
              </Pressable>
            </Link>
          ),
        }}
      />
      <FlatList
        data={lectures}
        keyExtractor={(l) => l.id}
        contentContainerStyle={[styles.list, { paddingBottom: insets.bottom + 104 }]}
        ListHeaderComponent={
          <View style={styles.intro}>
            <Image source={require('../../assets/images/icon.png')} style={styles.brandIcon} />
            <View>
              <Text style={styles.wordmark}>Whisper</Text>
              <Text style={styles.eyebrow}>LECTURES</Text>
            </View>
          </View>
        }
        ListEmptyComponent={
          <View style={styles.empty}>
            <View style={styles.emptyMark}>
              <Image source={require('../../assets/images/icon.png')} style={styles.emptyLogo} />
            </View>
            <Text style={styles.emptyTitle}>Your lectures live here</Text>
          </View>
        }
        renderItem={({ item }) => (
          <Pressable
            style={styles.card}
            onPress={() => router.push(`/lecture/${item.id}`)}
            onLongPress={() => confirmDelete(item)}
          >
            <Text style={styles.title} numberOfLines={2}>
              {item.notes?.title ?? item.course}
            </Text>
            <View style={styles.metaRow}>
              <Text style={styles.course}>{item.course}</Text>
              <Text style={styles.meta}>{formatTime(item.durationSec)}</Text>
            </View>
            {item.status !== 'ready' && (
              <Text style={styles.pending}>
                {item.error ? 'Needs attention' : 'Notes not made yet'}
              </Text>
            )}
          </Pressable>
        )}
      />
      <Pressable
        style={[styles.record, { bottom: insets.bottom + 24 }]}
        onPress={() => router.push('/record')}
      >
        <Ionicons name="mic" color={c.paper} size={17} />
        <Text style={styles.recordText}>Record</Text>
      </Pressable>
    </View>
  );
}

const styles = StyleSheet.create({
  page: { flex: 1 },
  list: { paddingHorizontal: 20, gap: 10 },
  settings: { paddingHorizontal: 4, paddingVertical: 4 },
  intro: { paddingTop: 14, paddingBottom: 24, flexDirection: 'row', alignItems: 'center', gap: 12 },
  brandIcon: { width: 44, height: 44, borderRadius: 14 },
  wordmark: {
    color: c.ink,
    fontFamily: f.extraBold,
    fontSize: 32,
    letterSpacing: -1.6,
    marginBottom: 5,
  },
  eyebrow: { color: c.soft, fontFamily: f.bold, fontSize: 10, letterSpacing: 1.6 },
  empty: { paddingTop: 95, paddingHorizontal: 24, alignItems: 'center', gap: 14 },
  emptyMark: {
    width: 74,
    height: 74,
    borderRadius: 25,
    backgroundColor: c.redSoft,
    alignItems: 'center',
    justifyContent: 'center',
  },
  emptyLogo: { width: 56, height: 56, borderRadius: 18 },
  emptyTitle: { fontFamily: f.bold, fontSize: 16, color: c.ink },
  card: { backgroundColor: c.card, borderRadius: 20, padding: 17, gap: 10 },
  title: { fontFamily: f.bold, fontSize: 17, lineHeight: 23, letterSpacing: -0.2, color: c.ink },
  metaRow: { flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', gap: 12 },
  course: { flex: 1, color: c.soft, fontFamily: f.medium, fontSize: 13 },
  meta: { color: c.soft, fontFamily: f.medium, fontSize: 13, fontVariant: ['tabular-nums'] },
  pending: { color: c.red, fontFamily: f.bold, fontSize: 12 },
  record: {
    position: 'absolute',
    alignSelf: 'center',
    flexDirection: 'row',
    alignItems: 'center',
    gap: 9,
    backgroundColor: c.ink,
    borderRadius: 28,
    paddingHorizontal: 23,
    paddingVertical: 15,
    shadowColor: '#171827',
    shadowOpacity: 0.2,
    shadowRadius: 16,
    shadowOffset: { width: 0, height: 8 },
    elevation: 5,
  },
  dot: { width: 10, height: 10, borderRadius: 5, backgroundColor: c.red },
  recordText: { color: c.paper, fontFamily: f.bold, fontSize: 15 },
});
