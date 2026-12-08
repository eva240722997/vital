package io.github.eva240722997.vital;

import android.view.WindowManager;
import com.getcapacitor.Plugin;
import com.getcapacitor.PluginCall;
import com.getcapacitor.PluginMethod;
import com.getcapacitor.annotation.CapacitorPlugin;

/**
 * Keeps the screen on while a guided trainer runs (the user is hanging from a bar or
 * lying on an inversion table and can't touch the phone) — or, on a device set to
 * "Keep screen on" (the default on a pad), for as long as Vital is open. FLAG_KEEP_SCREEN_ON is a
 * window flag: it only applies while Vital is in the foreground and needs no permission.
 * Behind another app a running ride holds the screen through a 1×1 overlay of its own
 * instead (RideBarService.holdScreen).
 * JS: window.Capacitor.Plugins.KeepAwake.keepAwake() / .allowSleep() (see native.js).
 */
@CapacitorPlugin(name = "KeepAwake")
public class KeepAwakePlugin extends Plugin {

    @PluginMethod
    public void keepAwake(PluginCall call) {
        getActivity().runOnUiThread(() -> {
            getActivity().getWindow().addFlags(WindowManager.LayoutParams.FLAG_KEEP_SCREEN_ON);
            call.resolve();
        });
    }

    @PluginMethod
    public void allowSleep(PluginCall call) {
        getActivity().runOnUiThread(() -> {
            getActivity().getWindow().clearFlags(WindowManager.LayoutParams.FLAG_KEEP_SCREEN_ON);
            call.resolve();
        });
    }
}
