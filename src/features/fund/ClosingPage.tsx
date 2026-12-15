import { useState } from 'react';
import { useQuery } from '@tanstack/react-query';
import { Alert, Box, Button, Chip, FormControl, FormControlLabel, Paper, Radio, RadioGroup } from '@mui/material';
import { Stack } from '@/components/Stack';
import { Typography } from '@/components/Typography';
import { useRoom } from '@/features/rooms/RoomProvider';
import { EmptyState, ErrorState, ListSkeleton, PageHeader } from '@/components/ui';
import { FormDialog, MoneyField } from '@/components/forms';
import { closeMonth, getSummary, listPeriods, reopenMonth, setOpeningBalance } from '@/services/fund';
import { amountOrZeroSchema } from '@/utils/validation';
import { formatDateTime, formatMoney, monthLabel } from '@/lib/format';
import { useAction } from '@/hooks/useAction';
import { useConfirm } from '@/components/Confirm';
import type { PeriodRow, Summary } from '@/types/db';

function Report({ s, m }: { s: Summary; m: (n: number) => string }) {
  const rows: [string, number][] = [['Opening balance', s.opening_balance], ['Contributions', s.contributions], ['Other income', s.other_income], ['Expenses', -s.expenses]];
  return (<Stack spacing={0.75}>
    {rows.map(([k, v]) => <Stack key={k} direction="row" sx={{ justifyContent: 'space-between' }}><Typography color="text.secondary">{k}</Typography><Typography className="tabular">{m(v)}</Typography></Stack>)}
    <Stack direction="row" sx={{ justifyContent: 'space-between', borderTop: 1, borderColor: 'divider', pt: 0.75 }}><Typography fontWeight={700}>Closing balance</Typography><Typography fontWeight={700} className="tabular">{m(s.available_balance)}</Typography></Stack>
    <Stack direction="row" sx={{ justifyContent: 'space-between' }}><Typography color="text.secondary">Pending contributions</Typography><Typography className="tabular">{m(s.pending_contributions)}</Typography></Stack>
    {s.categories.length > 0 && <Typography variant="body2" color="text.secondary" sx={{ pt: 1 }}>By category: {s.categories.map((c) => `${c.name} ${m(c.total)}`).join(' · ')}</Typography>}
  </Stack>);
}

