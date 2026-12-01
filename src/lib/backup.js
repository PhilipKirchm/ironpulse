// Backup-Datei erzeugen und auf dem Geraet speichern.
//  - Android (App): direkt in "Dokumente/IronPulse" (ab Android 11 ohne Berechtigung moeglich).
//    Klappt das nicht (z. B. aeltere Android-Versionen), oeffnet sich das Teilen-Menue zum Speichern.
//  - iOS (App): Datei erzeugen und ueber das Teilen-Menue in "Dateien" speichern.
//  - Browser (npm run dev): normaler Datei-Download.
import { Capacitor } from '@capacitor/core';
import { Filesystem, Directory, Encoding } from '@capacitor/filesystem';
import { Share } from '@capacitor/share';

const pad = (n) => String(n).padStart(2, '0');

export const backupFileName = (d = new Date()) =>
    `ironpulse-backup-${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}_${pad(d.getHours())}-${pad(d.getMinutes())}.json`;

export async function saveBackupFile(json) {
    const name = backupFileName();

    if (!Capacitor.isNativePlatform()) {
        const blob = new Blob([json], { type: 'application/json' });
        const url = URL.createObjectURL(blob);
        const a = document.createElement('a');
        a.href = url;
        a.download = name;
        document.body.appendChild(a);
        a.click();
        a.remove();
        setTimeout(() => URL.revokeObjectURL(url), 1000);
        return { method: 'browser', name };
    }

    if (Capacitor.getPlatform() === 'android') {
        try {
            const res = await Filesystem.writeFile({
                path: `IronPulse/${name}`,
                data: json,
                directory: Directory.Documents,
                encoding: Encoding.UTF8,
                recursive: true
            });
            return { method: 'documents', name, uri: res.uri, folder: 'Dokumente/IronPulse' };
        } catch (err) {
            console.warn('Direktes Speichern in Dokumente nicht moeglich, nutze Teilen-Menue:', err);
        }
    }

    const res = await Filesystem.writeFile({
        path: name,
        data: json,
        directory: Directory.Cache,
        encoding: Encoding.UTF8
    });
    await Share.share({ title: 'IronPulse Backup', files: [res.uri], dialogTitle: 'Backup speichern' });
    return { method: 'share', name };
}
