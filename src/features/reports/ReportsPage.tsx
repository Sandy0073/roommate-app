import { useState } from 'react';
import { useQuery } from '@tanstack/react-query';
import { Box, Button, Chip, Menu, MenuItem, Paper, ToggleButton, ToggleButtonGroup } from '@mui/material';
import { Stack } from '@/components/Stack';
import { Typography } from '@/components/Typography';
import Download from '@mui/icons-material/FileDownloadOutlined';
import { useRoom } from '@/features/rooms/RoomProvider';
import { EmptyState, ErrorState, Section, StatCard } from '@/components/ui';
import { BarSeries, Donut, LineSeries } from '@/components/charts';
import { MonthSwitcher } from '@/components/forms';
import { getBalanceHistory, getExpenseReport } from '@/services/fund';
import { emptyExpenseFilters, listExpenses } from '@/services/expenses';
import { listAllContributions } from '@/services/contributions';
import { listIncome } from '@/services/income';
import { listRentHistory } from '@/services/rent';
import { addMonths, formatMoney, monthLabel, ymd, percent } from '@/lib/format';
import { useToast } from '@/components/Toast';
import { errorMessage } from '@/lib/errors';
import { downloadCsv, downloadExcel, downloadPdf, type Table } from './export';

const lastDay = (month: string) => { const [y, m] = ymd(month); return `${y}-${String(m).padStart(2, '0')}-${String(new Date(y, m, 0).getDate()).padStart(2, '0')}`; };

