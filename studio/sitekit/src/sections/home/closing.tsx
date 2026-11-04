import { Container, GradientField, Grain, LinkButton, Section, SplitText } from '@/kit';

export function Closing() {
  return (
    <Section tone="accent" pad="lg">
      <GradientField intensity={0.35} />
      <Grain />
      <Container width="wide" className="relative">
        <SplitText as="h2" text="Saturdays at ten, we cup what we roasted that week." className="max-w-[18ch] text-display font-semibold" />
        <LinkButton href="/visit#book" size="lg" arrow magnetic className="mt-10">
          Book a cupping
        </LinkButton>
      </Container>
    </Section>
  );
}
