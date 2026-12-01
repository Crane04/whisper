import { router } from 'expo-router';
import { useEffect, useState } from 'react';
import { Alert, Pressable, ScrollView, StyleSheet, Text, TextInput, View } from 'react-native';
import { getKeys, saveKeys } from '@/lib/storage';
import { c, f } from '@/lib/theme';
import type { ApiKeys } from '@/lib/types';

export default function Settings() {
  const [keys, setKeys] = useState<ApiKeys>({ groq: '' });
  useEffect(() => {
    getKeys().then(setKeys);
  }, []);
  const field = (label: string, name: keyof ApiKeys, secure: boolean, hint: string) => (
    <>
      <Text style={styles.label}>{label}</Text>
      <TextInput
        style={styles.input}
        value={keys[name]}
        secureTextEntry={secure}
        autoCapitalize="none"
        autoCorrect={false}
        onChangeText={(v) => setKeys({ ...keys, [name]: v })}
      />
      <Text style={styles.hint}>{hint}</Text>
    </>
  );
  return (
    <ScrollView contentContainerStyle={styles.page} keyboardShouldPersistTaps="handled">
      <View style={styles.intro}>
        <Text style={styles.eyebrow}>CONNECTIONS</Text>
        <Text style={styles.title}>Settings</Text>
      </View>
      {field('Groq API key', 'groq', true, 'Transcription and notes')}
      <Text style={styles.note}>Your key is stored securely on this phone.</Text>
      <Pressable
        style={styles.save}
        onPress={async () => {
          await saveKeys(keys);
          Alert.alert('Saved');
          router.back();
        }}
      >
        <Text style={styles.saveText}>Save</Text>
      </Pressable>
    </ScrollView>
  );
}

const styles = StyleSheet.create({
  page: { padding: 20, gap: 7 },
  intro: { paddingTop: 12, paddingBottom: 8 },
  eyebrow: { color: c.soft, fontFamily: f.bold, fontSize: 11, letterSpacing: 1.4, marginBottom: 6 },
  title: { color: c.ink, fontFamily: f.extraBold, fontSize: 30, letterSpacing: -1 },
  label: { color: c.ink, fontFamily: f.bold, fontSize: 15, marginTop: 12 },
  input: {
    backgroundColor: c.card,
    borderColor: 'transparent',
    borderWidth: 1,
    borderRadius: 16,
    padding: 15,
    fontFamily: f.medium,
    fontSize: 16,
    color: c.ink,
  },
  hint: { color: c.soft, fontFamily: f.medium, fontSize: 13 },
  note: { color: c.soft, fontFamily: f.medium, fontSize: 13, lineHeight: 19, marginTop: 18 },
  save: {
    backgroundColor: c.ink,
    borderRadius: 16,
    padding: 16,
    alignItems: 'center',
    marginTop: 14,
  },
  saveText: { color: '#fff', fontFamily: f.bold, fontSize: 16 },
});
