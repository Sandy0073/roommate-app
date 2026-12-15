import { useEffect, useMemo, useRef, useState } from 'react';
import { Controller, useForm } from 'react-hook-form';
import { zodResolver } from '@hookform/resolvers/zod';
import { z } from 'zod';
import { Alert, Button, Chip, MenuItem } from '@mui/material';
import { Typography } from '@/components/Typography';
import { Stack } from '@/components/Stack';
import { TextField } from '@/components/TextField';
import Attach from '@mui/icons-material/AttachFile';
import { useRoom } from '@/features/rooms/RoomProvider';
import { useToast } from '@/components/Toast';
import { CancelSave, DateField, FormDialog, MemberField, MethodField, MoneyField } from '@/components/forms';
import { amountSchema, dateSchema, methodSchema } from '@/utils/validation';
import { addExpense, updateExpense, uploadExpenseReceipt, validateReceipt } from '@/services/expenses';
import { errorMessage } from '@/lib/errors';
import { uuid } from '@/lib/format';
import { useQueryClient } from '@tanstack/react-query';
import type { Expense } from '@/types/db';

const schema = z.object({
  title: z.string().trim().min(1, 'Enter a title').max(100), amount: amountSchema, categoryId: z.string().min(1, 'Choose a category'),
  date: dateSchema, paidBy: z.string().min(1, 'Choose who paid'), method: methodSchema,
  description: z.string().max(1000).optional(), notes: z.string().max(1000).optional(),
});
type V = z.infer<typeof schema>;

