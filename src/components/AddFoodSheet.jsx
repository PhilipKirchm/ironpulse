import { useEffect, useMemo, useState } from 'react';
import { motion } from 'framer-motion';
import { X, ScanBarcode, Search, Plus, ChevronLeft } from 'lucide-react';
import { useData } from '../hooks/useData';
import { MEALS, guessMeal, scaleNutrition, recentFoods, lookupBarcode, searchFoods } from '../lib/food';
import { scanBarcode, canScan } from '../lib/barcode';

const num = (v) => { const n = parseFloat(String(v ?? '').replace(',', '.')); return Number.isFinite(n) ? n : 0; };
const label = { display: 'flex', flexDirection: 'column', gap: 6, fontSize: '0.8rem', color: 'var(--text-secondary)' };
const chipBtn = (active) => ({
    padding: '8px 12px', borderRadius: 14, border: 'none', cursor: 'pointer', fontSize: '0.85rem', fontWeight: 600,
    background: active ? 'var(--primary)' : 'var(--bg-card-highlight)', color: active ? '#fff' : 'var(--text-secondary)'
});
const rowBtn = { width: '100%', textAlign: 'left', background: 'var(--bg-card-highlight)', border: '1px solid var(--border)', borderRadius: 12, padding: '10px 12px', cursor: 'pointer', color: 'var(--text-main)' };

const FoodRow = ({ f, onPick }) => (
    <button onClick={() => onPick(f)} style={rowBtn}>
        <div style={{ fontWeight: 600, fontSize: '0.9rem' }}>{f.name}{f.brand ? <span style={{ color: 'var(--text-tertiary)', fontWeight: 400 }}> · {f.brand}</span> : null}</div>
        <div style={{ fontSize: '0.75rem', color: 'var(--text-secondary)', marginTop: 2 }}>
            {f.per100.kcal} kcal · E {f.per100.protein} g · KH {f.per100.carbs} g · F {f.per100.fat} g (pro 100 g)
        </div>
    </button>
);

