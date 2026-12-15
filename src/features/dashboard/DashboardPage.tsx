import { Link as RouterLink, useNavigate } from 'react-router-dom';
import { useQuery } from '@tanstack/react-query';
import { Alert, Box, Button, Card, CardContent, Chip, LinearProgress, Paper, Skeleton } from '@mui/material';
import { Stack } from '@/components/Stack';
import { Typography } from '@/components/Typography';
import Add from '@mui/icons-material/Add';
import { useRoom } from '@/features/rooms/RoomProvider';
import { EmptyState, ErrorState, Section, StatCard } from '@/components/ui';
import { BarSeries, Donut } from '@/components/charts';
import { getBalanceHistory, getSummary } from '@/services/fund';
import { listExpenses, emptyExpenseFilters } from '@/services/expenses';
import { getRentSummary } from '@/services/rent';
import { listActivity } from '@/services/misc';
import { addMonths, formatDate, formatMoney, monthLabel, percent, timeAgo } from '@/lib/format';

export default function DashboardPage() {
  const { room, thisMonth, nameOf, userId } = useRoom(); const nav = useNavigate(); const cur = room.currency; const m = (n: number) => formatMoney(n, cur);
  const summary = useQuery({ queryKey: ['r', room.id, 'summary', thisMonth], queryFn: () => getSummary(room.id, thisMonth) });
  const history = useQuery({ queryKey: ['r', room.id, 'history', thisMonth], queryFn: () => getBalanceHistory(room.id, addMonths(thisMonth, -5), thisMonth) });
  const recent = useQuery({ queryKey: ['r', room.id, 'expenses', 'recent'], queryFn: () => listExpenses(room.id, emptyExpenseFilters, 5) });
  const activity = useQuery({ queryKey: ['r', room.id, 'activity', 'recent'], queryFn: () => listActivity(room.id, 6) });
  const rent = useQuery({ queryKey: ['r', room.id, 'rent', 'summary', thisMonth], queryFn: () => getRentSummary(room.id, thisMonth) });
  const s = summary.data;

  if (summary.isError) return <ErrorState error={summary.error} onRetry={() => summary.refetch()} />;
  const mine = s?.members.find((x) => x.user_id === userId);

  return (
    <Stack spacing={3}>
      {s?.unclosed_previous && (
        <Alert severity="warning" action={<Button component={RouterLink} to="/closing" color="inherit" size="small">Review</Button>}>
          {monthLabel(s.unclosed_previous.month)} has not been closed yet.
        </Alert>
      )}
      {mine && mine.pending > 0 && <Alert severity="info">You still owe {m(mine.pending)} for {monthLabel(thisMonth)}{mine.awaiting > 0 ? ` (${m(mine.awaiting)} awaiting admin confirmation)` : ''}.</Alert>}

      <Card sx={{ bgcolor: 'primary.main', color: '#fff', backgroundImage: 'none', border: 0 }}>
        <CardContent sx={{ p: { xs: 3, md: 4 } }}>
          <Stack direction={{ xs: 'column', md: 'row' }} spacing={3} sx={{ justifyContent: 'space-between', alignItems: { md: 'center' } }}>
            <Box>
              <Typography variant="overline" sx={{ opacity: 0.85 }}>Available common balance · {monthLabel(thisMonth)}</Typography>
              {s ? <Typography variant="h2" className="tabular" sx={{ fontSize: { xs: '2.5rem', md: '3.25rem' }, mt: 0.5 }}>{m(s.available_balance)}</Typography> : <Skeleton width={220} height={70} sx={{ bgcolor: 'rgba(255,255,255,.25)' }} />}
              <Typography sx={{ opacity: 0.85, mt: 1 }}>Opening {m(s?.opening_balance ?? 0)} + contributions + other income − expenses. Rent is not included.</Typography>
            </Box>
            <Button size="large" variant="contained" startIcon={<Add />} onClick={() => nav('/expenses?add=1')}
              sx={{ bgcolor: '#fff', color: 'primary.main', '&:hover': { bgcolor: '#EEF2FF' }, minHeight: 56, px: 4, fontSize: '1.0625rem' }}>Add expense</Button>
          </Stack>
        </CardContent>
      </Card>

      <Box sx={{ display: 'grid', gap: 2, gridTemplateColumns: { xs: 'repeat(2, 1fr)', md: 'repeat(5, 1fr)' } }}>
        <StatCard label="Opening" value={s ? m(s.opening_balance) : '…'} />
        <StatCard label="Contributions" value={s ? m(s.contributions) : '…'} color="#16A34A" hint={s ? `of ${m(s.expected_contributions)} expected` : undefined} />
        <StatCard label="Other income" value={s ? m(s.other_income) : '…'} color="#06B6D4" />
        <StatCard label="Expenses" value={s ? m(s.expenses) : '…'} color="#DC2626" />
        <StatCard label="Pending dues" value={s ? m(s.pending_contributions) : '…'} color="#F59E0B" hint="not counted in balance" />
      </Box>

      <Box sx={{ display: 'grid', gap: 3, gridTemplateColumns: { xs: '1fr', lg: '3fr 2fr' } }}>
        <Section title="Monthly spending">
          {history.isLoading ? <Skeleton variant="rounded" height={260} /> : history.data?.some((h) => h.expenses > 0 || h.contributions > 0)
            ? <BarSeries data={(history.data ?? []).map((h) => ({ label: monthLabel(h.month, false).split(' ')[0], expenses: h.expenses, contributions: h.contributions }))}
                keys={[{ key: 'contributions', name: 'Contributions', color: '#06B6D4' }, { key: 'expenses', name: 'Expenses', color: '#4F46E5' }]} />
            : <EmptyState title="No spending yet" text="Charts appear once expenses are added." />}
        </Section>
        <Section title="Spending by category">
          {summary.isLoading ? <Skeleton variant="rounded" height={260} /> : s?.categories.length ? <Donut data={s.categories.map((c) => ({ name: c.name, value: c.total }))} /> : <EmptyState title="No expenses this month" />}
        </Section>
      </Box>

      <Box sx={{ display: 'grid', gap: 3, gridTemplateColumns: { xs: '1fr', lg: '1fr 1fr' } }}>
        <Section title="Recent expenses" action={<Button component={RouterLink} to="/expenses" size="small">View all</Button>}>
          {recent.data?.length ? <Stack spacing={1.5}>{recent.data.map((e) => (
            <Stack key={e.id} direction="row" spacing={2} sx={{ justifyContent: 'space-between' }}>
              <Box sx={{ minWidth: 0 }}><Typography fontWeight={600} noWrap>{e.title}</Typography><Typography variant="body2" color="text.secondary" noWrap>{e.category?.name} · {formatDate(e.expense_date)} · {nameOf(e.created_by)}</Typography></Box>
              <Typography fontWeight={700} className="tabular">{m(e.amount)}</Typography>
            </Stack>))}</Stack> : <EmptyState title="No expenses yet" />}
        </Section>
        <Section title="Contribution status" action={<Button component={RouterLink} to="/contributions" size="small">Manage</Button>}>
          {s?.members.length ? <Stack spacing={1.75}>{s.members.map((x) => (
            <Box key={x.user_id}>
              <Stack direction="row" sx={{ justifyContent: 'space-between', mb: 0.5 }}>
                <Typography fontWeight={600}>{nameOf(x.user_id)}</Typography>
                <Chip size="small" label={x.status === 'paid' ? 'Paid' : x.status === 'partial' ? `Partial · ${m(x.pending)} left` : 'Pending'} color={x.status === 'paid' ? 'success' : x.status === 'partial' ? 'warning' : 'default'} />
              </Stack>
              <LinearProgress variant="determinate" value={percent(x.paid, x.expected)} sx={{ height: 6, borderRadius: 3 }} />
            </Box>))}</Stack> : <EmptyState title="No dues this month" />}
        </Section>
      </Box>

      <Box sx={{ display: 'grid', gap: 3, gridTemplateColumns: { xs: '1fr', lg: '1fr 1fr' } }}>
        <Section title="Recent activity" action={<Button component={RouterLink} to="/activity" size="small">All activity</Button>}>
          {activity.data?.length ? <Stack spacing={1.25}>{activity.data.map((a) => (
            <Typography key={a.id} variant="body2"><b>{nameOf(a.actor_id)}</b> {a.action} {a.entity_type.replace(/_/g, ' ')} <Typography component="span" variant="caption" color="text.secondary">· {timeAgo(a.created_at)}</Typography></Typography>))}</Stack> : <EmptyState title="Nothing yet" />}
        </Section>
        <Section title="Rent (separate from the fund)" action={<Button component={RouterLink} to="/rent" size="small">Open</Button>}>
          {rent.data && rent.data.monthly_rent > 0 ? (
            <Paper variant="outlined" sx={{ p: 2, border: 0, bgcolor: 'action.hover' }}><Stack spacing={0.5}>
              <Typography>Monthly rent: <b>{m(rent.data.monthly_rent)}</b></Typography>
              <Typography>Paid to owner: <b>{m(rent.data.paid_to_owner)}</b></Typography>
              <Typography>Still to reach owner: <b>{m(rent.data.owner_pending)}</b></Typography>
              <Typography>Pending from members: <b>{m(rent.data.pending_from_members)}</b></Typography>
            </Stack></Paper>
          ) : <EmptyState title="Rent not set up" text="An admin can set the monthly rent." />}
        </Section>
      </Box>
    </Stack>
  );
}
