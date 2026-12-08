// esbuild entry for public/vendor/ble.js (`npm run vendor:ble`): the Capacitor Bluetooth LE
// client as one browser script, loaded by ride-ble.js only inside the Android / iOS app
// (the web version talks to navigator.bluetooth directly).
import { BleClient } from '@capacitor-community/bluetooth-le';

window.VitalBle = { BleClient };
