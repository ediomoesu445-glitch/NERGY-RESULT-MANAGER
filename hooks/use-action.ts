"use client";

import { useTransition } from "react";
import { toast } from "sonner";
import type { ActionResult } from "@/lib/action";

/** Run a server action with a pending state and success/error toasts. */
export function useAction() {
  const [pending, start] = useTransition();
  function run<T>(
    fn: () => Promise<ActionResult<T>>,
    opts: { success?: string; onSuccess?: (data: T) => void; onError?: (r: Extract<ActionResult<T>, { ok: false }>) => void } = {},
  ) {
    start(async () => {
      const res = await fn();
      if (res.ok) {
        if (opts.success) toast.success(opts.success);
        opts.onSuccess?.(res.data);
      } else {
        toast.error(res.error);
        opts.onError?.(res);
      }
    });
  }
  return { pending, run };
}
