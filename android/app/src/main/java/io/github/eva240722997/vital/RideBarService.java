package io.github.eva240722997.vital;

import android.app.Notification;
import android.app.NotificationChannel;
import android.app.NotificationManager;
import android.app.PendingIntent;
import android.app.Service;
import android.content.Context;
import android.content.Intent;
import android.content.SharedPreferences;
import android.content.pm.ServiceInfo;
import android.content.res.Configuration;
import android.graphics.Color;
import android.graphics.PixelFormat;
import android.graphics.Typeface;
import android.graphics.drawable.GradientDrawable;
import android.media.AudioManager;
import android.media.ToneGenerator;
import android.os.Build;
import android.os.Handler;
import android.os.IBinder;
import android.os.Looper;
import android.os.PowerManager;
import android.os.VibrationEffect;
import android.os.Vibrator;
import android.provider.Settings;
import android.text.TextUtils;
import android.util.DisplayMetrics;
import android.util.TypedValue;
import android.view.Gravity;
import android.view.MotionEvent;
import android.view.View;
import android.view.ViewConfiguration;
import android.view.ViewGroup;
import android.view.WindowManager;
import android.widget.FrameLayout;
import android.widget.LinearLayout;
import android.widget.TextView;
import androidx.core.app.NotificationCompat;
import org.json.JSONObject;

/**
 * The indoor trainer while another app is in front (YouTube on the tablet, a video on the phone). The ride
 * itself keeps running in the WebView — Capacitor never pauses its timers, and the trainer's
 * packets drive the ride clock (ride-ui.js) — and this service:
 *
 *  - holds a connectedDevice foreground service and a partial wake lock, so Android (Samsung's
 *    battery manager especially) doesn't freeze or kill the process mid-ride;
 *  - shows the ongoing notification with −1 % / ❚❚ / +1 % (also on the lock screen);
 *  - while Vital is in the background, draws a floating bar over the other app (needs
 *    "Display over other apps"): target, power, time left in the step, ± intensity, pause, back
 *    to the app. Drag it anywhere, tap it to fold it to a pill; the place is remembered;
 *  - plays the step cues (tone + buzz) while Vital is in the background, where the WebView's
 *    own Web Audio beeps can't be relied on;
 *  - beats twice a second into JS while Vital is in the background: after ~5 min hidden, Chrome
 *    runs a page's timers only once a minute, and the ride clock (and the trainer's targets) must
 *    not jump in minute steps — the beat is an event, which no throttling holds back.
 *
 * JS pushes the ride state once a second (RideBarPlugin.update); every tap goes back to JS as a
 * "control" event, so ride-ui.js stays the only place that runs the ride.
 */
public class RideBarService extends Service {

    static final String ACTION_START = "io.github.eva240722997.vital.ride.START";
    static final String ACTION_CONTROL = "io.github.eva240722997.vital.ride.CONTROL";
    private static final String CHANNEL = "vital_ride";
    private static final int NOTIF_ID = 4202;
    private static final String PREFS = "vital_ride_bar";

    // shared with RideBarPlugin (main thread)
    static volatile RideBarService instance;
    static volatile boolean appVisible = true;
    static volatile boolean overlayWanted = true;
    static volatile JSONObject state = new JSONObject();
    static volatile String title = "Trainer";
    static volatile boolean done = false;

    private final Handler handler = new Handler(Looper.getMainLooper());
    private PowerManager.WakeLock wakeLock;
    private WindowManager wm;
    private View keeper;   // 1×1 see-through window that holds the screen on behind another app
    private WindowManager.LayoutParams lp;
    private FrameLayout root;
    private LinearLayout full;
    private TextView tPill, tTarget, tTargetL, tStep, tSub, tLeft, tLeftL, tBias, tPeak, bMinus, bPlus, bPause, bLimit, bApp;
    private boolean folded = false;
    private float k = 1f;   // text / size scale: bigger on a pad
    private boolean foreground = false;
    private long lastNotif = 0;
    private String lastNotifText = "", lastNotifKey = "";
    private ToneGenerator tone;

    private final Runnable beat = new Runnable() {
        @Override
        public void run() {
            if (instance != RideBarService.this) return;
            if (!appVisible && !done) RideBarPlugin.beat();
            handler.postDelayed(this, 500);
        }
    };