export default function ClosingPage() {
  const { room, isAdmin, nameOf } = useRoom(); const confirm = useConfirm(); const m = (n: number) => formatMoney(n, room.currency);
  const periods = useQuery({ queryKey: ['r', room.id, 'periods'], queryFn: () => listPeriods(room.id) });
  const oldestOpen = [...(periods.data ?? [])].reverse().find((p) => p.status === 'open');
  const summary = useQuery({ queryKey: ['r', room.id, 'summary', oldestOpen?.month], queryFn: () => getSummary(room.id, oldestOpen!.month), enabled: !!oldestOpen });
  const [dlg, setDlg] = useState(false); const [mode, setMode] = useState<'full' | 'custom' | 'none'>('full'); const [amt, setAmt] = useState('');
  const [openingDlg, setOpeningDlg] = useState<string | null>(null);
  const s = summary.data;
  const close = useAction(() => closeMonth(room.id, oldestOpen!.month, mode, mode === 'custom' ? amt : null, s!.available_balance), { success: 'Month closed', roomId: room.id, onDone: () => setDlg(false) });
  const reopen = useAction(({ id, reason }: { id: string; reason: string }) => reopenMonth(id, reason), { success: 'Month reopened', roomId: room.id });
  const opening = useAction((a: { id: string; amount: string }) => setOpeningBalance(a.id, a.amount), { success: 'Opening balance saved', roomId: room.id, onDone: () => setOpeningDlg(null) });
  const lastClosedId = (periods.data ?? []).find((p) => p.status === 'closed')?.id; // newest closed month: the only one that can be reopened
  const firstPeriodId = periods.data?.[periods.data.length - 1]?.id;
  const bal = s?.available_balance ?? 0; const carry = mode === 'full' ? bal : mode === 'none' ? 0 : Number(amt || 0);
  const customOk = mode !== 'custom' || (amountOrZeroSchema.safeParse(amt).success && Number(amt) <= Math.max(bal, 0));

  return (
    <>
      <PageHeader title="Monthly closing" subtitle="Lock a month and carry its balance forward" />
      {periods.isError ? <ErrorState error={periods.error} onRetry={() => periods.refetch()} /> : periods.isLoading ? <ListSkeleton rows={3} /> : (<Stack spacing={3}>
        {oldestOpen && (
          <Paper sx={{ p: { xs: 2, sm: 3 } }}>
            <Stack direction={{ xs: 'column', sm: 'row' }} spacing={1} sx={{ justifyContent: 'space-between', mb: 2 }}>
              <Typography variant="h6">{monthLabel(oldestOpen.month)} <Chip size="small" label="Open" color="success" sx={{ ml: 1 }} /></Typography>
              {isAdmin && <Stack direction="row" spacing={1}>{oldestOpen.id === firstPeriodId && <Button variant="outlined" onClick={() => setOpeningDlg(String(oldestOpen.opening_balance))}>Set opening balance</Button>}<Button variant="contained" disabled={!s} onClick={() => { setMode('full'); setAmt(''); setDlg(true); }}>Close month</Button></Stack>}
            </Stack>
            {s ? <Report s={s} m={m} /> : <ListSkeleton rows={2} />}
            {!isAdmin && <Alert severity="info" sx={{ mt: 2 }}>Only a room admin can close a month.</Alert>}
          </Paper>)}
        <Box><Typography variant="h6" sx={{ mb: 1 }}>Closed months</Typography>
          {!periods.data?.some((p) => p.status === 'closed') ? <EmptyState title="No closed months yet" /> : (
            <Stack spacing={1.5}>{periods.data!.filter((p: PeriodRow) => p.status === 'closed').map((p) => (
              <Paper key={p.id} sx={{ p: 2 }}>
                <Stack direction="row" sx={{ justifyContent: 'space-between', alignItems: 'center', mb: 1 }}>
                  <Typography fontWeight={700}>{monthLabel(p.month)}</Typography>
                  {isAdmin && p.id === lastClosedId && <Button size="small" color="warning" onClick={async () => { const r = await confirm({ title: `Reopen ${monthLabel(p.month)}?`, message: 'The next month\'s opening balance resets until you close this month again.', reasonLabel: 'Reason (required)', minReason: 5, confirmLabel: 'Reopen' }); if (r.ok) reopen.mutate({ id: p.id, reason: r.reason }); }}>Reopen</Button>}
                </Stack>
                {p.closing_report && <Report s={{ ...p.closing_report, available_balance: Number(p.closing_balance) }} m={m} />}
                <Typography variant="body2" sx={{ mt: 1 }}>Carried forward <b>{m(Number(p.carry_forward))}</b>{Number(p.unallocated) !== 0 && <> · unallocated <b>{m(Number(p.unallocated))}</b></>}</Typography>
                <Typography variant="caption" color="text.secondary">Closed by {nameOf(p.closed_by)} · {p.closed_at && formatDateTime(p.closed_at)}</Typography>
              </Paper>))}</Stack>)}</Box>
      </Stack>)}
      <FormDialog open={dlg} onClose={() => setDlg(false)} title={`Close ${oldestOpen ? monthLabel(oldestOpen.month) : ''}`} actions={<><Button color="inherit" onClick={() => setDlg(false)}>Cancel</Button><Button variant="contained" disabled={!customOk || close.isPending} onClick={() => close.mutate(undefined)}>Close month</Button></>}>
        <Typography>Closing balance: <b>{m(bal)}</b></Typography>
        {s && s.pending_contributions > 0 && <Alert severity="warning">{m(s.pending_contributions)} of contributions is still unpaid. Unpaid dues are never counted as money.</Alert>}
        {bal < 0 ? <Alert severity="error">The balance is negative, so the deficit is carried forward in full.</Alert> : (
          <FormControl><RadioGroup value={mode} onChange={(e) => setMode(e.target.value as typeof mode)}>
            <FormControlLabel value="full" control={<Radio />} label="Carry forward the full balance" />
            <FormControlLabel value="custom" control={<Radio />} label="Carry forward a custom amount" />
            <FormControlLabel value="none" control={<Radio />} label="Carry forward nothing (keep it unallocated)" />
          </RadioGroup></FormControl>)}
        {mode === 'custom' && bal >= 0 && <MoneyField label="Amount to carry forward" value={amt} onChange={(e) => setAmt(e.target.value)} error={!customOk && amt !== ''} helperText={`Up to ${m(bal)}`} />}
        <Alert severity="info">Next month opens with {m(bal < 0 ? bal : carry)}. {bal >= 0 && bal - carry > 0 ? `${m(bal - carry)} stays unallocated.` : ''} The month is then locked until an admin reopens it.</Alert>
      </FormDialog>
      <FormDialog open={openingDlg !== null} onClose={() => setOpeningDlg(null)} title="Opening balance" actions={<><Button color="inherit" onClick={() => setOpeningDlg(null)}>Cancel</Button><Button variant="contained" disabled={openingDlg === null || !amountOrZeroSchema.safeParse(openingDlg).success} onClick={() => oldestOpen && openingDlg !== null && opening.mutate({ id: oldestOpen.id, amount: openingDlg })}>Save</Button></>}>
        <Typography color="text.secondary">Money already in the common fund when you start using RoomMate.</Typography>
        <MoneyField label="Opening balance" value={openingDlg ?? ''} onChange={(e) => setOpeningDlg(e.target.value)} />
      </FormDialog>
    </>
  );
}
