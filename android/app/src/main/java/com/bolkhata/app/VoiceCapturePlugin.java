package com.bolkhata.app;

import android.Manifest;
import android.content.Intent;
import android.os.Build;
import android.os.Bundle;
import android.os.Handler;
import android.os.Looper;
import android.speech.RecognitionListener;
import android.speech.RecognizerIntent;
import android.speech.SpeechRecognizer;
import com.getcapacitor.JSObject;
import com.getcapacitor.PermissionState;
import com.getcapacitor.Plugin;
import com.getcapacitor.PluginCall;
import com.getcapacitor.PluginMethod;
import com.getcapacitor.annotation.CapacitorPlugin;
import com.getcapacitor.annotation.Permission;
import com.getcapacitor.annotation.PermissionCallback;
import java.util.ArrayList;

@CapacitorPlugin(
    name = "BolKhataVoice",
    permissions = @Permission(alias = "microphone", strings = Manifest.permission.RECORD_AUDIO)
)
public class VoiceCapturePlugin extends Plugin {
    private final Handler mainThread = new Handler(Looper.getMainLooper());
    private final Runnable timeout = () -> finish(null, "quiet");
    private SpeechRecognizer recognizer;
    private PluginCall pending;
    private boolean resumed = true;
    private boolean permissionGrantedOnPause;

    @PluginMethod
    public void listen(PluginCall call) {
        getActivity().runOnUiThread(() -> {
            if (!resumed) {
                call.reject("The counter is no longer visible", "cancelled");
                return;
            }
            if (pending != null) {
                call.reject("Recognition is already active", "failed");
                return;
            }
            pending = call;
            if (getPermissionState("microphone") == PermissionState.GRANTED) {
                begin(call);
            } else {
                requestPermissionForAlias("microphone", call, "microphonePermission");
            }
        });
    }

    @PermissionCallback
    private void microphonePermission(PluginCall call) {
        getActivity().runOnUiThread(() -> {
            if (pending != call) return;
            if (getPermissionState("microphone") != PermissionState.GRANTED) {
                finish(null, "permission");
            } else if (resumed) {
                begin(call);
            } else {
                permissionGrantedOnPause = true;
            }
        });
    }

    private void begin(PluginCall call) {
        boolean onDevice = Build.VERSION.SDK_INT >= 31 &&
            SpeechRecognizer.isOnDeviceRecognitionAvailable(getContext());
        if (!onDevice && !SpeechRecognizer.isRecognitionAvailable(getContext())) {
            finish(null, "unavailable");
            return;
        }
        String locale = "en-IN".equals(call.getString("locale")) ? "en-IN" : "hi-IN";
        Intent intent = new Intent(RecognizerIntent.ACTION_RECOGNIZE_SPEECH);
        intent.putExtra(RecognizerIntent.EXTRA_LANGUAGE_MODEL, RecognizerIntent.LANGUAGE_MODEL_FREE_FORM);
        intent.putExtra(RecognizerIntent.EXTRA_LANGUAGE, locale);
        intent.putExtra(RecognizerIntent.EXTRA_MAX_RESULTS, 1);
        try {
            startTurn(call, intent, onDevice);
        } catch (RuntimeException exception) {
            finish(null, "failed");
        }
    }

    private void startTurn(PluginCall call, Intent intent, boolean onDevice) {
        recognizer = onDevice
            ? SpeechRecognizer.createOnDeviceSpeechRecognizer(getContext())
            : SpeechRecognizer.createSpeechRecognizer(getContext());
        SpeechRecognizer turn = recognizer;
        turn.setRecognitionListener(new RecognitionListener() {
            @Override
            public void onReadyForSpeech(Bundle params) {
                if (recognizer != turn) return;
                JSObject ready = new JSObject();
                ready.put("turn", call.getInt("turn"));
                notifyListeners("voiceReady", ready);
            }
            @Override public void onBeginningOfSpeech() {}
            @Override public void onRmsChanged(float rmsdB) {}
            @Override public void onBufferReceived(byte[] buffer) {}
            @Override public void onEndOfSpeech() {}
            @Override public void onPartialResults(Bundle results) {}
            @Override public void onEvent(int eventType, Bundle params) {}

            @Override
            public void onResults(Bundle results) {
                if (recognizer != turn) return;
                ArrayList<String> words = results.getStringArrayList(SpeechRecognizer.RESULTS_RECOGNITION);
                String text = words == null || words.isEmpty() ? "" : words.get(0).trim();
                finish(text, text.isEmpty() ? "quiet" : null);
            }

            @Override
            public void onError(int error) {
                if (recognizer != turn) return;
                if (onDevice && (error == SpeechRecognizer.ERROR_LANGUAGE_NOT_SUPPORTED ||
                    error == SpeechRecognizer.ERROR_LANGUAGE_UNAVAILABLE) &&
                    SpeechRecognizer.isRecognitionAvailable(getContext())) {
                    closeRecognizer();
                    try {
                        startTurn(call, intent, false);
                    } catch (RuntimeException exception) {
                        finish(null, "failed");
                    }
                } else if (error == SpeechRecognizer.ERROR_NO_MATCH || error == SpeechRecognizer.ERROR_SPEECH_TIMEOUT) {
                    finish(null, "quiet");
                } else if (error == SpeechRecognizer.ERROR_INSUFFICIENT_PERMISSIONS) {
                    finish(null, "permission");
                } else {
                    finish(null, "failed");
                }
            }
        });
        mainThread.postDelayed(timeout, 12_000);
        turn.startListening(intent);
    }

    private void closeRecognizer() {
        mainThread.removeCallbacks(timeout);
        SpeechRecognizer previous = recognizer;
        recognizer = null;
        if (previous != null) previous.destroy();
    }

    private void finish(String text, String error) {
        PluginCall call = pending;
        pending = null;
        permissionGrantedOnPause = false;
        closeRecognizer();
        if (call == null) return;
        if (error != null) {
            call.reject("Speech recognition ended", error);
        } else {
            JSObject result = new JSObject();
            result.put("text", text);
            call.resolve(result);
        }
    }

    @PluginMethod
    public void stop(PluginCall call) {
        getActivity().runOnUiThread(() -> {
            finish(null, "cancelled");
            call.resolve();
        });
    }

    @Override
    protected void handleOnPause() {
        resumed = false;
        if (recognizer != null) finish(null, "cancelled");
    }

    @Override
    protected void handleOnResume() {
        resumed = true;
        if (permissionGrantedOnPause && pending != null) {
            permissionGrantedOnPause = false;
            begin(pending);
        }
    }

    @Override
    protected void handleOnDestroy() {
        finish(null, "cancelled");
    }
}
