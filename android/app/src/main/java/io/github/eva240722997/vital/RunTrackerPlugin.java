package io.github.eva240722997.vital;

import android.Manifest;
import android.content.Context;
import android.content.Intent;
import android.location.LocationManager;
import android.os.Build;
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
import java.io.File;
import org.json.JSONObject;

/**
 * GPS run recording for the run screen (run-ui.js). JS polls getState({ since }) once
 * a second for new fixes; the RunTrackerService keeps recording while the WebView is
 * backgrounded or the screen is off. Location is only requested while a run is active,
 * through a visible foreground service, so no background-location permission is needed.
 * JS: window.Capacitor.Plugins.RunTracker
 */
@CapacitorPlugin(
    name = "RunTracker",
    permissions = {
        @Permission(alias = "location", strings = { Manifest.permission.ACCESS_FINE_LOCATION, Manifest.permission.ACCESS_COARSE_LOCATION }),
        @Permission(alias = "notifications", strings = { Manifest.permission.POST_NOTIFICATIONS }),
    }
)
public class RunTrackerPlugin extends Plugin {

    @PluginMethod
    public void start(PluginCall call) {
        if (getPermissionState("location") != PermissionState.GRANTED) {
            requestPermissionForAlias("location", call, "afterLocation");
            return;
        }
        afterLocation(call);
    }

    @PermissionCallback
    private void afterLocation(PluginCall call) {
        if (getPermissionState("location") != PermissionState.GRANTED) {
            call.reject("Location permission denied", "NO_PERMISSION");
            return;
        }
        // Android 13+: the ongoing notification needs its own permission; the run records without it
        if (Build.VERSION.SDK_INT >= 33 && getPermissionState("notifications") == PermissionState.PROMPT) {
            requestPermissionForAlias("notifications", call, "afterNotifications");
            return;
        }
        launch(call);
    }

    @PermissionCallback
    private void afterNotifications(PluginCall call) { launch(call); }

    private void launch(PluginCall call) {
        LocationManager lm = (LocationManager) getContext().getSystemService(Context.LOCATION_SERVICE);
        if (lm == null || !lm.isProviderEnabled(LocationManager.GPS_PROVIDER)) {
            call.reject("GPS is off", "GPS_OFF");
            return;
        }
        if (RunTrackerService.active) { call.resolve(state(0)); return; }
        Intent i = new Intent(getContext(), RunTrackerService.class).setAction(RunTrackerService.ACTION_START);
        i.putExtra("voice", call.getBoolean("voice", true));
        i.putExtra("type", call.getString("type", "run"));
        ContextCompat.startForegroundService(getContext(), i);
        RunTrackerService.active = true;   // the service flips it too; set now so an immediate getState agrees
        RunTrackerService.startedAt = System.currentTimeMillis();
        call.resolve(state(0));
    }

    @PluginMethod
    public void pause(PluginCall call) { send(RunTrackerService.ACTION_PAUSE); call.resolve(); }

    @PluginMethod
    public void resume(PluginCall call) { send(RunTrackerService.ACTION_RESUME); call.resolve(); }

    /** Stops recording and returns the whole run; the checkpoint stays until discard(). */
    @PluginMethod
    public void stop(PluginCall call) {
        JSObject s = state(0);
        if (RunTrackerService.active) send(RunTrackerService.ACTION_STOP);
        s.put("active", false);
        call.resolve(s);
    }

    /**
     * Live state + raw fixes from index `since`. When nothing is recording but a
     * checkpoint is left over (the process died mid-run, or the run was never saved),
     * it is returned with recovered: true so JS can offer to save it.
     */
    @PluginMethod
    public void getState(PluginCall call) {
        int since = call.getInt("since", 0);
        if (RunTrackerService.active) { call.resolve(state(since)); return; }
        File f = new File(getContext().getFilesDir(), RunTrackerService.CHECKPOINT);
        if (f.exists()) {
            try {
                JSObject o = JSObject.fromJSONObject(new JSONObject(RunTrackerService.readFile(f)));
                o.put("active", false);
                o.put("recovered", true);
                call.resolve(o);
                return;
            } catch (Exception ignored) {
                f.delete();
            }
        }
        JSObject o = new JSObject();
        o.put("active", false);
        call.resolve(o);
    }

    /** JS has stored the run (or thrown it away): forget the checkpoint and the buffer. */
    @PluginMethod
    public void discard(PluginCall call) {
        if (!RunTrackerService.active) {
            new File(getContext().getFilesDir(), RunTrackerService.CHECKPOINT).delete();
            synchronized (RunTrackerService.LOCK) { RunTrackerService.points.clear(); }
        }
        call.resolve();
    }

    @PluginMethod
    public void openLocationSettings(PluginCall call) {
        Intent i = new Intent(Settings.ACTION_LOCATION_SOURCE_SETTINGS);
        i.addFlags(Intent.FLAG_ACTIVITY_NEW_TASK);
        getContext().startActivity(i);
        call.resolve();
    }

    private void send(String action) {
        Intent i = new Intent(getContext(), RunTrackerService.class).setAction(action);
        getContext().startService(i);
    }

    private JSObject state(int since) {
        try {
            return JSObject.fromJSONObject(RunTrackerService.stateJson(getContext(), since, false));
        } catch (Exception e) {
            JSObject o = new JSObject();
            o.put("active", RunTrackerService.active);
            o.put("error", String.valueOf(e.getMessage()));
            return o;
        }
    }
}
