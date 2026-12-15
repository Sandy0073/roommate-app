import { useEffect, useState } from 'react';
import { useQuery } from '@tanstack/react-query';
import { Alert, Box, Button, Chip, Link, Paper } from '@mui/material';
import { Stack } from '@/components/Stack';
import { TextField } from '@/components/TextField';
import { Typography } from '@/components/Typography';
import { useRoom } from '@/features/rooms/RoomProvider';
import { EmptyState, ErrorState, ListSkeleton, PageHeader, StatCard } from '@/components/ui';
import { CancelSave, DateField, FormDialog, MemberField, MethodField, MoneyField, MonthSwitcher } from '@/components/forms';
import { getRentSettings, getRentSummary, listRentContributions, listRentHistory, listRentPayments, recordRentContribution, recordRentPayment, reverseRentRecord, saveRentSettings, setRentShare, splitRent } from '@/services/rent';
import { signedReceiptUrl, uploadRentReceipt } from '@/services/expenses';
import { amountOrZeroSchema, amountSchema } from '@/utils/validation';
import { formatDate, formatMoney, monthLabel, uuid } from '@/lib/format';
import { useAction } from '@/hooks/useAction';
import { useConfirm } from '@/components/Confirm';
import { useToast } from '@/components/Toast';
import { errorMessage } from '@/lib/errors';

