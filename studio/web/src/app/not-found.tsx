/**
 * Not Found Page
 */

'use client';

import Link from 'next/link';
import { useRouter } from 'next/navigation';
import { Home, ArrowLeft } from 'lucide-react';
import { Button } from '@/components/ui/button';

export default function NotFound() {
  const router = useRouter();

  return (
    <div className="relative flex min-h-screen items-center justify-center overflow-hidden bg-gradient-to-b from-background via-background to-primary/5">
      {/* Large 404 Background Text */}
      <div className="pointer-events-none absolute inset-0 flex items-center justify-center select-none">
        <span className="text-[20rem] font-bold leading-none text-primary/10 blur-sm sm:text-[25rem] md:text-[30rem]">
          404
        </span>
      </div>

      {/* Content */}
      <div className="relative z-10 flex flex-col items-center gap-6 px-4 text-center">
        <h1 className="text-4xl font-semibold tracking-tight md:text-5xl">
          Page <span className="text-primary">Not Found</span>
        </h1>
        <p className="max-w-md text-muted-foreground">
          Oops! Looks like you&apos;ve taken a wrong turn. The page you&apos;re looking for doesn&apos;t exist — but
          don&apos;t worry, you can always head back home.
        </p>
        <div className="flex flex-col gap-3 sm:flex-row">
          <Button asChild>
            <Link href="/template/dashboard">
              <Home className="mr-2 h-4 w-4" />
              Go to Dashboard
            </Link>
          </Button>
          <Button variant="outline" onClick={() => router.back()}>
            <ArrowLeft className="mr-2 h-4 w-4" />
            Go Back
          </Button>
        </div>
      </div>
    </div>
  );
}