export default function ReportsPage() {
  const { room, thisMonth, nameOf, categories } = useRoom(); const toast = useToast(); const m = (n: number) => formatMoney(n, room.currency);
  const [scope, setScope] = useState<'month' | 'year'>('month'); const [month, setMonth] = useState(thisMonth); const [menu, setMenu] = useState<HTMLElement | null>(null); const [busy, setBusy] = useState(false);
  const [y] = ymd(month); const from = scope === 'month' ? month : `${y}-01-01`; const to = scope === 'month' ? lastDay(month) : `${y}-12-31`;
  const label = scope === 'month' ? monthLabel(month) : String(y);
  const rep = useQuery({ queryKey: ['r', room.id, 'reports', 'exp', from, to], queryFn: () => getExpenseReport(room.id, from, to) });
  const hist = useQuery({ queryKey: ['r', room.id, 'reports', 'hist', from, to], queryFn: () => getBalanceHistory(room.id, from, to) });
  const rent = useQuery({ queryKey: ['r', room.id, 'reports', 'rent'], queryFn: () => listRentHistory(room.id) });
  const h = hist.data ?? []; const r = rep.data;
  const income = h.reduce((s, x) => s + Number(x.other_income), 0); const contrib = h.reduce((s, x) => s + Number(x.contributions), 0);
  const rentPaid = (rent.data ?? []).filter((x) => x.month >= from && x.month <= to).reduce((s, x) => s + Number(x.amount), 0);
  const short = (d: string) => monthLabel(d, false).split(' ')[0];

  async function build(): Promise<Table[]> {
    const [exp, con, inc] = await Promise.all([listExpenses(room.id, { ...emptyExpenseFilters, from, to, status: 'all' }, 5000), listAllContributions(room.id, from, to), listIncome(room.id, from, to)]);
    const catName = (id: string) => categories.find((c) => c.id === id)?.name ?? '';
    return [
      { name: 'Summary', head: ['Month', 'Opening', 'Contributions', 'Other income', 'Expenses', 'Closing', 'Status'], rows: h.map((x) => [monthLabel(x.month), x.opening_balance, x.contributions, x.other_income, x.expenses, x.closing_balance, x.status]) },
      { name: 'Expenses', head: ['Date', 'Title', 'Category', 'Amount', 'Paid by', 'Method', 'Added by', 'Status', 'Notes'], rows: exp.map((e) => [e.expense_date, e.title, e.category?.name ?? catName(e.category_id), e.amount, nameOf(e.paid_by), e.payment_method, nameOf(e.created_by), e.status, e.notes ?? '']) },
      { name: 'Category totals', head: ['Category', 'Total', 'Count'], rows: (r?.by_category ?? []).map((c) => [c.name, c.total, c.count]) },
      { name: 'Contributions', head: ['Paid on', 'Member', 'Amount', 'Method', 'Status'], rows: con.map((c) => [c.paid_on, nameOf(c.user_id), c.amount, c.payment_method, c.status]) },
      { name: 'Other income', head: ['Date', 'Title', 'Category', 'Amount', 'Received by', 'Status'], rows: inc.map((i) => [i.income_date, i.title, i.category, i.amount, nameOf(i.received_by), i.status]) },
      { name: 'Rent paid to owner', head: ['Month', 'Amount'], rows: [...(rent.data ?? []).filter((x) => x.month >= from && x.month <= to).reduce((a, x) => a.set(x.month, (a.get(x.month) ?? 0) + Number(x.amount)), new Map<string, number>()).entries()].map(([mo, a]) => [monthLabel(mo), a]) },
    ];
  }
  const exportAs = async (kind: 'csv' | 'xlsx' | 'pdf') => {
    setMenu(null); setBusy(true);
    try {
      const t = await build(); const file = `roommate-${room.name.replace(/[^\w-]+/g, '-')}-${scope === 'month' ? month.slice(0, 7) : y}`;
      if (kind === 'csv') downloadCsv(t[1], file + '-expenses'); else if (kind === 'xlsx') await downloadExcel(t, file); else await downloadPdf(`${room.name}: ${label}`, t, file);
      toast.success('Report downloaded');
    } catch (e) { toast.error(errorMessage(e)); } finally { setBusy(false); }
  };

  return (
    <>
      <Stack direction={{ xs: 'column', sm: 'row' }} spacing={1.5} sx={{ mb: 3, justifyContent: 'space-between', alignItems: { sm: 'center' } }}>
        <Box><Typography variant="h4" component="h1">Reports</Typography><Typography color="text.secondary">{label}</Typography></Box>
        <Stack direction="row" spacing={1} sx={{ alignItems: 'center', flexWrap: 'wrap' }}>
          <ToggleButtonGroup size="small" exclusive value={scope} onChange={(_, v) => v && setScope(v)}><ToggleButton value="month">Month</ToggleButton><ToggleButton value="year">Year</ToggleButton></ToggleButtonGroup>
          <MonthSwitcher month={scope === 'year' ? `${y}-01-01` : month} onChange={(v) => setMonth(scope === 'year' ? addMonths(v, 0) : v)} max={scope === 'year' ? `${ymd(thisMonth)[0]}-12-01` : thisMonth} />
          <Button variant="contained" startIcon={<Download />} disabled={busy} onClick={(e) => setMenu(e.currentTarget)}>{busy ? 'Preparing…' : 'Export'}</Button>
          <Menu anchorEl={menu} open={!!menu} onClose={() => setMenu(null)}><MenuItem onClick={() => exportAs('pdf')}>PDF report</MenuItem><MenuItem onClick={() => exportAs('xlsx')}>Excel workbook (all sections)</MenuItem><MenuItem onClick={() => exportAs('csv')}>CSV (expenses)</MenuItem></Menu>
        </Stack>
      </Stack>
      {rep.isError ? <ErrorState error={rep.error} onRetry={() => rep.refetch()} /> : (<Stack spacing={3}>
        <Box sx={{ display: 'grid', gap: 2, gridTemplateColumns: { xs: '1fr 1fr', md: 'repeat(5,1fr)' } }}>
          <StatCard label="Expenses" value={m(r?.total ?? 0)} hint={`${r?.count ?? 0} entries`} color="#DC2626" /><StatCard label="Contributions" value={m(contrib)} color="#16A34A" />
          <StatCard label="Other income" value={m(income)} color="#06B6D4" /><StatCard label="Net" value={m(contrib + income - (r?.total ?? 0))} /><StatCard label="Rent paid to owner" value={m(rentPaid)} hint="not in fund" />
        </Box>
        <Box sx={{ display: 'grid', gap: 3, gridTemplateColumns: { xs: '1fr', lg: '1fr 1fr' } }}>
          <Section title="Monthly spending">{h.length ? <BarSeries data={h.map((x) => ({ label: short(x.month), expenses: x.expenses }))} keys={[{ key: 'expenses', name: 'Expenses', color: '#4F46E5' }]} /> : <EmptyState title="No data in this period" />}</Section>
          <Section title="Category distribution">{r?.by_category.length ? <Donut data={r.by_category.map((c) => ({ name: c.name, value: c.total }))} /> : <EmptyState title="No expenses" />}</Section>
          <Section title="Income versus expenses">{h.length ? <BarSeries data={h.map((x) => ({ label: short(x.month), income: Number(x.contributions) + Number(x.other_income), expenses: x.expenses }))} keys={[{ key: 'income', name: 'Income', color: '#16A34A' }, { key: 'expenses', name: 'Expenses', color: '#DC2626' }]} /> : <EmptyState title="No data" />}</Section>
          <Section title="Balance trend">{h.length ? <LineSeries data={h.map((x) => ({ label: short(x.month), balance: x.closing_balance }))} dataKey="balance" name="Balance" /> : <EmptyState title="No data" />}</Section>
          <Section title="Contribution completion">{h.length ? <BarSeries data={h.map((x) => ({ label: short(x.month), collected: x.paid_towards_dues, pending: Math.max(Number(x.expected_contributions) - Number(x.paid_towards_dues), 0) }))} keys={[{ key: 'collected', name: 'Collected', color: '#16A34A' }, { key: 'pending', name: 'Pending', color: '#F59E0B' }]} /> : <EmptyState title="No data" />}</Section>
          <Section title="Member activity">{r?.by_member.length ? (<Stack spacing={1.5}>{r.by_member.map((x) => (
            <Stack key={x.user_id} direction="row" sx={{ justifyContent: 'space-between' }}><Typography fontWeight={600}>{nameOf(x.user_id)}</Typography><Typography variant="body2" color="text.secondary">paid {m(x.paid_expenses)} · {x.expenses_added} added · contributed {m(x.contributed)}</Typography></Stack>))}</Stack>) : <EmptyState title="No activity" />}</Section>
        </Box>
        <Section title="Balance history">{!h.length ? <EmptyState title="No months in range" /> : (
          <Stack spacing={0}>{h.map((x, i) => (
            <Stack key={x.month} direction="row" spacing={1} sx={{ py: 1.25, borderTop: i ? 1 : 0, borderColor: 'divider', justifyContent: 'space-between', alignItems: 'center' }}>
              <Box><Typography fontWeight={600}>{monthLabel(x.month)} <Chip size="small" sx={{ ml: 1 }} label={x.status} /></Typography><Typography variant="body2" color="text.secondary">Collected {percent(Number(x.paid_towards_dues), Number(x.expected_contributions))}% of dues · carried {x.carry_forward === null ? '—' : m(Number(x.carry_forward))}</Typography></Box>
              <Typography fontWeight={700} className="tabular">{m(x.closing_balance)}</Typography>
            </Stack>))}</Stack>)}</Section>
        <Paper sx={{ p: 2 }}><Typography variant="body2" color="text.secondary">All figures are calculated by the database from confirmed records only. Rent is reported separately and never changes the common fund.</Typography></Paper>
      </Stack>)}
    </>
  );
}
