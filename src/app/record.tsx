import {
  AudioQuality,
  IOSOutputFormat,
  requestNotificationPermissionsAsync,
  requestRecordingPermissionsAsync,
  setAudioModeAsync,
  useAudioRecorder,
  useAudioRecorderState,
  type RecordingOptions,
} from 'expo-audio';
import { Stack, router } from 'expo-router';
import { useEffect, useRef, useState } from 'react';
import {
  ActivityIndicator,
  Alert,
  KeyboardAvoidingView,
  Platform,
  Pressable,
  ScrollView,
  StyleSheet,
  Text,
  TextInput,
  View,
} from 'react-native';
import { Ionicons } from '@expo/vector-icons';
import { formatTime } from '@/lib/quality';
import { createLecture } from '@/lib/storage';
import { c, f } from '@/lib/theme';
import { MAX_RECORDING_SEC } from '@/lib/types';

const OPTIONS: RecordingOptions = {
  extension: '.m4a',
  sampleRate: 16000,
  numberOfChannels: 1,
  bitRate: 24000,
  isMeteringEnabled: true,
  android: { outputFormat: 'mpeg4', audioEncoder: 'aac' },
  ios: { outputFormat: IOSOutputFormat.MPEG4AAC, audioQuality: AudioQuality.MEDIUM },
  web: {},
};

const WAVE_BARS = Array.from({ length: 31 }, (_, index) => index);

export default function Record() {
  const recorder = useAudioRecorder(OPTIONS);
  const state = useAudioRecorderState(recorder, 250);
  const [course, setCourse] = useState('');
  const [terms, setTerms] = useState('');
  const [started, setStarted] = useState(false);
  const [saving, setSaving] = useState(false);
  const finishing = useRef(false);
  const lastMs = useRef(0);
  useEffect(() => {
    if (state.durationMillis > 0) lastMs.current = state.durationMillis;
  }, [state.durationMillis]);

  const start = async () => {
    if (!course.trim())
      return Alert.alert('Add the course first', 'It helps the app spell course terms correctly.');
    const mic = await requestRecordingPermissionsAsync();
    if (!mic.granted)
      return Alert.alert('Microphone is off', 'Allow microphone access in your phone settings.');
    if (Platform.OS === 'android') await requestNotificationPermissionsAsync();
    await setAudioModeAsync({
      allowsRecording: true,
      playsInSilentMode: true,
      allowsBackgroundRecording: true,
      shouldPlayInBackground: true,
      interruptionMode: 'doNotMix',
    });
    await recorder.prepareToRecordAsync();
    recorder.record({ forDuration: MAX_RECORDING_SEC });
    setStarted(true);
  };

  const finish = async () => {
    if (finishing.current) return;
    finishing.current = true;
    setSaving(true);
    try {
      const seconds = Math.max(lastMs.current, recorder.getStatus().durationMillis) / 1000;
      await recorder.stop().catch(() => undefined);
      await setAudioModeAsync({
        allowsRecording: false,
        allowsBackgroundRecording: false,
        playsInSilentMode: true,
      });
      if (!recorder.uri) throw new Error('No audio was saved.');
      const lecture = await createLecture(recorder.uri, course.trim(), terms.trim(), seconds);
      router.replace(`/lecture/${lecture.id}`);
    } catch (e) {
      finishing.current = false;
      setSaving(false);
      Alert.alert('Could not save', e instanceof Error ? e.message : 'Try again.');
    }
  };

  useEffect(() => {
    if (started && !state.isRecording && lastMs.current >= (MAX_RECORDING_SEC - 2) * 1000) finish();
  });

  const level = Math.max(0.04, Math.min(1, ((state.metering ?? -60) + 60) / 60));
  const waveTick = Math.floor(state.durationMillis / 160);

  if (!started) {
    return (
      <KeyboardAvoidingView
        style={styles.page}
        behavior={Platform.OS === 'ios' ? 'padding' : undefined}
      >
        <ScrollView contentContainerStyle={styles.form} keyboardShouldPersistTaps="handled">
          <View style={styles.intro}>
            <Text style={styles.eyebrow}>NEW LECTURE</Text>
            <Text style={styles.title}>Set the context</Text>
          </View>
          <Text style={styles.label}>Course</Text>
          <TextInput
            style={styles.input}
            value={course}
            onChangeText={setCourse}
            placeholder="e.g. MEE 501"
            placeholderTextColor={c.soft}
          />
          <Text style={styles.label}>
            Key terms <Text style={styles.optional}>optional</Text>
          </Text>
          <TextInput
            style={[styles.input, styles.tall]}
            value={terms}
            onChangeText={setTerms}
            multiline
            placeholder="Names, acronyms, formulas…"
            placeholderTextColor={c.soft}
          />
          <Pressable style={styles.primary} onPress={start}>
            <Ionicons name="mic" color={c.paper} size={17} />
            <Text style={styles.primaryText}>Start recording</Text>
          </Pressable>
        </ScrollView>
      </KeyboardAvoidingView>
    );
  }

  return (
    <View style={styles.live}>
      <Stack.Screen options={{ headerBackVisible: false, gestureEnabled: false, title: course }} />
      <View style={styles.liveStatus}>
        <View style={[styles.liveDot, !state.isRecording && styles.pausedDot]} />
        <Text style={styles.status}>{state.isRecording ? 'Recording' : 'Paused'}</Text>
      </View>
      <Text style={styles.time}>{formatTime(state.durationMillis / 1000)}</Text>
      <View style={styles.wave} accessibilityLabel="Live audio waveform">
        {WAVE_BARS.map((bar) => {
          const centerDistance =
            Math.abs(bar - (WAVE_BARS.length - 1) / 2) / ((WAVE_BARS.length - 1) / 2);
          const shape = 0.28 + (1 - centerDistance) * 0.72;
          const motion = 0.62 + Math.sin(waveTick * 0.74 + bar * 1.12) * 0.38;
          const amplitude = state.isRecording ? level * shape * motion : 0.12 * shape;
          return (
            <View
              key={bar}
              style={[
                styles.waveBar,
                { height: 8 + amplitude * 104, opacity: 0.38 + amplitude * 0.62 },
              ]}
            />
          );
        })}
      </View>
      {saving ? (
        <ActivityIndicator color={c.red} size="large" />
      ) : (
        <View style={styles.row}>
          <Pressable
            style={styles.secondary}
            onPress={() => (state.isRecording ? recorder.pause() : recorder.record())}
          >
            <Ionicons name={state.isRecording ? 'pause' : 'play'} color={c.ink} size={18} />
            <Text style={styles.secondaryText}>{state.isRecording ? 'Pause' : 'Resume'}</Text>
          </Pressable>
          <Pressable style={styles.stop} onPress={finish}>
            <Ionicons name="stop" color={c.paper} size={15} />
            <Text style={styles.primaryText}>Save</Text>
          </Pressable>
        </View>
      )}
    </View>
  );
}

