# BolKhata

BolKhata is a voice-first udhaar ledger prototype for a kirana counter. The merchant can capture several credit and repayment entries, then confirm each one when there is time. Each demo starts with an empty ledger and keeps its entries for the current session.

## Run the Round 2 build

Install Docker with Compose and start the Docker engine. From the repository root, run:

```bash
docker compose up --build
```

Open [BolKhata at localhost:4173](http://localhost:4173) and choose **Try demo** after the splash. To try the sign-in flow, enter a 10-digit sample number and use the demo OTP shown on screen. Both paths open a fresh demo ledger. Use the moon button to switch the theme. Compose starts the browser app without API keys or a `.env` file. Use a browser with speech recognition support and allow microphone access when prompted.

If you have entries from an earlier build in that browser, choose **Open saved device ledger** to view them.

Press Ctrl+C to stop the app.

## Run locally with Node.js

With Node.js 22 or later, open a terminal in the project folder and run:

```powershell
npm.cmd start
```

Open `http://127.0.0.1:4173`. Use `npm start` on macOS or Linux. Run `npm.cmd run build` to generate the standalone `BolKhata.html` demo and the `dist/` web assets. The browser app and web build use Node.js built-ins. The language menu offers Hindi, English, and Hinglish, and shares the same ledger across languages.

The large mic button uses your browser's speech recognition where supported. While it is listening, each completed phrase can create a pending card. **Likhkar entry karein** opens the text field for typing, pasting, or dictating with Wispr Flow.

Try these fictional transactions in Hinglish. Start with Ankur having no saved credit.

1. Say `Ankur ke 1000 likho`, then `Ankur ne 200 wapas diye`. The repayment appears above the credit, and both remain pending.
2. Ask `Ankur ka kitna baaki hai?`. The app shows the saved ₹0 balance and how many pending entries are excluded. It reads the amount aloud when you have read-aloud enabled and your browser supports speech synthesis.
3. Use **Udhaar jodein** on the ₹1,000 card, then **Paise darj karein** on the ₹200 card. Ask again to see ₹800. If you need to fix a card first, **Badlein** lets you update its text or discard just that card.
4. Use **Undo** on the latest saved entry to restore the ₹1,000 balance. Switch off **Baaki bolkar sunayein** when others are near the counter.

The prototype supports whole rupees and common Hindi, Hinglish and English phrases. Demo entries last for the current preview session. Use fictional names and transactions for the demo.

Run `npm.cmd test` to check the ledger logic, including pending edits, repayment order, ambiguous names and Undo.

## Preview on Android with Expo Go

For the Android phone preview, install the Expo Go preview dependencies and start Metro.

```powershell
cd .\bolkhata-expo
npm.cmd ci
npm.cmd start -- --clear
```

The start command builds the latest BolKhata screens into the phone preview. Scan the new QR code using Expo Go, then tap **Try demo** to open the Counter. Tap **Boliye** for each phrase to open Android’s speech prompt. As soon as the prompt returns the transcript, BolKhata displays the pending card or balance. The prompt requires an Android speech provider on the phone. [Expo IntentLauncher](https://docs.expo.dev/versions/v58.0.0/sdk/intent-launcher/)

## Build the Android package

Install Node.js 22 or later, Android Studio 2025.2.1 or later, and Android SDK Platform 36. Use Android Studio's bundled JDK and allow it to sync the generated Gradle project. [Capacitor setup](https://capacitorjs.com/docs/getting-started/environment-setup) · [Android platform guide](https://capacitorjs.com/docs/android)

Run from the project folder in PowerShell:

```powershell
npm.cmd install
npm.cmd run build
npx.cmd cap add android
npx.cmd cap sync android
npx.cmd cap open android
```

Run `cap add android` only when generating the `android` folder for the first time. After editing the source, run `npm.cmd run build` and `npx.cmd cap sync android` again. The build also refreshes `BolKhata.html`.

In Android Studio, choose a connected phone and click **Run** to test. To produce an installable debug APK, select the **debug** build variant and use **Build → Generate Bundle(s) / APK(s) → Generate APK(s)**. Look for `android/app/build/outputs/apk/debug/app-debug.apk`. [Android build guide](https://developer.android.com/build/build-for-release)

In the installed Android app, tap **Boliye** and grant microphone permission when prompted. Say one entry at a time and pause between phrases. BolKhata reopens the mic for the next phrase until there is silence, the session ends, or the app leaves the foreground. Entries stay pending until confirmed. Hinglish uses the Hindi recognition locale. The app tries on-device recognition when available and can fall back to the phone’s default speech provider, which may use a network connection. [Android speech recognizer](https://developer.android.com/reference/android/speech/SpeechRecognizer)

The Android configuration is included. The debug APK build and physical-phone dictation still need verification on a machine with the Android toolchain.
