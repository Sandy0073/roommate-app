import { useState } from 'react';
import { useQuery } from '@tanstack/react-query';
import { Alert, Box, Button, LinearProgress, Paper } from '@mui/material';
import { Stack } from '@/components/Stack';
import { Typography } from '@/components/Typography';
import { useRoom } from '@/features/rooms/RoomProvider';
import { EmptyState, ErrorState, ListSkeleton, PageHeader } from '@/components/ui';
import { FormDialog, MoneyField, MonthSwitcher } from '@/components/forms';
import { getSummary } from '@/services/fund';
import { listBudgets, setBudget } from '@/services/misc';
import { amountOrZeroSchema } from '@/utils/validation';
import { formatMoney, percent } from '@/lib/format';
import { useAction } from '@/hooks/useAction';

export default function BudgetsPage() {
  const { room, thisMonth, categories, isAdmin } = useRoom(); const m = (n: number) => formatMoney(n, room.currency);
  const [month, setMonth] = useState(thisMonth); const [edit, setEdit] = useState<{ id: string; name: string; amount: string } | null>(null);
  const summary = useQuery({ queryKey: ['r', room.id, 'summary', month], queryFn: () => getSummary(room.id, month) });
  const budgets = useQuery({ queryKey: ['r', room.id, 'budgets'], queryFn: () => listBudgets(room.id) });
  const save = useAction((a: { id: string; amount: string }) => setBudget(room.id, a.id, month, a.amount), { success: 'Budget saved', roomId: room.id, groups: ['budgets'], onDone: () => setEdit(null) });
  // A budget applies from its month onwards until a newer one replaces it.
  const limitFor = (cat: string) => Number((budgets.data ?? []).filter((b) => b.category_id === cat && b.month <= month).sort((a, b) => b.month.localeCompare(a.month))[0]?.amount ?? 0);
  const spent = (cat: string) => Number(summary.data?.categories.find((c) => c.category_id === cat)?.total ?? 0);
  const rows = categories.map((c) => ({ c, limit: limitFor(c.id), spent: spent(c.id) })).filter((r) => r.limit > 0 || r.spent > 0 || isAdmin);
  const over = rows.filter((r) => r.limit > 0 && r.spent > r.limit); const near = rows.filter((r) => r.limit > 0 && r.spent <= r.limit && percent(r.spent, r.limit) >= 80);
  return (
    <>
      <PageHeader title="Budgets" subtitle="Monthly limits per category. A budget applies from its month until you change it." />
      <Stack direction="row" sx={{ mb: 2, justifyContent: 'center' }}><MonthSwitcher month={month} onChange={setMonth} max={thisMonth} /></Stack>
      {over.length > 0 && <Alert severity="error" sx={{ mb: 1 }}>Over budget: {over.map((r) => r.c.name).join(', ')}</Alert>}
      {near.length > 0 && <Alert severity="warning" sx={{ mb: 2 }}>Nearly used up: {near.map((r) => `${r.c.name} (${percent(r.spent, r.limit)}%)`).join(', ')}</Alert>}
      {summary.isLoading || budgets.isLoading ? <ListSkeleton /> : summary.isError ? <ErrorState error={summary.error} onRetry={() => summary.refetch()} /> : !rows.length ? <EmptyState title="No budgets set" /> : (
        <Paper sx={{ overflow: 'hidden' }}>{rows.map(({ c, limit, spent: sp }, i) => {
          const pct = percent(sp, limit); const color = limit > 0 && sp > limit ? 'error' : pct >= 80 ? 'warning' : 'primary';
          return (
            <Box key={c.id} sx={{ p: 2, borderTop: i ? 1 : 0, borderColor: 'divider' }}>
              <Stack direction="row" sx={{ justifyContent: 'space-between', alignItems: 'center', mb: 0.75 }}>
                <Typography fontWeight={600}>{c.name}</Typography>
                {isAdmin && <Button size="small" onClick={() => setEdit({ id: c.id, name: c.name, amount: limit ? String(limit) : '' })}>{limit ? 'Edit' : 'Set budget'}</Button>}
              </Stack>
              {limit > 0 ? (<><LinearProgress variant="determinate" value={pct} color={color} sx={{ height: 8, borderRadius: 4 }} />
                <Stack direction="row" sx={{ justifyContent: 'space-between', mt: 0.75 }}><Typography variant="body2" color="text.secondary">Spent {m(sp)} of {m(limit)} ({limit > 0 ? Math.round((sp / limit) * 100) : 0}%)</Typography>
                  <Typography variant="body2" sx={{ color: sp > limit ? 'error.main' : 'text.secondary' }}>{sp > limit ? `${m(sp - limit)} over` : `${m(limit - sp)} left`}</Typography></Stack></>) : <Typography variant="body2" color="text.secondary">No budget · spent {m(sp)}</Typography>}
            </Box>);
        })}</Paper>)}
      <FormDialog open={!!edit} onClose={() => setEdit(null)} title={`Budget: ${edit?.name ?? ''}`} actions={<><Button color="inherit" onClick={() => setEdit(null)}>Cancel</Button><Button variant="contained" disabled={!edit || !amountOrZeroSchema.safeParse(edit.amount).success || save.isPending} onClick={() => edit && save.mutate(edit)}>Save</Button></>}>
        <MoneyField label="Monthly budget (0 removes it)" value={edit?.amount ?? ''} onChange={(e) => setEdit((x) => x && { ...x, amount: e.target.value })} />
      </FormDialog>
    </>
  );
}
