package io.github.eva240722997.vital;

import android.Manifest;
import android.content.Context;
import android.content.Intent;
import android.content.pm.PackageManager;
import android.net.Uri;
import android.os.Build;
import android.os.Handler;
import android.os.Looper;
import android.provider.Settings;
import androidx.core.content.ContextCompat;
import com.getcapacitor.JSObject;
import com.getcapacitor.PermissionState;
import com.getcapacitor.Plugin;
import com.getcapacitor.PluginCall;
import com.getcapacitor.PluginMethod;
import com.getcapacitor.annotation.CapacitorPlugin;
import com.getcapacitor.annotation.Permission;
import com.getcapacitor.annotation.PermissionCallback;
import java.lang.ref.WeakReference;

/**
 * The indoor-trainer floating bar + ongoing notification (RideBarService), driven by ride-ui.js:
 *   start({ title, overlay })   when a ride starts (asks for the notification permission once)
 *   update({ tg, pw, step, left, bias, … })   once a second
 *   cue({ kind })               a step cue; played only while Vital is behind another app
 *   stop({ finished })          the ride ended (finished behind another app: the bar says so)
 *   status() → { overlay, running }, openOverlaySettings(), setOverlay({ on })
 * Events: "control" { act: minus | plus | pause | resume | limit } from the bar / notification,
 *         "visible" { on } when Vital comes to the front or goes behind another app,
 *         "beat" twice a second while Vital is behind another app (drives the ride clock).
 * JS: window.Capacitor.Plugins.RideBar
 */
@CapacitorPlugin(
    name = "RideBar",
    permissions = { @Permission(alias = "notifications", strings = { Manifest.permission.POST_NOTIFICATIONS }) }
)
public class RideBarPlugin extends Plugin {

    private static WeakReference<RideBarPlugin> self = new WeakReference<>(null);
    private final Handler main = new Handler(Looper.getMainLooper());

    @Override
    public void load() { self = new WeakReference<>(this); }

    /** a tap on the bar or the notification → JS */
    static void emit(String act) {
        RideBarPlugin p = self.get();
        if (p == null) return;
        JSObject o = new JSObject();
        o.put("act", act);
        p.notifyListeners("control", o);   // not retained: a stale tap must not reach the next ride
    }

    /** the background heartbeat that keeps the ride clock running (see RideBarService) */
    static void beat() {
        RideBarPlugin p = self.get();
        if (p != null) p.notifyListeners("beat", new JSObject());
    }

    @Override
    protected void handleOnStart() {
        RideBarService.setAppVisible(true);
        visible(true);
    }

    @Override
    protected void handleOnStop() {
        RideBarService.setAppVisible(false);
        visible(false);
    }

    private void visible(boolean on) {
        JSObject o = new JSObject();
        o.put("on", on);
        notifyListeners("visible", o);
    }

    @PluginMethod
    public void start(PluginCall call) {
        RideBarService.title = call.getString("title", "Trainer");
        RideBarService.overlayWanted = call.getBoolean("overlay", true);
        RideBarService.state = new JSObject();
        if (Build.VERSION.SDK_INT >= 33 && getPermissionState("notifications") == PermissionState.PROMPT) {
            requestPermissionForAlias("notifications", call, "afterNotifications");
            return;
        }
        launch(call);
    }

    @PermissionCallback
    private void afterNotifications(PluginCall call) { launch(call); }

    private void launch(PluginCall call) {
        Context c = getContext();
        // a connectedDevice foreground service needs the Bluetooth permission on Android 12+ (a real
        // trainer ride has it; a simulator ride may not → the bar runs without the keep-alive)
        boolean fg = Build.VERSION.SDK_INT < 31
            || ContextCompat.checkSelfPermission(c, Manifest.permission.BLUETOOTH_CONNECT) == PackageManager.PERMISSION_GRANTED;
        Intent i = new Intent(c, RideBarService.class).setAction(RideBarService.ACTION_START).putExtra("fg", fg);
        try {
            if (fg) ContextCompat.startForegroundService(c, i);
            else c.startService(i);
        } catch (Exception e) {
            call.reject(String.valueOf(e.getMessage()), "START_FAILED");
            return;
        }
        JSObject o = status();
        o.put("keepAlive", fg);
        call.resolve(o);
    }

    @PluginMethod
    public void update(PluginCall call) {
        JSObject d = call.getData();
        main.post(() -> RideBarService.push(d));
        call.resolve();
    }

    @PluginMethod
    public void cue(PluginCall call) {
        String kind = call.getString("kind");
        main.post(() -> { RideBarService s = RideBarService.instance; if (s != null) s.cue(kind); });
        call.resolve();
    }

    @PluginMethod
    public void stop(PluginCall call) {
        boolean finished = call.getBoolean("finished", false);
        main.post(() -> RideBarService.end(finished));
        call.resolve();
    }

    @PluginMethod
    public void setOverlay(PluginCall call) {
        RideBarService.overlayWanted = call.getBoolean("on", true);
        main.post(() -> { RideBarService s = RideBarService.instance; if (s != null) s.refresh(); });
        call.resolve(status());
    }

    @PluginMethod
    public void status(PluginCall call) { call.resolve(status()); }

    /** Settings → "Display over other apps" for Vital (the user flips it; there is no runtime prompt) */
    @PluginMethod
    public void openOverlaySettings(PluginCall call) {
        try {
            Intent i = new Intent(Settings.ACTION_MANAGE_OVERLAY_PERMISSION, Uri.parse("package:" + getContext().getPackageName()));
            i.addFlags(Intent.FLAG_ACTIVITY_NEW_TASK);
            getContext().startActivity(i);
            call.resolve();
        } catch (Exception e) {
            call.reject(String.valueOf(e.getMessage()), "NO_SETTINGS");
        }
    }

    private JSObject status() {
        JSObject o = new JSObject();
        o.put("overlay", RideBarService.canOverlay(getContext()));
        o.put("running", RideBarService.instance != null);
        return o;
    }
}