    @Override
    public IBinder onBind(Intent intent) { return null; }

    @Override
    public void onCreate() {
        super.onCreate();
        instance = this;
        wm = (WindowManager) getSystemService(Context.WINDOW_SERVICE);
        k = getResources().getConfiguration().smallestScreenWidthDp >= 600 ? 1.3f : 1f;
        folded = prefs().getBoolean("folded", false);
    }

    @Override
    public int onStartCommand(Intent intent, int flags, int startId) {
        String action = intent == null ? null : intent.getAction();
        if (action == null) {
            // restarted by the system after the process died: the WebView ride is gone with it
            stopSelf();
            return START_NOT_STICKY;
        }
        if (ACTION_START.equals(action)) begin(intent.getBooleanExtra("fg", false));
        else if (ACTION_CONTROL.equals(action)) control(intent.getStringExtra("act"));
        return START_NOT_STICKY;
    }

    /**
     * fg: the plugin checked that a connectedDevice foreground service is allowed (Android 12+ needs
     * the Bluetooth permission a real trainer ride always has; a simulator ride may not). Without it
     * the bar and the notification still work, only without the keep-alive.
     */
    private void begin(boolean fg) {
        createChannel();
        Notification n = buildNotification();
        if (fg && !foreground) {
            try {
                if (Build.VERSION.SDK_INT >= 29) startForeground(NOTIF_ID, n, ServiceInfo.FOREGROUND_SERVICE_TYPE_CONNECTED_DEVICE);
                else startForeground(NOTIF_ID, n);
                foreground = true;
            } catch (Exception e) {
                fg = false;
            }
        }
        if (!foreground) {
            NotificationManager nm = (NotificationManager) getSystemService(Context.NOTIFICATION_SERVICE);
            try { if (nm != null) nm.notify(NOTIF_ID, n); } catch (Exception ignored) {}
        }
        PowerManager pm = (PowerManager) getSystemService(Context.POWER_SERVICE);
        if (wakeLock == null && pm != null) {
            wakeLock = pm.newWakeLock(PowerManager.PARTIAL_WAKE_LOCK, "vital:ride");
            wakeLock.acquire(5 * 60 * 60 * 1000L);
        }
        handler.removeCallbacks(beat);
        handler.post(beat);
        refresh();
    }

    /**
     * A running ride keeps the screen on behind another app too. There Vital's own window no longer
     * holds it (KeepAwakePlugin), and the app in front only does while it plays a video — between
     * videos the pad dimmed and locked mid-ride. A service's SCREEN_BRIGHT_WAKE_LOCK does not do it:
     * on Android 16 the pad slept on time with the lock held. So the hold is FLAG_KEEP_SCREEN_ON on a
     * 1×1 see-through overlay of its own — the bar can be switched off — under the same "Display over other apps"
     * permission. Not once the ride is over: the "Ride done" bar may sit there all night.
     */
    private void holdScreen(boolean on) {
        if (on && keeper == null && wm != null && canOverlay(this)) {
            View v = new View(this);
            int type = Build.VERSION.SDK_INT >= 26 ? WindowManager.LayoutParams.TYPE_APPLICATION_OVERLAY : WindowManager.LayoutParams.TYPE_PHONE;
            WindowManager.LayoutParams p = new WindowManager.LayoutParams(1, 1, type,
                WindowManager.LayoutParams.FLAG_NOT_FOCUSABLE | WindowManager.LayoutParams.FLAG_NOT_TOUCHABLE
                    | WindowManager.LayoutParams.FLAG_KEEP_SCREEN_ON,
                PixelFormat.TRANSLUCENT);
            p.gravity = Gravity.TOP | Gravity.START;
            try { wm.addView(v, p); keeper = v; } catch (Exception ignored) {}   // the permission was taken back meanwhile
        } else if (!on && keeper != null) {
            try { wm.removeView(keeper); } catch (Exception ignored) {}
            keeper = null;
        }
    }

    /** JS → native, once a second (main thread). */
    static void push(JSONObject s) {
        state = s;
        done = false;
        RideBarService svc = instance;
        if (svc != null) svc.refresh();
    }

