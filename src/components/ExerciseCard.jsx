
import { motion, AnimatePresence } from 'framer-motion';
import { Check, Repeat, Trash2, Trophy, MoreHorizontal, Plus, X, RotateCcw, Target } from 'lucide-react';
import { useState } from 'react';
import { MACHINE_MANUFACTURERS, muscleLabel, machineLabel, isAssisted } from '../data/exercises';
import { isMainSet, SET_TYPES, SET_TYPE_LABEL } from '../lib/progression';

const TYPE_STYLE = {
    normal: { background: 'transparent', color: 'var(--text-tertiary)' },
    warmup: { background: 'rgba(142, 142, 147, 0.25)', color: '#8e8e93' },
    drop: { background: 'rgba(255, 159, 10, 0.2)', color: '#ff9f0a' },
    failure: { background: 'rgba(255, 69, 58, 0.2)', color: 'var(--danger)' }
};

export const ExerciseCard = ({ exercise, onUpdateSets, sets = [], isEditing, onSwap, onRemove, pr, lastSession, note, onUpdateNote, machineSelection, onMachineChange, onSetCompleted, target, supersetBadge, supersetNextName }) => {
    const addSet = () => {
        onUpdateSets(exercise.id, [...sets, { weight: '', reps: '', done: false }]);
    };

    // Dropsatz: sofort im Anschluss, ca. 20 % leichter
    const assisted = isAssisted(exercise);

    const addDropSet = () => {
        const prev = [...sets].reverse().find(s => s.weight !== '' && s.weight !== undefined);
        const w = parseFloat(String(prev?.weight ?? '').replace(',', '.'));
        // Normal: ca. 20 % leichter. Gegengewicht: ca. 25 % MEHR Hilfe (= leichter)
        const dropW = assisted
            ? String(w > 0 ? Math.round((w * 1.25) / 2.5) * 2.5 : 10)
            : (w > 0 ? String(Math.round((w * 0.8) / 1.25) * 1.25) : '');
        onUpdateSets(exercise.id, [...sets, { weight: dropW, reps: '', done: false, type: 'drop' }]);
    };

    // Satztyp durchschalten: Normal, Aufwaermen, Dropsatz, Bis Versagen
    const cycleSetType = (index) => {
        const cur = sets[index]?.type || 'normal';
        const next = SET_TYPES[(SET_TYPES.indexOf(cur) + 1) % SET_TYPES.length];
        onUpdateSets(exercise.id, sets.map((s, i) => i === index ? { ...s, type: next } : s));
    };

    // Laufende Nummer nur fuer Arbeitssaetze
    const mainNumber = (idx) => sets.slice(0, idx + 1).filter(isMainSet).length;

    const updateSet = (index, field, value) => {
        const newSets = sets.map((s, i) => i === index ? { ...s, [field]: value } : s);
        onUpdateSets(exercise.id, newSets);
    };

    const toggleSet = (index) => {
        const willBeDone = !sets[index]?.done;
        const newSets = sets.map((s, i) => i === index ? { ...s, done: !s.done } : s);
        onUpdateSets(exercise.id, newSets);
        if (willBeDone && onSetCompleted) onSetCompleted(exercise.id, { nextIsDrop: sets[index + 1]?.type === 'drop' });
    }

    const removeSet = (index) => {
        const newSets = sets.filter((_, i) => i !== index);
        onUpdateSets(exercise.id, newSets);
    }

    const handleAutofillLastSession = () => {
        if (lastSession && lastSession.sets && lastSession.sets.length > 0) {
            const newSets = lastSession.sets.map(s => ({
                weight: String(s.weight),
                reps: String(s.reps),
                done: false,
                type: s.type || 'normal'
            }));
            onUpdateSets(exercise.id, newSets);
            if (lastSession.machine && onMachineChange && !lastSession.otherMachine) {
                onMachineChange(lastSession.machine);
            }
        }
    };

    return (
        <motion.div
            layout
            className="card"
            style={{ padding: '20px', marginBottom: '16px', position: 'relative' }}
        >
            <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'flex-start', marginBottom: '12px' }}>
                <div>
                    <h3 style={{ margin: 0, fontSize: '1.1rem', fontWeight: 600 }}>{exercise.name}</h3>
                    <span style={{ fontSize: '0.85rem', color: 'var(--text-secondary)' }}>{muscleLabel(exercise.muscle)}</span>
                    {supersetBadge && (
                        <span style={{ marginLeft: '8px', fontSize: '0.7rem', fontWeight: 700, color: '#bf5af2', background: 'rgba(191, 90, 242, 0.15)', padding: '2px 8px', borderRadius: '8px' }}>{supersetBadge}</span>
                    )}
                    {supersetNextName && (
                        <div style={{ fontSize: '0.75rem', color: '#bf5af2', marginTop: '4px' }}>Danach direkt weiter mit: {supersetNextName}</div>
                    )}
                </div>
                {(pr > 0 || (assisted && pr === 0)) && (
                    <div style={{ display: 'flex', alignItems: 'center', gap: '4px', background: 'rgba(255, 215, 0, 0.12)', color: '#FFD700', fontSize: '0.75rem', padding: '4px 10px', borderRadius: '6px', fontWeight: '700', border: '1px solid rgba(255, 215, 0, 0.3)' }}>
                        <Trophy size={13} /> {assisted ? `Bestwert: ${pr === 0 ? 'ohne Hilfe' : `${pr} kg Hilfe`}` : `PR: ${pr}kg`}{machineSelection && machineSelection !== 'Free Weights' ? ` · ${machineLabel(machineSelection)}` : ''}
                    </div>
                )}
            </div>

            {!isEditing && lastSession && lastSession.sets && lastSession.sets.length > 0 && (
                <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', background: 'rgba(10, 132, 255, 0.08)', border: '1px solid rgba(10, 132, 255, 0.2)', padding: '8px 12px', borderRadius: '8px', marginBottom: '12px', fontSize: '0.8rem', color: 'var(--text-secondary)' }}>
                    <div style={{ overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap', marginRight: '8px' }}>
                        <span style={{ color: lastSession.otherMachine ? '#ff9f0a' : 'var(--primary)', fontWeight: 600, marginRight: '4px' }}>
                            Letztes Mal{lastSession.machine && lastSession.machine !== 'Free Weights' ? ` (${machineLabel(lastSession.machine)}${lastSession.otherMachine ? ', anderes Gerät' : ''})` : (lastSession.otherMachine ? ' (anderes Gerät)' : '')}:
                        </span>
                        {lastSession.sets.map(s => `${s.weight}kg${assisted ? ' Hilfe' : ''}×${s.reps}`).join(' | ')}
                    </div>
                    <button
                        type="button"
                        onClick={handleAutofillLastSession}
                        style={{ background: 'var(--primary)', color: '#fff', border: 'none', borderRadius: '6px', padding: '4px 8px', fontSize: '0.75rem', fontWeight: 600, cursor: 'pointer', whiteSpace: 'nowrap', display: 'flex', alignItems: 'center', gap: '4px' }}
                    >
                        <RotateCcw size={12} /> Übernehmen
                    </button>
                </div>
            )}

            {!isEditing && target && (
                <div style={{ display: 'flex', alignItems: 'center', gap: '8px', background: 'rgba(48, 209, 88, 0.08)', border: '1px solid rgba(48, 209, 88, 0.25)', padding: '8px 12px', borderRadius: '8px', marginBottom: '12px', fontSize: '0.8rem', color: 'var(--text-secondary)' }}>
                    <Target size={14} color="var(--accent)" />
                    <span>
                        <span style={{ color: 'var(--accent)', fontWeight: 600 }}>Ziel heute:</span> {target.text}
                        {target.setCount ? ` · ${target.setCount} Sätze` : ''}
                        <span style={{ opacity: 0.7 }}> ({target.label})</span>
                    </span>
                </div>
            )}

            {isEditing ? (
                <div style={{ display: 'flex', gap: '8px' }}>
                    <button className="btn-secondary" style={{ flex: 1, display: 'flex', alignItems: 'center', justifyContent: 'center', gap: '6px' }} onClick={onSwap}>
                        <Repeat size={16} /> Tauschen
                    </button>
                    <button className="btn-secondary" style={{ flex: 1, background: 'rgba(255, 69, 58, 0.1)', color: 'var(--danger)', display: 'flex', alignItems: 'center', justifyContent: 'center', gap: '6px' }} onClick={onRemove}>
                        <Trash2 size={16} /> Entfernen
                    </button>
                </div>
            ) : (
                <div>
                    <div style={{ marginBottom: '12px' }}>
                        <label style={{ display: 'block', fontSize: '0.75rem', color: 'var(--text-secondary)', fontWeight: '600', marginBottom: '6px', textTransform: 'uppercase' }}>Gerät / Hersteller</label>
                        <select
                            value={machineSelection || 'Free Weights'}
                            onChange={(e) => onMachineChange && onMachineChange(e.target.value)}
                            style={{
                                width: '100%',
                                padding: '8px 12px',
                                background: 'var(--bg-card-highlight)',
                                border: '1px solid var(--border)',
                                borderRadius: '8px',
                                color: 'var(--text-primary)',
                                fontSize: '0.9rem',
                                cursor: 'pointer'
                            }}
                        >
                            {MACHINE_MANUFACTURERS.map(mfg => (
                                <option key={mfg} value={mfg}>{machineLabel(mfg)}</option>
                            ))}
                        </select>
                    </div>
                    {assisted && (
                        <div style={{ fontSize: '0.75rem', color: 'var(--text-secondary)', background: 'rgba(10, 132, 255, 0.08)', padding: '8px 10px', borderRadius: '8px', marginBottom: '10px' }}>
                            Gegengewicht-Gerät: Mehr Gewicht am Stapel macht die Übung leichter. Dein Ziel ist weniger Hilfe.
                        </div>
                    )}
                    <div style={{ display: 'grid', gridTemplateColumns: '30px 1fr 1fr 40px 30px', gap: '8px', marginBottom: '8px', fontSize: '0.75rem', color: 'var(--text-secondary)', fontWeight: 600, textTransform: 'uppercase' }}>
                        <span style={{ textAlign: 'center' }}>#</span>
                        <span>{assisted ? 'Hilfe (kg)' : 'kg'}</span>
                        <span>Wdh.</span>
                        <span style={{ textAlign: 'center' }}></span>
                        <span></span>
                    </div>
                    <AnimatePresence initial={false}>
                        {sets.map((set, i) => (
                            <motion.div
                                key={i}
                                initial={{ opacity: 0, height: 0 }}
                                animate={{ opacity: 1, height: 'auto' }}
                                exit={{ opacity: 0, height: 0, marginBottom: 0 }}
                                style={{ display: 'grid', gridTemplateColumns: '30px 1fr 1fr 40px 30px', gap: '8px', marginBottom: '8px', alignItems: 'center', overflow: 'hidden' }}
                            >
                                <button
                                    type="button"
                                    onClick={() => cycleSetType(i)}
                                    aria-label={`Satztyp ändern (aktuell: ${SET_TYPE_LABEL[set.type || 'normal']})`}
                                    style={{ ...TYPE_STYLE[set.type || 'normal'], border: 'none', borderRadius: '8px', height: '30px', width: '30px', fontWeight: 700, cursor: 'pointer', padding: 0 }}
                                >
                                    {set.type === 'warmup' ? 'W' : set.type === 'drop' ? 'D' : set.type === 'failure' ? 'F' : mainNumber(i)}
                                </button>
                                <input
                                    type="number"
                                    className="input-field"
                                    placeholder="-"
                                    value={set.weight}
                                    onChange={(e) => updateSet(i, 'weight', e.target.value)}
                                    style={{ padding: '8px', textAlign: 'center', background: set.done ? 'rgba(48, 209, 88, 0.1)' : 'var(--bg-card-highlight)' }}
                                />
                                <input
                                    type="number"
                                    className="input-field"
                                    placeholder="-"
                                    value={set.reps}
                                    onChange={(e) => updateSet(i, 'reps', e.target.value)}
                                    style={{ padding: '8px', textAlign: 'center', background: set.done ? 'rgba(48, 209, 88, 0.1)' : 'var(--bg-card-highlight)' }}
                                />
                                <motion.button
                                    whileTap={{ scale: 0.9 }}
                                    onClick={() => toggleSet(i)}
                                    style={{
                                        background: set.done ? 'var(--accent)' : 'var(--bg-card-highlight)',
                                        borderRadius: '8px',
                                        border: 'none',
                                        color: set.done ? '#000' : 'var(--text-tertiary)',
                                        display: 'flex', alignItems: 'center', justifyContent: 'center',
                                        cursor: 'pointer',
                                        height: '36px'
                                    }}
                                >
                                    <Check size={18} />
                                </motion.button>

                                <button
                                    onClick={() => removeSet(i)}
                                    style={{ background: 'transparent', border: 'none', color: 'var(--text-tertiary)', cursor: 'pointer', display: 'flex', justifyContent: 'center' }}
                                    aria-label="Satz entfernen"
                                >
                                    <X size={16} />
                                </button>
                            </motion.div>
                        ))}
                    </AnimatePresence>
                    <div style={{ display: 'flex', gap: '8px', marginTop: '4px' }}>
                        <button
                            onClick={addSet}
                            style={{ flex: 1, padding: '10px', background: 'transparent', color: 'var(--primary)', fontWeight: '600', border: 'none', cursor: 'pointer', fontSize: '0.9rem', display: 'flex', alignItems: 'center', justifyContent: 'center', gap: '6px' }}
                        >
                            <Plus size={16} /> Satz
                        </button>
                        <button
                            onClick={addDropSet}
                            style={{ flex: 1, padding: '10px', background: 'transparent', color: '#ff9f0a', fontWeight: '600', border: 'none', cursor: 'pointer', fontSize: '0.9rem', display: 'flex', alignItems: 'center', justifyContent: 'center', gap: '6px' }}
                        >
                            <Plus size={16} /> Dropsatz
                        </button>
                    </div>
                    <div style={{ fontSize: '0.7rem', color: 'var(--text-tertiary)', textAlign: 'center', marginTop: '2px' }}>
                        Tippe auf die Nummer: W = Aufwärmen, D = Dropsatz, F = bis Versagen
                    </div>

                    <div style={{ marginTop: '12px', borderTop: '1px solid var(--border)', paddingTop: '12px' }}>
                        <textarea
                            placeholder="Notizen hinzufügen…"
                            value={note || ''}
                            onChange={(e) => onUpdateNote && onUpdateNote(e.target.value)}
                            style={{ width: '100%', background: 'transparent', border: 'none', color: 'var(--text-secondary)', fontSize: '0.85rem', resize: 'none', outline: 'none', fontFamily: 'inherit' }}
                        />
                    </div>
                </div>
            )}
        </motion.div>
    );
};