export default function ExpenseForm({ open, onClose, expense, quick }: { open: boolean; onClose: () => void; expense?: Expense | null; quick?: boolean }) {
  const { room, userId, activeMembers, members, categories, today } = useRoom();
  const toast = useToast(); const qc = useQueryClient();
  const [files, setFiles] = useState<File[]>([]); const [err, setErr] = useState('');
  const requestId = useRef(uuid());           // stays the same across retries so a double-tap can never create two expenses
  const other = useMemo(() => categories.find((c) => c.name === 'Other')?.id ?? '', [categories]);
  const defaults = useMemo<V>(() => expense ? {
    title: expense.title, amount: String(expense.amount), categoryId: expense.category_id, date: expense.expense_date, paidBy: expense.paid_by,
    method: expense.payment_method, description: expense.description ?? '', notes: expense.notes ?? '',
  } : { title: '', amount: '', categoryId: '', date: today, paidBy: userId, method: 'cash', description: '', notes: '' }, [expense, today, userId]);
  const f = useForm<V>({ resolver: zodResolver(schema), defaultValues: defaults });
  useEffect(() => { if (open) { f.reset(defaults); setFiles([]); setErr(''); requestId.current = uuid(); } }, [open, defaults, f]);
  const catName = (id: string) => categories.find((c) => c.id === id)?.name ?? '';
  const selectable = expense ? members : activeMembers;

  const submit = f.handleSubmit(async (v) => {
    setErr('');
    const title = v.title.trim() || catName(v.categoryId);
    try {
      let id = expense?.id;
      if (expense) await updateExpense(expense.id, { title, amount: v.amount, categoryId: v.categoryId, date: v.date, paidBy: v.paidBy, method: v.method, description: v.description, notes: v.notes }, expense.updated_at);
      else id = await addExpense({ roomId: room.id, title, amount: v.amount, categoryId: v.categoryId, date: v.date, paidBy: v.paidBy, method: v.method, description: v.description, notes: v.notes, requestId: requestId.current });
      let receiptFailed = false;
      for (const file of files) { try { await uploadExpenseReceipt(room.id, id!, file); } catch { receiptFailed = true; } }
      qc.invalidateQueries({ queryKey: ['r', room.id] });
      if (receiptFailed) toast.warning('Expense saved, but a receipt could not be uploaded. Open the expense to try again.'); else toast.success(expense ? 'Expense updated' : 'Expense saved');
      onClose();
    } catch (e) { setErr(errorMessage(e)); }
  });

  return (
    <FormDialog open={open} onClose={onClose} title={expense ? 'Edit expense' : quick ? 'Quick expense' : 'Add expense'}
      actions={<CancelSave onCancel={onClose} busy={f.formState.isSubmitting} label={expense ? 'Save changes' : 'Save expense'} />}>
      <form id="dialog-form" noValidate onSubmit={submit}>
        <Stack spacing={2.5}>
          {err && <Alert severity="error">{err}</Alert>}
          <Controller name="amount" control={f.control} render={({ field, fieldState }) => (
            <MoneyField {...field} label="Amount" autoFocus={!!quick} error={!!fieldState.error} helperText={fieldState.error?.message} />)} />
          <Controller name="categoryId" control={f.control} render={({ field, fieldState }) => quick ? (
            <Stack spacing={1}>
              <Typography variant="body2" color="text.secondary">Category</Typography>
              <Stack direction="row" flexWrap="wrap" gap={1}>
                {categories.map((c) => <Chip key={c.id} label={c.name} clickable color={field.value === c.id ? 'primary' : 'default'} variant={field.value === c.id ? 'filled' : 'outlined'}
                  onClick={() => { field.onChange(c.id); if (!f.getValues('title')) f.setValue('title', c.name); }} />)}
              </Stack>
              {fieldState.error && <Typography variant="caption" color="error">{fieldState.error.message}</Typography>}
            </Stack>
          ) : (
            <TextField select label="Category" {...field} error={!!fieldState.error} helperText={fieldState.error?.message}>
              {categories.map((c) => <MenuItem key={c.id} value={c.id}>{c.name}</MenuItem>)}
            </TextField>)} />
          {!quick && <TextField label="Title" {...f.register('title')} error={!!f.formState.errors.title} helperText={f.formState.errors.title?.message} inputProps={{ maxLength: 100 }} />}
          {quick && <TextField label="Title (optional)" {...f.register('title')} placeholder={catName(f.watch('categoryId')) || 'e.g. Vegetables'} inputProps={{ maxLength: 100 }} />}
          {!quick && (<>
            <Stack direction={{ xs: 'column', sm: 'row' }} spacing={2}>
              <Controller name="date" control={f.control} render={({ field, fieldState }) => <DateField {...field} max={today} label="Date" error={!!fieldState.error} helperText={fieldState.error?.message} />} />
              <Controller name="method" control={f.control} render={({ field }) => <MethodField {...field} />} />
            </Stack>
            <Controller name="paidBy" control={f.control} render={({ field, fieldState }) => <MemberField {...field} members={selectable} label="Paid by" error={!!fieldState.error} helperText={fieldState.error?.message} />} />
            <TextField label="Description (optional)" multiline minRows={2} {...f.register('description')} inputProps={{ maxLength: 1000 }} />
            <TextField label="Notes (optional)" {...f.register('notes')} inputProps={{ maxLength: 1000 }} />
            <Stack spacing={1}>
              <Button component="label" variant="outlined" startIcon={<Attach />} sx={{ alignSelf: 'flex-start' }}>Attach receipt
                <input hidden type="file" accept="image/jpeg,image/png,image/webp,application/pdf" capture="environment" multiple onChange={(e) => {
                  const picked = Array.from(e.target.files ?? []); const bad = picked.map(validateReceipt).find(Boolean);
                  if (bad) toast.error(bad); else setFiles((x) => [...x, ...picked].slice(0, 5)); e.target.value = '';
                }} />
              </Button>
              <Stack direction="row" gap={1} flexWrap="wrap">{files.map((fl, i) => <Chip key={i} label={fl.name} onDelete={() => setFiles((x) => x.filter((_, j) => j !== i))} />)}</Stack>
            </Stack>
          </>)}
          {quick && <Controller name="date" control={f.control} render={({ field }) => <input type="hidden" {...field} />} />}
          {quick && !f.getValues('categoryId') && other && null}
        </Stack>
      </form>
    </FormDialog>
  );
}
