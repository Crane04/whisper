import { setAudioModeAsync, useAudioPlayer, useAudioPlayerStatus } from 'expo-audio';
import { Stack, useLocalSearchParams } from 'expo-router';
import { useEffect, useMemo, useState } from 'react';
import {
  ActivityIndicator,
  FlatList,
  Modal,
  Platform,
  Pressable,
  ScrollView,
  Share,
  StyleSheet,
  Text,
  TextInput,
  View,
} from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { Ionicons } from '@expo/vector-icons';
import { formatTime, notesToMarkdown } from '@/lib/quality';
import { diagnosticsForLecture, runLecture, useProgress } from '@/lib/runner';
import { audioFile, getLecture, saveLecture } from '@/lib/storage';
import { c, f } from '@/lib/theme';
import type { Lecture, NotePoint, Segment } from '@/lib/types';

const LABEL: Record<NotePoint['type'], string | null> = {
  point: null,
  definition: 'Definition',
  formula: 'Formula',
  example: 'Example',
  emphasis: 'Stressed in class',
};

export default function LectureScreen() {
  const { id } = useLocalSearchParams<{ id: string }>();
  const [lecture, setLecture] = useState<Lecture | null>(null);
  const [tab, setTab] = useState<'notes' | 'transcript'>('notes');
  const [unclearOnly, setUnclearOnly] = useState(false);
  const [editing, setEditing] = useState<Segment | null>(null);
  const [draft, setDraft] = useState('');
  const progress = useProgress(id);
  const insets = useSafeAreaInsets();
  const player = useAudioPlayer(audioFile(id).uri);
  const playback = useAudioPlayerStatus(player);

  useEffect(() => {
    setAudioModeAsync({ allowsRecording: false, playsInSilentMode: true });
    getLecture(id).then(setLecture);
  }, [id]);

  const byId = useMemo(() => new Map(lecture?.segments.map((s) => [s.id, s])), [lecture]);
  const playAt = async (seconds: number) => {
    await player.seekTo(Math.max(0, seconds - 1));
    player.play();
  };
  const playPoint = (p: NotePoint) => {
    const s = byId.get(p.segmentIds[0]);
    if (s) playAt(s.start);
  };

  if (!lecture) return <ActivityIndicator style={styles.loading} color={c.red} />;

  const saveEdit = async () => {
    if (!editing) return;
    const text = draft.trim();
    const next: Lecture = {
      ...lecture,
      segments: lecture.segments.map((s) =>
        s.id === editing.id ? { ...s, text, status: text ? 'clear' : 'inaudible' } : s,
      ),
    };
    setLecture(next);
    setEditing(null);
    await saveLecture(next);
  };

  const renderPoint = (p: NotePoint, key: string) => (
    <Pressable key={key} style={styles.point} onPress={() => playPoint(p)}>
      {LABEL[p.type] && <Text style={styles.tag}>{LABEL[p.type]}</Text>}
      <Text style={[styles.body, p.type === 'formula' && styles.formula]}>{p.text}</Text>
      {p.needsCheck && (
        <Text style={styles.check}>Check this against the audio or a classmate</Text>
      )}
    </Pressable>
  );

  const unclear = lecture.segments.filter(
    (s) => s.status === 'likely' || s.status === 'inaudible',
  ).length;
  const shown = lecture.segments.filter((s) =>
    unclearOnly ? s.status === 'likely' || s.status === 'inaudible' : s.kind !== 'chatter',
  );

  return (
    <View style={styles.page}>
      <Stack.Screen
        options={{
          title: lecture.course,
          headerRight: () =>
            lecture.notes ? (
              <Pressable
                hitSlop={10}
                onPress={() => Share.share({ message: notesToMarkdown(lecture) })}
              >
                <Ionicons name="share-outline" color={c.ink} size={21} />
              </Pressable>
            ) : null,
        }}
      />
      {lecture.status !== 'ready' ? (
        <View style={styles.center}>
          <View style={styles.processingMark}>
            <View style={styles.processingHalo} />
            <View style={styles.processingCore}>
              <ActivityIndicator color={c.paper} size="small" />
            </View>
          </View>
          <Text style={styles.processingTime}>{formatTime(lecture.durationSec)}</Text>
          {progress ? (
            <>
              <Text style={styles.processingLabel}>{progress}</Text>
              <Text style={styles.muted}>Keep Whisper open</Text>
            </>
          ) : (
            <>
              {lecture.error && (
                <>
                  <Text style={styles.error}>{lecture.error}</Text>
                  <Text selectable style={styles.diagnostics}>
                    {diagnosticsForLecture(lecture.id)}
                  </Text>
                  <Pressable
                    style={styles.diagnosticAction}
                    onPress={() => Share.share({ message: diagnosticsForLecture(lecture.id) })}
                  >
                    <Text style={styles.diagnosticActionText}>Share diagnostics</Text>
                  </Pressable>
                </>
              )}
              <Pressable style={styles.primary} onPress={() => runLecture(lecture, setLecture)}>
                <Text style={styles.primaryText}>
                  {lecture.error ? 'Try again' : 'Make my notes'}
                </Text>
                <Ionicons name="arrow-forward" color={c.paper} size={17} />
              </Pressable>
              <Text style={styles.muted}>
                This uploads about{' '}
                {Math.max(
                  1,
                  Math.round(
                    (audioFile(id).size / 1048576) * (lecture.status === 'recorded' ? 2 : 1),
                  ),
                )}
                MB of data.
              </Text>
            </>
          )}
        </View>
      ) : (
        <>
          <View style={styles.tabs}>
            {(['notes', 'transcript'] as const).map((t) => (
              <Pressable
                key={t}
                style={[styles.tab, tab === t && styles.tabOn]}
                onPress={() => setTab(t)}
              >
                <Text style={[styles.tabText, tab === t && styles.tabTextOn]}>
                  {t === 'notes' ? 'Notes' : `Transcript${unclear ? ` (${unclear} unclear)` : ''}`}
                </Text>
              </Pressable>
            ))}
          </View>
          {tab === 'notes' && lecture.notes ? (
            <ScrollView
              contentContainerStyle={[styles.content, { paddingBottom: insets.bottom + 90 }]}
            >
              <View style={styles.noteHeader}>
                <Text style={styles.eyebrow}>LECTURE NOTES</Text>
                <Text style={styles.title}>{lecture.notes.title}</Text>
              </View>
              <Text style={styles.body}>{lecture.notes.summary}</Text>
              {lecture.notes.announcements.length > 0 && (
                <View style={styles.notice}>
                  <Text style={styles.noticeTitle}>Do not miss</Text>
                  {lecture.notes.announcements.map((p, i) => renderPoint(p, `a${i}`))}
                </View>
              )}
              {lecture.notes.sections.map((s, i) => (
                <View key={i} style={styles.section}>
                  <Text style={styles.heading}>{s.heading}</Text>
                  {s.points.map((p, j) => renderPoint(p, `${i}-${j}`))}
                </View>
              ))}
            </ScrollView>
          ) : (
            <FlatList
              data={shown}
              keyExtractor={(s) => String(s.id)}
              contentContainerStyle={[styles.content, { paddingBottom: insets.bottom + 90 }]}
              ListHeaderComponent={
                <Pressable style={styles.filter} onPress={() => setUnclearOnly(!unclearOnly)}>
                  <Text style={styles.link}>
                    {unclearOnly ? 'Full transcript' : 'Unclear only'}
                  </Text>
                </Pressable>
              }
              renderItem={({ item: s }) => (
                <Pressable
                  style={[
                    styles.line,
                    s.status === 'likely' && styles.likely,
                    s.status === 'inaudible' && styles.inaudible,
                  ]}
                  onPress={() => playAt(s.start)}
                  onLongPress={() => {
                    setEditing(s);
                    setDraft(s.text);
                  }}
                >
                  <Text style={styles.stamp}>
                    {formatTime(s.start)}
                    {s.status === 'likely'
                      ? '  Likely'
                      : s.status === 'inaudible'
                        ? '  Inaudible'
                        : s.status === 'fixed'
                          ? '  Fixed'
                          : ''}
                  </Text>
                  <Text style={styles.body}>
                    {s.status === 'inaudible'
                      ? 'Tap to listen. Hold to type what was said.'
                      : s.text}
                  </Text>
                </Pressable>
              )}
            />
          )}
          {(playback.playing || playback.currentTime > 0) && (
            <View style={[styles.player, { bottom: insets.bottom + 14 }]}>
              <Text style={styles.playerTime}>{formatTime(playback.currentTime)}</Text>
              <Pressable onPress={() => (playback.playing ? player.pause() : player.play())}>
                <Ionicons name={playback.playing ? 'pause' : 'play'} color={c.paper} size={18} />
              </Pressable>
            </View>
          )}
        </>
      )}
      <Modal
        visible={!!editing}
        transparent
        animationType="fade"
        onRequestClose={() => setEditing(null)}
      >
        <View style={styles.backdrop}>
          <View style={styles.sheet}>
            <Text style={styles.heading}>What was said?</Text>
            <TextInput
              style={styles.input}
              value={draft}
              onChangeText={setDraft}
              multiline
              autoFocus
            />
            <View style={styles.sheetRow}>
              <Pressable onPress={() => setEditing(null)}>
                <Text style={styles.cancel}>Cancel</Text>
              </Pressable>
              <Pressable onPress={saveEdit}>
                <Text style={styles.link}>Save</Text>
              </Pressable>
            </View>
          </View>
        </View>
      </Modal>
    </View>
  );
}

