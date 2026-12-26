// Barcode scannen (Google ML Kit). Auf Android wird dafuer keine Kamera-Berechtigung gebraucht.
import { Capacitor } from '@capacitor/core';
import { BarcodeScanner } from '@capacitor-mlkit/barcode-scanning';

export const canScan = () => Capacitor.isNativePlatform();

/** Gibt { code } zurueck, { installing: true } wenn das Scanner-Modul erst installiert wird, sonst { code: null }. */
export async function scanBarcode() {
    if (!canScan()) return { code: null };
    if (Capacitor.getPlatform() === 'android') {
        const { available } = await BarcodeScanner.isGoogleBarcodeScannerModuleAvailable();
        if (!available) {
            await BarcodeScanner.installGoogleBarcodeScannerModule();
            return { installing: true, code: null };
        }
    }
    const { barcodes } = await BarcodeScanner.scan();
    return { code: barcodes && barcodes[0] ? barcodes[0].rawValue : null };
}
