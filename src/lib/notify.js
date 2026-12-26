// Pausen-Benachrichtigung: meldet sich, wenn die Satzpause vorbei ist.
// Die Benachrichtigung erscheint auch auf der gekoppelten Smartwatch (Galaxy Wearable: Benachrichtigungen erlauben)
// und vibriert dort, auch wenn das Handy in der Tasche liegt oder der Bildschirm aus ist.
import { Capacitor } from '@capacitor/core';
import { LocalNotifications } from '@capacitor/local-notifications';

const ID = 4711;
const CHANNEL = 'rest-timer';
let channelReady = false;

export async function scheduleRestEnd(endAtMs, body) {
    if (!Capacitor.isNativePlatform()) return;
    try {
        let perm = await LocalNotifications.checkPermissions();
        if (perm.display !== 'granted') perm = await LocalNotifications.requestPermissions();
        if (perm.display !== 'granted') return;
        if (!channelReady && Capacitor.getPlatform() === 'android') {
            await LocalNotifications.createChannel({
                id: CHANNEL, name: 'Pausentimer', description: 'Meldet, wenn die Satzpause vorbei ist',
                importance: 5, visibility: 1, vibration: true
            });
            channelReady = true;
        }
        await LocalNotifications.cancel({ notifications: [{ id: ID }] });
        if (endAtMs <= Date.now() + 500) return;
        await LocalNotifications.schedule({
            notifications: [{
                id: ID, title: 'Pause vorbei', body, channelId: CHANNEL,
                schedule: { at: new Date(endAtMs), allowWhileIdle: true }
            }]
        });
    } catch (err) {
        console.warn('Pausen-Benachrichtigung nicht moeglich:', err);
    }
}

export async function cancelRestEnd() {
    if (!Capacitor.isNativePlatform()) return;
    try { await LocalNotifications.cancel({ notifications: [{ id: ID }] }); } catch { /* ignorieren */ }
}
