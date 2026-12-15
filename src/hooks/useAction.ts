import { useMutation, useQueryClient } from '@tanstack/react-query';
import { useToast } from '@/components/Toast';
import { errorMessage } from '@/lib/errors';

/** Mutation that toasts on success/failure. Data is only reported saved after the database confirms. */
export function useAction<A, R = unknown>(fn: (a: A) => Promise<R>, opts: { success?: string; roomId?: string; groups?: string[]; onDone?: (r: R) => void } = {}) {
  const toast = useToast(); const qc = useQueryClient();
  return useMutation({
    mutationFn: fn,
    onSuccess: (r) => {
      if (opts.success) toast.success(opts.success);
      if (opts.roomId) (opts.groups?.length ? opts.groups : [undefined]).forEach((g) => qc.invalidateQueries({ queryKey: g ? ['r', opts.roomId, g] : ['r', opts.roomId] }));
      opts.onDone?.(r);
    },
    onError: (e) => toast.error(errorMessage(e)),
  });
}