    /** The ride ended (and saved itself). Behind another app the bar says so until Vital is opened. */
    static void end(boolean finished) {
        RideBarService svc = instance;
        if (svc == null) return;
        if (finished && !appVisible && svc.root != null) {
            done = true;
            svc.holdScreen(false);
            svc.folded = false;
            svc.render();
            svc.updateNotification(true);
            svc.cue("done");
        } else {
            svc.shutdown();
        }
    }

    static void setAppVisible(boolean on) {
        appVisible = on;
        RideBarService svc = instance;
        if (svc == null) return;
        if (on && done) { svc.shutdown(); return; }
        svc.refresh();
    }

    void refresh() {
        boolean show = !appVisible && overlayWanted && canOverlay(this);
        if (show && root == null) addBar();
        else if (!show && root != null) removeBar();
        if (root != null) render();
        holdScreen(!appVisible && !done);
        updateNotification(false);
    }

    static boolean canOverlay(Context c) {
        return Build.VERSION.SDK_INT < 23 || Settings.canDrawOverlays(c);
    }

    private void shutdown() {
        done = false;
        handler.removeCallbacks(beat);
        removeBar();
        if (wakeLock != null && wakeLock.isHeld()) wakeLock.release();
        wakeLock = null;
        holdScreen(false);
        if (foreground) stopForeground(true);
        foreground = false;
        NotificationManager nm = (NotificationManager) getSystemService(Context.NOTIFICATION_SERVICE);
        if (nm != null) nm.cancel(NOTIF_ID);
        stopSelf();
    }

    @Override
    public void onDestroy() {
        handler.removeCallbacks(beat);
        removeBar();
        if (wakeLock != null && wakeLock.isHeld()) wakeLock.release();
        holdScreen(false);
        if (tone != null) { tone.release(); tone = null; }
        if (instance == this) instance = null;
        super.onDestroy();
    }

    // swiping Vital away from recents takes the WebView (and the ride) with it
    @Override
    public void onTaskRemoved(Intent rootIntent) { shutdown(); }

    /* ------------------------------ controls ------------------------------ */

    private void control(String act) {
        if (act == null) return;
        if ("open".equals(act)) { openApp(); return; }
        RideBarPlugin.emit(act);
    }

    private void openApp() {
        Intent i = new Intent(this, MainActivity.class)
            .addFlags(Intent.FLAG_ACTIVITY_NEW_TASK | Intent.FLAG_ACTIVITY_REORDER_TO_FRONT | Intent.FLAG_ACTIVITY_SINGLE_TOP);
        try { startActivity(i); } catch (Exception ignored) {}
    }

    /** Step cues behind another app: "work" (a hard step starts), "rest", "tick" (3-2-1), "done", "start". */
    void cue(String kind) {
        if (appVisible || kind == null) return;
        try {
            if (tone == null) tone = new ToneGenerator(AudioManager.STREAM_MUSIC, 85);
            int t = "tick".equals(kind) ? ToneGenerator.TONE_PROP_BEEP
                : "rest".equals(kind) ? ToneGenerator.TONE_PROP_NACK
                : "done".equals(kind) ? ToneGenerator.TONE_CDMA_CONFIRM
                : ToneGenerator.TONE_PROP_ACK;
            tone.startTone(t, "tick".equals(kind) ? 120 : 400);
        } catch (Exception ignored) {}
        long[] v = "work".equals(kind) || "start".equals(kind) ? new long[] { 0, 90, 70, 90, 70, 260 }
            : "rest".equals(kind) ? new long[] { 0, 400 }
            : "done".equals(kind) ? new long[] { 0, 120, 80, 120, 80, 400 }
            : null;
        if (v == null) return;
        try {
            Vibrator vib = (Vibrator) getSystemService(Context.VIBRATOR_SERVICE);
            if (vib == null || !vib.hasVibrator()) return;
            if (Build.VERSION.SDK_INT >= 26) vib.vibrate(VibrationEffect.createWaveform(v, -1));
            else vib.vibrate(v, -1);
        } catch (Exception ignored) {}
    }

    /* ------------------------------ notification ------------------------------ */

    private void createChannel() {
        if (Build.VERSION.SDK_INT < 26) return;
        NotificationManager nm = getSystemService(NotificationManager.class);
        if (nm == null || nm.getNotificationChannel(CHANNEL) != null) return;
        NotificationChannel ch = new NotificationChannel(CHANNEL, "Indoor trainer", NotificationManager.IMPORTANCE_LOW);
        ch.setDescription("Ride in progress: power, time left, ± intensity and pause");
        ch.setShowBadge(false);
        nm.createNotificationChannel(ch);
    }

