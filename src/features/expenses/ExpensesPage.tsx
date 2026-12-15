import { useEffect, useState } from 'react';
import { useSearchParams } from 'react-router-dom';
import { useQuery } from '@tanstack/react-query';
import { Box, Button, Chip, Dialog, DialogContent, DialogTitle, IconButton, InputAdornment, Link, MenuItem, Paper } from '@mui/material';
import { Typography } from '@/components/Typography';
import { Stack } from '@/components/Stack';
import { TextField } from '@/components/TextField';
import Search from '@mui/icons-material/Search';
import Add from '@mui/icons-material/Add';
import Bolt from '@mui/icons-material/BoltOutlined';
import Close from '@mui/icons-material/Close';
import { useRoom } from '@/features/rooms/RoomProvider';
import { EmptyState, ErrorState, ListSkeleton, PageHeader } from '@/components/ui';
import { emptyExpenseFilters, listExpenses, reverseExpense, signedReceiptUrl, type ExpenseFilters } from '@/services/expenses';
import { formatDate, formatDateTime, formatMoney } from '@/lib/format';
import { useConfirm } from '@/components/Confirm';
import { useAction } from '@/hooks/useAction';
import type { Expense } from '@/types/db';
import ExpenseForm from './ExpenseForm';

function useDebounced<T>(v: T, ms = 300) { const [d, setD] = useState(v); useEffect(() => { const t = setTimeout(() => setD(v), ms); return () => clearTimeout(t); }, [v, ms]); return d; }

