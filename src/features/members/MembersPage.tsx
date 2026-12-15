import { useState } from 'react';
import { useQuery } from '@tanstack/react-query';
import { Avatar, Box, Button, Chip, IconButton, Menu, MenuItem, Paper } from '@mui/material';
import { Stack } from '@/components/Stack';
import { TextField } from '@/components/TextField';
import { Typography } from '@/components/Typography';
import MoreVert from '@mui/icons-material/MoreVert';
import { useRoom } from '@/features/rooms/RoomProvider';
import { EmptyState, ListSkeleton, PageHeader } from '@/components/ui';
import { FormDialog } from '@/components/forms';
import { addMemberByEmail, createInvitation, fetchInvitations, revokeInvitation, updateMember } from '@/services/rooms';
import { getSummary } from '@/services/fund';
import { formatDate, initials } from '@/lib/format';
import { useAction } from '@/hooks/useAction';
import { useConfirm } from '@/components/Confirm';
import { useToast } from '@/components/Toast';
import type { Member } from '@/types/db';

export default function MembersPage() {
  const { room, members, isAdmin, thisMonth, userId } = useRoom(); const confirm = useConfirm(); const toast = useToast();
  const summary = useQuery({ queryKey: ['r', room.id, 'summary', thisMonth], queryFn: () => getSummary(room.id, thisMonth) });
  const invites = useQuery({ queryKey: ['r', room.id, 'invitations'], queryFn: () => fetchInvitations(room.id), enabled: isAdmin });
  const [menu, setMenu] = useState<{ el: HTMLElement; m: Member } | null>(null); const [dlg, setDlg] = useState(false); const [email, setEmail] = useState(''); const [code, setCode] = useState<string | null>(null);
  const upd = useAction((a: { m: Member; role: 'admin' | 'member'; status: 'active' | 'inactive' }) => updateMember(room.id, a.m.user_id, a.role, a.status), { success: 'Member updated', roomId: room.id });
  const addByEmail = useAction(() => addMemberByEmail(room.id, email), { success: 'Member added', roomId: room.id, onDone: () => { setEmail(''); setDlg(false); } });
  const invite = useAction(() => createInvitation(room.id, null, 7, 10), { roomId: room.id, groups: ['invitations'], onDone: (c) => setCode(c) });
  const revoke = useAction((id: string) => revokeInvitation(id), { success: 'Invitation revoked', roomId: room.id, groups: ['invitations'] });
  const copy = async (t: string) => { try { await navigator.clipboard.writeText(t); toast.success('Copied'); } catch { toast.info(t); } };
  const dueOf = (id: string) => summary.data?.members.find((x) => x.user_id === id);
  const ordered = [...members].sort((a, b) => (a.status === b.status ? a.joined_at.localeCompare(b.joined_at) : a.status === 'active' ? -1 : 1));

  return (
    <>
      <PageHeader title="Members" subtitle={`${members.filter((x) => x.status === 'active').length} active in ${room.name}`} actions={isAdmin && <><Button variant="outlined" onClick={() => setDlg(true)}>Add by email</Button><Button variant="contained" onClick={() => invite.mutate(undefined)} disabled={invite.isPending}>Create invite code</Button></>} />
      {code && <Paper sx={{ p: 2, mb: 2, borderColor: 'primary.main' }}><Stack direction="row" spacing={2} sx={{ alignItems: 'center', justifyContent: 'space-between' }}><Box><Typography variant="body2" color="text.secondary">Share this code (valid 7 days, up to 10 people)</Typography><Typography variant="h5" sx={{ letterSpacing: 4 }}>{code}</Typography></Box><Button onClick={() => copy(code)}>Copy</Button></Stack></Paper>}
      {!members.length ? <ListSkeleton /> : (
        <Paper sx={{ overflow: 'hidden', mb: 3 }}>{ordered.map((x, i) => { const d = dueOf(x.user_id); return (
          <Stack key={x.id} direction="row" spacing={2} sx={{ p: 2, borderTop: i ? 1 : 0, borderColor: 'divider', alignItems: 'center', opacity: x.status === 'inactive' ? 0.6 : 1 }}>
            <Avatar sx={{ bgcolor: 'primary.main' }}>{initials(x.profile?.full_name || x.profile?.email || '?')}</Avatar>
            <Box sx={{ flex: 1, minWidth: 0 }}>
              <Typography fontWeight={600} noWrap>{x.profile?.full_name || 'Unnamed'}{x.user_id === userId ? ' (you)' : ''}</Typography>
              <Typography variant="body2" color="text.secondary" noWrap>{x.profile?.email}</Typography>
              <Stack direction="row" spacing={0.75} sx={{ mt: 0.5, flexWrap: 'wrap', gap: 0.5 }}>
                <Chip size="small" label={x.role === 'admin' ? 'Admin' : 'Member'} color={x.role === 'admin' ? 'primary' : 'default'} />
                <Chip size="small" variant="outlined" label={x.status === 'active' ? 'Active' : 'Inactive'} />
                {d && x.status === 'active' && <Chip size="small" label={d.status === 'paid' ? 'Dues paid' : d.status === 'partial' ? 'Partly paid' : 'Dues pending'} color={d.status === 'paid' ? 'success' : 'warning'} />}
                <Typography variant="caption" color="text.secondary" sx={{ alignSelf: 'center' }}>Joined {formatDate(x.joined_at)}</Typography>
              </Stack>
            </Box>
            {isAdmin && <IconButton aria-label="Member actions" onClick={(e) => setMenu({ el: e.currentTarget, m: x })}><MoreVert /></IconButton>}
          </Stack>); })}</Paper>)}
      {isAdmin && <><Typography variant="h6" sx={{ mb: 1 }}>Active invitation codes</Typography>
        {!invites.data?.length ? <EmptyState title="No active codes" /> : <Paper sx={{ overflow: 'hidden' }}>{invites.data.map((v, i) => (
          <Stack key={v.id} direction="row" spacing={1} sx={{ p: 2, borderTop: i ? 1 : 0, borderColor: 'divider', alignItems: 'center' }}>
            <Box sx={{ flex: 1 }}><Typography fontWeight={700} sx={{ letterSpacing: 2 }}>{v.code}</Typography><Typography variant="body2" color="text.secondary">Used {v.uses}/{v.max_uses} · expires {formatDate(v.expires_at)}</Typography></Box>
            <Button size="small" onClick={() => copy(v.code)}>Copy</Button><Button size="small" color="error" onClick={() => revoke.mutate(v.id)}>Revoke</Button>
          </Stack>))}</Paper>}</>}
      <Menu anchorEl={menu?.el} open={!!menu} onClose={() => setMenu(null)}>
        {menu && menu.m.status === 'active' && <MenuItem onClick={() => { upd.mutate({ m: menu.m, role: menu.m.role === 'admin' ? 'member' : 'admin', status: 'active' }); setMenu(null); }}>{menu.m.role === 'admin' ? 'Make member' : 'Make admin'}</MenuItem>}
        {menu && menu.m.status === 'active' && <MenuItem sx={{ color: 'error.main' }} onClick={async () => { const t = menu.m; setMenu(null); const r = await confirm({ title: `Deactivate ${t.profile?.full_name}?`, message: 'They lose access. Their past records stay in the room history.', danger: true, confirmLabel: 'Deactivate' }); if (r.ok) upd.mutate({ m: t, role: t.role, status: 'inactive' }); }}>Deactivate</MenuItem>}
        {menu && menu.m.status === 'inactive' && <MenuItem onClick={() => { upd.mutate({ m: menu.m, role: 'member', status: 'active' }); setMenu(null); }}>Reactivate</MenuItem>}
      </Menu>
      <FormDialog open={dlg} onClose={() => setDlg(false)} title="Add member by email" actions={<><Button color="inherit" onClick={() => setDlg(false)}>Cancel</Button><Button variant="contained" disabled={!/^\S+@\S+\.\S+$/.test(email) || addByEmail.isPending} onClick={() => addByEmail.mutate(undefined)}>Add</Button></>}>
        <Typography color="text.secondary">The person must already have a RoomMate account. Otherwise share an invite code.</Typography>
        <TextField label="Email" type="email" value={email} onChange={(e) => setEmail(e.target.value)} />
      </FormDialog>
    </>
  );
}