    private PendingIntent act(String a, int code) {
        Intent i = new Intent(this, RideBarService.class).setAction(ACTION_CONTROL).putExtra("act", a);
        return PendingIntent.getService(this, code, i, PendingIntent.FLAG_IMMUTABLE | PendingIntent.FLAG_UPDATE_CURRENT);
    }

    private String notifText() {
        JSONObject s = state;
        String txt = "Target " + s.optInt("tg") + " W";
        if (!s.isNull("pw") && s.has("pw")) txt += " · Power " + s.optInt("pw") + " W";
        if (!s.optString("left").isEmpty()) txt += " · " + s.optString("left") + " left";
        if (s.has("bias") && !s.isNull("bias")) txt += " · Intensity " + s.optInt("bias") + "%";
        return txt;
    }

    private Notification buildNotification() {
        JSONObject s = state;
        Intent open = new Intent(this, MainActivity.class).addFlags(Intent.FLAG_ACTIVITY_SINGLE_TOP | Intent.FLAG_ACTIVITY_REORDER_TO_FRONT);
        PendingIntent pi = PendingIntent.getActivity(this, 0, open, PendingIntent.FLAG_IMMUTABLE | PendingIntent.FLAG_UPDATE_CURRENT);
        boolean paused = s.optBoolean("paused");
        String step = s.optString("step");
        NotificationCompat.Builder b = new NotificationCompat.Builder(this, CHANNEL)
            .setSmallIcon(android.R.drawable.ic_media_play)
            .setContentTitle(done ? title + " · Ride done 🎉" : title + (step.isEmpty() ? "" : " · " + step))
            .setContentText(done ? "Saved · tap to see the summary" : state.has("tg") ? notifText() : "Ride in progress")
            .setContentIntent(pi)
            .setOngoing(true)
            .setOnlyAlertOnce(true)
            .setShowWhen(false)
            .setVisibility(NotificationCompat.VISIBILITY_PUBLIC)
            .setCategory(NotificationCompat.CATEGORY_WORKOUT)
            .setForegroundServiceBehavior(NotificationCompat.FOREGROUND_SERVICE_IMMEDIATE);
        if (done) return b.build();
        boolean biasable = s.has("bias") && !s.isNull("bias");
        if (biasable) b.addAction(0, "−1%", act("minus", 1));
        b.addAction(0, paused ? "▶ Resume" : "❚❚ Pause", act(paused ? "resume" : "pause", 2));
        if (biasable) b.addAction(0, "+1%", act("plus", 3));
        else if (s.optBoolean("limit")) b.addAction(0, "Maxed out", act("limit", 4));
        return b.build();
    }

    // the numbers at most every 3 s; a new step, pause or intensity goes out at once
    private void updateNotification(boolean force) {
        JSONObject s = state;
        String key = s.optBoolean("paused") + "|" + s.opt("bias") + "|" + s.optBoolean("limit") + "|" + s.optString("step") + "|" + done;
        String txt = notifText();
        long now = System.currentTimeMillis();
        if (!force && key.equals(lastNotifKey) && (txt.equals(lastNotifText) || now - lastNotif < 3000)) return;
        lastNotifKey = key;
        lastNotifText = txt;
        lastNotif = now;
        NotificationManager nm = (NotificationManager) getSystemService(Context.NOTIFICATION_SERVICE);
        try { if (nm != null) nm.notify(NOTIF_ID, buildNotification()); } catch (Exception ignored) {}
    }

    /* ------------------------------ the floating bar ------------------------------ */

    private SharedPreferences prefs() { return getSharedPreferences(PREFS, Context.MODE_PRIVATE); }
    private int dp(float v) { return Math.round(TypedValue.applyDimension(TypedValue.COMPLEX_UNIT_DIP, v * k, getResources().getDisplayMetrics())); }

    private TextView text(float sp, int color, boolean bold) {
        TextView t = new TextView(this);
        t.setTextSize(TypedValue.COMPLEX_UNIT_SP, sp * k);
        t.setTextColor(color);
        t.setIncludeFontPadding(false);
        if (bold) t.setTypeface(Typeface.DEFAULT_BOLD);
        t.setSingleLine(true);
        t.setEllipsize(TextUtils.TruncateAt.END);
        return t;
    }

