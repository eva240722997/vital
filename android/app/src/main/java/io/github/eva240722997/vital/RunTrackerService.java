package io.github.eva240722997.vital;

import android.app.Notification;
import android.app.NotificationChannel;
import android.app.NotificationManager;
import android.app.PendingIntent;
import android.app.Service;
import android.content.Context;
import android.content.Intent;
import android.content.pm.ServiceInfo;
import android.location.Location;
import android.location.LocationListener;
import android.location.LocationManager;
import android.media.AudioAttributes;
import android.media.AudioFocusRequest;
import android.media.AudioManager;
import android.os.Build;
import android.os.Bundle;
import android.os.Handler;
import android.os.IBinder;
import android.os.Looper;
import android.os.PowerManager;
import android.speech.tts.TextToSpeech;
import android.speech.tts.UtteranceProgressListener;
import androidx.core.app.NotificationCompat;
import java.io.File;
import java.io.FileOutputStream;
import java.nio.charset.StandardCharsets;
import java.io.ByteArrayOutputStream;
import java.io.FileInputStream;
import java.util.ArrayList;
import java.util.List;
import java.util.Locale;
import org.json.JSONArray;
import org.json.JSONObject;

/**
 * Records a run while the phone is locked in a pocket: a location-type foreground
 * service (Android only lets a visible, user-started service keep GPS running with the
 * screen off). Raw fixes go into a shared list the RunTracker plugin hands to JS
 * (run-core.js does the authoritative distance / splits); the service also keeps its
 * own filtered distance for the notification and the voice cue, using the same rules as
 * run-core.js (accuracy ≤ 35 m, ≥ 5 m steps, ≤ 9 m/s on foot / 25 m/s on a bike). A run
 * is announced every km with its pace, a ride every 5 km with its average speed.
 *
 * Every 20 s the run is checkpointed to files/run-live.json. If the system kills the
 * process mid-run, START_STICKY restarts the service with a null intent and it resumes
 * from that checkpoint; if it never comes back, JS finds the file and offers to save it.
 * The file is deleted only after JS has stored the run (RunTracker.discard()).
 */
public class RunTrackerService extends Service implements LocationListener {

    static final String ACTION_START = "io.github.eva240722997.vital.run.START";
    static final String ACTION_PAUSE = "io.github.eva240722997.vital.run.PAUSE";
    static final String ACTION_RESUME = "io.github.eva240722997.vital.run.RESUME";
    static final String ACTION_STOP = "io.github.eva240722997.vital.run.STOP";
    static final String CHECKPOINT = "run-live.json";
    private static final String CHANNEL = "vital_run";
    private static final int NOTIF_ID = 4201;
    private static final double MAX_ACC = 35, MIN_STEP = 5;

    // shared with RunTrackerPlugin; guarded by LOCK
    static final Object LOCK = new Object();
    static final List<double[]> points = new ArrayList<>();   // lat, lon, alt, acc, timeMs, segment
    static volatile boolean active = false;
    static volatile boolean paused = false;
    static volatile long startedAt = 0, pausedAt = 0, pausedTotal = 0;
    static volatile int segment = 0;
    static volatile double distanceM = 0;
    static volatile boolean voice = true;
    static volatile boolean ride = false;

    static double maxSpeed() { return ride ? 25 : 9; }
    static int cueEveryKm() { return ride ? 5 : 1; }

    private LocationManager lm;
    private PowerManager.WakeLock wakeLock;
    private TextToSpeech tts;
    private boolean ttsReady = false;
    private AudioFocusRequest focusRequest;
    private final Handler handler = new Handler(Looper.getMainLooper());
    private double[] lastKept = null;
    private int lastKm = 0;
    private long lastCheckpoint = 0;

    private final Runnable ticker = new Runnable() {
        @Override
        public void run() {
            if (!active) return;
            updateNotification();
            if (System.currentTimeMillis() - lastCheckpoint > 20000) checkpoint();
            handler.postDelayed(this, 5000);
        }
    };

    @Override
    public IBinder onBind(Intent intent) { return null; }

