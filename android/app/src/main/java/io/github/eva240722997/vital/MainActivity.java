package io.github.eva240722997.vital;

import android.os.Bundle;
import android.os.Environment;
import com.getcapacitor.BridgeActivity;
import java.io.File;

public class MainActivity extends BridgeActivity {
    @Override
    public void onCreate(Bundle savedInstanceState) {
        // in-app plugins must be registered before the bridge starts
        registerPlugin(KeepAwakePlugin.class);
        registerPlugin(RunTrackerPlugin.class);
        registerPlugin(RideBarPlugin.class);
        super.onCreate(savedInstanceState);
        cleanCameraTemp();
    }

    /**
     * Capacitor's camera capture (the file chooser's capture attribute) writes every
     * full-resolution photo to files/Pictures before launching the camera and never
     * deletes it; the app only ever uploads a downscaled copy. Left alone they pile up
     * (several MB each), so drop anything older than a day on each launch.
     */
    private void cleanCameraTemp() {
        try {
            File dir = getExternalFilesDir(Environment.DIRECTORY_PICTURES);
            if (dir == null) return;
            File[] files = dir.listFiles();
            if (files == null) return;
            long cutoff = System.currentTimeMillis() - 24L * 60 * 60 * 1000;
            for (File f : files) {
                if (f.isFile() && f.lastModified() < cutoff) f.delete();
            }
        } catch (Exception ignored) {
            // housekeeping only — never let it affect startup
        }
    }
}
