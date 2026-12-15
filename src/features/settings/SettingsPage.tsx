import { useEffect, useState } from 'react';
import { Alert, Box, Button, FormControlLabel, Paper, Switch, ToggleButton, ToggleButtonGroup, useColorScheme } from '@mui/material';
import { Stack } from '@/components/Stack';
import { TextField } from '@/components/TextField';
import { Typography } from '@/components/Typography';
import { useRoom } from '@/features/rooms/RoomProvider';
import { useAuth } from '@/features/auth/AuthProvider';
import { PageHeader } from '@/components/ui';
import { MoneyField } from '@/components/forms';
import { addCategory, updateProfile, updateRoom } from '@/services/rooms';
import { amountOrZeroSchema } from '@/utils/validation';
import { useAction } from '@/hooks/useAction';
import { useToast } from '@/components/Toast';
import Onboarding from '@/features/rooms/Onboarding';
import { useQueryClient } from '@tanstack/react-query';
import { supabase } from '@/lib/supabase';
import { errorMessage } from '@/lib/errors';

function Card({ title, children }: { title: string; children: React.ReactNode }) { return <Paper sx={{ p: { xs: 2, sm: 3 } }}><Typography variant="h6" sx={{ mb: 2 }}>{title}</Typography><Stack spacing={2}>{children}</Stack></Paper>; }

export default function SettingsPage() {
  const { room, isAdmin, userId, members, categories } = useRoom(); const { user } = useAuth(); const toast = useToast(); const qc = useQueryClient();
  const { mode, setMode } = useColorScheme();
  const me = members.find((x) => x.user_id === userId)?.profile;
  const [name, setName] = useState(me?.full_name ?? ''); const [phone, setPhone] = useState(me?.phone ?? '');
  const [rn, setRn] = useState(room.name); const [rd, setRd] = useState(room.description ?? ''); const [amt, setAmt] = useState(String(room.monthly_contribution)); const [allow, setAllow] = useState(room.allow_member_income); const [apply, setApply] = useState(false);
  const [cat, setCat] = useState(''); const [pw, setPw] = useState(''); const [adding, setAdding] = useState(false);
  useEffect(() => { setRn(room.name); setRd(room.description ?? ''); setAmt(String(room.monthly_contribution)); setAllow(room.allow_member_income); }, [room]);
  const saveProfile = useAction(() => updateProfile(userId, name, phone), { success: 'Profile saved', roomId: room.id, groups: ['members'] });
  const saveRoom = useAction(() => updateRoom({ roomId: room.id, name: rn, description: rd, contribution: amt, allowMemberIncome: allow, applyToCurrent: apply }), { success: 'Room updated', onDone: () => qc.invalidateQueries({ queryKey: ['my-rooms'] }) });
  const addCat = useAction(() => addCategory(room.id, cat), { success: 'Category added', roomId: room.id, groups: ['categories'], onDone: () => setCat('') });
  const changePw = async () => { const { error } = await supabase.auth.updateUser({ password: pw }); if (error) toast.error(errorMessage(error)); else { toast.success('Password changed'); setPw(''); } };
  if (adding) return <Onboarding canCancel onDone={() => setAdding(false)} />;

  return (
    <>
      <PageHeader title="Settings" />
      <Box sx={{ display: 'grid', gap: 3, gridTemplateColumns: { xs: '1fr', lg: '1fr 1fr' }, alignItems: 'start' }}>
        <Card title="Your profile">
          <TextField label="Email" value={user?.email ?? ''} disabled />
          <TextField label="Full name" value={name} onChange={(e) => setName(e.target.value)} inputProps={{ maxLength: 80 }} />
          <TextField label="Phone (optional)" value={phone} onChange={(e) => setPhone(e.target.value)} inputProps={{ maxLength: 20 }} />
          <Button variant="contained" sx={{ alignSelf: 'flex-start' }} disabled={name.trim().length < 2 || saveProfile.isPending} onClick={() => saveProfile.mutate(undefined)}>Save profile</Button>
        </Card>
        <Card title="Appearance">
          <ToggleButtonGroup exclusive value={mode ?? 'system'} onChange={(_, v) => v && setMode(v)} fullWidth><ToggleButton value="light">Light</ToggleButton><ToggleButton value="dark">Dark</ToggleButton><ToggleButton value="system">System</ToggleButton></ToggleButtonGroup>
        </Card>
        <Card title="Room">
          {!isAdmin && <Alert severity="info">Only admins can change room settings.</Alert>}
          <TextField label="Room name" value={rn} onChange={(e) => setRn(e.target.value)} disabled={!isAdmin} inputProps={{ maxLength: 60 }} />
          <TextField label="Description" value={rd} onChange={(e) => setRd(e.target.value)} disabled={!isAdmin} inputProps={{ maxLength: 500 }} />
          <MoneyField label="Monthly contribution per member" value={amt} onChange={(e) => setAmt(e.target.value)} disabled={!isAdmin} />
          <FormControlLabel control={<Switch checked={apply} onChange={(e) => setApply(e.target.checked)} disabled={!isAdmin} />} label="Also apply to this month's dues (members with a custom due are kept)" />
          <FormControlLabel control={<Switch checked={allow} onChange={(e) => setAllow(e.target.checked)} disabled={!isAdmin} />} label="Members can record other income" />
          <Typography variant="body2" color="text.secondary">Currency {room.currency} · Time zone {room.timezone} · Room code {room.code}</Typography>
          {isAdmin && <Button variant="contained" sx={{ alignSelf: 'flex-start' }} disabled={rn.trim().length < 2 || !amountOrZeroSchema.safeParse(amt).success || saveRoom.isPending} onClick={() => saveRoom.mutate(undefined)}>Save room</Button>}
        </Card>
        <Card title="Expense categories">
          <Typography variant="body2" color="text.secondary">{categories.map((c) => c.name).join(' · ')}</Typography>
          {isAdmin && <Stack direction="row" spacing={1}><TextField label="New category" value={cat} onChange={(e) => setCat(e.target.value)} inputProps={{ maxLength: 40 }} /><Button variant="outlined" disabled={cat.trim().length < 2 || addCat.isPending} onClick={() => addCat.mutate(undefined)}>Add</Button></Stack>}
        </Card>
        <Card title="Security">
          <TextField label="New password" type="password" autoComplete="new-password" value={pw} onChange={(e) => setPw(e.target.value)} helperText="At least 8 characters" />
          <Button variant="outlined" sx={{ alignSelf: 'flex-start' }} disabled={pw.length < 8} onClick={changePw}>Change password</Button>
        </Card>
        <Card title="Rooms"><Typography color="text.secondary">Belong to another room? Create or join one.</Typography><Button variant="outlined" sx={{ alignSelf: 'flex-start' }} onClick={() => setAdding(true)}>Create or join another room</Button></Card>
      </Box>
    </>
  );
}