    @Override
    public int onStartCommand(Intent intent, int flags, int startId) {
        String action = intent == null ? null : intent.getAction();
        if (action == null) {
            // restarted by the system after the process was killed: resume from the checkpoint
            if (!restore()) { stopSelf(); return START_NOT_STICKY; }
            begin();
            return START_STICKY;
        }
        switch (action) {
            case ACTION_START:
                synchronized (LOCK) {
                    points.clear();
                    startedAt = System.currentTimeMillis();
                    pausedAt = 0; pausedTotal = 0; segment = 0; distanceM = 0;
                    paused = false;
                }
                voice = intent.getBooleanExtra("voice", true);
                ride = "ride".equals(intent.getStringExtra("type"));
                lastKept = null; lastKm = 0;
                begin();
                break;
            case ACTION_PAUSE:
                if (active && !paused) { paused = true; pausedAt = System.currentTimeMillis(); updateNotification(); checkpoint(); }
                break;
            case ACTION_RESUME:
                if (active && paused) {
                    pausedTotal += System.currentTimeMillis() - pausedAt;
                    pausedAt = 0; paused = false;
                    segment++;
                    lastKept = null;   // a pause never bridges distance
                    updateNotification();
                }
                break;
            case ACTION_STOP:
                finish();
                break;
        }
        return START_STICKY;
    }

    private void begin() {
        createChannel();
        Notification n = buildNotification();
        if (Build.VERSION.SDK_INT >= 29) startForeground(NOTIF_ID, n, ServiceInfo.FOREGROUND_SERVICE_TYPE_LOCATION);
        else startForeground(NOTIF_ID, n);
        active = true;
        PowerManager pm = (PowerManager) getSystemService(Context.POWER_SERVICE);
        if (wakeLock == null && pm != null) {
            wakeLock = pm.newWakeLock(PowerManager.PARTIAL_WAKE_LOCK, "vital:run");
            wakeLock.acquire(6 * 60 * 60 * 1000L);
        }
        lm = (LocationManager) getSystemService(Context.LOCATION_SERVICE);
        try {
            lm.requestLocationUpdates(LocationManager.GPS_PROVIDER, 1000L, 0f, this, Looper.getMainLooper());
        } catch (SecurityException | IllegalArgumentException e) {
            // permission revoked or no GPS: the plugin reports it; keep the service honest
            finish();
            return;
        }
        if (voice && tts == null) {
            tts = new TextToSpeech(this, status -> {
                if (status == TextToSpeech.SUCCESS) {
                    tts.setLanguage(Locale.US);
                    tts.setOnUtteranceProgressListener(new UtteranceProgressListener() {
                        @Override public void onStart(String id) {}
                        @Override public void onDone(String id) { releaseFocus(); }
                        @Override public void onError(String id) { releaseFocus(); }
                    });
                    ttsReady = true;
                }
            });
        }
        handler.removeCallbacks(ticker);
        handler.post(ticker);
    }

    private void finish() {
        active = false;
        if (paused) { pausedTotal += System.currentTimeMillis() - pausedAt; pausedAt = 0; paused = false; }
        checkpoint();   // the plugin still returns the points; the file waits for discard()
        handler.removeCallbacks(ticker);
        if (lm != null) { try { lm.removeUpdates(this); } catch (Exception ignored) {} }
        if (wakeLock != null && wakeLock.isHeld()) wakeLock.release();
        wakeLock = null;
        if (tts != null) { tts.shutdown(); tts = null; ttsReady = false; }
        stopForeground(true);
        stopSelf();
    }

    @Override
    public void onDestroy() {
        handler.removeCallbacks(ticker);
        if (lm != null) { try { lm.removeUpdates(this); } catch (Exception ignored) {} }
        if (wakeLock != null && wakeLock.isHeld()) wakeLock.release();
        if (tts != null) tts.shutdown();
        super.onDestroy();
    }

    @Override
    public void onLocationChanged(Location loc) {
        if (!active || paused) return;
        double acc = loc.hasAccuracy() ? loc.getAccuracy() : 99;
        if (acc > MAX_ACC) return;
        double[] p = { loc.getLatitude(), loc.getLongitude(), loc.hasAltitude() ? loc.getAltitude() : Double.NaN, acc, System.currentTimeMillis(), segment };
        synchronized (LOCK) { points.add(p); }
        if (lastKept == null) { lastKept = p; return; }
        float[] d = new float[1];
        Location.distanceBetween(lastKept[0], lastKept[1], p[0], p[1], d);
        double dt = (p[4] - lastKept[4]) / 1000.0;
        if (d[0] < MIN_STEP || dt <= 0 || d[0] / dt > maxSpeed()) return;
        distanceM += d[0];
        lastKept = p;
        int km = (int) Math.floor(distanceM / 1000 / cueEveryKm()) * cueEveryKm();
        if (km > lastKm) { lastKm = km; announceKm(km); }
    }

    // keep the LocationListener contract complete on older API levels
    @Override public void onStatusChanged(String provider, int status, Bundle extras) {}
    @Override public void onProviderEnabled(String provider) {}
    @Override public void onProviderDisabled(String provider) {}