    private TextView button(String label, String a) {
        TextView b = text(17, Color.WHITE, true);
        b.setText(label);
        b.setGravity(Gravity.CENTER);
        b.setMinWidth(dp(46));
        b.setPadding(dp(12), dp(9), dp(12), dp(9));
        GradientDrawable bg = new GradientDrawable();
        bg.setColor(0xFF2B313A);
        bg.setCornerRadius(dp(14));
        b.setBackground(bg);
        b.setOnClickListener(v -> control(a));
        return b;
    }

    private LinearLayout.LayoutParams wrap(int startMargin) {
        LinearLayout.LayoutParams p = new LinearLayout.LayoutParams(ViewGroup.LayoutParams.WRAP_CONTENT, ViewGroup.LayoutParams.WRAP_CONTENT);
        p.setMarginStart(startMargin);
        return p;
    }

    private void addBar() {
        if (wm == null) return;
        root = new FrameLayout(this);
        GradientDrawable bg = new GradientDrawable();
        bg.setColor(0xEE101418);
        bg.setCornerRadius(dp(20));
        bg.setStroke(dp(1.5f), 0x553B82F6);
        root.setBackground(bg);

        // folded: one line, "● 213 W · 4:12"
        tPill = text(17, Color.WHITE, true);
        tPill.setPadding(dp(14), dp(9), dp(14), dp(9));
        tPill.setEllipsize(null);
        root.addView(tPill, new FrameLayout.LayoutParams(ViewGroup.LayoutParams.WRAP_CONTENT, ViewGroup.LayoutParams.WRAP_CONTENT));

        // open: target | step + power | time left, then − 104% + ❚❚ App
        full = new LinearLayout(this);
        full.setOrientation(LinearLayout.VERTICAL);
        full.setPadding(dp(14), dp(10), dp(12), dp(10));
        LinearLayout top = new LinearLayout(this);
        top.setGravity(Gravity.CENTER_VERTICAL);
        LinearLayout a = new LinearLayout(this);
        a.setOrientation(LinearLayout.VERTICAL);
        a.setGravity(Gravity.CENTER_HORIZONTAL);
        tTarget = text(34, Color.WHITE, true);
        tTarget.setEllipsize(null);
        tTarget.setGravity(Gravity.CENTER_HORIZONTAL);
        tTarget.setMinWidth(Math.round(tTarget.getPaint().measureText("888")) + 2);
        tTargetL = text(10.5f, 0xFF9AA4B2, true);
        tTargetL.setText("Target W");
        a.addView(tTarget);
        a.addView(tTargetL);
        top.addView(a);
        LinearLayout m = new LinearLayout(this);
        m.setOrientation(LinearLayout.VERTICAL);
        tStep = text(14, Color.WHITE, true);
        tSub = text(12, 0xFFB4BCC8, false);
        tSub.setSingleLine(false);
        tSub.setMaxLines(2);
        m.addView(tStep);
        m.addView(tSub, wrap(0));
        ((LinearLayout.LayoutParams) tSub.getLayoutParams()).topMargin = dp(3);
        LinearLayout.LayoutParams mp = new LinearLayout.LayoutParams(0, ViewGroup.LayoutParams.WRAP_CONTENT, 1f);
        mp.setMarginStart(dp(12));
        mp.setMarginEnd(dp(8));
        top.addView(m, mp);
        LinearLayout c = new LinearLayout(this);
        c.setOrientation(LinearLayout.VERTICAL);
        c.setGravity(Gravity.CENTER_HORIZONTAL);
        tLeft = text(26, Color.WHITE, true);
        tLeft.setEllipsize(null);
        tLeft.setGravity(Gravity.END);
        tLeft.setMinWidth(Math.round(tLeft.getPaint().measureText("88:88")) + 2);
        tLeftL = text(10.5f, 0xFF9AA4B2, true);
        tLeftL.setText("Left in step");
        c.addView(tLeft);
        c.addView(tLeftL);
        top.addView(c);
        full.addView(top, new LinearLayout.LayoutParams(dp(320), ViewGroup.LayoutParams.WRAP_CONTENT));

        LinearLayout row = new LinearLayout(this);
        row.setGravity(Gravity.CENTER_VERTICAL);
        bMinus = button("−", "minus");
        bPlus = button("+", "plus");
        LinearLayout bv = new LinearLayout(this);
        bv.setOrientation(LinearLayout.VERTICAL);
        bv.setGravity(Gravity.CENTER_HORIZONTAL);
        bv.setMinimumWidth(dp(70));
        tBias = text(16, Color.WHITE, true);
        tBias.setEllipsize(null);
        tPeak = text(10, 0xFF9AA4B2, true);
        bv.addView(tBias);
        bv.addView(tPeak);
        bLimit = button("Maxed out", "limit");
        ((GradientDrawable) bLimit.getBackground()).setColor(0xFFEAB308);
        bLimit.setTextColor(0xFF1A1300);
        bPause = button("❚❚", "pause");
        bApp = button("Open app", "open");
        bApp.setTextSize(TypedValue.COMPLEX_UNIT_SP, 14 * k);
        row.addView(bMinus);
        row.addView(bv, wrap(dp(4)));
        row.addView(bPlus, wrap(dp(4)));
        row.addView(bLimit);
        View gap = new View(this);
        row.addView(gap, new LinearLayout.LayoutParams(0, 1, 1f));
        row.addView(bPause, wrap(dp(8)));
        row.addView(bApp, wrap(dp(8)));
        LinearLayout.LayoutParams rp = new LinearLayout.LayoutParams(dp(320), ViewGroup.LayoutParams.WRAP_CONTENT);
        rp.topMargin = dp(10);
        full.addView(row, rp);
        root.addView(full, new FrameLayout.LayoutParams(ViewGroup.LayoutParams.WRAP_CONTENT, ViewGroup.LayoutParams.WRAP_CONTENT));

        int type = Build.VERSION.SDK_INT >= 26 ? WindowManager.LayoutParams.TYPE_APPLICATION_OVERLAY : WindowManager.LayoutParams.TYPE_PHONE;
        lp = new WindowManager.LayoutParams(
            ViewGroup.LayoutParams.WRAP_CONTENT, ViewGroup.LayoutParams.WRAP_CONTENT, type,
            WindowManager.LayoutParams.FLAG_NOT_FOCUSABLE | WindowManager.LayoutParams.FLAG_LAYOUT_NO_LIMITS,
            PixelFormat.TRANSLUCENT);
        lp.gravity = Gravity.TOP | Gravity.START;
        lp.x = prefs().getInt("x", dp(12));
        lp.y = prefs().getInt("y", dp(56));
        root.setOnTouchListener(new DragTap());
        render();
        try {
            wm.addView(root, lp);
            root.post(this::clamp);
        } catch (Exception e) {
            root = null;   // the permission was taken back between the check and now
        }
    }

