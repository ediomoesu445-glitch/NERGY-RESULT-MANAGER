"use client";

import { Loader2, RotateCcw } from "lucide-react";
import { useTransition } from "react";
import { toast } from "sonner";
import {
  AlertDialog,
  AlertDialogAction,
  AlertDialogCancel,
  AlertDialogContent,
  AlertDialogDescription,
  AlertDialogFooter,
  AlertDialogHeader,
  AlertDialogTitle,
  AlertDialogTrigger,
} from "@/components/ui/alert-dialog";
import { Button } from "@/components/ui/button";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";
import { resetDemoDataAction } from "../actions";

/** Super Admin, demo mode only: put every record back to the freshly seeded state. */
export function DemoResetCard() {
  const [pending, start] = useTransition();
  return (
    <Card className="mt-6 border-amber-300 dark:border-amber-500/40">
      <CardHeader>
        <CardTitle>Demo data</CardTitle>
        <CardDescription>
          Restores every score, sheet, comment, rating and audit entry to the freshly seeded demo. It also runs automatically every night.
        </CardDescription>
      </CardHeader>
      <CardContent>
        <AlertDialog>
          <AlertDialogTrigger asChild>
            <Button variant="outline" disabled={pending}>
              {pending ? <Loader2 className="animate-spin" /> : <RotateCcw />} Reset demo data
            </Button>
          </AlertDialogTrigger>
          <AlertDialogContent>
            <AlertDialogHeader>
              <AlertDialogTitle>Reset the demo data?</AlertDialogTitle>
              <AlertDialogDescription>
                Everything visitors changed since the last reset (scores, approvals, publications, comments, ratings and the audit
                log) goes back to the seeded demo. Anyone signed in keeps working on the restored data.
              </AlertDialogDescription>
            </AlertDialogHeader>
            <AlertDialogFooter>
              <AlertDialogCancel>Cancel</AlertDialogCancel>
              <AlertDialogAction
                onClick={() =>
                  start(async () => {
                    const res = await resetDemoDataAction({});
                    if (res.ok) toast.success(`Demo data reset: ${res.data.rows.toLocaleString("en-NG")} rows in ${res.data.seconds}s`);
                    else toast.error(res.error);
                  })
                }
              >
                Reset demo data
              </AlertDialogAction>
            </AlertDialogFooter>
          </AlertDialogContent>
        </AlertDialog>
      </CardContent>
    </Card>
  );
}
