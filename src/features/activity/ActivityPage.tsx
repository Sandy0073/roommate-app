import { useState } from 'react';
import { useQuery } from '@tanstack/react-query';
import { Box, Chip, MenuItem, Paper } from '@mui/material';
import { Stack } from '@/components/Stack';
import { TextField } from '@/components/TextField';
import { Typography } from '@/components/Typography';
import { useRoom } from '@/features/rooms/RoomProvider';
import { EmptyState, ErrorState, ListSkeleton, PageHeader } from '@/components/ui';
import { listActivity } from '@/services/misc';
import { formatDateTime } from '@/lib/format';
import type { ActivityLog } from '@/types/db';

const SKIP = new Set(['updated_at', 'updated_by', 'created_at', 'id', 'room_id', 'period_id', 'posted_period_id']);
function diff(a: ActivityLog): { k: string; from: unknown; to: unknown }[] {
  const o = a.old_values ?? {}; const n = a.new_values ?? {};
  return Object.keys({ ...o, ...n }).filter((k) => !SKIP.has(k) && JSON.stringify(o[k]) !== JSON.stringify(n[k]) && (a.old_values || n[k] !== null)).map((k) => ({ k, from: o[k], to: n[k] }));
}
const show = (v: unknown) => (v === null || v === undefined ? '—' : typeof v === 'object' ? JSON.stringify(v) : String(v));

export default function ActivityPage() {
  const { room, nameOf } = useRoom(); const [entity, setEntity] = useState(''); const [limit, setLimit] = useState(50);
  const q = useQuery({ queryKey: ['r', room.id, 'activity', entity, limit], queryFn: () => listActivity(room.id, limit, entity || undefined), placeholderData: (p) => p });
  return (
    <>
      <PageHeader title="Activity" subtitle="A permanent record of financial changes. Nobody can edit it." actions={
        <TextField select size="small" label="Filter" value={entity} onChange={(e) => setEntity(e.target.value)} sx={{ minWidth: 180 }}>
          <MenuItem value="">Everything</MenuItem>{['expenses', 'contributions', 'income_transactions', 'monthly_periods', 'rent_payments', 'rent_contributions', 'room_members', 'budgets', 'rooms'].map((x) => <MenuItem key={x} value={x}>{x.replace(/_/g, ' ')}</MenuItem>)}
        </TextField>} />
      {q.isLoading ? <ListSkeleton /> : q.isError ? <ErrorState error={q.error} onRetry={() => q.refetch()} /> : !q.data?.length ? <EmptyState title="No activity yet" /> : (
        <Paper sx={{ overflow: 'hidden' }}>{q.data.map((a, i) => { const d = diff(a); const title = (a.new_values?.title ?? a.old_values?.title ?? '') as string; return (
          <Box key={a.id} component="details" sx={{ p: 2, borderTop: i ? 1 : 0, borderColor: 'divider', '& summary': { cursor: 'pointer', listStyle: 'none' }, '& summary::-webkit-details-marker': { display: 'none' } }}>
            <summary><Stack direction="row" spacing={1} sx={{ alignItems: 'center', flexWrap: 'wrap' }}>
              <Typography fontWeight={600}>{nameOf(a.actor_id)}</Typography><Chip size="small" label={a.action} color={a.action === 'reversed' ? 'error' : a.action === 'created' ? 'success' : 'default'} />
              <Typography>{a.entity_type.replace(/_/g, ' ')}{title ? `: ${title}` : ''}</Typography>
              <Typography variant="caption" color="text.secondary" sx={{ ml: 'auto' }}>{formatDateTime(a.created_at)}</Typography>
            </Stack></summary>
            <Box sx={{ mt: 1.5, display: 'grid', gap: 0.5, gridTemplateColumns: 'minmax(80px,auto) 1fr 1fr', fontSize: 13 }}>
              <Typography variant="caption" color="text.secondary">Field</Typography><Typography variant="caption" color="text.secondary">Previous</Typography><Typography variant="caption" color="text.secondary">New</Typography>
              {d.map((x) => (<Box key={x.k} sx={{ display: 'contents' }}><Typography variant="body2">{x.k}</Typography><Typography variant="body2" sx={{ wordBreak: 'break-word' }}>{show(x.from)}</Typography><Typography variant="body2" sx={{ wordBreak: 'break-word' }}>{show(x.to)}</Typography></Box>))}
            </Box>
          </Box>); })}</Paper>)}
      {q.data && q.data.length >= limit && <Box sx={{ textAlign: 'center', mt: 2 }}><Chip clickable label="Load more" onClick={() => setLimit((l) => l + 50)} /></Box>}
    </>
  );
}