    static long movingMs() {
        long now = System.currentTimeMillis();
        return Math.max(0, now - startedAt - pausedTotal - (paused ? now - pausedAt : 0));
    }

    // "1 kilometer, 5 minutes 32 seconds, average pace 5:32 per kilometer"
    private void announceKm(int km) {
        if (!voice || !ttsReady || tts == null) return;
        long sec = movingMs() / 1000;
        String text = plural(km, "kilometer") + ", " + spokenDuration(sec) + ", ";
        if (ride) {
            double kmh = sec > 0 ? (distanceM / 1000) / (sec / 3600.0) : 0;
            text += "average speed " + String.format(Locale.US, "%.1f", kmh) + " kilometers per hour";
        } else {
            long pace = distanceM > 0 ? Math.round(sec / (distanceM / 1000)) : 0;
            text += String.format(Locale.US, "average pace %d:%02d per kilometer", pace / 60, pace % 60);
        }
        requestFocus();
        tts.speak(text, TextToSpeech.QUEUE_ADD, null, "km" + km);
    }

    static String plural(long n, String unit) { return n + " " + unit + (n == 1 ? "" : "s"); }

    // 3725 → "1 hour 2 minutes 5 seconds"; zero parts are left out ("5 minutes", not "5 minutes 0 seconds")
    static String spokenDuration(long sec) {
        long h = sec / 3600, m = (sec % 3600) / 60, s = sec % 60;
        StringBuilder b = new StringBuilder();
        if (h > 0) b.append(plural(h, "hour"));
        if (m > 0) b.append(b.length() > 0 ? " " : "").append(plural(m, "minute"));
        if (s > 0 || b.length() == 0) b.append(b.length() > 0 ? " " : "").append(plural(s, "second"));
        return b.toString();
    }

    // duck music / podcasts while the cue plays
    private void requestFocus() {
        AudioManager am = (AudioManager) getSystemService(Context.AUDIO_SERVICE);
        if (am == null) return;
        if (Build.VERSION.SDK_INT >= 26) {
            focusRequest = new AudioFocusRequest.Builder(AudioManager.AUDIOFOCUS_GAIN_TRANSIENT_MAY_DUCK)
                .setAudioAttributes(new AudioAttributes.Builder()
                    .setUsage(AudioAttributes.USAGE_ASSISTANCE_NAVIGATION_GUIDANCE)
                    .setContentType(AudioAttributes.CONTENT_TYPE_SPEECH).build())
                .build();
            am.requestAudioFocus(focusRequest);
        } else {
            am.requestAudioFocus(null, AudioManager.STREAM_MUSIC, AudioManager.AUDIOFOCUS_GAIN_TRANSIENT_MAY_DUCK);
        }
    }
    private void releaseFocus() {
        AudioManager am = (AudioManager) getSystemService(Context.AUDIO_SERVICE);
        if (am == null) return;
        if (Build.VERSION.SDK_INT >= 26) { if (focusRequest != null) am.abandonAudioFocusRequest(focusRequest); }
        else am.abandonAudioFocus(null);
    }

    private void createChannel() {
        if (Build.VERSION.SDK_INT < 26) return;
        NotificationManager nm = getSystemService(NotificationManager.class);
        if (nm == null || nm.getNotificationChannel(CHANNEL) != null) return;
        NotificationChannel ch = new NotificationChannel(CHANNEL, "Run recording", NotificationManager.IMPORTANCE_LOW);
        ch.setDescription("Shows distance and time while a run or ride is recording");
        ch.setShowBadge(false);
        nm.createNotificationChannel(ch);
    }

    private Notification buildNotification() {
        Intent open = new Intent(this, MainActivity.class);
        open.setFlags(Intent.FLAG_ACTIVITY_SINGLE_TOP | Intent.FLAG_ACTIVITY_CLEAR_TOP);
        PendingIntent pi = PendingIntent.getActivity(this, 0, open, PendingIntent.FLAG_IMMUTABLE | PendingIntent.FLAG_UPDATE_CURRENT);
        long sec = movingMs() / 1000;
        String time = (sec >= 3600 ? (sec / 3600) + ":" : "") + String.format(Locale.US, sec >= 3600 ? "%02d:%02d" : "%d:%02d", (sec % 3600) / 60, sec % 60);
        String title = (ride ? "Ride" : "Run") + (paused ? " paused" : " in progress");
        String text = String.format(Locale.US, "%.2f km · %s", distanceM / 1000, time);
        return new NotificationCompat.Builder(this, CHANNEL)
            .setSmallIcon(android.R.drawable.ic_menu_mylocation)
            .setContentTitle(title)
            .setContentText(text)
            .setContentIntent(pi)
            .setOngoing(true)
            .setOnlyAlertOnce(true)
            .setSilent(true)
            .setCategory(NotificationCompat.CATEGORY_PROGRESS)
            .setForegroundServiceBehavior(NotificationCompat.FOREGROUND_SERVICE_IMMEDIATE)
            .build();
    }

