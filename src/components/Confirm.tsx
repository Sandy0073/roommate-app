import { createContext, useCallback, useContext, useRef, useState, type ReactNode } from 'react';
import { Button, Dialog, DialogActions, DialogContent, DialogContentText, DialogTitle } from '@mui/material';

import { TextField } from '@/components/TextField';

export interface ConfirmOptions { title: string; message?: string; confirmLabel?: string; danger?: boolean; reasonLabel?: string; minReason?: number }
type Fn = (o: ConfirmOptions) => Promise<{ ok: boolean; reason: string }>;
const Ctx = createContext<Fn | null>(null);

export function ConfirmProvider({ children }: { children: ReactNode }) {
  const [opts, setOpts] = useState<ConfirmOptions | null>(null);
  const [reason, setReason] = useState('');
  const resolver = useRef<((v: { ok: boolean; reason: string }) => void) | null>(null);
  const confirm = useCallback<Fn>((o) => new Promise((resolve) => { setReason(''); setOpts(o); resolver.current = resolve; }), []);
  const finish = (ok: boolean) => { resolver.current?.({ ok, reason: reason.trim() }); resolver.current = null; setOpts(null); };
  const min = opts?.minReason ?? 3;
  const needsReason = !!opts?.reasonLabel;
  return (
    <Ctx.Provider value={confirm}>
      {children}
      <Dialog open={!!opts} onClose={() => finish(false)} maxWidth="xs" fullWidth>
        <DialogTitle>{opts?.title}</DialogTitle>
        <DialogContent>
          {opts?.message && <DialogContentText sx={{ mb: needsReason ? 2 : 0 }}>{opts.message}</DialogContentText>}
          {needsReason && <TextField autoFocus label={opts?.reasonLabel} value={reason} onChange={(e) => setReason(e.target.value)} multiline minRows={2} inputProps={{ maxLength: 300 }} helperText={`At least ${min} characters`} />}
        </DialogContent>
        <DialogActions sx={{ px: 3, pb: 2 }}>
          <Button onClick={() => finish(false)} color="inherit">Cancel</Button>
          <Button variant="contained" color={opts?.danger ? 'error' : 'primary'} disabled={needsReason && reason.trim().length < min} onClick={() => finish(true)}>
            {opts?.confirmLabel ?? 'Confirm'}
          </Button>
        </DialogActions>
      </Dialog>
    </Ctx.Provider>
  );
}
export function useConfirm(): Fn { const c = useContext(Ctx); if (!c) throw new Error('ConfirmProvider missing'); return c; }
