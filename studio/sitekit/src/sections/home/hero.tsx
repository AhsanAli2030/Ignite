import { Container, ImageReveal, LinkButton, Parallax, Photo, Reveal, Section, SplitText } from '@/kit';

export function Hero() {
  return (
    <Section pad="none" className="pt-[clamp(2rem,5vw,4.5rem)] pb-[clamp(4rem,8vw,7rem)]">
      <Container width="wide">
        <SplitText as="h1" by="line" text={'Roasted slowly,\nsold within the week.'} className="text-display font-semibold" />
        <div className="mt-[clamp(2.5rem,5vw,4.5rem)] grid gap-10 md:grid-cols-12 md:items-end md:gap-8">
          <Reveal delay={0.45} className="md:col-span-4 md:pb-10 lg:col-span-3">
            <p className="text-lede text-muted">We roast twice a week on a 1950s drum in a Sheffield yard, then sell every bag before it turns three weeks old.</p>
            <div className="mt-8 flex flex-wrap gap-3">
              <LinkButton href="#coffee" size="lg">
                See this week’s coffee
              </LinkButton>
            </div>
          </Reveal>
          <div className="relative md:col-span-8 lg:col-span-9">
            <ImageReveal
              priority
              src="unsplash:1442512595331-e89e73853f31"
              alt="Water poured from a steel kettle into a glass pour-over brewer"
              aspect="16/9"
              sizes="(min-width: 1024px) 75vw, (min-width: 768px) 66vw, 100vw"
              className="rounded-site"
            />
            <Parallax speed={0.1} className="absolute -bottom-10 -left-16 hidden w-[22%] lg:block">
              <Photo src="unsplash:1514432324607-a09d9b4aefdd" alt="" aspect="3/4" sizes="16vw" className="rounded-site ring-8 ring-canvas" />
            </Parallax>
          </div>
        </div>
      </Container>
    </Section>
  );
}
