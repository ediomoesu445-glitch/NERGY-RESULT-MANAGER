"use client";

import { ChevronLeft, ChevronRight, Search, X } from "lucide-react";
import { usePathname, useRouter, useSearchParams } from "next/navigation";
import { useEffect, useState, useTransition } from "react";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select";

const ALL = "__all__";

/** Updates the URL's search params; the server component re-renders with the new filter. */
function useQueryUpdater() {
  const router = useRouter();
  const pathname = usePathname();
  const params = useSearchParams();
  const [pending, start] = useTransition();
  const set = (patch: Record<string, string | null>) => {
    const next = new URLSearchParams(params.toString());
    for (const [k, v] of Object.entries(patch)) {
      if (v) next.set(k, v);
      else next.delete(k);
    }
    if (!("page" in patch)) next.delete("page");
    start(() => router.replace(`${pathname}?${next.toString()}`, { scroll: false }));
  };
  return { set, pending };
}

export function DirectoryFilters({
  q,
  arm,
  gender,
  arms,
  extra,
  placeholder = "Search by name or admission number",
}: {
  placeholder?: string;
  q: string;
  arm?: string;
  gender?: string;
  arms?: { id: string; label: string }[];
  extra?: React.ReactNode;
}) {
  const { set, pending } = useQueryUpdater();
  const [text, setText] = useState(q);

  // Debounced search as you type.
  useEffect(() => {
    if (text === q) return;
    const t = setTimeout(() => set({ q: text || null }), 300);
    return () => clearTimeout(t);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [text]);

  return (
    <div className="mb-4 flex flex-col gap-2 sm:flex-row sm:items-center" data-pending={pending || undefined}>
      <div className="relative flex-1">
        <Search className="pointer-events-none absolute left-2.5 top-1/2 size-4 -translate-y-1/2 text-muted-foreground" />
        <Input
          value={text}
          onChange={(e) => setText(e.target.value)}
          placeholder={placeholder}
          className="h-9 pl-8"
          aria-label="Search"
        />
        {text && (
          <button
            type="button"
            aria-label="Clear search"
            className="absolute right-2 top-1/2 -translate-y-1/2 rounded p-0.5 text-muted-foreground hover:text-foreground"
            onClick={() => setText("")}
          >
            <X className="size-4" />
          </button>
        )}
      </div>
      <div className="flex gap-2">
        {arms && (
          <Select value={arm || ALL} onValueChange={(v) => set({ arm: v === ALL ? null : v })}>
            <SelectTrigger className="h-9 flex-1 sm:w-36" aria-label="Class">
              <SelectValue />
            </SelectTrigger>
            <SelectContent>
              <SelectItem value={ALL}>All classes</SelectItem>
              {arms.map((a) => (
                <SelectItem key={a.id} value={a.id}>
                  {a.label}
                </SelectItem>
              ))}
            </SelectContent>
          </Select>
        )}
        {gender !== undefined && (
          <Select value={gender || ALL} onValueChange={(v) => set({ gender: v === ALL ? null : v })}>
            <SelectTrigger className="h-9 flex-1 sm:w-32" aria-label="Gender">
              <SelectValue />
            </SelectTrigger>
            <SelectContent>
              <SelectItem value={ALL}>All genders</SelectItem>
              <SelectItem value="FEMALE">Female</SelectItem>
              <SelectItem value="MALE">Male</SelectItem>
            </SelectContent>
          </Select>
        )}
        {extra}
      </div>
    </div>
  );
}

export function FilterSelect({
  param,
  value,
  allLabel,
  options,
  className,
}: {
  param: string;
  value: string;
  allLabel: string;
  options: { id: string; label: string }[];
  className?: string;
}) {
  const { set } = useQueryUpdater();
  return (
    <Select value={value || ALL} onValueChange={(v) => set({ [param]: v === ALL ? null : v })}>
      <SelectTrigger className={className ?? "h-9 flex-1 sm:w-44"} aria-label={allLabel}>
        <SelectValue />
      </SelectTrigger>
      <SelectContent>
        <SelectItem value={ALL}>{allLabel}</SelectItem>
        {options.map((o) => (
          <SelectItem key={o.id} value={o.id}>
            {o.label}
          </SelectItem>
        ))}
      </SelectContent>
    </Select>
  );
}

export function Pager({ page, pages, total, pageSize }: { page: number; pages: number; total: number; pageSize: number }) {
  const { set, pending } = useQueryUpdater();
  if (pages <= 1) return null;
  const from = (page - 1) * pageSize + 1;
  const to = Math.min(total, page * pageSize);
  return (
    <div className="mt-4 flex items-center justify-between gap-2 text-sm text-muted-foreground">
      <span>
        {from}–{to} of {total}
      </span>
      <div className="flex gap-1">
        <Button variant="outline" size="sm" disabled={page <= 1 || pending} onClick={() => set({ page: String(page - 1) })}>
          <ChevronLeft /> Previous
        </Button>
        <Button variant="outline" size="sm" disabled={page >= pages || pending} onClick={() => set({ page: String(page + 1) })}>
          Next <ChevronRight />
        </Button>
      </div>
    </div>
  );
}
