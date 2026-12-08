import AVFoundation
import Capacitor
import CoreLocation
import UIKit

/// GPS run recording for the run screen (run-ui.js) — the iOS twin of RunTrackerPlugin.java +
/// RunTrackerService.java, with the same JS contract (start / pause / resume / stop /
/// getState({ since }) / discard / openLocationSettings) and the same raw point format
/// [lat, lon, alt|null, acc, timeMs, segment]; run-core.js does the authoritative distance.
///
/// iOS keeps a When-In-Use app running with the screen locked as long as it started location
/// updates in the foreground with allowsBackgroundLocationUpdates (UIBackgroundModes: location;
/// the status bar shows the location pill), so there is no service and no "Always" permission.
/// The plugin keeps its own filtered distance for the voice cue, using the same rules as run-core.js
/// (accuracy ≤ 35 m, ≥ 5 m steps, ≤ 9 m/s on foot / 25 m/s on a bike). A run is announced every
/// km with its pace, a ride every 5 km with its average speed.
///
/// The run is checkpointed to Application Support/run-live.json every 20 s and whenever the app
/// leaves the foreground. iOS never relaunches an app it killed during a plain location session,
/// so a run that dies stays in the file and getState() hands it to JS as recovered: true. The
/// file is deleted only after JS has stored the run (discard()).
///
/// All run state is touched on the main queue only (CLLocationManager delivers there too).
@objc(RunTrackerPlugin)
public class RunTrackerPlugin: CAPPlugin, CAPBridgedPlugin, CLLocationManagerDelegate, AVSpeechSynthesizerDelegate {
    public let identifier = "RunTrackerPlugin"
    public let jsName = "RunTracker"
    public let pluginMethods: [CAPPluginMethod] = [
        CAPPluginMethod(name: "start", returnType: CAPPluginReturnPromise),
        CAPPluginMethod(name: "pause", returnType: CAPPluginReturnPromise),
        CAPPluginMethod(name: "resume", returnType: CAPPluginReturnPromise),
        CAPPluginMethod(name: "stop", returnType: CAPPluginReturnPromise),
        CAPPluginMethod(name: "getState", returnType: CAPPluginReturnPromise),
        CAPPluginMethod(name: "discard", returnType: CAPPluginReturnPromise),
        CAPPluginMethod(name: "openLocationSettings", returnType: CAPPluginReturnPromise),
    ]

    private static let maxAcc = 35.0, minStep = 5.0
    private static let checkpointName = "run-live.json"

    private struct Fix {
        let lat: Double, lon: Double, alt: Double, acc: Double
        let t: Int64
        let seg: Int
    }

    private lazy var manager: CLLocationManager = {
        let m = CLLocationManager()
        m.delegate = self
        m.activityType = .fitness
        m.desiredAccuracy = kCLLocationAccuracyBest
        m.distanceFilter = kCLDistanceFilterNone
        m.pausesLocationUpdatesAutomatically = false
        return m
    }()
    private let speech = AVSpeechSynthesizer()
    private var pendingStart: CAPPluginCall?

    private var points: [Fix] = []
    private var active = false, paused = false, voice = true, ride = false
    private var maxSpeed: Double { ride ? 25 : 9 }
    private var cueEveryKm: Int { ride ? 5 : 1 }
    private var startedAt: Int64 = 0, pausedAt: Int64 = 0, pausedTotal: Int64 = 0
    private var segment = 0
    private var distanceM = 0.0
    private var lastKept: Fix?
    private var lastKm = 0
    private var lastCheckpoint: Int64 = 0

