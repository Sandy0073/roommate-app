import { Bar, BarChart, CartesianGrid, Cell, Legend, Line, LineChart, Pie, PieChart, ResponsiveContainer, Tooltip, XAxis, YAxis } from 'recharts';
import { useTheme } from '@mui/material/styles';
import { Box } from '@mui/material';
import { formatMoney } from '@/lib/format';

export const SERIES = ['#4F46E5', '#06B6D4', '#F59E0B', '#16A34A', '#DC2626', '#8B5CF6', '#EC4899', '#64748B'];
const compact = (n: number) => formatMoney(n, 'INR', { compact: true });

function useAxis() { const t = useTheme(); return { tick: { fill: t.palette.text.secondary, fontSize: 12 }, grid: t.palette.divider, tip: { background: t.palette.background.paper, border: `1px solid ${t.palette.divider}`, borderRadius: 8, color: t.palette.text.primary } }; }
const Wrap = ({ h = 260, children }: { h?: number; children: React.ReactElement }) => <Box sx={{ width: '100%', height: h }}><ResponsiveContainer width="100%" height="100%">{children}</ResponsiveContainer></Box>;

export function BarSeries({ data, keys, h }: { data: Record<string, string | number>[]; keys: { key: string; name: string; color: string }[]; h?: number }) {
  const a = useAxis();
  return (<Wrap h={h}><BarChart data={data} margin={{ left: -8, right: 8, top: 8 }}>
    <CartesianGrid vertical={false} stroke={a.grid} /><XAxis dataKey="label" tick={a.tick} tickLine={false} axisLine={false} />
    <YAxis tick={a.tick} tickLine={false} axisLine={false} tickFormatter={compact} width={52} />
    <Tooltip contentStyle={a.tip} formatter={(v) => formatMoney(Number(v))} cursor={{ fill: 'rgba(99,102,241,0.08)' }} />
    {keys.length > 1 && <Legend />}
    {keys.map((k) => <Bar key={k.key} dataKey={k.key} name={k.name} fill={k.color} radius={[6, 6, 0, 0]} maxBarSize={36} />)}
  </BarChart></Wrap>);
}
export function LineSeries({ data, dataKey, name, h }: { data: Record<string, string | number>[]; dataKey: string; name: string; h?: number }) {
  const a = useAxis();
  return (<Wrap h={h}><LineChart data={data} margin={{ left: -8, right: 8, top: 8 }}>
    <CartesianGrid vertical={false} stroke={a.grid} /><XAxis dataKey="label" tick={a.tick} tickLine={false} axisLine={false} />
    <YAxis tick={a.tick} tickLine={false} axisLine={false} tickFormatter={compact} width={52} />
    <Tooltip contentStyle={a.tip} formatter={(v) => formatMoney(Number(v))} />
    <Line type="monotone" dataKey={dataKey} name={name} stroke="#4F46E5" strokeWidth={2.5} dot={{ r: 3 }} />
  </LineChart></Wrap>);
}
export function Donut({ data, h = 240 }: { data: { name: string; value: number }[]; h?: number }) {
  const a = useAxis();
  return (<Wrap h={h}><PieChart>
    <Pie data={data} dataKey="value" nameKey="name" innerRadius="58%" outerRadius="85%" paddingAngle={2} stroke="none">
      {data.map((_, i) => <Cell key={i} fill={SERIES[i % SERIES.length]} />)}
    </Pie>
    <Tooltip contentStyle={a.tip} formatter={(v) => formatMoney(Number(v))} />
    <Legend verticalAlign="bottom" iconType="circle" />
  </PieChart></Wrap>);
}
