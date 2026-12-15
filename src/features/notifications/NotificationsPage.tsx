import { useQuery } from '@tanstack/react-query';
import { Box, Button, Paper } from '@mui/material';
import { Stack } from '@/components/Stack';
import { Typography } from '@/components/Typography';
import { useRoom } from '@/features/rooms/RoomProvider';
import { EmptyState, ErrorState, ListSkeleton, PageHeader } from '@/components/ui';
import { listNotifications, markNotificationsRead } from '@/services/misc';
import { timeAgo } from '@/lib/format';
import { useAction } from '@/hooks/useAction';

export default function NotificationsPage() {
  const { room } = useRoom();
  const q = useQuery({ queryKey: ['r', room.id, 'notifications'], queryFn: () => listNotifications(room.id) });
  const read = useAction((id: string | null) => markNotificationsRead(room.id, id), { roomId: room.id, groups: ['notifications'] });
  const unread = q.data?.filter((n) => !n.read_at).length ?? 0;
  return (
    <>
      <PageHeader title="Notifications" subtitle={unread ? `${unread} unread` : 'You are all caught up'} actions={unread > 0 && <Button onClick={() => read.mutate(null)}>Mark all as read</Button>} />
      {q.isLoading ? <ListSkeleton /> : q.isError ? <ErrorState error={q.error} onRetry={() => q.refetch()} /> : !q.data?.length ? <EmptyState title="No notifications yet" text="You will see new expenses, payments and monthly closings here." /> : (
        <Paper sx={{ overflow: 'hidden' }}>{q.data.map((n, i) => (
          <Stack key={n.id} direction="row" spacing={1.5} onClick={() => !n.read_at && read.mutate(n.id)} sx={{ p: 2, borderTop: i ? 1 : 0, borderColor: 'divider', cursor: n.read_at ? 'default' : 'pointer', bgcolor: n.read_at ? 'transparent' : 'action.hover' }}>
            <Box sx={{ width: 8, height: 8, mt: 1, borderRadius: '50%', flexShrink: 0, bgcolor: n.read_at ? 'transparent' : 'primary.main' }} />
            <Box sx={{ flex: 1, minWidth: 0 }}><Typography fontWeight={n.read_at ? 500 : 700}>{n.title}</Typography>{n.body && <Typography variant="body2" color="text.secondary">{n.body}</Typography>}</Box>
            <Typography variant="caption" color="text.secondary" sx={{ flexShrink: 0 }}>{timeAgo(n.created_at)}</Typography>
          </Stack>))}</Paper>)}
    </>
  );
}
