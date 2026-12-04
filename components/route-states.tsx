"use client";

import { AlertTriangle, RotateCw } from "lucide-react";
import Link from "next/link";
import { useEffect } from "react";
import { Button } from "@/components/ui/button";
import { Card, CardContent } from "@/components/ui/card";
import { Skeleton } from "@/components/ui/skeleton";

/** Shared body for error.tsx boundaries: friendly message, retry, a reference for support. */
export function RouteError({ error, retry, home = "/start" }: { error: Error & { digest?: string }; retry: () => void; home?: string }) {
  useEffect(() => {
    console.error(error);
  }, [error]);
  return (
    <div className="mx-auto my-12 flex max-w-md flex-col items-center text-center" role="alert">
      <div className="mb-3 grid size-12 place-items-center rounded-full bg-destructive/10">
        <AlertTriangle className="size-6 text-destructive" />
      </div>
      <h1 className="text-lg font-semibold">Something went wrong</h1>
      <p className="mt-1 text-sm text-muted-foreground">
        The page couldn&apos;t load. Nothing you entered has been lost; try again in a moment.
      </p>
      <div className="mt-5 flex gap-2">
        <Button onClick={() => retry()}>
          <RotateCw /> Try again
        </Button>
        <Button variant="outline" asChild>
          <Link href={home}>Go to start</Link>
        </Button>
      </div>
      {error.digest && <p className="mt-4 font-mono text-xs text-muted-foreground">Reference: {error.digest}</p>}
    </div>
  );
}

/** Generic page skeleton for loading.tsx: header, a row of tiles, two cards. */
export function PageSkeleton() {
  return (
    <div aria-busy="true" aria-label="Loading">
      <Skeleton className="h-8 w-56" />
      <Skeleton className="mt-2 h-4 w-80 max-w-full" />
      <div className="mt-6 grid grid-cols-2 gap-3 lg:grid-cols-4">
        {Array.from({ length: 4 }, (_, i) => (
          <Card key={i} className="py-4">
            <CardContent className="space-y-2 px-4">
              <Skeleton className="h-4 w-20" />
              <Skeleton className="h-7 w-16" />
            </CardContent>
          </Card>
        ))}
      </div>
      <div className="mt-4 grid gap-4 lg:grid-cols-2">
        <Skeleton className="h-64 rounded-xl" />
        <Skeleton className="h-64 rounded-xl" />
      </div>
    </div>
  );
}
