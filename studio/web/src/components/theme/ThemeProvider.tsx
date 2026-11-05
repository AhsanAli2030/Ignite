/**
 * Theme Provider
 * next-themes, dark first: Kiln's tokens key off [data-theme], Tailwind's dark: variant off .dark; both are set.
 */

'use client';

import { ThemeProvider as NextThemesProvider } from 'next-themes';
// Filters one benign React 19 dev warning caused by next-themes' pre-paint
// <script>. See the file header for the full rationale. Import side-effect only.
import '@/lib/suppress-next-themes-warning';

interface ThemeProviderProps {
    children: React.ReactNode;
}

export function ThemeProvider({ children }: ThemeProviderProps) {
    return (
        <NextThemesProvider attribute={['data-theme', 'class']} defaultTheme="dark" enableSystem={false} disableTransitionOnChange>
            {children}
        </NextThemesProvider>
    );
}
