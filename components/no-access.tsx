import { ShieldOff } from "lucide-react";
import Link from "next/link";
import { Button } from "@/components/ui/button";
import { EmptyState } from "./empty-state";

/** Shown when a signed-in user opens a page their role doesn't allow. */
export function NoAccess({ what = "this page" }: { what?: string }) {
  return (
    <EmptyState
      icon={ShieldOff}
      title="You don't have access"
      description={`Your role doesn't include ${what}. If you think this is wrong, ask the school admin.`}
      action={
        <Button asChild variant="outline">
          <Link href="/start">Back to start</Link>
        </Button>
      }
      className="my-12"
    />
  );
}
