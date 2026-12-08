import UIKit
import Capacitor

/// The bridge controller Main.storyboard starts. In-app plugins (the iOS twins of
/// KeepAwakePlugin.java / RunTrackerPlugin.java) are not npm packages, so Capacitor's
/// generated plugin list never sees them; register them here, before the page loads.
class MainViewController: CAPBridgeViewController {
    override open func capacitorDidLoad() {
        bridge?.registerPluginInstance(KeepAwakePlugin())
        bridge?.registerPluginInstance(RunTrackerPlugin())
    }
}
