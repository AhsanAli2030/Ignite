/**
 * Auth Layout
 * Shared layout wrapper for authentication routes.
 */

interface AuthLayoutProps {
  children: React.ReactNode;
}

export default function AuthLayout({ children }: AuthLayoutProps) {
  return (
    <div className="min-h-screen bg-background">
      <main className="min-h-screen">{children}</main>
    </div>
  );
}
