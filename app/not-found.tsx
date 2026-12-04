import { Compass } from "lucide-react";
import Link from "next/link";
import { NergyLogo } from "@/components/nergy-logo";
import { Button } from "@/components/ui/button";

export default function NotFound() {
  return (
    <main className="grid min-h-dvh place-items-center px-4">
      <div className="flex max-w-sm flex-col items-center text-center">
        <NergyLogo className="mb-8" />
        <Compass className="size-8 text-muted-foreground" />
        <h1 className="mt-3 text-lg font-semibold">Page not found</h1>
        <p className="mt-1 text-sm text-muted-foreground">The page you were looking for doesn&apos;t exist, or the link is out of date.</p>
        <Button asChild className="mt-5">
          <Link href="/start">Go to start</Link>
        </Button>
      </div>
    </main>
  );
}
