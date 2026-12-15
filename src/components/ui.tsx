import type { ReactNode } from 'react';
import { Alert, Box, Button, Card, CardContent, Paper, Skeleton } from '@mui/material';
import { Typography } from '@/components/Typography';
import { Stack } from '@/components/Stack';
import InboxOutlined from '@mui/icons-material/InboxOutlined';
import { errorMessage } from '@/lib/errors';

export function PageHeader({ title, subtitle, actions }: { title: string; subtitle?: string; actions?: ReactNode }) {
  return (
    <Stack direction={{ xs: 'column', sm: 'row' }} spacing={1.5} sx={{ mb: 3, justifyContent: 'space-between', alignItems: { xs: 'stretch', sm: 'center' } }}>
      <Box sx={{ minWidth: 0 }}>
        <Typography variant="h4" component="h1" noWrap>{title}</Typography>
        {subtitle && <Typography color="text.secondary">{subtitle}</Typography>}
      </Box>
      {actions && <Stack direction="row" spacing={1} flexWrap="wrap" useFlexGap>{actions}</Stack>}
    </Stack>
  );
}
export function EmptyState({ title, text, action }: { title: string; text?: string; action?: ReactNode }) {
  return (
    <Paper sx={{ p: 5, textAlign: 'center', borderStyle: 'dashed' }}>
      <InboxOutlined sx={{ fontSize: 40, color: 'text.disabled', mb: 1 }} />
      <Typography variant="subtitle1">{title}</Typography>
      {text && <Typography color="text.secondary" sx={{ mt: 0.5 }}>{text}</Typography>}
      {action && <Box sx={{ mt: 2 }}>{action}</Box>}
    </Paper>
  );
}
export function ErrorState({ error, onRetry }: { error: unknown; onRetry?: () => void }) {
  return <Alert severity="error" action={onRetry && <Button color="inherit" size="small" onClick={onRetry}>Retry</Button>}>{errorMessage(error)}</Alert>;
}
export function ListSkeleton({ rows = 5 }: { rows?: number }) {
  return <Stack spacing={1}>{Array.from({ length: rows }).map((_, i) => <Skeleton key={i} variant="rounded" height={64} />)}</Stack>;
}
export function StatCard({ label, value, hint, color }: { label: string; value: ReactNode; hint?: string; color?: string }) {
  return (
    <Card sx={{ height: '100%' }}><CardContent>
      <Typography variant="overline" color="text.secondary">{label}</Typography>
      <Typography variant="h5" className="tabular" sx={{ color: color ?? 'text.primary', mt: 0.5 }}>{value}</Typography>
      {hint && <Typography variant="caption" color="text.secondary">{hint}</Typography>}
    </CardContent></Card>
  );
}
export function Section({ title, action, children }: { title: string; action?: ReactNode; children: ReactNode }) {
  return (
    <Paper sx={{ p: { xs: 2, sm: 3 }, borderRadius: 4, height: '100%' }}>
      <Stack direction="row" justifyContent="space-between" alignItems="center" sx={{ mb: 2 }}>
        <Typography variant="h6">{title}</Typography>{action}
      </Stack>
      {children}
    </Paper>
  );
}
