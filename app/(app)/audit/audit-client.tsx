"use client";

import { usePathname, useRouter, useSearchParams } from "next/navigation";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";

export function DateRange({ from, to }: { from: string; to: string }) {
  const router = useRouter();
  const pathname = usePathname();
  const params = useSearchParams();
  const set = (k: string, v: string) => {
    const next = new URLSearchParams(params.toString());
    if (v) next.set(k, v);
    else next.delete(k);
    next.delete("page");
    router.replace(`${pathname}?${next.toString()}`, { scroll: false });
  };
  return (
    <div className="mb-4 grid gap-2 text-sm sm:flex sm:items-center">
      <div className="flex items-center gap-2">
        <Label htmlFor="audit-from" className="w-10 shrink-0 text-muted-foreground sm:w-auto">
          From
        </Label>
        <Input id="audit-from" type="date" value={from} onChange={(e) => set("from", e.target.value)} className="h-9 min-w-0 sm:w-auto" />
      </div>
      <div className="flex items-center gap-2">
        <Label htmlFor="audit-to" className="w-10 shrink-0 text-muted-foreground sm:w-auto">
          To
        </Label>
        <Input id="audit-to" type="date" value={to} onChange={(e) => set("to", e.target.value)} className="h-9 min-w-0 sm:w-auto" />
      </div>
    </div>
  );
}
