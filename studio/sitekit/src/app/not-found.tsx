import type { Metadata } from 'next';
import { Container, LinkButton, Section } from '@/kit';

export const metadata: Metadata = { title: 'Page not found' };

export default function NotFound() {
  return (
    <Section pad="lg">
      <Container>
        <h1 className="max-w-[16ch] text-display">This page doesn’t exist.</h1>
        <p className="mt-6 max-w-[34rem] text-lede text-muted">The address may be mistyped, or the page may have moved.</p>
        <LinkButton href="/" size="lg" className="mt-10">
          Go to the home page
        </LinkButton>
      </Container>
    </Section>
  );
}
