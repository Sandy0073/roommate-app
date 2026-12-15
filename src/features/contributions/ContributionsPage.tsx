import { useEffect, useState } from 'react';
import { useQuery } from '@tanstack/react-query';
import { Box, Button, Chip, LinearProgress, Paper, IconButton, Menu, MenuItem } from '@mui/material';
import { Stack } from '@/components/Stack';
import { TextField } from '@/components/TextField';
import { Typography } from '@/components/Typography';
import MoreVert from '@mui/icons-material/MoreVert';
import { useRoom } from '@/features/rooms/RoomProvider';
import { EmptyState, ErrorState, ListSkeleton, PageHeader, StatCard } from '@/components/ui';
import { CancelSave, DateField, FormDialog, MethodField, MoneyField, MonthSwitcher } from '@/components/forms';
import { getSummary } from '@/services/fund';
import { confirmContribution, correctContribution, listContributions, recordContribution, reverseContribution, sendReminders, setMemberDue } from '@/services/contributions';
import { amountOrZeroSchema, amountSchema } from '@/utils/validation';
import { formatDate, formatMoney, monthLabel, percent, uuid } from '@/lib/format';
import { useAction } from '@/hooks/useAction';
import { useConfirm } from '@/components/Confirm';
import { errorMessage } from '@/lib/errors';
import type { Contribution } from '@/types/db';

