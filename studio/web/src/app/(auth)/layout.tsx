/**
 * Auth layout: the canvas the sign-in form sits centred on (signin.html).
 */
import type { Metadata } from 'next';
import './auth.css';

export const metadata: Metadata = { title: 'Sign in' };

export default function AuthLayout({ children }: { children: React.ReactNode }) {
  return <main id="main" className="s-signin">{children}</main>;
}
