
import { useState, useEffect, useMemo, useRef, useCallback } from 'react';
import { RestTimer } from './RestTimer';
import { ElapsedTime } from './ElapsedTime';
import { FinishSheet } from './FinishSheet';
import { getSessionStats } from '../lib/watch';
import { scheduleRestEnd, cancelRestEnd } from '../lib/notify';
import { dateKey, readinessAdvice, wellnessScore, buildSessionPlan } from '../lib/progression';
import { ExerciseCard } from './ExerciseCard';
import { useData } from '../hooks/useData';
import { motion, AnimatePresence, Reorder, useDragControls } from 'framer-motion';
import { ChevronLeft, Edit2, Check, Search, X, Plus, Save, Moon, GripVertical, ChevronUp, ChevronDown, Repeat, Trash2, Link2, ClipboardList } from 'lucide-react';
import { MUSCLE_GROUPS, muscleLabel, typeLabel, machineLabel, isAssisted } from '../data/exercises';
import confetti from 'canvas-confetti';

// Supersaetze: verbundene Uebungen bekommen Gruppen-Buchstaben (A1, A2 ...) und den Namen der Folgeuebung
const computeSupersets = (exercises, links) => {
    const info = {};
    let group = 0;
    let i = 0;
    while (i < exercises.length) {
        const linked = i < exercises.length - 1 && links.includes(exercises[i].id);
        if (!linked) { i += 1; continue; }
        let j = i;
        while (j < exercises.length - 1 && links.includes(exercises[j].id)) j += 1;
        const letter = String.fromCharCode(65 + group);
        for (let k = i; k <= j; k++) {
            info[exercises[k].id] = { label: `Superset ${letter}${k - i + 1}`, nextName: k < j ? exercises[k + 1].name : null };
        }
        group += 1;
        i = j + 1;
    }
    return info;
};

// Kompakte Zeile zum Sortieren: Griff ziehen = Reihenfolge aendern
const iconBtn = (disabled) => ({
    background: 'var(--bg-card-highlight)', border: 'none', borderRadius: '8px', width: '30px', height: '32px',
    display: 'flex', alignItems: 'center', justifyContent: 'center', cursor: disabled ? 'default' : 'pointer',
    color: disabled ? 'var(--text-tertiary)' : 'var(--text-main)', opacity: disabled ? 0.4 : 1, flexShrink: 0, padding: 0
});

const EditRow = ({ exercise, index, count, onMove, onSwap, onRemove, onDragEnd, linked, canLink, onToggleLink }) => {
    const controls = useDragControls();
    return (
        <Reorder.Item
            value={exercise}
            as="div"
            dragListener={false}
            dragControls={controls}
            onDragEnd={onDragEnd}
            whileDrag={{ scale: 1.02, boxShadow: '0 10px 28px rgba(0,0,0,0.55)', zIndex: 5 }}
            style={{ position: 'relative', listStyle: 'none' }}
        >
            <div className="card" style={{ display: 'flex', alignItems: 'center', gap: '8px', padding: '10px 10px' }}>
                <div
                    onPointerDown={(e) => controls.start(e)}
                    aria-label="Zum Verschieben ziehen"
                    style={{ touchAction: 'none', cursor: 'grab', padding: '6px 2px', display: 'flex', color: 'var(--text-tertiary)', flexShrink: 0 }}
                >
                    <GripVertical size={24} />
                </div>
                <div style={{ flex: 1, minWidth: 0 }}>
                    <div style={{ fontWeight: 600, fontSize: '0.95rem', whiteSpace: 'nowrap', overflow: 'hidden', textOverflow: 'ellipsis' }}>{index + 1}. {exercise.name}</div>
                    <div style={{ fontSize: '0.75rem', color: 'var(--text-secondary)' }}>{muscleLabel(exercise.muscle)}</div>
                </div>
                <button type="button" aria-label="Nach oben" onClick={() => onMove(-1)} disabled={index === 0} style={iconBtn(index === 0)}><ChevronUp size={18} /></button>
                <button type="button" aria-label="Nach unten" onClick={() => onMove(1)} disabled={index === count - 1} style={iconBtn(index === count - 1)}><ChevronDown size={18} /></button>
                <button type="button" aria-label={linked ? 'Superset lösen' : 'Superset mit nächster Übung'} onClick={onToggleLink} disabled={!canLink} style={{ ...iconBtn(!canLink), ...(linked ? { background: 'rgba(191, 90, 242, 0.2)', color: '#bf5af2', opacity: 1 } : {}) }}><Link2 size={16} /></button>
                <button type="button" aria-label="Übung tauschen" onClick={onSwap} style={iconBtn(false)}><Repeat size={16} /></button>
                <button type="button" aria-label="Übung entfernen" onClick={onRemove} style={{ ...iconBtn(false), background: 'rgba(255, 69, 58, 0.12)', color: 'var(--danger)' }}><Trash2 size={16} /></button>
            </div>
        </Reorder.Item>
    );
};