export default function ContributionsPage() {
  const { room, thisMonth, today, nameOf, isAdmin, userId, activeMembers } = useRoom(); const confirm = useConfirm(); const cur = room.currency; const m = (n: number) => formatMoney(n, cur);
  const [month, setMonth] = useState(thisMonth);
  const summary = useQuery({ queryKey: ['r', room.id, 'summary', month], queryFn: () => getSummary(room.id, month) });
  const periodId = summary.data?.period_id;
  const list = useQuery({ queryKey: ['r', room.id, 'contributions', periodId], queryFn: () => listContributions(room.id, periodId!), enabled: !!periodId });
  const [dlg, setDlg] = useState<{ open: boolean; userId?: string; maxAmount?: number }>({ open: false });
  const [menu, setMenu] = useState<{ el: HTMLElement; c: Contribution } | null>(null);
  const [dueDlg, setDueDlg] = useState<{ userId: string; amount: string } | null>(null);
  const s = summary.data; const open = s?.status !== 'closed';
  const reqId = useState(() => ({ id: uuid() }))[0];
  const [form, setForm] = useState({ amount: '', date: today, method: 'upi', note: '', user: userId }); const [err, setErr] = useState(''); const [busy, setBusy] = useState(false);
  useEffect(() => { if (dlg.open) { reqId.id = uuid(); setErr(''); setForm({ amount: dlg.maxAmount ? String(dlg.maxAmount) : '', date: today, method: 'upi', note: '', user: dlg.userId ?? userId }); } }, [dlg, today, userId, reqId]);
  const g = { roomId: room.id };
  const confirmA = useAction((id: string) => confirmContribution(id), { success: 'Contribution confirmed', roomId: room.id });
  const reverseA = useAction(({ id, reason }: { id: string; reason: string }) => reverseContribution(id, reason), { success: 'Contribution reversed', roomId: room.id });
  const correctA = useAction(({ id, amount, reason }: { id: string; amount: string; reason: string }) => correctContribution(id, amount, reason), { success: 'Contribution corrected', roomId: room.id });
  const remind = useAction(() => sendReminders(room.id), { roomId: room.id, onDone: (n) => alert(`${n} reminder${n === 1 ? '' : 's'} sent`) });
  const dueA = useAction((a: { userId: string; amount: string }) => setMemberDue(periodId!, a.userId, a.amount), { success: 'Due updated', roomId: room.id, onDone: () => setDueDlg(null) });
  void g;

  const save = async () => {
    setErr(''); setBusy(true);
    try {
      await recordContribution({ roomId: room.id, userId: form.user, month, amount: form.amount, paidOn: form.date, method: form.method, note: form.note, requestId: reqId.id });
      setDlg({ open: false });
    } catch (e) { setErr(errorMessage(e)); } finally { setBusy(false); }
  };
  const status = (c: Contribution) => c.status === 'confirmed' ? <Chip size="small" color="success" label="Confirmed" /> : c.status === 'pending' ? <Chip size="small" color="warning" label="Awaiting confirmation" /> : <Chip size="small" variant="outlined" label="Reversed" />;

  return (
    <>
      <PageHeader title="Contributions" subtitle="Only confirmed payments count toward the common fund"
        actions={<>
          {isAdmin && open && <Button variant="outlined" onClick={() => remind.mutate(undefined)} disabled={remind.isPending}>Send reminders</Button>}
          {open && <Button variant="contained" onClick={() => setDlg({ open: true })}>{isAdmin ? 'Record payment' : 'Report my payment'}</Button>}
        </>} />
      <Stack direction="row" sx={{ mb: 2, justifyContent: 'center' }}><MonthSwitcher month={month} onChange={setMonth} max={thisMonth} /></Stack>
      {summary.isError ? <ErrorState error={summary.error} onRetry={() => summary.refetch()} /> : (<>
        {s?.status === 'closed' && <Chip color="default" label={`${monthLabel(month)} is closed`} sx={{ mb: 2 }} />}
        <Box sx={{ display: 'grid', gap: 2, gridTemplateColumns: { xs: '1fr 1fr', md: 'repeat(4,1fr)' }, mb: 3 }}>
          <StatCard label="Expected" value={m(s?.expected_contributions ?? 0)} /><StatCard label="Collected" value={m(s?.paid_towards_dues ?? 0)} color="#16A34A" />
          <StatCard label="Pending" value={m(s?.pending_contributions ?? 0)} color="#F59E0B" /><StatCard label="Completion" value={`${percent(s?.paid_towards_dues ?? 0, s?.expected_contributions ?? 0)}%`} />
        </Box>
        <Typography variant="h6" sx={{ mb: 1 }}>Members</Typography>
        {summary.isLoading ? <ListSkeleton rows={4} /> : !s?.members.length ? <EmptyState title="No dues for this month" /> : (
          <Paper sx={{ overflow: 'hidden', mb: 3 }}>{s.members.map((x, i) => (
            <Box key={x.user_id} sx={{ p: 2, borderTop: i ? 1 : 0, borderColor: 'divider' }}>
              <Stack direction="row" spacing={1} sx={{ justifyContent: 'space-between', alignItems: 'center' }}>
                <Box sx={{ minWidth: 0 }}>
                  <Typography fontWeight={600} noWrap>{nameOf(x.user_id)}</Typography>
                  <Typography variant="body2" color="text.secondary">{m(x.paid)} of {m(x.expected)}{x.awaiting > 0 ? ` · ${m(x.awaiting)} awaiting confirmation` : ''}</Typography>
                </Box>
                <Stack direction="row" spacing={1} sx={{ alignItems: 'center' }}>
                  <Chip size="small" label={x.status === 'paid' ? 'Paid' : x.status === 'partial' ? 'Partial' : 'Pending'} color={x.status === 'paid' ? 'success' : x.status === 'partial' ? 'warning' : 'default'} />
                  {open && x.pending > 0 && (isAdmin || x.user_id === userId) && <Button size="small" onClick={() => setDlg({ open: true, userId: x.user_id, maxAmount: x.pending })}>Pay</Button>}
                  {isAdmin && open && <Button size="small" color="inherit" onClick={() => setDueDlg({ userId: x.user_id, amount: String(x.expected) })}>Edit due</Button>}
                </Stack>
              </Stack>
              <LinearProgress variant="determinate" value={percent(x.paid, x.expected)} sx={{ mt: 1.25, height: 6, borderRadius: 3 }} />
            </Box>))}</Paper>
        )}
        <Typography variant="h6" sx={{ mb: 1 }}>Payments</Typography>
        {list.isLoading ? <ListSkeleton rows={3} /> : !list.data?.length ? <EmptyState title="No payments recorded" /> : (
          <Paper sx={{ overflow: 'hidden' }}>{list.data.map((c, i) => (
            <Stack key={c.id} direction="row" spacing={1} sx={{ p: 2, borderTop: i ? 1 : 0, borderColor: 'divider', alignItems: 'center', opacity: c.status === 'reversed' ? 0.55 : 1 }}>
              <Box sx={{ flex: 1, minWidth: 0 }}>
                <Typography fontWeight={600} noWrap>{nameOf(c.user_id)} · {m(c.amount)}</Typography>
                <Typography variant="body2" color="text.secondary" noWrap>{formatDate(c.paid_on)} · {c.payment_method.replace('_', ' ')}{c.created_by !== c.user_id ? ` · entered by ${nameOf(c.created_by)}` : ''}{c.status_reason ? ` · ${c.status_reason}` : ''}</Typography>
              </Box>
              {status(c)}
              {c.status !== 'reversed' && (isAdmin || (c.status === 'pending' && c.created_by === userId)) && <IconButton aria-label="Actions" onClick={(e) => setMenu({ el: e.currentTarget, c })}><MoreVert /></IconButton>}
            </Stack>))}</Paper>
        )}
      </>)}
      <Menu anchorEl={menu?.el} open={!!menu} onClose={() => setMenu(null)}>
        {isAdmin && menu?.c.status === 'pending' && <MenuItem onClick={() => { confirmA.mutate(menu.c.id); setMenu(null); }}>Confirm</MenuItem>}
        {isAdmin && menu && <MenuItem onClick={async () => { const c = menu.c; setMenu(null); const r = await confirm({ title: 'Correct amount', message: `Currently ${m(c.amount)}. Enter the new amount below, then the reason.`, reasonLabel: 'Reason', confirmLabel: 'Next' }); if (!r.ok) return; const a = prompt('New amount'); if (a && amountSchema.safeParse(a.trim()).success) correctA.mutate({ id: c.id, amount: a.trim(), reason: r.reason }); }}>Correct amount</MenuItem>}
        <MenuItem sx={{ color: 'error.main' }} onClick={async () => { const c = menu!.c; setMenu(null); const r = await confirm({ title: 'Reverse this payment?', message: 'It is kept in history but removed from the fund.', reasonLabel: 'Reason', danger: true, confirmLabel: 'Reverse' }); if (r.ok) reverseA.mutate({ id: c.id, reason: r.reason }); }}>Reverse</MenuItem>
      </Menu>
      <FormDialog open={dlg.open} onClose={() => setDlg({ open: false })} title={isAdmin ? 'Record contribution' : 'Report your payment'} actions={<CancelSave onCancel={() => setDlg({ open: false })} busy={busy} disabled={!amountSchema.safeParse(form.amount).success} />}>
        <form id="dialog-form" onSubmit={(e) => { e.preventDefault(); save(); }}><Stack spacing={2.5}>
          {err && <Typography color="error">{err}</Typography>}
          {isAdmin && <TextField select label="Member" value={form.user} onChange={(e) => setForm({ ...form, user: e.target.value })}>{activeMembers.map((x) => <MenuItem key={x.user_id} value={x.user_id}>{nameOf(x.user_id)}</MenuItem>)}</TextField>}
          <MoneyField label="Amount" value={form.amount} onChange={(e) => setForm({ ...form, amount: e.target.value })} helperText={`For ${monthLabel(month)}. Partial payments are allowed.`} />
          <DateField label="Paid on" max={today} value={form.date} onChange={(e) => setForm({ ...form, date: e.target.value })} />
          <MethodField value={form.method} onChange={(e) => setForm({ ...form, method: e.target.value })} />
          <TextField label="Note (optional)" value={form.note} onChange={(e) => setForm({ ...form, note: e.target.value })} inputProps={{ maxLength: 500 }} />
          {!isAdmin && <Typography variant="body2" color="text.secondary">An admin must confirm this before it counts toward the fund.</Typography>}
        </Stack></form>
      </FormDialog>
      <FormDialog open={!!dueDlg} onClose={() => setDueDlg(null)} title={`Edit due: ${dueDlg ? nameOf(dueDlg.userId) : ''}`}
        actions={<><Button color="inherit" onClick={() => setDueDlg(null)}>Cancel</Button><Button variant="contained" disabled={!dueDlg || !amountOrZeroSchema.safeParse(dueDlg.amount).success} onClick={() => dueDlg && dueA.mutate(dueDlg)}>Save</Button></>}>
        <MoneyField label={`Expected for ${monthLabel(month)}`} value={dueDlg?.amount ?? ''} onChange={(e) => setDueDlg((d) => d && { ...d, amount: e.target.value })} helperText="Applies to this month only." />
      </FormDialog>
    </>
  );
}
