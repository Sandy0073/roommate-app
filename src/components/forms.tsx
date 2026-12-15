import type { ReactNode } from 'react';
import { Box, Button, Dialog, DialogActions, DialogContent, DialogTitle, IconButton, MenuItem, useMediaQuery } from '@mui/material';
import { Typography } from '@/components/Typography';
import { Stack } from '@/components/Stack';
import { TextField } from '@/components/TextField';
import type { TFProps as TextFieldProps } from '@/components/TextField';
import { useTheme } from '@mui/material/styles';
import Left from '@mui/icons-material/ChevronLeft';
import Right from '@mui/icons-material/ChevronRight';
import Close from '@mui/icons-material/Close';
import { PAY_METHODS, type Member } from '@/types/db';
import { addMonths, monthLabel } from '@/lib/format';

/** Full-screen sheet on phones, centered dialog elsewhere. */
export function FormDialog({ open, title, onClose, children, actions }: { open: boolean; title: string; onClose: () => void; children: ReactNode; actions: ReactNode }) {
  const t = useTheme(); const full = useMediaQuery(t.breakpoints.down('sm'));
  return (
    <Dialog open={open} onClose={onClose} fullScreen={full} fullWidth maxWidth="sm" scroll="paper">
      <DialogTitle sx={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', pr: 1.5 }}>
        {title}<IconButton aria-label="Close" onClick={onClose}><Close /></IconButton>
      </DialogTitle>
      <DialogContent dividers sx={{ pt: 2.5 }}><Stack spacing={2.5} sx={{ pt: 0.5 }}>{children}</Stack></DialogContent>
      <DialogActions sx={{ px: 3, py: 2, pb: 'calc(16px + env(safe-area-inset-bottom))' }}>{actions}</DialogActions>
    </Dialog>
  );
}
export function MoneyField(props: TextFieldProps) {
  return <TextField {...props} inputProps={{ inputMode: 'decimal', autoComplete: 'off', ...props.inputProps }} InputProps={{ startAdornment: <Typography sx={{ mr: 0.75 }} color="text.secondary">₹</Typography>, ...props.InputProps }} />;
}
export function MethodField(props: TextFieldProps) {
  return <TextField select label="Payment method" {...props}>{PAY_METHODS.map((m) => <MenuItem key={m.value} value={m.value}>{m.label}</MenuItem>)}</TextField>;
}
export function MemberField({ members, ...props }: TextFieldProps & { members: Member[] }) {
  return <TextField select {...props}>{members.map((m) => <MenuItem key={m.user_id} value={m.user_id}>{m.profile?.full_name || m.profile?.email}{m.status === 'inactive' ? ' (inactive)' : ''}</MenuItem>)}</TextField>;
}
export function DateField(props: TextFieldProps & { max?: string }) {
  const { max, ...rest } = props;
  return <TextField type="date" InputLabelProps={{ shrink: true }} inputProps={{ max }} {...rest} />;
}
export function MonthSwitcher({ month, onChange, max }: { month: string; onChange: (m: string) => void; max?: string }) {
  return (
    <Stack direction="row" alignItems="center" spacing={0.5}>
      <IconButton aria-label="Previous month" onClick={() => onChange(addMonths(month, -1))}><Left /></IconButton>
      <Typography fontWeight={700} sx={{ minWidth: 120, textAlign: 'center' }}>{monthLabel(month)}</Typography>
      <IconButton aria-label="Next month" disabled={!!max && addMonths(month, 1) > max} onClick={() => onChange(addMonths(month, 1))}><Right /></IconButton>
    </Stack>
  );
}
export function Spacer() { return <Box sx={{ flex: 1 }} />; }
export function CancelSave({ onCancel, busy, disabled, label = 'Save' }: { onCancel: () => void; busy?: boolean; disabled?: boolean; label?: string }) {
  return (<><Button color="inherit" onClick={onCancel}>Cancel</Button><Button type="submit" form="dialog-form" variant="contained" disabled={busy || disabled}>{busy ? 'Saving…' : label}</Button></>);
}
