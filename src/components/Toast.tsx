import { createContext, useCallback, useContext, useMemo, useState, type ReactNode } from 'react';
import { Alert, Snackbar } from '@mui/material';



type Sev = 'success' | 'error' | 'info' | 'warning';
interface ToastItem { id: number; msg: string; sev: Sev }
interface ToastApi { success: (m: string) => void; error: (m: string) => void; info: (m: string) => void; warning: (m: string) => void }
const Ctx = createContext<ToastApi | null>(null);
let counter = 0;

export function ToastProvider({ children }: { children: ReactNode }) {
  const [queue, setQueue] = useState<ToastItem[]>([]);
  const push = useCallback((sev: Sev) => (msg: string) => setQueue((q) => [...q.slice(-2), { id: ++counter, msg, sev }]), []);
  const api = useMemo<ToastApi>(() => ({ success: push('success'), error: push('error'), info: push('info'), warning: push('warning') }), [push]);
  const current = queue[0];
  const close = () => setQueue((q) => q.slice(1));
  return (
    <Ctx.Provider value={api}>
      {children}
      <Snackbar key={current?.id} open={!!current} autoHideDuration={current?.sev === 'error' ? 7000 : 4000} onClose={(_, r) => r !== 'clickaway' && close()}
        anchorOrigin={{ vertical: 'bottom', horizontal: 'center' }} sx={{ bottom: { xs: 'calc(88px + env(safe-area-inset-bottom))', md: 24 } }}>
        {current ? <Alert onClose={close} severity={current.sev} variant="filled" sx={{ width: '100%', maxWidth: 520 }}>{current.msg}</Alert> : undefined}
      </Snackbar>
    </Ctx.Provider>
  );
}
export function useToast(): ToastApi { const c = useContext(Ctx); if (!c) throw new Error('ToastProvider missing'); return c; }
