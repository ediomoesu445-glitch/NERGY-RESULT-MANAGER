"use client";

import { CalendarDays } from "lucide-react";
import { useTransition } from "react";
import { toast } from "sonner";
import { setActiveTerm } from "@/app/actions/session";
import { Select, SelectContent, SelectGroup, SelectItem, SelectLabel, SelectTrigger, SelectValue } from "@/components/ui/select";

export type TermOption = { id: string; label: string; sessionName: string; isCurrent: boolean };

export function TermSwitcher({ terms, activeId }: { terms: TermOption[]; activeId: string }) {
  const [pending, start] = useTransition();
  const sessions = [...new Set(terms.map((t) => t.sessionName))];
  const active = terms.find((t) => t.id === activeId);

  return (
    <Select
      value={activeId}
      disabled={pending}
      onValueChange={(termId) =>
        start(async () => {
          const res = await setActiveTerm({ termId });
          if (!res.ok) toast.error(res.error);
        })
      }
    >
      <SelectTrigger size="sm" className="h-8 gap-1.5" aria-label="Session and term">
        <CalendarDays className="size-4 text-muted-foreground" />
        <SelectValue>
          {active && (
            <>
              {/* Phones get "Third Term 25/26" so the year isn't cut off mid-way. */}
              <span className="sm:hidden">{shortLabel(active)}</span>
              <span className="hidden sm:inline">{active.label}</span>
            </>
          )}
        </SelectValue>
      </SelectTrigger>
      <SelectContent align="end">
        {sessions.map((s) => (
          <SelectGroup key={s}>
            <SelectLabel>{s} session</SelectLabel>
            {terms
              .filter((t) => t.sessionName === s)
              .map((t) => (
                <SelectItem key={t.id} value={t.id}>
                  {t.label}
                  {t.isCurrent && <span className="ml-1 text-xs text-muted-foreground">(current)</span>}
                </SelectItem>
              ))}
          </SelectGroup>
        ))}
      </SelectContent>
    </Select>
  );
}

function shortLabel(t: TermOption) {
  const term = t.label.slice(0, t.label.length - t.sessionName.length).trim();
  const years = t.sessionName.match(/^\d{2}(\d{2})\/\d{2}(\d{2})$/);
  return years ? `${term} ${years[1]}/${years[2]}` : t.label;
}