    private void updateNotification() {
        NotificationManager nm = (NotificationManager) getSystemService(Context.NOTIFICATION_SERVICE);
        if (nm != null && (active || paused)) nm.notify(NOTIF_ID, buildNotification());
    }

    /* ---------------------------- checkpoint ---------------------------- */
    private void checkpoint() {
        lastCheckpoint = System.currentTimeMillis();
        try {
            JSONObject o = stateJson(this, 0, true);
            try (FileOutputStream out = new FileOutputStream(new File(getFilesDir(), CHECKPOINT + ".tmp"))) {
                out.write(o.toString().getBytes(StandardCharsets.UTF_8));
            }
            File tmp = new File(getFilesDir(), CHECKPOINT + ".tmp");
            if (!tmp.renameTo(new File(getFilesDir(), CHECKPOINT))) tmp.delete();
        } catch (Exception ignored) {
            // best effort — the in-memory run is still intact
        }
    }

    private boolean restore() {
        try {
            File f = new File(getFilesDir(), CHECKPOINT);
            if (!f.exists()) return false;
            JSONObject o = new JSONObject(readFile(f));
            if (!o.optBoolean("active", false)) return false;
            synchronized (LOCK) {
                points.clear();
                JSONArray arr = o.getJSONArray("points");
                for (int i = 0; i < arr.length(); i++) {
                    JSONArray a = arr.getJSONArray(i);
                    points.add(new double[] { a.getDouble(0), a.getDouble(1), a.optDouble(2, Double.NaN), a.getDouble(3), a.getDouble(4), a.getDouble(5) });
                }
                startedAt = o.getLong("startedAt");
                pausedTotal = o.optLong("pausedTotal", 0);
                // the time the process was dead counts as a pause, and a new segment starts
                long lastT = points.isEmpty() ? startedAt : (long) points.get(points.size() - 1)[4];
                pausedTotal += Math.max(0, System.currentTimeMillis() - lastT - 5000);
                segment = o.optInt("segment", 0) + 1;
                distanceM = o.optDouble("distanceM", 0);
                paused = false; pausedAt = 0;
                voice = o.optBoolean("voice", true);
                ride = "ride".equals(o.optString("type", "run"));
            }
            lastKept = null;
            lastKm = (int) Math.floor(distanceM / 1000 / cueEveryKm()) * cueEveryKm();
            return true;
        } catch (Exception e) {
            return false;
        }
    }

    static String readFile(File f) throws Exception {
        try (FileInputStream in = new FileInputStream(f); ByteArrayOutputStream out = new ByteArrayOutputStream()) {
            byte[] buf = new byte[8192];
            int n;
            while ((n = in.read(buf)) > 0) out.write(buf, 0, n);
            return new String(out.toByteArray(), StandardCharsets.UTF_8);
        }
    }

    /** The run as JSON: timing + raw points from index `since` (the plugin's getState and the checkpoint). */
    static JSONObject stateJson(Context ctx, int since, boolean forCheckpoint) throws Exception {
        JSONObject o = new JSONObject();
        o.put("active", active);
        o.put("paused", paused);
        o.put("startedAt", startedAt);
        o.put("pausedTotal", pausedTotal);
        o.put("pausedAt", pausedAt);
        o.put("segment", segment);
        o.put("distanceM", distanceM);
        o.put("movingMs", movingMs());
        o.put("voice", voice);
        o.put("type", ride ? "ride" : "run");
        JSONArray arr = new JSONArray();
        synchronized (LOCK) {
            o.put("count", points.size());
            for (int i = Math.max(0, since); i < points.size(); i++) {
                double[] p = points.get(i);
                JSONArray a = new JSONArray();
                a.put(p[0]); a.put(p[1]);
                a.put(Double.isNaN(p[2]) ? JSONObject.NULL : p[2]);
                a.put(p[3]); a.put((long) p[4]); a.put((int) p[5]);
                arr.put(a);
            }
        }
        o.put("points", arr);
        return o;
    }
}