export default function ExpensesPage() {
  const { room, categories, members, nameOf, userId, isAdmin } = useRoom(); const confirm = useConfirm();
  const [params, setParams] = useSearchParams();
  const [f, setF] = useState<ExpenseFilters>(emptyExpenseFilters); const [limit, setLimit] = useState(50);
  const [form, setForm] = useState<{ open: boolean; expense?: Expense | null; quick?: boolean }>({ open: params.get('add') === '1' });
  const [view, setView] = useState<Expense | null>(null);
  const debounced = useDebounced(f.search);
  const filters = { ...f, search: debounced };
  const q = useQuery({ queryKey: ['r', room.id, 'expenses', filters, limit], queryFn: () => listExpenses(room.id, filters, limit), placeholderData: (p) => p });
  useEffect(() => { if (params.get('add')) { params.delete('add'); setParams(params, { replace: true }); } }, [params, setParams]);
  const reverse = useAction(({ id, reason }: { id: string; reason: string }) => reverseExpense(id, reason), { success: 'Expense reversed', roomId: room.id, onDone: () => setView(null) });
  const total = (q.data ?? []).filter((e) => e.status === 'confirmed').reduce((s, e) => s + Number(e.amount), 0); // display subtotal only
  const canEdit = (e: Expense) => e.status === 'confirmed' && (e.created_by === userId || isAdmin);
  const set = (p: Partial<ExpenseFilters>) => { setF((x) => ({ ...x, ...p })); setLimit(50); };

  return (
    <>
      <PageHeader title="Expenses" subtitle="Everything spent from the common fund"
        actions={<><Button variant="outlined" startIcon={<Bolt />} onClick={() => setForm({ open: true, quick: true })}>Quick</Button><Button variant="contained" startIcon={<Add />} onClick={() => setForm({ open: true })}>Add expense</Button></>} />
      <Paper sx={{ p: 2, mb: 2 }}>
        <Stack spacing={1.5}>
          <TextField placeholder="Search title, description, notes" value={f.search} onChange={(e) => set({ search: e.target.value })}
            InputProps={{ startAdornment: <InputAdornment position="start"><Search /></InputAdornment> }} />
          <Box sx={{ display: 'grid', gap: 1.5, gridTemplateColumns: { xs: '1fr 1fr', md: 'repeat(5, 1fr)' } }}>
            <TextField type="date" label="From" InputLabelProps={{ shrink: true }} value={f.from} onChange={(e) => set({ from: e.target.value })} />
            <TextField type="date" label="To" InputLabelProps={{ shrink: true }} value={f.to} onChange={(e) => set({ to: e.target.value })} />
            <TextField select label="Category" value={f.categoryId} onChange={(e) => set({ categoryId: e.target.value })}><MenuItem value="">All</MenuItem>{categories.map((c) => <MenuItem key={c.id} value={c.id}>{c.name}</MenuItem>)}</TextField>
            <TextField select label="Member" value={f.memberId} onChange={(e) => set({ memberId: e.target.value })}><MenuItem value="">All</MenuItem>{members.map((m) => <MenuItem key={m.user_id} value={m.user_id}>{nameOf(m.user_id)}</MenuItem>)}</TextField>
            <TextField select label="Status" value={f.status} onChange={(e) => set({ status: e.target.value as ExpenseFilters['status'] })}><MenuItem value="confirmed">Active</MenuItem><MenuItem value="reversed">Reversed</MenuItem><MenuItem value="all">All</MenuItem></TextField>
          </Box>
          {JSON.stringify(f) !== JSON.stringify(emptyExpenseFilters) && <Button size="small" sx={{ alignSelf: 'flex-start' }} onClick={() => set(emptyExpenseFilters)}>Clear filters</Button>}
        </Stack>
      </Paper>
      {q.isLoading ? <ListSkeleton /> : q.isError ? <ErrorState error={q.error} onRetry={() => q.refetch()} /> : !q.data?.length ? (
        <EmptyState title="No expenses found" text="Add the first expense, or change the filters." action={<Button variant="contained" onClick={() => setForm({ open: true })}>Add expense</Button>} />
      ) : (
        <>
          <Typography variant="body2" color="text.secondary" sx={{ mb: 1 }}>{q.data.length} shown · {formatMoney(total, room.currency)} active total</Typography>
          <Paper sx={{ overflow: 'hidden' }}>
            {q.data.map((e, i) => (
              <Box key={e.id} role="button" tabIndex={0} onClick={() => setView(e)} onKeyDown={(ev) => ev.key === 'Enter' && setView(e)}
                sx={{ p: 2, display: 'flex', gap: 2, alignItems: 'center', cursor: 'pointer', borderTop: i ? 1 : 0, borderColor: 'divider', '&:hover': { bgcolor: 'action.hover' }, opacity: e.status === 'reversed' ? 0.55 : 1 }}>
                <Box sx={{ minWidth: 0, flex: 1 }}>
                  <Typography fontWeight={600} noWrap sx={{ textDecoration: e.status === 'reversed' ? 'line-through' : 'none' }}>{e.title}</Typography>
                  <Typography variant="body2" color="text.secondary" noWrap>{e.category?.name} · {formatDate(e.expense_date)} · by {nameOf(e.created_by)}</Typography>
                </Box>
                <Box sx={{ textAlign: 'right' }}>
                  <Typography fontWeight={700} className="tabular">{formatMoney(e.amount, room.currency)}</Typography>
                  {e.status === 'reversed' ? <Chip size="small" label="Reversed" color="error" variant="outlined" /> : e.receipts.length > 0 && <Typography variant="caption" color="text.secondary">{e.receipts.length} receipt{e.receipts.length > 1 ? 's' : ''}</Typography>}
                </Box>
              </Box>
            ))}
          </Paper>
          {q.data.length >= limit && <Button sx={{ mt: 2 }} fullWidth onClick={() => setLimit((l) => l + 50)}>Load more</Button>}
        </>
      )}
      <ExpenseForm open={form.open} expense={form.expense} quick={form.quick} onClose={() => setForm({ open: false })} />
      <Dialog open={!!view} onClose={() => setView(null)} fullWidth maxWidth="sm">
        {view && (<>
          <DialogTitle sx={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center' }}>{view.title}<IconButton aria-label="Close" onClick={() => setView(null)}><Close /></IconButton></DialogTitle>
          <DialogContent>
            <Typography variant="h4" className="tabular" sx={{ mb: 2 }}>{formatMoney(view.amount, room.currency)}</Typography>
            <Stack spacing={1} sx={{ mb: 2 }}>
              {([['Category', view.category?.name], ['Date', formatDate(view.expense_date)], ['Paid by', nameOf(view.paid_by)], ['Method', view.payment_method.replace('_', ' ')],
                ['Added by', `${nameOf(view.created_by)} · ${formatDateTime(view.created_at)}`], ['Last updated', `${nameOf(view.updated_by)} · ${formatDateTime(view.updated_at)}`],
                ['Description', view.description], ['Notes', view.notes], ['Reversal', view.status === 'reversed' ? `${nameOf(view.reversed_by)}: ${view.reversal_reason}` : null]] as [string, string | null | undefined][])
                .filter(([, v]) => v).map(([k, v]) => <Stack key={k} direction="row" spacing={2}><Typography color="text.secondary" sx={{ width: 100, flexShrink: 0 }}>{k}</Typography><Typography sx={{ textTransform: k === 'Method' ? 'capitalize' : 'none', wordBreak: 'break-word' }}>{v}</Typography></Stack>)}
              {view.receipts.map((r) => <Link key={r.id} component="button" sx={{ textAlign: "left" }} onClick={async () => { const w = window.open('', '_blank'); try { const u = await signedReceiptUrl(r.storage_path); if (w) w.location.href = u; } catch { w?.close(); } }}>Receipt: {r.file_name}</Link>)}
            </Stack>
            {canEdit(view) && (
              <Stack direction="row" spacing={1}>
                <Button variant="outlined" onClick={() => { setForm({ open: true, expense: view }); setView(null); }}>Edit</Button>
                <Button color="error" onClick={async () => { const r = await confirm({ title: 'Reverse this expense?', message: 'It stays in the history but no longer reduces the balance.', confirmLabel: 'Reverse', danger: true, reasonLabel: 'Reason' }); if (r.ok) reverse.mutate({ id: view.id, reason: r.reason }); }}>Reverse</Button>
              </Stack>
            )}
          </DialogContent>
        </>)}
      </Dialog>
    </>
  );
}