/** Lebensmittel hinzufuegen: suchen, Barcode scannen, zuletzt gegessen, eigene Lebensmittel oder manuell. */
export const AddFoodSheet = ({ dayKey, defaultMeal, onClose }) => {
    const { data, addFoodEntry, addCustomFood, cacheFood } = useData();
    const [view, setView] = useState('search'); // search | amount | manual
    const [query, setQuery] = useState('');
    const [results, setResults] = useState(null);
    const [busy, setBusy] = useState(false);
    const [msg, setMsg] = useState(null);
    const [food, setFood] = useState(null);
    const [grams, setGrams] = useState('100');
    const [meal, setMeal] = useState(defaultMeal || guessMeal());
    const [manual, setManual] = useState({ name: '', kcal: '', protein: '', carbs: '', fat: '', serving: '', barcode: '' });

    const recents = useMemo(() => recentFoods(data.food, 10), [data.food]);
    const customs = data.customFoods || [];

    useEffect(() => { setMsg(null); }, [view]);

    const pick = (f) => {
        setFood(f);
        setGrams(String(f.servingG || f.lastGrams || 100));
        setView('amount');
    };

    const findByCode = async (code) => {
        const clean = String(code).trim();
        const own = customs.find((f) => f.barcode === clean) || (data.foodCache || {})[clean];
        if (own) { pick(own); return; }
        setBusy(true);
        try {
            const f = await lookupBarcode(clean);
            if (f) { cacheFood(f); pick(f); }
            else { setManual((m) => ({ ...m, barcode: clean })); setMsg('Dieses Produkt ist nicht in der Datenbank. Du kannst es selbst anlegen, dann findet die App es beim nächsten Scan.'); setView('manual'); }
        } catch {
            setMsg('Keine Verbindung zur Datenbank. Prüfe dein Internet oder lege das Lebensmittel selbst an.');
        } finally { setBusy(false); }
    };

    const runSearch = async () => {
        const q = query.trim();
        if (!q) return;
        if (/^\d{8,14}$/.test(q)) { await findByCode(q); return; }
        setBusy(true); setMsg(null);
        try {
            const list = await searchFoods(q);
            setResults(list);
            if (list.length === 0) setMsg('Nichts gefunden. Versuche einen anderen Begriff oder lege das Lebensmittel selbst an.');
        } catch {
            setResults(null);
            setMsg('Die Suche ist gerade nicht möglich (keine Verbindung?). Deine zuletzt gegessenen und eigenen Lebensmittel funktionieren trotzdem.');
        } finally { setBusy(false); }
    };

    const scan = async () => {
        setMsg(null);
        try {
            const res = await scanBarcode();
            if (res.installing) { setMsg('Der Scanner wird gerade installiert. Tippe in ein paar Sekunden noch einmal auf Scannen.'); return; }
            if (res.code) await findByCode(res.code);
        } catch (err) {
            if (!/cancel/i.test(String(err && err.message))) setMsg('Scannen war nicht möglich. Du kannst die Nummer unter dem Barcode auch ins Suchfeld eingeben.');
        }
    };

    const saveManual = () => {
        const name = manual.name.trim();
        if (!name || !(num(manual.kcal) >= 0) || manual.kcal === '') return;
        const f = {
            id: `custom_${Date.now()}`, source: 'custom', barcode: manual.barcode || null, name, brand: '',
            per100: { kcal: Math.round(num(manual.kcal)), protein: num(manual.protein), carbs: num(manual.carbs), fat: num(manual.fat) },
            servingG: num(manual.serving) || null
        };
        addCustomFood(f);
        pick(f);
    };

    const amount = num(grams);
    const preview = food ? scaleNutrition(food.per100, amount) : null;

    const saveEntry = () => {
        if (!food || !(amount > 0)) return;
        addFoodEntry(dayKey, {
            id: `f_${Date.now()}`, ts: Date.now(), foodId: food.id, name: food.name, brand: food.brand || '',
            grams: amount, meal, per100: food.per100, servingG: food.servingG || null, ...preview
        });
        onClose();
    };

    return (
        <div onClick={onClose} style={{ position: 'fixed', inset: 0, background: 'rgba(0,0,0,0.7)', zIndex: 230, display: 'flex', alignItems: 'flex-end', justifyContent: 'center' }}>
            <motion.div
                initial={{ y: 40, opacity: 0 }} animate={{ y: 0, opacity: 1 }}
                onClick={(e) => e.stopPropagation()}
                style={{ width: 'min(500px, 100%)', boxSizing: 'border-box', background: 'var(--bg-card)', borderTopLeftRadius: 20, borderTopRightRadius: 20, padding: 20, paddingBottom: 'calc(20px + env(safe-area-inset-bottom, 0px))', maxHeight: '92vh', overflowY: 'auto' }}
            >
                <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', marginBottom: 14 }}>
                    {view !== 'search'
                        ? <button onClick={() => setView('search')} aria-label="Zurück" style={{ background: 'transparent', border: 'none', color: 'var(--primary)', cursor: 'pointer', display: 'flex', alignItems: 'center', gap: 4, padding: 0 }}><ChevronLeft size={20} /> Zurück</button>
                        : <h3 style={{ margin: 0 }}>Essen hinzufügen</h3>}
                    <button onClick={onClose} aria-label="Schließen" style={{ background: 'transparent', border: 'none', color: 'var(--text-secondary)', cursor: 'pointer', display: 'flex' }}><X size={22} /></button>
                </div>

                {msg && <div style={{ fontSize: '0.8rem', color: '#ff9f0a', background: 'rgba(255,159,10,0.1)', padding: '8px 10px', borderRadius: 8, marginBottom: 12 }}>{msg}</div>}

                {view === 'search' && (
                    <>
                        <div style={{ display: 'flex', gap: 8, marginBottom: 12 }}>
                            <input className="input-field" style={{ flex: 1 }} placeholder="Suchen oder Barcode-Nummer …" value={query}
                                onChange={(e) => setQuery(e.target.value)} onKeyDown={(e) => { if (e.key === 'Enter') runSearch(); }} />
                            <button className="btn-primary" onClick={runSearch} disabled={busy} aria-label="Suchen" style={{ padding: '0 14px' }}><Search size={18} /></button>
                        </div>
                        {canScan() && (
                            <button className="btn-secondary" onClick={scan} disabled={busy} style={{ width: '100%', display: 'flex', alignItems: 'center', justifyContent: 'center', gap: 8, marginBottom: 14 }}>
                                <ScanBarcode size={18} /> Barcode scannen
                            </button>
                        )}
                        {busy && <div style={{ fontSize: '0.85rem', color: 'var(--text-secondary)', marginBottom: 10 }}>Suche …</div>}

                        {results && results.length > 0 && (
                            <div style={{ display: 'flex', flexDirection: 'column', gap: 8, marginBottom: 16 }}>
                                <div style={{ fontSize: '0.75rem', fontWeight: 700, color: 'var(--text-tertiary)' }}>ERGEBNISSE (Open Food Facts)</div>
                                {results.map((f, i) => <FoodRow key={`${f.id}_${i}`} f={f} onPick={pick} />)}
                            </div>
                        )}
                        {!results && recents.length > 0 && (
                            <div style={{ display: 'flex', flexDirection: 'column', gap: 8, marginBottom: 16 }}>
                                <div style={{ fontSize: '0.75rem', fontWeight: 700, color: 'var(--text-tertiary)' }}>ZULETZT GEGESSEN</div>
                                {recents.map((f) => <FoodRow key={f.id} f={f} onPick={pick} />)}
                            </div>
                        )}
                        {!results && customs.length > 0 && (
                            <div style={{ display: 'flex', flexDirection: 'column', gap: 8, marginBottom: 16 }}>
                                <div style={{ fontSize: '0.75rem', fontWeight: 700, color: 'var(--text-tertiary)' }}>MEINE LEBENSMITTEL</div>
                                {customs.slice(0, 15).map((f) => <FoodRow key={f.id} f={f} onPick={pick} />)}
                            </div>
                        )}
                        <button className="btn-secondary" style={{ width: '100%', display: 'flex', alignItems: 'center', justifyContent: 'center', gap: 8 }} onClick={() => setView('manual')}>
                            <Plus size={18} /> Eigenes Lebensmittel anlegen
                        </button>
                    </>
                )}

                {view === 'manual' && (
                    <>
                        <h3 style={{ margin: '0 0 12px 0' }}>Eigenes Lebensmittel</h3>
                        <label style={{ ...label, marginBottom: 12 }}>Name
                            <input className="input-field" value={manual.name} onChange={(e) => setManual({ ...manual, name: e.target.value })} style={{ padding: 8 }} />
                        </label>
                        <div style={{ fontSize: '0.8rem', color: 'var(--text-secondary)', marginBottom: 8 }}>Nährwerte pro 100 g (steht auf der Packung):</div>
                        <div style={{ display: 'grid', gridTemplateColumns: '1fr 1fr', gap: 12, marginBottom: 12 }}>
                            {[['kcal', 'Kalorien (kcal)'], ['protein', 'Eiweiß (g)'], ['carbs', 'Kohlenhydrate (g)'], ['fat', 'Fett (g)']].map(([k, l]) => (
                                <label key={k} style={label}>{l}
                                    <input className="input-field" type="text" inputMode="decimal" value={manual[k]} onChange={(e) => setManual({ ...manual, [k]: e.target.value })} style={{ padding: 8 }} />
                                </label>
                            ))}
                        </div>
                        <label style={{ ...label, marginBottom: 16 }}>Portionsgröße in g (optional)
                            <input className="input-field" type="text" inputMode="decimal" value={manual.serving} onChange={(e) => setManual({ ...manual, serving: e.target.value })} style={{ padding: 8 }} />
                        </label>
                        <button className="btn-primary" style={{ width: '100%' }} onClick={saveManual} disabled={!manual.name.trim() || manual.kcal === ''}>Speichern und weiter</button>
                    </>
                )}

                {view === 'amount' && food && (
                    <>
                        <div style={{ fontWeight: 700, fontSize: '1.05rem' }}>{food.name}</div>
                        {food.brand && <div style={{ fontSize: '0.8rem', color: 'var(--text-tertiary)' }}>{food.brand}</div>}
                        <div style={{ fontSize: '0.78rem', color: 'var(--text-secondary)', margin: '6px 0 14px' }}>
                            Pro 100 g: {food.per100.kcal} kcal · Eiweiß {food.per100.protein} g · KH {food.per100.carbs} g · Fett {food.per100.fat} g
                        </div>
                        <label style={{ ...label, marginBottom: 10 }}>Menge (g oder ml)
                            <input className="input-field" type="text" inputMode="decimal" value={grams} onChange={(e) => setGrams(e.target.value)} style={{ padding: 10, fontSize: '1.1rem' }} />
                        </label>
                        <div style={{ display: 'flex', flexWrap: 'wrap', gap: 8, marginBottom: 14 }}>
                            {[50, 100, 150, 200, 250].map((g) => <button key={g} onClick={() => setGrams(String(g))} style={chipBtn(amount === g)}>{g}</button>)}
                            {food.servingG ? <button onClick={() => setGrams(String(food.servingG))} style={chipBtn(amount === food.servingG)}>1 Portion ({food.servingG})</button> : null}
                        </div>
                        <div style={{ background: 'var(--bg-card-highlight)', borderRadius: 12, padding: 12, marginBottom: 14 }}>
                            <div style={{ fontSize: '1.4rem', fontWeight: 800 }}>{preview.kcal} <span style={{ fontSize: '0.85rem', fontWeight: 500, color: 'var(--text-tertiary)' }}>kcal</span></div>
                            <div style={{ fontSize: '0.8rem', color: 'var(--text-secondary)', marginTop: 4 }}>Eiweiß {preview.protein} g · Kohlenhydrate {preview.carbs} g · Fett {preview.fat} g</div>
                        </div>
                        <div style={{ display: 'flex', flexWrap: 'wrap', gap: 8, marginBottom: 16 }}>
                            {MEALS.map((m) => <button key={m.id} onClick={() => setMeal(m.id)} style={chipBtn(meal === m.id)}>{m.label}</button>)}
                        </div>
                        <button className="btn-primary" style={{ width: '100%' }} disabled={!(amount > 0)} onClick={saveEntry}>Hinzufügen</button>
                    </>
                )}
            </motion.div>
        </div>
    );
};