    private void removeBar() {
        if (root != null && wm != null) { try { wm.removeView(root); } catch (Exception ignored) {} }
        root = null;
    }

    /** drag anywhere outside the buttons to move; a tap folds / unfolds (done: opens the app) */
    private class DragTap implements View.OnTouchListener {
        private float rx, ry;
        private int sx, sy;
        private boolean moved;
        private final int slop = ViewConfiguration.get(RideBarService.this).getScaledTouchSlop();

        @Override
        public boolean onTouch(View v, MotionEvent e) {
            switch (e.getActionMasked()) {
                case MotionEvent.ACTION_DOWN:
                    rx = e.getRawX(); ry = e.getRawY(); sx = lp.x; sy = lp.y; moved = false;
                    return true;
                case MotionEvent.ACTION_MOVE:
                    float dx = e.getRawX() - rx, dy = e.getRawY() - ry;
                    if (!moved && Math.hypot(dx, dy) < slop) return true;
                    moved = true;
                    lp.x = sx + Math.round(dx);
                    lp.y = sy + Math.round(dy);
                    try { wm.updateViewLayout(root, lp); } catch (Exception ignored) {}
                    return true;
                case MotionEvent.ACTION_UP:
                    if (moved) { clamp(); prefs().edit().putInt("x", lp.x).putInt("y", lp.y).apply(); }
                    else if (done) { openApp(); }
                    else {
                        folded = !folded;
                        prefs().edit().putBoolean("folded", folded).apply();
                        render();
                        root.post(RideBarService.this::clamp);
                    }
                    return true;
                default:
                    return false;
            }
        }
    }

