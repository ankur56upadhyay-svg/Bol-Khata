import { useRef, useState } from 'react';
import { Platform, useColorScheme } from 'react-native';
import { ResultCode, startActivityAsync } from 'expo-intent-launcher';
import { StatusBar } from 'expo-status-bar';
import { WebView } from 'react-native-webview';
import { SafeAreaProvider, SafeAreaView } from 'react-native-safe-area-context';
import html from './bolkhata-content';

const dictation = Platform.OS === 'android' ? 'android-prompt' : 'keyboard';
const previewHtml = html.replace('<html ', `<html data-dictation="${dictation}" `);
const previewSource = { html: previewHtml, baseUrl: 'https://bolkhata-preview.invalid/' };

export default function App() {
  const webView = useRef(null);
  const speechPromptOpen = useRef(false);
  const systemTheme = useColorScheme();
  const [pageAppearance, setPageAppearance] = useState(null);
  const dark = (pageAppearance?.theme ?? systemTheme) === 'dark';
  const splash = pageAppearance?.splash ?? true;
  const backgroundColor = dark ? '#0f1319' : splash ? '#0e382b' : '#f3fcf5';

  async function handleMessage(event) {
    let request;
    try {
      request = JSON.parse(event.nativeEvent.data);
    } catch {
      return;
    }
    if (request?.type === 'theme' &&
        ['light', 'dark'].includes(request.theme) && typeof request.splash === 'boolean') {
      setPageAppearance({ theme: request.theme, splash: request.splash });
      return;
    }
    if (Platform.OS !== 'android' || request?.type !== 'listen' ||
        !Number.isSafeInteger(request.id) || speechPromptOpen.current) return;

    speechPromptOpen.current = true;
    let response;
    try {
      const result = await startActivityAsync('android.speech.action.RECOGNIZE_SPEECH', {
        extra: {
          'android.speech.extra.LANGUAGE_MODEL': 'free_form',
          'android.speech.extra.LANGUAGE': request.locale === 'en-IN' ? 'en-IN' : 'hi-IN',
          'android.speech.extra.MAX_RESULTS': 1,
        },
      });
      const words = result.extra?.['android.speech.extra.RESULTS'];
      const text = Array.isArray(words) && typeof words[0] === 'string' ? words[0].trim() : '';
      response = result.resultCode === ResultCode.Success
        ? (text ? { text } : { error: 'quiet' })
        : { error: 'cancelled' };
    } catch {
      response = { error: 'unavailable' };
    } finally {
      speechPromptOpen.current = false;
    }
    const payload = JSON.stringify({ id: request.id, ...response });
    webView.current?.injectJavaScript(`window.bolKhataSpeechResult?.(${payload}); true;`);
  }

  return (
    <SafeAreaProvider>
      <StatusBar style={dark || splash ? 'light' : 'dark'} />
      <SafeAreaView style={{ flex: 1, backgroundColor }}>
        <WebView
          ref={webView}
          style={{ flex: 1, backgroundColor }}
          originWhitelist={['*']}
          source={previewSource}
          javaScriptEnabled
          domStorageEnabled
          onMessage={handleMessage}
        />
      </SafeAreaView>
    </SafeAreaProvider>
  );
}
