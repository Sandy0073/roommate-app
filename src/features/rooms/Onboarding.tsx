import { useState } from 'react';
import { useQueryClient } from '@tanstack/react-query';
import { Alert, Box, Button, Divider, Paper } from '@mui/material';
import { Typography } from '@/components/Typography';
import { Stack } from '@/components/Stack';
import { TextField } from '@/components/TextField';
import { useAuth } from '@/features/auth/AuthProvider';
import { createRoom, joinRoom } from '@/services/rooms';
import { amountOrZeroSchema } from '@/utils/validation';
import { errorMessage } from '@/lib/errors';

export default function Onboarding({ canCancel, onDone }: { canCancel?: boolean; onDone?: () => void }) {
  const { user, signOut } = useAuth(); const qc = useQueryClient();
  const [name, setName] = useState(''); const [desc, setDesc] = useState(''); const [amount, setAmount] = useState('800');
  const [code, setCode] = useState(''); const [err, setErr] = useState(''); const [busy, setBusy] = useState(false);
  const done = () => { qc.invalidateQueries({ queryKey: ['my-rooms'] }); onDone?.(); };
  const run = async (fn: () => Promise<void>) => { setErr(''); setBusy(true); try { await fn(); } catch (e) { setErr(errorMessage(e)); } finally { setBusy(false); } };
  return (
    <Box sx={{ minHeight: '100dvh', display: 'grid', placeItems: 'center', p: 2, bgcolor: 'background.default' }}>
      <Stack spacing={2} sx={{ width: '100%', maxWidth: 480 }}>
        <Box sx={{ textAlign: "center" }}><Typography variant="h5">Set up your room</Typography><Typography color="text.secondary">{user?.email}</Typography></Box>
        {err && <Alert severity="error">{err}</Alert>}
        <Paper sx={{ p: 3, borderRadius: 2 }}>
          <Typography variant="h6" gutterBottom>Join with a code</Typography>
          <Stack direction="row" spacing={1}>
            <TextField label="Invitation code" value={code} onChange={(e) => setCode(e.target.value.toUpperCase())} inputProps={{ maxLength: 12, autoCapitalize: 'characters' }} />
            <Button variant="contained" disabled={busy || code.trim().length < 6} onClick={() => run(async () => {
              const r = await joinRoom(code); if (!r.ok) throw new Error(r.error); done();
            })}>Join</Button>
          </Stack>
        </Paper>
        <Divider>or</Divider>
        <Paper sx={{ p: 3, borderRadius: 2 }}>
          <Typography variant="h6" gutterBottom>Create a new room</Typography>
          <Stack spacing={2}>
            <TextField label="Room name" value={name} onChange={(e) => setName(e.target.value)} inputProps={{ maxLength: 60 }} />
            <TextField label="Description (optional)" value={desc} onChange={(e) => setDesc(e.target.value)} inputProps={{ maxLength: 500 }} />
            <TextField label="Monthly contribution per member" value={amount} onChange={(e) => setAmount(e.target.value)} inputProps={{ inputMode: 'decimal' }}
              error={!amountOrZeroSchema.safeParse(amount).success} helperText="You can change this later in settings" />
            <Button variant="contained" size="large" disabled={busy || name.trim().length < 2 || !amountOrZeroSchema.safeParse(amount).success}
              onClick={() => run(async () => { await createRoom({ name, description: desc, contribution: amount, currency: 'INR' }); done(); })}>Create room</Button>
          </Stack>
        </Paper>
        <Stack direction="row" justifyContent="center" spacing={2}>
          {canCancel && <Button color="inherit" onClick={onDone}>Cancel</Button>}
          <Button color="inherit" onClick={() => signOut()}>Sign out</Button>
        </Stack>
      </Stack>
    </Box>
  );
}
