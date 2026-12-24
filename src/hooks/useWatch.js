import { useCallback, useEffect, useState } from 'react';
import { watchStatus, connectWatch, loadWatchSummary } from '../lib/watch';

/** Status und Tageswerte der Uhr (Health Connect). Im Browser ist alles "nicht unterstuetzt". */
export function useWatch() {
    const [state, setState] = useState({ loading: true, status: null, summary: null });

    const refresh = useCallback(async () => {
        setState((s) => ({ ...s, loading: true }));
        const status = await watchStatus();
        const summary = status.available && status.authorized ? await loadWatchSummary() : null;
        setState({ loading: false, status, summary });
    }, []);

    const connect = useCallback(async () => {
        await connectWatch();
        await refresh();
    }, [refresh]);

    useEffect(() => { refresh(); }, [refresh]);

    return { ...state, refresh, connect };
}