export const WorkoutView = ({ planId, dayId, onFinish, onBack, editLog }) => {
    const { getExercisesForDay, customizeDay, saveWorkout, updateLog, data, addCustomExercise, getAllExercises, saveWorkoutDraft, clearWorkoutDraft, setMachineSelection, getMachineSelection, getLastLoggedSession, isDeloadWeek, bestsByExercise, getCycleInfo, getSupersetLinks, setSupersetLinks } = useData();
    const [exercises, setExercises] = useState([]);
    const [setsData, setSetsData] = useState({});
    const [notes, setNotes] = useState({}); // Stores notes per exerciseId
    const [machineSelections, setMachineSelections] = useState({}); // Stores machine per exerciseId
    const [isEditing, setIsEditing] = useState(false);
    const [isSaving, setIsSaving] = useState(false);
    const [startedAt, setStartedAt] = useState(() => Date.now());
    const [showFinish, setShowFinish] = useState(false);
    const [links, setLinks] = useState([]); // Uebungs-IDs, die mit der naechsten Uebung ein Superset bilden
    const [planOpen, setPlanOpen] = useState(true);

    // Pausentimer
    const [restDuration, setRestDuration] = useState(() => {
        try { return Number(localStorage.getItem('ironpulse_rest_seconds')) || 90; } catch { return 90; }
    });
    const [restEndAt, setRestEndAt] = useState(null);
    const draftRef = useRef(null);
    const exercisesRef = useRef([]);
    exercisesRef.current = exercises;

    const handleSetCompleted = (exId, meta = {}) => {
        if (editLog) return; // beim Bearbeiten alter Eintraege kein Timer
        if (meta.nextIsDrop) return; // Dropsatz folgt sofort, keine Pause
        const info = supersetInfo[exId];
        if (info && info.nextName) return; // Superset: Pause erst nach der letzten Uebung der Gruppe
        setRestEndAt(Date.now() + restDuration * 1000);
    };
    const handlePreset = (seconds) => {
        setRestDuration(seconds);
        try { localStorage.setItem('ironpulse_rest_seconds', String(seconds)); } catch { /* ignorieren */ }
        setRestEndAt(Date.now() + seconds * 1000);
    };
    const handleAdjust = (delta) => setRestEndAt(prev => (prev ? prev + delta * 1000 : prev));
    const closeTimer = useCallback(() => setRestEndAt(null), []);

    // Naechster offener Satz als Text fuer die Benachrichtigung (erscheint auch auf der Smartwatch)
    const nextSetHint = () => {
        for (const ex of exercises) {
            const sets = setsData[ex.id] || [];
            const idx = sets.findIndex(s => !s.done);
            if (idx !== -1) {
                const s = sets[idx];
                return `Weiter: ${ex.name}, Satz ${idx + 1}${s.weight ? ` (${s.weight} kg × ${s.reps || '?'})` : ''}`;
            }
        }
        return 'Alle Sätze erledigt. Training beenden?';
    };
    // Pausenende als Benachrichtigung planen (vibriert auch auf der Uhr, wenn das Handy in der Tasche liegt)
    useEffect(() => {
        if (restEndAt && !editLog) scheduleRestEnd(restEndAt, nextSetHint());
        else cancelRestEnd();
    // eslint-disable-next-line react-hooks/exhaustive-deps
    }, [restEndAt]);
    useEffect(() => () => { cancelRestEnd(); }, []);
    const [swappingId, setSwappingId] = useState(null); // ID or 'NEW'
    const [searchQuery, setSearchQuery] = useState('');

    // Custom Create Mode
    const [isCreating, setIsCreating] = useState(false);
    const [newExerciseName, setNewExerciseName] = useState('');
    const [newExerciseMuscle, setNewExerciseMuscle] = useState('Chest');
    const [newExerciseAssisted, setNewExerciseAssisted] = useState(false);

    // Load exercises (including custom ones)
    const allExercises = getAllExercises();

    useEffect(() => {
        if (editLog) {
            const loaded = editLog.exercises.map(ex => {
                const found = allExercises.find(e => e.id === ex.id);
                return found || { id: ex.id, name: ex.id.replace(/_/g, ' '), muscle: 'Other', type: 'Custom', substitutes: [] };
            });
            setExercises(loaded);

            const initialSets = {};
            const initialNotes = {};
            const initialMachines = {};
            editLog.exercises.forEach(ex => {
                initialSets[ex.id] = ex.sets.map(s => ({ ...s, done: true }));
                if (ex.note) initialNotes[ex.id] = ex.note;
                if (ex.machine) initialMachines[ex.id] = ex.machine;
            });
            setSetsData(initialSets);
            setNotes(initialNotes);
            setMachineSelections(initialMachines);
            setLinks(editLog.exercises.filter(ex => ex.linkedNext).map(ex => ex.id));
        } else {
            const draft = data.workoutDrafts?.[dayId];
            if (draft) {
                setExercises(draft.exercises);
                setSetsData(draft.setsData);
                setNotes(draft.notes || {});
                setMachineSelections(draft.machineSelections || {});
                setLinks(draft.links || []);
                // Trainingsstart aus dem Entwurf uebernehmen (nur wenn er nicht uralt ist)
                setStartedAt(draft.startedAt && Date.now() - draft.startedAt < 12 * 3600 * 1000 ? draft.startedAt : Date.now());
            } else {
                setStartedAt(Date.now());
                const loaded = getExercisesForDay(planId, dayId);
                setExercises(loaded);
                const savedLinks = getSupersetLinks(planId, dayId);
                setLinks(savedLinks);
                setNotes({});
                // Geraet je Uebung: zuletzt benutztes oder gemerktes
                const machines = {};
                loaded.forEach(ex => {
                    const lastSession = getLastLoggedSession(ex.id);
                    machines[ex.id] = lastSession?.machine || getMachineSelection(ex.id);
                });
                setMachineSelections(machines);
                // Plan fuer heute: Saetze, Wiederholungen und Gewicht je nach Zykluswoche, Wohlbefinden und letzter Einheit
                const cyc = getCycleInfo();
                const adv = readinessAdvice(wellnessScore((data.wellness || {})[dateKey(new Date())]));
                const plan = buildSessionPlan({
                    exercises: loaded, getLast: getLastLoggedSession, machineOf: (id) => machines[id],
                    cycle: cyc, factor: adv?.factor ?? 1, restSec: restDuration, linkedIds: savedLinks
                });
                setSetsData(prev => {
                    const next = { ...prev };
                    loaded.forEach(ex => {
                        if (!next[ex.id]) {
                            const item = plan.items[ex.id];
                            next[ex.id] = item && item.sets.length > 0
                                ? item.sets.map(s => ({ weight: s.weight, reps: s.reps, done: false, type: s.type }))
                                : [{ weight: '', reps: '', done: false }, { weight: '', reps: '', done: false }];
                        }
                    });
                    return next;
                });
            }
        }
    // eslint-disable-next-line react-hooks/exhaustive-deps
    }, [planId, dayId, editLog]);

    // Auto-save draft
    useEffect(() => {
        if (editLog || exercises.length === 0) return;
        draftRef.current = { exercises, setsData, notes, machineSelections, startedAt, links };
        const t = setTimeout(() => {
            if (draftRef.current) {
                saveWorkoutDraft(dayId, draftRef.current);
                draftRef.current = null;
            }
        }, 600);
        return () => clearTimeout(t);
    // eslint-disable-next-line react-hooks/exhaustive-deps
    }, [exercises, setsData, notes, machineSelections, startedAt, links, dayId, editLog]);

    // Beim Verlassen der Ansicht noch nicht gespeicherten Entwurf sichern
    useEffect(() => () => {
        if (draftRef.current) saveWorkoutDraft(dayId, draftRef.current);
    // eslint-disable-next-line react-hooks/exhaustive-deps
    }, []);

    const handleUpdateSets = (exId, newSets) => {
        setSetsData(prev => ({ ...prev, [exId]: newSets }));
    };

    const handleUpdateNote = (exId, note) => {
        setNotes(prev => ({ ...prev, [exId]: note }));
    };

    const handleMachineChange = (exId, manufacturer) => {
        setMachineSelections(prev => ({ ...prev, [exId]: manufacturer }));
        setMachineSelection(exId, manufacturer);
    };

    const handleFinish = (extra = {}) => {
        if (isSaving) return; // verhindert doppeltes Speichern
        setIsSaving(true);
        draftRef.current = null; // kein Entwurf mehr nach dem Speichern
        setRestEndAt(null);
        const payloadExercises = exercises.map(ex => ({
            id: ex.id,
            // Koerpergewichtsuebungen: leeres Gewicht wird als 0 kg gespeichert statt verworfen
            sets: (setsData[ex.id] || [])
                .filter(s => s.done && s.reps)
                .map(s => ({ ...s, weight: s.weight === '' || s.weight == null ? '0' : s.weight })),
            note: notes[ex.id] || '',
            machine: machineSelections[ex.id] || 'Free Weights',
            assisted: isAssisted(ex),
            bw: parseFloat(String(data.goals?.currentBodyweight || '').replace(',', '.')) || null,
            linkedNext: supersetInfo[ex.id] ? Boolean(supersetInfo[ex.id].nextName) : false
        }));

        if (editLog) {
            const updatedLog = {
                ...editLog,
                exercises: payloadExercises
            };
            updateLog(editLog.date, updatedLog);
            
            confetti({
                particleCount: 150,
                spread: 70,
                origin: { y: 0.6 },
                colors: ['#0a84ff', '#30d158', '#ffffff']
            });

            setTimeout(() => {
                onFinish();
            }, 1000);
            return;
        }

        const endedAt = Date.now();
        const durationSec = Math.max(1, Math.round(extra.durationMin ? extra.durationMin * 60 : (endedAt - startedAt) / 1000));
        const log = {
            date: new Date(endedAt).toISOString(),
            planId,
            dayId,
            exercises: payloadExercises,
            startedAt: new Date(startedAt).toISOString(),
            endedAt: new Date(endedAt).toISOString(),
            durationSec,
            rpe: extra.rpe ?? null
        };
        saveWorkout(log);
        clearWorkoutDraft(dayId);
        // Pulsdaten der Uhr nachtragen, falls sie schon synchronisiert wurden (sonst spaeter im Kalender)
        getSessionStats(log.startedAt, log.endedAt).then(stats => { if (stats) updateLog(log.date, { ...log, ...stats }); }).catch(() => {});
        // Naechstes Mal startet dieser Trainingstag mit genau diesen Uebungen
        customizeDay(planId, dayId, exercises.map(e => e.id));
        setSupersetLinks(planId, dayId, links);
        setShowFinish(false);

        confetti({
            particleCount: 150,
            spread: 70,
            origin: { y: 0.6 },
            colors: ['#0a84ff', '#30d158', '#ffffff']
        });

        // Delay returning to dashboard to show confetti
        setTimeout(() => {
            onFinish();
        }, 2500);
    };

    const handleRemove = (exId) => {
        const newIds = exercises.filter(e => e.id !== exId).map(e => e.id);
        if (!editLog) customizeDay(planId, dayId, newIds); // alte Eintraege aendern den Plan nicht
        setExercises(prev => prev.filter(e => e.id !== exId));
    };

    // Reihenfolge der Uebungen aendern (Drag-and-drop oder Pfeile) und fuer das naechste Mal merken
    const handleReorder = (newOrder) => setExercises(newOrder);
    const commitOrder = () => {
        if (!editLog) customizeDay(planId, dayId, exercisesRef.current.map(e => e.id));
    };
    const moveExercise = (index, dir) => {
        const target = index + dir;
        if (target < 0 || target >= exercises.length) return;
        const next = [...exercises];
        [next[index], next[target]] = [next[target], next[index]];
        setExercises(next);
        if (!editLog) customizeDay(planId, dayId, next.map(e => e.id));
    };

    const toggleLink = (exId) => {
        const next = links.includes(exId) ? links.filter(id => id !== exId) : [...links, exId];
        setLinks(next);
        if (!editLog) setSupersetLinks(planId, dayId, next);
    };

    const handleSwap = (exId) => {
        setSwappingId(exId);
        setSearchQuery('');
        setIsCreating(false);
    };

    const handleAddExercise = () => {
        setSwappingId('NEW');
        setSearchQuery('');
        setIsCreating(false);
    }

    const handleCreateCustom = () => {
        if (!newExerciseName.trim()) return;
        const newEx = addCustomExercise(newExerciseName.trim(), newExerciseMuscle, newExerciseAssisted);
        setNewExerciseAssisted(false);

        // Objekt direkt uebergeben: allExercises kennt die neue Uebung erst nach dem naechsten Render
        commitSwapOrAdd(newEx);
        setIsCreating(false);
        setNewExerciseName('');
    }

    const commitSwapOrAdd = (target) => {
        // target: Uebungs-Objekt (oder ID aus der Suchliste)
        const newEx = typeof target === 'string' ? allExercises.find(e => e.id === target) : target;
        if (!newEx) return;
        const newId = newEx.id;
        if (swappingId === 'NEW') {
            // Add new
            if (exercises.find(e => e.id === newId)) { setSwappingId(null); return; } // Anti-Duplikat

            const newExercises = [...exercises, newEx];
            const newIds = newExercises.map(e => e.id);
            if (!editLog) customizeDay(planId, dayId, newIds);
            setExercises(newExercises);

            setSetsData(prev => ({
                ...prev,
                [newId]: [{ weight: '', reps: '', done: false }, { weight: '', reps: '', done: false }]
            }));

        } else {
            // Swap
            const idx = exercises.findIndex(e => e.id === swappingId);
            if (idx === -1) return;
            if (exercises.some(e => e.id === newId && e.id !== swappingId)) { setSwappingId(null); return; } // Anti-Duplikat

            const newExercises = [...exercises];
            newExercises[idx] = newEx;

            const newIds = newExercises.map(e => e.id);
            if (!editLog) customizeDay(planId, dayId, newIds);
            setExercises(newExercises);

            setSetsData(prev => {
                const next = { ...prev };
                delete next[swappingId];
                next[newId] = [{ weight: '', reps: '', done: false }, { weight: '', reps: '', done: false }];
                return next;
            });
        }

        setSwappingId(null);
    }

    // Filter exercises for search
    const filteredExercises = useMemo(() => {
        if (!swappingId) return [];

        let results = allExercises;
        if (swappingId !== 'NEW') {
            results = results.filter(e => e.id !== swappingId);
        }

        if (searchQuery.trim()) {
            const q = searchQuery.toLowerCase();
            results = results.filter(e => e.name.toLowerCase().includes(q) || e.muscle.toLowerCase().includes(q));
        } else {
            if (swappingId !== 'NEW') {
                const currentEx = exercises.find(e => e.id === swappingId);
                if (currentEx) {
                    results = results.filter(e => e.muscle === currentEx.muscle);
                }
            }
        }
        return results;
    }, [swappingId, searchQuery, exercises, allExercises]);

    const currentSwapExercise = swappingId === 'NEW' ? null : exercises.find(e => e.id === swappingId);

    // Empfehlungen: Deload-Woche bzw. Wohlbefinden von heute
    const wellnessToday = (data.wellness || {})[dateKey(new Date())];
    const advice = readinessAdvice(wellnessScore(wellnessToday));
    const deload = isDeloadWeek();
    const banner = editLog ? null : deload
        ? { color: 'var(--accent)', title: 'Deload-Woche', text: 'Ca. 40 % weniger Sätze, Gewicht ca. 10 % leichter, RPE höchstens 6.' }
        : (advice && advice.level !== 'good'
            ? { color: advice.level === 'low' ? 'var(--danger)' : '#ff9f0a', title: advice.title, text: advice.text }
            : null);
    const cycle = getCycleInfo();
    const supersetInfo = computeSupersets(exercises, links);
    const sessionPlan = useMemo(() => {
        if (editLog || exercises.length === 0) return null;
        return buildSessionPlan({
            exercises, getLast: getLastLoggedSession, machineOf: (id) => machineSelections[id] || 'Free Weights',
            cycle, factor: advice?.factor ?? 1, restSec: restDuration, linkedIds: links
        });
    // eslint-disable-next-line react-hooks/exhaustive-deps
    }, [exercises, machineSelections, links, cycle.week, cycle.isDeload, advice?.factor, restDuration, data.logs, editLog]);

    return (
        <motion.div
            initial={{ opacity: 0, x: 20 }} animate={{ opacity: 1, x: 0 }}
            className="scroll-container"
            style={{ height: '100%', padding: '20px', paddingBottom: restEndAt ? 'calc(190px + env(safe-area-inset-bottom, 20px))' : 'calc(100px + env(safe-area-inset-bottom, 20px))', boxSizing: 'border-box' }}
        >
            <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', marginBottom: '24px', marginTop: '10px' }}>
                <button onClick={onBack} style={{ background: 'transparent', border: 'none', color: 'var(--primary)', display: 'flex', alignItems: 'center', cursor: 'pointer', fontSize: '1rem', fontWeight: 500 }}>
                    <ChevronLeft size={20} /> Zurück
                </button>
                <div style={{ textAlign: 'center' }}>
                    <h2 style={{ margin: 0, fontSize: '1.2rem', fontWeight: 600 }}>Aktives Training</h2>
                    {!editLog && <div style={{ marginTop: 4 }}><ElapsedTime startedAt={startedAt} /></div>}
                    {editLog && editLog.durationSec > 0 && (
                        <div style={{ marginTop: 4, fontSize: '0.8rem', color: 'var(--text-secondary)' }}>
                            {Math.round(editLog.durationSec / 60)} min{editLog.rpe ? ` · RPE ${editLog.rpe}` : ''}
                        </div>
                    )}
                </div>
                <button
                    onClick={() => setIsEditing(!isEditing)}
                    style={{ background: isEditing ? 'var(--primary)' : 'rgba(255,255,255,0.1)', color: isEditing ? 'white' : 'var(--text-main)', border: 'none', padding: '8px 12px', borderRadius: '20px', cursor: 'pointer', display: 'flex', alignItems: 'center', gap: '6px' }}
                >
                    {isEditing ? <Check size={16} /> : <Edit2 size={16} />}
                    {isEditing ? 'Fertig' : 'Bearbeiten'}
                </button>
            </div>

            {banner && (
                <div className="card" style={{ padding: 14, marginBottom: 16, borderLeft: `4px solid ${banner.color}` }}>
                    <div style={{ fontWeight: 700, fontSize: '0.9rem' }}>{banner.title}</div>
                    <div style={{ color: 'var(--text-secondary)', fontSize: '0.8rem', marginTop: 4 }}>{banner.text}</div>
                </div>
            )}

            {sessionPlan && !isEditing && (
                <div className="card" style={{ padding: 16, marginBottom: 16 }}>
                    <button
                        onClick={() => setPlanOpen(!planOpen)}
                        style={{ width: '100%', background: 'transparent', border: 'none', color: 'var(--text-main)', padding: 0, cursor: 'pointer', textAlign: 'left' }}
                    >
                        <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center' }}>
                            <span style={{ fontWeight: 700, display: 'flex', alignItems: 'center', gap: 8 }}>
                                <ClipboardList size={18} color="var(--primary)" /> Dein Plan für heute
                            </span>
                            <span style={{ fontSize: '0.75rem', color: 'var(--text-tertiary)' }}>{planOpen ? 'Einklappen' : 'Anzeigen'}</span>
                        </div>
                        <div style={{ fontSize: '0.8rem', color: 'var(--text-secondary)', marginTop: 6 }}>
                            Woche {cycle.week}/{cycle.length} · {sessionPlan.phase.title} · Ziel-RPE {sessionPlan.phase.rpe} · {sessionPlan.totalSets} Arbeitssätze · ca. {sessionPlan.estMinutes} min
                        </div>
                    </button>
                    {planOpen && (
                        <div style={{ marginTop: 12, display: 'flex', flexDirection: 'column', gap: 8 }}>
                            {exercises.map((ex, i) => (
                                <div key={ex.id} style={{ fontSize: '0.85rem' }}>
                                    <span style={{ color: 'var(--text-tertiary)' }}>{i + 1}.</span> <b style={{ fontWeight: 600 }}>{ex.name}</b>
                                    {supersetInfo[ex.id] && <span style={{ color: '#bf5af2', fontSize: '0.7rem', marginLeft: 6 }}>{supersetInfo[ex.id].label}</span>}
                                    <div style={{ color: 'var(--text-secondary)', marginLeft: 18 }}>{sessionPlan.items[ex.id]?.text}</div>
                                </div>
                            ))}
                            <div style={{ fontSize: '0.75rem', color: 'var(--text-tertiary)' }}>{sessionPlan.phase.note} Die Sätze sind unten schon vorausgefüllt, du kannst alles anpassen.</div>
                        </div>
                    )}
                </div>
            )}

            <div style={{ display: 'flex', flexDirection: 'column', gap: '16px' }}>
                {isEditing ? (
                    <>
                        <div style={{ fontSize: '0.8rem', color: 'var(--text-secondary)' }}>
                            Ziehe die Übungen am Griff in die gewünschte Reihenfolge oder nutze die Pfeile.
                        </div>
                        <Reorder.Group axis="y" values={exercises} onReorder={handleReorder} as="div" style={{ display: 'flex', flexDirection: 'column', gap: '10px', padding: 0, margin: 0 }}>
                            {exercises.map((ex, i) => (
                                <EditRow
                                    key={ex.id}
                                    exercise={ex}
                                    index={i}
                                    count={exercises.length}
                                    onMove={(d) => moveExercise(i, d)}
                                    onSwap={() => handleSwap(ex.id)}
                                    onRemove={() => handleRemove(ex.id)}
                                    linked={Boolean(supersetInfo[ex.id]?.nextName)}
                                    canLink={i < exercises.length - 1}
                                    onToggleLink={() => toggleLink(ex.id)}
                                    onDragEnd={commitOrder}
                                />
                            ))}
                        </Reorder.Group>
                    </>
                ) : exercises.map((ex, i) => (
                    <ExerciseCard
                        key={`${ex.id}-${i}`}
                        exercise={ex}
                        sets={setsData[ex.id]}
                        onUpdateSets={handleUpdateSets}
                        note={notes[ex.id] || ''}
                        onUpdateNote={(val) => handleUpdateNote(ex.id, val)}
                        isEditing={isEditing}
                        onRemove={() => handleRemove(ex.id)}
                        onSwap={() => handleSwap(ex.id)}
                        pr={bestsByExercise[ex.id]?.byMachine?.[machineSelections[ex.id] || 'Free Weights']}
                        lastSession={getLastLoggedSession(ex.id, machineSelections[ex.id] || 'Free Weights')}
                        machineSelection={machineSelections[ex.id]}
                        onMachineChange={(mfg) => handleMachineChange(ex.id, mfg)}
                        onSetCompleted={handleSetCompleted}
                        target={sessionPlan ? sessionPlan.items[ex.id] : null}
                        supersetBadge={supersetInfo[ex.id]?.label}
                        supersetNextName={supersetInfo[ex.id]?.nextName}
                    />
                ))}
                {exercises.length === 0 && (
                    <div className="card" style={{ padding: '32px 20px', textAlign: 'center', margin: '10px 0' }}>
                        <Moon size={36} color="var(--primary)" style={{ marginBottom: 12 }} />
                        <h3 style={{ margin: '0 0 8px 0', fontSize: '1.2rem' }}>Ruhetag oder keine Übungen</h3>
                        <p style={{ color: 'var(--text-secondary)', fontSize: '0.88rem', margin: 0 }}>
                            Für diesen Tag sind noch keine Übungen eingetragen. Du kannst unten neue Übungen hinzufügen.
                        </p>
                    </div>
                )}
            </div>

            {/* Add Exercise Button */}
            <button
                onClick={handleAddExercise}
                className="card"
                style={{ width: '100%', marginTop: '16px', padding: '16px', border: '2px dashed var(--border)', background: 'transparent', color: 'var(--text-secondary)', display: 'flex', alignItems: 'center', justifyContent: 'center', gap: '8px', cursor: 'pointer' }}
            >
                <Plus /> Übung hinzufügen
            </button>

            {!isEditing && (
                <div style={{ padding: '40px 0 20px 0', display: 'flex', justifyContent: 'center', width: '100%' }}>
                    <motion.button
                        whileTap={{ scale: 0.98 }}
                        className="btn-primary"
                        style={{ width: '100%', maxWidth: '500px' }}
                        onClick={() => (editLog ? handleFinish() : setShowFinish(true))}
                        disabled={isSaving}
                    >
                        {editLog ? 'Änderung speichern' : 'Training beenden'}
                    </motion.button>
                </div>
            )}

            {showFinish && (
                <FinishSheet
                    durationMin={Math.max(1, (Date.now() - startedAt) / 60000)}
                    saving={isSaving}
                    onConfirm={handleFinish}
                    onCancel={() => setShowFinish(false)}
                />
            )}

            {restEndAt && !isSaving && !showFinish && (
                <RestTimer
                    endAt={restEndAt}
                    duration={restDuration}
                    onAdjust={handleAdjust}
                    onPreset={handlePreset}
                    onClose={closeTimer}
                />
            )}

            {/* Universal Search Modal (Add/Swap) */}
            <AnimatePresence>
                {swappingId && (
                    <motion.div
                        initial={{ y: '100%' }} animate={{ y: 0 }} exit={{ y: '100%' }} transition={{ type: 'spring', damping: 25, stiffness: 200 }}
                        style={{ position: 'fixed', top: 0, left: 0, width: '100%', height: '100%', background: 'var(--bg-main)', zIndex: 100, display: 'flex', flexDirection: 'column' }}
                    >
                        <div style={{ padding: '20px', paddingTop: 'max(20px, env(safe-area-inset-top))', borderBottom: '1px solid var(--border)', display: 'flex', alignItems: 'center', gap: '12px' }}>
                            <div style={{ position: 'relative', flex: 1 }}>
                                <Search size={18} style={{ position: 'absolute', left: '12px', top: '50%', transform: 'translateY(-50%)', color: 'var(--text-tertiary)' }} />
                                <input
                                    autoFocus
                                    className="input-field"
                                    style={{ paddingLeft: '40px' }}
                                    placeholder={isCreating ? "Name der neuen Übung" : "Übung suchen…"}
                                    value={isCreating ? newExerciseName : searchQuery}
                                    onChange={(e) => isCreating ? setNewExerciseName(e.target.value) : setSearchQuery(e.target.value)}
                                />
                            </div>
                            <button onClick={() => setSwappingId(null)} style={{ background: 'transparent', border: 'none', color: 'var(--primary)', fontWeight: 600, cursor: 'pointer' }}>Abbrechen</button>
                        </div>

                        {isCreating ? (
                            <div style={{ padding: '20px' }}>
                                <div style={{ marginBottom: '16px', color: 'var(--text-secondary)' }}>Muskelgruppe</div>
                                <div style={{ display: 'flex', flexWrap: 'wrap', gap: '8px', marginBottom: '24px' }}>
                                    {MUSCLE_GROUPS.map(m => (
                                        <button
                                            key={m}
                                            onClick={() => setNewExerciseMuscle(m)}
                                            style={{
                                                padding: '8px 16px',
                                                borderRadius: '20px',
                                                border: 'none',
                                                background: newExerciseMuscle === m ? 'var(--primary)' : 'var(--bg-card-highlight)',
                                                color: 'white',
                                                fontWeight: 500
                                            }}
                                        >
                                            {muscleLabel(m)}
                                        </button>
                                    ))}
                                </div>
                                <label style={{ display: 'flex', alignItems: 'flex-start', gap: '10px', marginBottom: '24px', color: 'var(--text-secondary)', fontSize: '0.9rem', cursor: 'pointer' }}>
                                    <input type="checkbox" checked={newExerciseAssisted} onChange={(e) => setNewExerciseAssisted(e.target.checked)} style={{ marginTop: '3px' }} />
                                    <span>Gegengewicht-Gerät (Assisted): Mehr Gewicht am Stapel macht die Übung leichter, zum Beispiel unterstützte Klimmzüge.</span>
                                </label>
                                <button
                                    className="btn-primary"
                                    style={{ width: '100%' }}
                                    onClick={handleCreateCustom}
                                >
                                    <Save size={18} /> Speichern & hinzufügen
                                </button>
                            </div>
                        ) : (
                            <div style={{ flex: 1, overflowY: 'auto', padding: '0 20px 20px 20px', paddingBottom: 'calc(20px + env(safe-area-inset-bottom, 20px))' }}>
                                {searchQuery && (
                                    <button
                                        onClick={() => { setIsCreating(true); setNewExerciseName(searchQuery); }}
                                        className="card"
                                        style={{ width: '100%', padding: '16px', marginBottom: '16px', display: 'flex', alignItems: 'center', gap: '12px', background: 'rgba(10, 132, 255, 0.1)', border: '1px solid var(--primary)', color: 'var(--primary)', fontWeight: 600, cursor: 'pointer' }}
                                    >
                                        <Plus size={20} /> „{searchQuery}“ erstellen
                                    </button>
                                )}

                                <div style={{ padding: '16px 0', fontSize: '0.85rem', color: 'var(--text-secondary)', fontWeight: 600 }}>
                                    {searchQuery ? 'SUCHERGEBNISSE' : (currentSwapExercise ? `VORSCHLÄGE (${muscleLabel(currentSwapExercise?.muscle).toUpperCase()})` : 'ALLE ÜBUNGEN')}
                                </div>
                                <div style={{ display: 'grid', gap: '8px' }}>
                                    {filteredExercises.map(ex => (
                                        <button
                                            key={ex.id}
                                            className="card"
                                            style={{ width: '100%', textAlign: 'left', padding: '16px', color: 'var(--text-main)', border: 'none', cursor: 'pointer', display: 'flex', justifyContent: 'space-between', alignItems: 'center' }}
                                            onClick={() => commitSwapOrAdd(ex.id)}
                                        >
                                            <div>
                                                <div style={{ fontWeight: 600, fontSize: '1rem' }}>{ex.name}</div>
                                                <div style={{ fontSize: '0.8rem', color: 'var(--text-secondary)' }}>{muscleLabel(ex.muscle)} • {typeLabel(ex.type)}</div>
                                            </div>
                                            {swappingId !== 'NEW' ?
                                                <ChevronLeft size={16} style={{ transform: 'rotate(180deg)', color: 'var(--text-tertiary)' }} /> :
                                                <Plus size={20} color="var(--primary)" />
                                            }
                                        </button>
                                    ))}
                                    {filteredExercises.length === 0 && !searchQuery && (
                                        <div style={{ textAlign: 'center', color: 'var(--text-tertiary)', padding: '20px' }}>Keine Übungen gefunden.</div>
                                    )}
                                </div>
                            </div>
                        )}
                    </motion.div>
                )}
            </AnimatePresence>
        </motion.div>
    );
};