type Kind = 'collect' | 'owner' | null;
export default function RentPage() {
  const { room, thisMonth, today, nameOf, isAdmin, userId, activeMembers } = useRoom(); const m = (n: number) => formatMoney(n, room.currency); const confirm = useConfirm(); const toast = useToast();
  const [month, setMonth] = useState(thisMonth); const k = (g: string) => ['r', room.id, 'rent', g, month];
  const settings = useQuery({ queryKey: ['r', room.id, 'rent', 'settings'], queryFn: () => getRentSettings(room.id) });
  const sum = useQuery({ queryKey: k('summary'), queryFn: () => getRentSummary(room.id, month) });
  const contribs = useQuery({ queryKey: k('contribs'), queryFn: () => listRentContributions(room.id, month) });
  const pays = useQuery({ queryKey: k('payments'), queryFn: () => listRentPayments(room.id, month) });
  const hist = useQuery({ queryKey: ['r', room.id, 'rent', 'history'], queryFn: () => listRentHistory(room.id) });
  const [cfg, setCfg] = useState(false); const [rent, setRent] = useState(''); const [due, setDue] = useState('5'); const [owner, setOwner] = useState('');
  const [kind, setKind] = useState<Kind>(null); const [shareFor, setShareFor] = useState<{ id: string; amount: string } | null>(null);
  const [f, setF] = useState({ from: userId, to: userId, amount: '', date: today, method: 'upi', note: '' }); const [file, setFile] = useState<File | null>(null);
  const [busy, setBusy] = useState(false); const [err, setErr] = useState(''); const req = useState(() => ({ id: uuid() }))[0];
  useEffect(() => { if (cfg && settings.data) { setRent(String(settings.data.monthly_rent)); setDue(String(settings.data.due_day)); setOwner(settings.data.owner_name ?? ''); } }, [cfg, settings.data]);
  useEffect(() => { if (kind) { req.id = uuid(); setErr(''); setFile(null); setF({ from: userId, to: userId, amount: '', date: today, method: 'upi', note: '' }); } }, [kind, userId, today, req]);

  const saveCfg = useAction(() => saveRentSettings(room.id, rent, Number(due), owner), { success: 'Rent settings saved', roomId: room.id, groups: ['rent'], onDone: () => setCfg(false) });
  const split = useAction(() => splitRent(room.id, month), { success: 'Rent split equally among active members', roomId: room.id, groups: ['rent'] });
  const share = useAction((a: { id: string; amount: string }) => setRentShare(room.id, month, a.id, a.amount), { success: 'Share updated', roomId: room.id, groups: ['rent'], onDone: () => setShareFor(null) });
  const rev = useAction(({ kind, id, reason }: { kind: 'contribution' | 'payment'; id: string; reason: string }) => reverseRentRecord(kind, id, reason), { success: 'Reversed', roomId: room.id, groups: ['rent'] });

  const submit = async () => {
    setErr(''); setBusy(true);
    try {
      const receipt = file ? await uploadRentReceipt(room.id, file) : null;
      if (kind === 'collect') await recordRentContribution({ roomId: room.id, month, userId: f.from, collectedBy: f.to, amount: f.amount, paidOn: f.date, method: f.method, note: f.note, receipt, requestId: req.id });
      else await recordRentPayment({ roomId: room.id, month, paidBy: f.from, amount: f.amount, paidOn: f.date, method: f.method, note: f.note, receipt, requestId: req.id });
      toast.success('Rent record saved'); setKind(null);
    } catch (e) { setErr(errorMessage(e)); } finally { setBusy(false); }
  };
  const openReceipt = async (p: string) => { const w = window.open('', '_blank'); try { const u = await signedReceiptUrl(p); if (w) w.location.href = u; } catch (e) { w?.close(); toast.error(errorMessage(e)); } };
  const s = sum.data; const byMonth = new Map<string, number>(); (hist.data ?? []).forEach((h) => byMonth.set(h.month, (byMonth.get(h.month) ?? 0) + Number(h.amount)));

  return (
    <>
      <PageHeader title="Rent" subtitle="Tracked separately. Rent never changes the common fund balance."
        actions={<>{isAdmin && <Button variant="outlined" onClick={() => setCfg(true)}>Rent settings</Button>}<Button variant="outlined" onClick={() => setKind('collect')}>Record share paid</Button><Button variant="contained" onClick={() => setKind('owner')}>Record owner payment</Button></>} />
      <Stack direction="row" sx={{ mb: 2, justifyContent: 'center' }}><MonthSwitcher month={month} onChange={setMonth} max={thisMonth} /></Stack>
      {sum.isError ? <ErrorState error={sum.error} onRetry={() => sum.refetch()} /> : !settings.data && !settings.isLoading ? <EmptyState title="Rent is not set up" text={isAdmin ? 'Set the monthly rent to begin.' : 'Ask an admin to set the monthly rent.'} action={isAdmin && <Button variant="contained" onClick={() => setCfg(true)}>Set up rent</Button>} /> : (<>
        <Box sx={{ display: 'grid', gap: 2, gridTemplateColumns: { xs: '1fr 1fr', md: 'repeat(4,1fr)' }, mb: 3 }}>
          <StatCard label="Monthly rent" value={m(s?.monthly_rent ?? 0)} hint={settings.data?.owner_name ? `Owner: ${settings.data.owner_name}` : undefined} />
          <StatCard label="Paid to owner" value={m(s?.paid_to_owner ?? 0)} color="#16A34A" /><StatCard label="Still to pay owner" value={m(s?.owner_pending ?? 0)} color="#F59E0B" />
          <StatCard label="Pending from members" value={m(s?.pending_from_members ?? 0)} color="#DC2626" />
        </Box>
        {s && Math.abs(s.total_shares - s.monthly_rent) > 0.005 && s.total_shares > 0 && <Alert severity="warning" sx={{ mb: 2 }}>Shares add up to {m(s.total_shares)} but rent is {m(s.monthly_rent)}.</Alert>}
        <Stack direction="row" sx={{ mb: 1, justifyContent: 'space-between', alignItems: 'center' }}><Typography variant="h6">Shares for {monthLabel(month)}</Typography>{isAdmin && <Button size="small" onClick={() => split.mutate(undefined)} disabled={split.isPending}>Split equally</Button>}</Stack>
        {sum.isLoading ? <ListSkeleton rows={3} /> : !s?.members.some((x) => x.share > 0) ? <EmptyState title="No shares yet" text={isAdmin ? 'Use “Split equally” to divide the rent among active members.' : undefined} /> : (
          <Paper sx={{ overflow: 'hidden', mb: 3 }}>{s.members.filter((x) => x.share > 0 || x.settled > 0).map((x, i) => (
            <Stack key={x.user_id} direction="row" spacing={1} sx={{ p: 2, borderTop: i ? 1 : 0, borderColor: 'divider', alignItems: 'center' }}>
              <Box sx={{ flex: 1, minWidth: 0 }}><Typography fontWeight={600} noWrap>{nameOf(x.user_id)}</Typography>
                <Typography variant="body2" color="text.secondary">Share {m(x.share)} · settled {m(x.settled)}{x.owed_back > 0 ? ` · owed back ${m(x.owed_back)}` : ''}{x.holding > 0 ? ` · holding ${m(x.holding)} for owner` : ''}</Typography></Box>
              <Chip size="small" color={x.pending === 0 ? 'success' : 'warning'} label={x.pending === 0 ? 'Settled' : `${m(x.pending)} pending`} />
              {isAdmin && <Button size="small" color="inherit" onClick={() => setShareFor({ id: x.user_id, amount: String(x.share) })}>Edit</Button>}
            </Stack>))}</Paper>)}
        <Box sx={{ display: 'grid', gap: 3, gridTemplateColumns: { xs: '1fr', lg: '1fr 1fr' } }}>
          <Box><Typography variant="h6" sx={{ mb: 1 }}>Payments to owner</Typography>
            {pays.data?.length ? <Paper sx={{ overflow: 'hidden' }}>{pays.data.map((p, i) => (
              <Stack key={p.id} direction="row" spacing={1} sx={{ p: 2, borderTop: i ? 1 : 0, borderColor: 'divider', alignItems: 'center', opacity: p.status === 'reversed' ? 0.55 : 1 }}>
                <Box sx={{ flex: 1, minWidth: 0 }}><Typography fontWeight={600}>{m(p.amount)} · {nameOf(p.paid_by)}</Typography><Typography variant="body2" color="text.secondary">{formatDate(p.paid_on)} · {p.payment_method.replace('_', ' ')}{p.receipt_path && <> · <Link component="button" onClick={() => openReceipt(p.receipt_path!)}>receipt</Link></>}</Typography></Box>
                {p.status === 'reversed' ? <Chip size="small" variant="outlined" label="Reversed" /> : (isAdmin || p.created_by === userId) && <Button size="small" color="error" onClick={async () => { const r = await confirm({ title: 'Reverse this payment?', reasonLabel: 'Reason', danger: true, confirmLabel: 'Reverse' }); if (r.ok) rev.mutate({ kind: 'payment', id: p.id, reason: r.reason }); }}>Reverse</Button>}
              </Stack>))}</Paper> : <EmptyState title="None recorded" />}</Box>
          <Box><Typography variant="h6" sx={{ mb: 1 }}>Shares paid between members</Typography>
            {contribs.data?.length ? <Paper sx={{ overflow: 'hidden' }}>{contribs.data.map((c, i) => (
              <Stack key={c.id} direction="row" spacing={1} sx={{ p: 2, borderTop: i ? 1 : 0, borderColor: 'divider', alignItems: 'center', opacity: c.status === 'reversed' ? 0.55 : 1 }}>
                <Box sx={{ flex: 1, minWidth: 0 }}><Typography fontWeight={600}>{m(c.amount)} · {nameOf(c.user_id)}{c.collected_by !== c.user_id ? ` → ${nameOf(c.collected_by)}` : ''}</Typography><Typography variant="body2" color="text.secondary">{formatDate(c.paid_on)} · {c.payment_method.replace('_', ' ')}{c.receipt_path && <> · <Link component="button" onClick={() => openReceipt(c.receipt_path!)}>receipt</Link></>}</Typography></Box>
                {c.status === 'reversed' ? <Chip size="small" variant="outlined" label="Reversed" /> : (isAdmin || c.created_by === userId) && <Button size="small" color="error" onClick={async () => { const r = await confirm({ title: 'Reverse this record?', reasonLabel: 'Reason', danger: true, confirmLabel: 'Reverse' }); if (r.ok) rev.mutate({ kind: 'contribution', id: c.id, reason: r.reason }); }}>Reverse</Button>}
              </Stack>))}</Paper> : <EmptyState title="None recorded" />}</Box>
        </Box>
        {byMonth.size > 0 && <><Typography variant="h6" sx={{ mt: 3, mb: 1 }}>Previous months (paid to owner)</Typography><Paper sx={{ overflow: 'hidden' }}>{[...byMonth.entries()].map(([mo, t], i) => <Stack key={mo} direction="row" sx={{ p: 1.5, px: 2, justifyContent: 'space-between', borderTop: i ? 1 : 0, borderColor: 'divider' }}><Typography>{monthLabel(mo)}</Typography><Typography fontWeight={600} className="tabular">{m(t)}</Typography></Stack>)}</Paper></>}
      </>)}
      <FormDialog open={cfg} onClose={() => setCfg(false)} title="Rent settings" actions={<><Button color="inherit" onClick={() => setCfg(false)}>Cancel</Button><Button variant="contained" disabled={!amountOrZeroSchema.safeParse(rent).success || saveCfg.isPending} onClick={() => saveCfg.mutate(undefined)}>Save</Button></>}>
        <MoneyField label="Monthly rent" value={rent} onChange={(e) => setRent(e.target.value)} />
        <TextField label="Due day of month (1-28)" type="number" value={due} onChange={(e) => setDue(e.target.value)} inputProps={{ min: 1, max: 28 }} />
        <TextField label="Owner / landlord name (optional)" value={owner} onChange={(e) => setOwner(e.target.value)} inputProps={{ maxLength: 80 }} />
      </FormDialog>
      <FormDialog open={!!shareFor} onClose={() => setShareFor(null)} title={`Share: ${shareFor ? nameOf(shareFor.id) : ''}`} actions={<><Button color="inherit" onClick={() => setShareFor(null)}>Cancel</Button><Button variant="contained" disabled={!shareFor || !amountOrZeroSchema.safeParse(shareFor.amount).success} onClick={() => shareFor && share.mutate(shareFor)}>Save</Button></>}>
        <MoneyField label={`Share for ${monthLabel(month)}`} value={shareFor?.amount ?? ''} onChange={(e) => setShareFor((x) => x && { ...x, amount: e.target.value })} />
      </FormDialog>
      <FormDialog open={!!kind} onClose={() => setKind(null)} title={kind === 'collect' ? 'Record rent share paid' : 'Record payment to owner'} actions={<CancelSave onCancel={() => setKind(null)} busy={busy} disabled={!amountSchema.safeParse(f.amount).success} />}>
        <form id="dialog-form" onSubmit={(e) => { e.preventDefault(); submit(); }}><Stack spacing={2.5}>
          {err && <Alert severity="error">{err}</Alert>}
          <MemberField members={activeMembers} label={kind === 'collect' ? 'Paid by (whose share)' : 'Paid to owner by'} value={f.from} onChange={(e) => setF({ ...f, from: e.target.value })} disabled={!isAdmin && kind === 'owner'} />
          {kind === 'collect' && <MemberField members={activeMembers} label="Paid to (member who holds / paid the rent)" value={f.to} onChange={(e) => setF({ ...f, to: e.target.value })} helperText="Choose yourself if you keep your own share, or the member who paid the owner." />}
          <MoneyField label="Amount" value={f.amount} onChange={(e) => setF({ ...f, amount: e.target.value })} />
          <DateField label="Date" max={today} value={f.date} onChange={(e) => setF({ ...f, date: e.target.value })} />
          <MethodField value={f.method} onChange={(e) => setF({ ...f, method: e.target.value })} />
          <TextField label="Note (optional)" value={f.note} onChange={(e) => setF({ ...f, note: e.target.value })} inputProps={{ maxLength: 500 }} />
          <Button component="label" variant="outlined" sx={{ alignSelf: 'flex-start' }}>{file ? file.name : 'Attach receipt (optional)'}<input hidden type="file" accept="image/jpeg,image/png,image/webp,application/pdf" onChange={(e) => setFile(e.target.files?.[0] ?? null)} /></Button>
        </Stack></form>
      </FormDialog>
    </>
  );
}
