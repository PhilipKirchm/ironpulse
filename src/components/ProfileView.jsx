import { useData } from '../hooks/useData';
import { motion } from 'framer-motion';
import { useState } from 'react';
import { User, LogOut, Shield, Download, Upload } from 'lucide-react';
import { saveBackupFile } from '../lib/backup';

export const ProfileView = () => {
    const { data, logoutUser, exportUserData, importUserData } = useData();
    const [message, setMessage] = useState(null); // { type: 'ok' | 'error', text }
    const [busy, setBusy] = useState(false);

    const show = (type, text) => setMessage({ type, text });

    const handleDownload = async () => {
        setBusy(true);
        setMessage(null);
        try {
            const res = await saveBackupFile(exportUserData());
            if (res.method === 'documents') show('ok', `Backup gespeichert: ${res.folder}/${res.name}`);
            else if (res.method === 'share') show('ok', 'Backup erstellt. Wähle im Menü, wo du die Datei speichern möchtest.');
            else show('ok', `Backup heruntergeladen: ${res.name}`);
        } catch (err) {
            if (/cancel/i.test(String(err?.message || err))) show('error', 'Speichern abgebrochen.');
            else show('error', 'Backup konnte nicht gespeichert werden. Bitte versuche es erneut.');
            console.error(err);
        } finally {
            setBusy(false);
        }
    };

    const runImport = (text) => {
        if (!window.confirm('Import ersetzt deine aktuellen Trainingsdaten. Fortfahren?')) return;
        const res = importUserData(text);
        if (res.ok) {
            show('ok', `${res.imported} Workouts importiert${res.skipped ? `, ${res.skipped} ungültige übersprungen` : ''}.`);
        } else {
            show('error', `Import fehlgeschlagen: ${res.error}`);
        }
    };

    const handleFile = async (e) => {
        const file = e.target.files?.[0];
        e.target.value = '';
        if (!file) return;
        try {
            runImport(await file.text());
        } catch {
            show('error', 'Die Datei konnte nicht gelesen werden.');
        }
    };

    return (
        <motion.div
            initial={{ opacity: 0 }} animate={{ opacity: 1 }} exit={{ opacity: 0 }}
            style={{ padding: '24px', paddingBottom: '100px' }}
        >
            <h1 className="title-lg" style={{ paddingTop: '40px' }}>Profil</h1>

            <div className="card" style={{ padding: '24px', marginTop: '24px', display: 'flex', flexDirection: 'column', alignItems: 'center', textAlign: 'center' }}>
                <div style={{ background: 'var(--bg-card-highlight)', width: 80, height: 80, borderRadius: '50%', display: 'flex', alignItems: 'center', justifyContent: 'center', marginBottom: '16px' }}>
                    <User size={40} color="var(--primary)" />
                </div>
                <h2 style={{ margin: '0 0 8px 0' }}>{data.user?.name || 'Sportler'}</h2>
                <div style={{ display: 'flex', alignItems: 'center', gap: '6px', color: 'var(--text-secondary)', fontSize: '0.9rem', marginBottom: '24px' }}>
                    <Shield size={16} /> Daten werden nur lokal auf diesem Gerät gespeichert
                </div>

                <div style={{ width: '100%', borderTop: '1px solid var(--border)', paddingTop: '24px', display: 'flex', flexDirection: 'column', gap: '12px' }}>
                    <div style={{ display: 'flex', justifyContent: 'space-between', padding: '8px 0' }}>
                        <span style={{ color: 'var(--text-secondary)' }}>Workouts insgesamt</span>
                        <span style={{ fontWeight: 'bold' }}>{(data.logs || []).length}</span>
                    </div>
                </div>
            </div>

            <div className="card" style={{ padding: '20px', marginTop: '24px' }}>
                <h3 style={{ margin: '0 0 6px 0' }}>Backup</h3>
                <p style={{ color: 'var(--text-secondary)', fontSize: '0.85rem', margin: '0 0 16px 0' }}>
                    Deine Daten liegen nur auf diesem Gerät. Sichere sie regelmäßig.
                </p>
                <div style={{ display: 'flex', flexDirection: 'column', gap: '10px' }}>
                    <button className="btn-secondary" onClick={handleDownload} disabled={busy} style={{ display: 'flex', alignItems: 'center', justifyContent: 'center', gap: '8px' }}>
                        <Download size={18} /> {busy ? 'Speichere…' : 'Backup herunterladen'}
                    </button>
                    <label className="btn-secondary" style={{ display: 'flex', alignItems: 'center', justifyContent: 'center', gap: '8px', cursor: 'pointer', textAlign: 'center' }}>
                        <Upload size={18} /> Backup-Datei importieren
                        <input type="file" onChange={handleFile} style={{ display: 'none' }} />
                    </label>
                    {message && (
                        <div style={{ fontSize: '0.85rem', color: message.type === 'ok' ? 'var(--accent)' : 'var(--danger)' }}>{message.text}</div>
                    )}
                </div>
            </div>

            <button 
                className="btn-secondary" 
                onClick={logoutUser} 
                style={{ width: '100%', marginTop: '24px', color: 'var(--danger)', background: 'rgba(255, 69, 58, 0.1)', display: 'flex', alignItems: 'center', justifyContent: 'center', gap: '8px' }}
            >
                <LogOut size={20} /> Abmelden
            </button>
        </motion.div>
    );
};
