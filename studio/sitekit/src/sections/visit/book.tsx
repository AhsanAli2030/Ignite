import { Container, Section, SiteForm, Tabs } from '@/kit';

export function Book() {
  return (
    <Section id="book" tone="surface" pad="lg">
      <Container width="narrow">
        <h2 className="text-title font-semibold">Tell us what you’re after</h2>
        <Tabs
          label="Choose a form"
          className="mt-10"
          items={[
            { label: 'Book a cupping', content: <SiteForm id="cupping" submitLabel="Ask for this Saturday" /> },
            { label: 'Wholesale', content: <SiteForm id="wholesale" submitLabel="Send enquiry" /> },
          ]}
        />
      </Container>
    </Section>
  );
}