const styles = StyleSheet.create({
  page: { flex: 1 },
  loading: { marginTop: 80 },
  center: { flex: 1, alignItems: 'center', justifyContent: 'center', padding: 28, gap: 12 },
  processingMark: {
    width: 116,
    height: 116,
    alignItems: 'center',
    justifyContent: 'center',
    marginBottom: 9,
  },
  processingHalo: {
    position: 'absolute',
    width: 116,
    height: 116,
    borderRadius: 58,
    backgroundColor: c.redSoft,
  },
  processingCore: {
    width: 72,
    height: 72,
    borderRadius: 36,
    backgroundColor: c.red,
    alignItems: 'center',
    justifyContent: 'center',
    shadowColor: c.red,
    shadowOpacity: 0.26,
    shadowRadius: 18,
    shadowOffset: { width: 0, height: 8 },
    elevation: 4,
  },
  processingTime: {
    color: c.ink,
    fontFamily: f.extraBold,
    fontSize: 34,
    letterSpacing: -1.4,
    fontVariant: ['tabular-nums'],
  },
  processingLabel: { color: c.ink, fontFamily: f.bold, fontSize: 16, textAlign: 'center' },
  content: { paddingHorizontal: 20, paddingTop: 16, gap: 10 },
  noteHeader: { paddingBottom: 8 },
  eyebrow: { color: c.soft, fontSize: 11, letterSpacing: 1.3, fontWeight: '800', marginBottom: 6 },
  title: {
    fontFamily: f.extraBold,
    fontSize: 27,
    lineHeight: 33,
    letterSpacing: -0.8,
    color: c.ink,
  },
  heading: { fontFamily: f.bold, fontSize: 19, letterSpacing: -0.2, color: c.ink },
  body: { fontFamily: f.regular, fontSize: 16, lineHeight: 24, color: c.ink },
  formula: {
    fontFamily: Platform.select({ ios: 'Courier', default: 'monospace' }),
    fontWeight: '600',
  },
  muted: { color: c.soft, fontSize: 14, textAlign: 'center' },
  error: { color: c.red, fontSize: 15, textAlign: 'center', lineHeight: 21 },
  diagnostics: {
    alignSelf: 'stretch',
    backgroundColor: c.card,
    borderRadius: 14,
    color: c.soft,
    fontFamily: Platform.select({ ios: 'Courier', default: 'monospace' }),
    fontSize: 11,
    lineHeight: 16,
    padding: 12,
  },
  diagnosticAction: { paddingVertical: 8, paddingHorizontal: 12 },
  diagnosticActionText: { color: c.ink, fontSize: 13, fontWeight: '700' },
  primary: {
    backgroundColor: c.ink,
    borderRadius: 16,
    paddingVertical: 16,
    paddingHorizontal: 28,
    flexDirection: 'row',
    alignItems: 'center',
    gap: 9,
  },
  primaryText: { color: '#fff', fontFamily: f.bold, fontSize: 16 },
  link: { color: c.red, fontFamily: f.semibold, fontSize: 15 },
  tabs: {
    flexDirection: 'row',
    marginHorizontal: 20,
    padding: 4,
    backgroundColor: c.card,
    borderRadius: 13,
  },
  tab: { flex: 1, alignItems: 'center', paddingVertical: 9, borderRadius: 10 },
  tabOn: {
    backgroundColor: c.paper,
    shadowColor: '#000',
    shadowOpacity: 0.06,
    shadowRadius: 3,
    shadowOffset: { width: 0, height: 1 },
    elevation: 1,
  },
  tabText: { color: c.soft, fontFamily: f.bold, fontSize: 13 },
  tabTextOn: { color: c.ink },
  section: { gap: 4, marginTop: 18 },
  point: { paddingVertical: 10, gap: 4 },
  tag: { color: c.red, fontFamily: f.bold, fontSize: 11, letterSpacing: 0.5 },
  check: { color: c.amber, fontSize: 13, fontWeight: '600' },
  notice: { backgroundColor: c.redSoft, borderRadius: 18, padding: 15, marginTop: 8 },
  noticeTitle: { color: c.red, fontWeight: '800', fontSize: 15 },
  filter: {
    alignSelf: 'flex-start',
    backgroundColor: c.card,
    borderRadius: 16,
    paddingHorizontal: 12,
    paddingVertical: 8,
    marginBottom: 6,
  },
  line: { padding: 13, borderRadius: 14, gap: 4, borderBottomColor: c.line, borderBottomWidth: 1 },
  likely: { backgroundColor: c.amberSoft },
  inaudible: { backgroundColor: c.line },
  stamp: { color: c.soft, fontFamily: f.semibold, fontSize: 12, fontVariant: ['tabular-nums'] },
  player: {
    position: 'absolute',
    alignSelf: 'center',
    flexDirection: 'row',
    gap: 18,
    alignItems: 'center',
    backgroundColor: c.ink,
    borderRadius: 26,
    paddingHorizontal: 22,
    paddingVertical: 13,
    shadowColor: '#000',
    shadowOpacity: 0.18,
    shadowRadius: 14,
    shadowOffset: { width: 0, height: 7 },
    elevation: 5,
  },
  playerTime: { color: c.paper, fontVariant: ['tabular-nums'] },
  playerBtn: { color: '#FF8A6B', fontWeight: '700' },
  backdrop: { flex: 1, backgroundColor: 'rgba(0,0,0,0.4)', justifyContent: 'center', padding: 20 },
  sheet: { backgroundColor: c.paper, borderRadius: 22, padding: 20, gap: 12 },
  input: {
    backgroundColor: c.card,
    borderColor: 'transparent',
    borderWidth: 1,
    borderRadius: 14,
    padding: 13,
    minHeight: 100,
    fontSize: 16,
    color: c.ink,
    textAlignVertical: 'top',
  },
  sheetRow: { flexDirection: 'row', justifyContent: 'flex-end', gap: 22 },
  cancel: { color: c.soft, fontSize: 15 },
});
