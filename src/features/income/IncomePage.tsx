import { useEffect, useState } from 'react';
import { useQuery } from '@tanstack/react-query';
import { Alert, Box, Button, Chip, MenuItem, Paper } from '@mui/material';
import { Stack } from '@/components/Stack';
import { TextField } from '@/components/TextField';
import { Typography } from '@/components/Typography';
import { useRoom } from '@/features/rooms/RoomProvider';
import { EmptyState, ErrorState, ListSkeleton, PageHeader } from '@/components/ui';
import { CancelSave, DateField, FormDialog, MemberField, MethodField, MoneyField, MonthSwitcher } from '@/components/forms';
import { addIncome, listIncome, reverseIncome } from '@/services/income';
import { amountSchema } from '@/utils/validation';
import { addMonths, formatDate, formatMoney, uuid } from '@/lib/format';
import { INCOME_CATEGORIES } from '@/types/db';
import { useAction } from '@/hooks/useAction';
import { useConfirm } from '@/components/Confirm';
import { errorMessage } from '@/lib/errors';

export default function IncomePage() {
  const { room, thisMonth, today, nameOf, isAdmin, userId, activeMembers } = useRoom(); const confirm = useConfirm(); const m = (n: number) => formatMoney(n, room.currency);
  const [month, setMonth] = useState(thisMonth); const to = addMonths(month, 1);
  const q = useQuery({ queryKey: ['r', room.id, 'income', month], queryFn: () => listIncome(room.id, month, new Date(new Date(to).getTime() - 86400000).toISOString().slice(0, 10)) });
  const [open, setOpen] = useState(false); const [err, setErr] = useState(''); const [busy, setBusy] = useState(false); const req = useState(() => ({ id: uuid() }))[0];
  const blank = { title: '', amount: '', category: 'refund', date: today, by: userId, method: 'upi', description: '' }; const [f, setF] = useState(blank);
  useEffect(() => { if (open) { req.id = uuid(); setErr(''); setF(blank); } }, [open]); // eslint-disable-line react-hooks/exhaustive-deps
  const reverse = useAction(({ id, reason }: { id: string; reason: string }) => reverseIncome(id, reason), { success: 'Income reversed', roomId: room.id });
  const canAdd = isAdmin || room.allow_member_income;
  const total = (q.data ?? []).filter((i) => i.status === 'confirmed').reduce((s, i) => s + Number(i.amount), 0);
  const save = async () => { setErr(''); setBusy(true); try { await addIncome({ roomId: room.id, title: f.title, amount: f.amount, category: f.category, date: f.date, receivedBy: f.by, method: f.method, description: f.description, requestId: req.id }); setOpen(false); } catch (e) { setErr(errorMessage(e)); } finally { setBusy(false); } };

  return (
    <>
      <PageHeader title="Other income" subtitle="Refunds, cashback and other money received by the room (not member contributions)" actions={canAdd && <Button variant="contained" onClick={() => setOpen(true)}>Add income</Button>} />
      <Stack direction="row" sx={{ mb: 2, justifyContent: 'center' }}><MonthSwitcher month={month} onChange={setMonth} max={thisMonth} /></Stack>
      {q.isLoading ? <ListSkeleton /> : q.isError ? <ErrorState error={q.error} onRetry={() => q.refetch()} /> : !q.data?.length ? <EmptyState title="No income this month" /> : (<>
        <Typography color="text.secondary" sx={{ mb: 1 }}>Total this month: <b>{m(total)}</b></Typography>
        <Paper sx={{ overflow: 'hidden' }}>{q.data.map((i, idx) => (
          <Stack key={i.id} direction="row" spacing={1} sx={{ p: 2, borderTop: idx ? 1 : 0, borderColor: 'divider', alignItems: 'center', opacity: i.status === 'reversed' ? 0.55 : 1 }}>
            <Box sx={{ flex: 1, minWidth: 0 }}>
              <Typography fontWeight={600} noWrap>{i.title}</Typography>
              <Typography variant="body2" color="text.secondary" noWrap>{INCOME_CATEGORIES.find((c) => c.value === i.category)?.label} · {formatDate(i.income_date)} · received by {nameOf(i.received_by)}</Typography>
            </Box>
            <Box sx={{ textAlign: 'right' }}><Typography fontWeight={700} className="tabular" sx={{ color: 'success.main' }}>+{m(i.amount)}</Typography>
              {i.status === 'reversed' ? <Chip size="small" label="Reversed" variant="outlined" /> : (i.created_by === userId || isAdmin) && <Button size="small" color="error" onClick={async () => { const r = await confirm({ title: 'Reverse this income?', reasonLabel: 'Reason', danger: true, confirmLabel: 'Reverse' }); if (r.ok) reverse.mutate({ id: i.id, reason: r.reason }); }}>Reverse</Button>}</Box>
          </Stack>))}</Paper></>)}
      <FormDialog open={open} onClose={() => setOpen(false)} title="Add income" actions={<CancelSave onCancel={() => setOpen(false)} busy={busy} disabled={!f.title.trim() || !amountSchema.safeParse(f.amount).success} />}>
        <form id="dialog-form" onSubmit={(e) => { e.preventDefault(); save(); }}><Stack spacing={2.5}>
          {err && <Alert severity="error">{err}</Alert>}
          <TextField label="Title" value={f.title} onChange={(e) => setF({ ...f, title: e.target.value })} inputProps={{ maxLength: 100 }} />
          <MoneyField label="Amount" value={f.amount} onChange={(e) => setF({ ...f, amount: e.target.value })} />
          <TextField select label="Category" value={f.category} onChange={(e) => setF({ ...f, category: e.target.value })}>{INCOME_CATEGORIES.map((c) => <MenuItem key={c.value} value={c.value}>{c.label}</MenuItem>)}</TextField>
          <DateField label="Date" max={today} value={f.date} onChange={(e) => setF({ ...f, date: e.target.value })} />
          <MemberField members={activeMembers} label="Received by" value={f.by} onChange={(e) => setF({ ...f, by: e.target.value })} />
          <MethodField value={f.method} onChange={(e) => setF({ ...f, method: e.target.value })} />
          <TextField label="Description (optional)" multiline minRows={2} value={f.description} onChange={(e) => setF({ ...f, description: e.target.value })} inputProps={{ maxLength: 1000 }} />
        </Stack></form>
      </FormDialog>
    </>
  );
}