    override public func load() {
        speech.delegate = self
        let nc = NotificationCenter.default
        nc.addObserver(self, selector: #selector(appLeaving), name: UIApplication.didEnterBackgroundNotification, object: nil)
        nc.addObserver(self, selector: #selector(appLeaving), name: UIApplication.willTerminateNotification, object: nil)
    }

    private static func now() -> Int64 { Int64(Date().timeIntervalSince1970 * 1000) }

    private var checkpointURL: URL {
        let dir = FileManager.default.urls(for: .applicationSupportDirectory, in: .userDomainMask)[0]
        try? FileManager.default.createDirectory(at: dir, withIntermediateDirectories: true)
        return dir.appendingPathComponent(Self.checkpointName)
    }

    /* ------------------------------ JS API ------------------------------ */

    @objc func start(_ call: CAPPluginCall) {
        // can block, so it is asked here on Capacitor's plugin queue rather than on main
        guard CLLocationManager.locationServicesEnabled() else {
            call.reject("GPS is off", "GPS_OFF")
            return
        }
        DispatchQueue.main.async {
            if self.active { call.resolve(self.state(since: 0)); return }
            switch self.manager.authorizationStatus {
            case .notDetermined:
                self.pendingStart = call
                self.manager.requestWhenInUseAuthorization()
            case .authorizedWhenInUse, .authorizedAlways:
                self.launch(call)
            default:
                call.reject("Location permission denied", "NO_PERMISSION")
            }
        }
    }

    public func locationManagerDidChangeAuthorization(_ manager: CLLocationManager) {
        guard let call = pendingStart else { return }
        switch manager.authorizationStatus {
        case .notDetermined:
            return   // also fires once when the manager is created, before the user answers
        case .authorizedWhenInUse, .authorizedAlways:
            pendingStart = nil
            launch(call)
        default:
            pendingStart = nil
            call.reject("Location permission denied", "NO_PERMISSION")
        }
    }

    private func launch(_ call: CAPPluginCall) {
        points.removeAll()
        startedAt = Self.now()
        pausedAt = 0; pausedTotal = 0; segment = 0; distanceM = 0
        paused = false
        lastKept = nil; lastKm = 0
        voice = call.getBool("voice", true)
        ride = call.getString("type") == "ride"
        // with Precise Location off, fixes are ~km wide and the filter drops them all: ask for a one-run upgrade
        if manager.accuracyAuthorization == .reducedAccuracy {
            manager.requestTemporaryFullAccuracyAuthorization(withPurposeKey: "run")
        }
        manager.allowsBackgroundLocationUpdates = true
        manager.showsBackgroundLocationIndicator = true
        manager.startUpdatingLocation()
        active = true
        checkpoint()
        call.resolve(state(since: 0))
    }

    @objc func pause(_ call: CAPPluginCall) {
        DispatchQueue.main.async {
            if self.active && !self.paused {
                self.paused = true
                self.pausedAt = Self.now()
                self.checkpoint()
            }
            call.resolve()
        }
    }

    @objc func resume(_ call: CAPPluginCall) {
        DispatchQueue.main.async {
            if self.active && self.paused {
                self.pausedTotal += Self.now() - self.pausedAt
                self.pausedAt = 0
                self.paused = false
                self.segment += 1
                self.lastKept = nil   // a pause never bridges distance
            }
            call.resolve()
        }
    }

    /// Stops recording and returns the whole run; the checkpoint stays until discard().
    @objc func stop(_ call: CAPPluginCall) {
        DispatchQueue.main.async {
            if self.active { self.finish() }
            call.resolve(self.state(since: 0))
        }
    }

    /// Live state + raw fixes from index `since`. When nothing is recording but a checkpoint is
    /// left over (the app was killed mid-run, or the run was never saved), it is returned with
    /// recovered: true so JS can offer to save it.
    @objc func getState(_ call: CAPPluginCall) {
        let since = call.getInt("since", 0)
        DispatchQueue.main.async {
            if self.active { call.resolve(self.state(since: since)); return }
            let url = self.checkpointURL
            if let data = try? Data(contentsOf: url) {
                if let dict = (try? JSONSerialization.jsonObject(with: data)) as? [String: Any],
                   var o = JSTypes.coerceDictionaryToJSObject(dict) {
                    o["active"] = false
                    o["recovered"] = true
                    call.resolve(o)
                    return
                }
                try? FileManager.default.removeItem(at: url)
            }
            call.resolve(["active": false])
        }
    }

    /// JS has stored the run (or thrown it away): forget the checkpoint and the buffer.
    @objc func discard(_ call: CAPPluginCall) {
        DispatchQueue.main.async {
            if !self.active {
                try? FileManager.default.removeItem(at: self.checkpointURL)
                self.points.removeAll()
            }
            call.resolve()
        }
    }

    /// iOS only lets an app open its own page in Settings; Location is listed there, and the
    /// global switch is under Privacy & Security.
    @objc func openLocationSettings(_ call: CAPPluginCall) {
        DispatchQueue.main.async {
            if let url = URL(string: UIApplication.openSettingsURLString) {
                UIApplication.shared.open(url)
            }
            call.resolve()
        }
    }

    /* ------------------------------ recording ------------------------------ */

    public func locationManager(_ manager: CLLocationManager, didUpdateLocations locations: [CLLocation]) {
        guard active, !paused else { return }
        for loc in locations {
            let acc = loc.horizontalAccuracy
            if acc < 0 || acc > Self.maxAcc { continue }
            let t = Int64(loc.timestamp.timeIntervalSince1970 * 1000)
            if t < startedAt { continue }   // iOS replays its last cached fix first; not part of this run
            let p = Fix(lat: loc.coordinate.latitude, lon: loc.coordinate.longitude,
                        alt: loc.verticalAccuracy >= 0 ? loc.altitude : .nan, acc: acc, t: t, seg: segment)
            points.append(p)
            guard let k = lastKept else { lastKept = p; continue }
            let d = CLLocation(latitude: k.lat, longitude: k.lon).distance(from: CLLocation(latitude: p.lat, longitude: p.lon))
            let dt = Double(p.t - k.t) / 1000
            if d < Self.minStep || dt <= 0 || d / dt > maxSpeed { continue }
            distanceM += d
            lastKept = p
            let km = Int(distanceM / 1000) / cueEveryKm * cueEveryKm
            if km > lastKm { lastKm = km; announceKm(km) }
        }
        if Self.now() - lastCheckpoint > 20000 { checkpoint() }
    }

    public func locationManager(_ manager: CLLocationManager, didFailWithError error: Error) {
        // kCLErrorLocationUnknown just means no fix yet; the manager keeps trying on its own
    }

    private func finish() {
        if paused { pausedTotal += Self.now() - pausedAt; pausedAt = 0; paused = false }
        active = false
        manager.stopUpdatingLocation()
        manager.allowsBackgroundLocationUpdates = false
        checkpoint()   // stop() still returns the points; the file waits for discard()
    }

    @objc private func appLeaving() {
        if active { checkpoint() }
    }

    private func movingMs() -> Int64 {
        let now = Self.now()
        return max(0, now - startedAt - pausedTotal - (paused ? now - pausedAt : 0))
    }

    /* ------------------------------ voice ------------------------------ */

    private static func plural(_ n: Int64, _ unit: String) -> String { "\(n) \(unit)\(n == 1 ? "" : "s")" }

    /// 3725 → "1 hour 2 minutes 5 seconds"; zero parts are left out ("5 minutes", not "5 minutes 0 seconds")
    private static func spokenDuration(_ sec: Int64) -> String {
        let h = sec / 3600, m = (sec % 3600) / 60, s = sec % 60
        var parts: [String] = []
        if h > 0 { parts.append(plural(h, "hour")) }
        if m > 0 { parts.append(plural(m, "minute")) }
        if s > 0 || parts.isEmpty { parts.append(plural(s, "second")) }
        return parts.joined(separator: " ")
    }

    /// "1 kilometer, 5 minutes 32 seconds, average pace 5:32 per kilometer"
    private func announceKm(_ km: Int) {
        guard voice else { return }
        let sec = movingMs() / 1000
        var text = "\(Self.plural(Int64(km), "kilometer")), \(Self.spokenDuration(sec)), "
        if ride {
            let kmh = sec > 0 ? (distanceM / 1000) / (Double(sec) / 3600) : 0
            text += "average speed \(String(format: "%.1f", kmh)) kilometers per hour"
        } else {
            let pace = distanceM > 0 ? Int64((Double(sec) / (distanceM / 1000)).rounded()) : 0
            text += "average pace \(pace / 60):\(String(format: "%02lld", pace % 60)) per kilometer"
        }
        // duck music / podcasts while the cue plays; UIBackgroundModes: audio lets it speak while locked
        let session = AVAudioSession.sharedInstance()
        try? session.setCategory(.playback, mode: .voicePrompt, options: [.duckOthers, .interruptSpokenAudioAndMixWithOthers])
        try? session.setActive(true)
        let u = AVSpeechUtterance(string: text)
        u.voice = AVSpeechSynthesisVoice(language: "en-US")
        speech.speak(u)
    }

    public func speechSynthesizer(_ synthesizer: AVSpeechSynthesizer, didFinish utterance: AVSpeechUtterance) {
        if !synthesizer.isSpeaking {
            let session = AVAudioSession.sharedInstance()
            try? session.setActive(false, options: .notifyOthersOnDeactivation)
            try? session.setCategory(.playback, options: [.mixWithOthers])   // back to the app default (AppDelegate)
        }
    }

    /* ------------------------------ state / checkpoint ------------------------------ */

    /// The run as a plain dictionary: timing + raw points from index `since`.
    private func stateDict(since: Int) -> [String: Any] {
        let from = max(0, min(since, points.count))
        let pts: [[Any]] = points[from...].map { p in
            [p.lat, p.lon, p.alt.isNaN ? NSNull() : p.alt, p.acc, p.t, p.seg]
        }
        return [
            "active": active, "paused": paused,
            "startedAt": startedAt, "pausedTotal": pausedTotal, "pausedAt": pausedAt,
            "segment": segment, "distanceM": distanceM, "movingMs": movingMs(), "voice": voice,
            "type": ride ? "ride" : "run",
            "count": points.count, "points": pts,
        ]
    }

    private func state(since: Int) -> JSObject {
        JSTypes.coerceDictionaryToJSObject(stateDict(since: since)) ?? ["active": active]
    }

    private func checkpoint() {
        lastCheckpoint = Self.now()
        guard let data = try? JSONSerialization.data(withJSONObject: stateDict(since: 0)) else { return }
        try? data.write(to: checkpointURL, options: .atomic)   // best effort; the in-memory run is intact
    }
}
