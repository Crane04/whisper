# Whisper

Record a class on your phone and get study notes. Unclear parts stay clearly marked, so guesses never pass as facts.

<p align="center">
  <img src="docs/screenshots/record.png" width="250" alt="Recording a lecture" />
  <img src="docs/screenshots/notes.png" width="250" alt="Generated lecture notes" />
  <img src="docs/screenshots/transcript.png" width="250" alt="Timestamped transcript with unclear segments counted" />
</p>

## Run it

1. `npm install`
2. iPhone (Mac with Xcode): `npx expo run:ios --device`
3. Android (Android Studio or a USB device): `npx expo run:android`
4. In the app, open Settings and add a Groq API key from console.groq.com.

Expo Go will not do here because background recording needs a development build.

## How it works

Record, transcribe with Groq Whisper, flag weak segments, remove chatter, and write notes with Groq GPT-OSS. Each stage is saved, so a failed run continues where it stopped.

Numbers and units get extra protection: a note whose number is not in its cited audio segment is marked for checking.

## Limits

- One recording stops at 2h15 to fit Groq's 25MB free upload limit.
- A recording is only saved when you stop it. If the app is killed during class, that recording is lost.

## Checks

`npm test` and `npm run typecheck`