const styles = StyleSheet.create({
  page: { flex: 1 },
  form: { padding: 20, gap: 9 },
  intro: { paddingTop: 12, paddingBottom: 10 },
  eyebrow: { color: c.soft, fontFamily: f.bold, fontSize: 11, letterSpacing: 1.4, marginBottom: 6 },
  title: { color: c.ink, fontFamily: f.extraBold, fontSize: 30, letterSpacing: -1 },
  label: { color: c.ink, fontFamily: f.bold, fontSize: 15, marginTop: 10 },
  optional: { color: c.soft, fontFamily: f.medium },
  input: {
    backgroundColor: c.card,
    borderWidth: 1,
    borderColor: 'transparent',
    borderRadius: 16,
    padding: 15,
    fontFamily: f.medium,
    fontSize: 16,
    color: c.ink,
  },
  tall: { minHeight: 104, textAlignVertical: 'top' },
  primary: {
    backgroundColor: c.ink,
    borderRadius: 16,
    padding: 17,
    alignItems: 'center',
    justifyContent: 'center',
    flexDirection: 'row',
    gap: 9,
    marginTop: 18,
  },
  primaryText: { color: '#fff', fontFamily: f.bold, fontSize: 16 },
  live: { flex: 1, alignItems: 'center', justifyContent: 'center', padding: 28, gap: 20 },
  liveStatus: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 8,
    backgroundColor: c.redSoft,
    paddingHorizontal: 12,
    paddingVertical: 7,
    borderRadius: 20,
  },
  liveDot: { width: 8, height: 8, borderRadius: 4, backgroundColor: c.red },
  pausedDot: { backgroundColor: c.soft },
  status: { color: c.ink, fontFamily: f.bold, fontSize: 13 },
  time: {
    color: c.ink,
    fontFamily: f.regular,
    fontSize: 64,
    letterSpacing: -2,
    fontVariant: ['tabular-nums'],
  },
  wave: {
    alignSelf: 'stretch',
    height: 132,
    paddingHorizontal: 4,
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
  },
  waveBar: { width: 5, minHeight: 8, borderRadius: 3, backgroundColor: c.red },
  row: { flexDirection: 'row', gap: 12, marginTop: 18 },
  secondary: {
    backgroundColor: c.card,
    borderRadius: 16,
    paddingVertical: 16,
    paddingHorizontal: 20,
    flexDirection: 'row',
    alignItems: 'center',
    gap: 7,
  },
  secondaryText: { color: c.ink, fontFamily: f.bold, fontSize: 15 },
  stop: {
    backgroundColor: c.ink,
    borderRadius: 16,
    paddingVertical: 17,
    paddingHorizontal: 20,
    flexDirection: 'row',
    alignItems: 'center',
    gap: 7,
  },
});