    /** keep the bar on screen (after a drag, a fold or a rotation) */
    private void clamp() {
        if (root == null || lp == null) return;
        DisplayMetrics dm = getResources().getDisplayMetrics();
        int w = root.getWidth(), h = root.getHeight();
        int x = Math.max(0, Math.min(lp.x, dm.widthPixels - w));
        int y = Math.max(0, Math.min(lp.y, dm.heightPixels - h));
        if (x != lp.x || y != lp.y) {
            lp.x = x; lp.y = y;
            try { wm.updateViewLayout(root, lp); } catch (Exception ignored) {}
        }
    }

    @Override
    public void onConfigurationChanged(Configuration c) {
        super.onConfigurationChanged(c);
        if (root != null) root.post(this::clamp);
    }

    private static int color(String hex, int fallback) {
        try { return Color.parseColor(hex); } catch (Exception e) { return fallback; }
    }

    private void render() {
        if (root == null) return;
        JSONObject s = state;
        int kc = color(s.optString("color"), 0xFF3B82F6);
        int zc = color(s.optString("zc"), Color.WHITE);
        ((GradientDrawable) root.getBackground()).setStroke(dp(1.5f), (kc & 0x00FFFFFF) | 0x99000000);

        if (done) {
            tPill.setVisibility(View.VISIBLE);
            full.setVisibility(View.GONE);
            tPill.setText("Ride done 🎉 Saved · tap for the summary");
            root.requestLayout();
            return;
        }
        String left = s.optString("left");
        boolean hasPw = s.has("pw") && !s.isNull("pw");
        if (folded) {
            tPill.setVisibility(View.VISIBLE);
            full.setVisibility(View.GONE);
            tPill.setText((s.optBoolean("paused") ? "⏸ " : "● ") + s.optInt("tg") + " W" + (left.isEmpty() ? "" : " · " + left));
            tPill.setTextColor(s.optBoolean("paused") ? 0xFFB4BCC8 : zc);
            root.requestLayout();
            return;
        }
        tPill.setVisibility(View.GONE);
        full.setVisibility(View.VISIBLE);
        tTarget.setText(String.valueOf(s.optInt("tg")));
        tTarget.setTextColor(zc);
        tStep.setText(s.optString("step"));
        String warn = s.optString("warn");
        String sub;
        if (!warn.isEmpty()) {
            sub = warn;
            tSub.setTextColor(0xFFF59E0B);
        } else {
            sub = "Power " + (hasPw ? s.optInt("pw") + " W" : "—");
            if (s.has("cad") && !s.isNull("cad")) sub += " · " + s.optInt("cad") + " rpm";
            if (s.optInt("hr") > 0) sub += " · ♥ " + s.optInt("hr");
            String next = s.optString("next");
            if (!next.isEmpty()) sub += "\n" + next;
            tSub.setTextColor(0xFFB4BCC8);
        }
        tSub.setText(sub);
        tLeft.setText(left.isEmpty() ? "—" : left);
        boolean biasable = s.has("bias") && !s.isNull("bias");
        int vis = biasable ? View.VISIBLE : View.GONE;
        bMinus.setVisibility(vis);
        bPlus.setVisibility(vis);
        ((View) tBias.getParent()).setVisibility(vis);
        if (biasable) {
            int b = s.optInt("bias");
            tBias.setText(b + "%");
            tBias.setTextColor(b == 100 ? Color.WHITE : kc);
            tPeak.setText(s.optString("peak"));
            bMinus.setAlpha(s.optBoolean("biasMin") ? 0.35f : 1f);
            bPlus.setAlpha(s.optBoolean("biasMax") ? 0.35f : 1f);
        }
        bLimit.setVisibility(s.optBoolean("limit") ? View.VISIBLE : View.GONE);
        boolean paused = s.optBoolean("paused");
        bPause.setText(paused ? "▶" : "❚❚");
        bPause.setOnClickListener(v -> control(paused ? "resume" : "pause"));
        ((GradientDrawable) bPause.getBackground()).setColor(paused ? kc : 0xFF2B313A);
        root.requestLayout();
    }
}
