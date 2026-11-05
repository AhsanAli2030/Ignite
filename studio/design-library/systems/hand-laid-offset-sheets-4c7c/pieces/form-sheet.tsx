import { Container, Reveal, Section, SiteForm, cn } from '@/kit';
import { IdeaMark } from '@/components/idea-mark';

/**
 * The last sheet of every page: the form lying open, beside the mark
 * A whole section: use it directly in a page.
 * On Enquire, `headingAs="h1"` makes it the page's main content.
 */
export function FormSheet({
  heading,
  line,
  formId = 'enquiry',
  submitLabel,
  tone = 'surface',
  headingAs = 'h2',
  id,
}: {
  heading: string;
  line: string;
  formId?: string;
  submitLabel?: string;
  tone?: 'surface' | 'accent';
  headingAs?: 'h1' | 'h2';
  id?: string;
}) {
  const Heading = headingAs;
  const onAccent = tone === 'accent';

  return (
    <Section pad="none" id={id} className="pb-3 md:pb-5">
      <Container width="wide" className="px-3 md:px-5">
        <div
          data-tone={onAccent ? 'accent' : undefined}
          className={cn(
            'rounded-site px-5 py-12 md:px-12 md:py-20',
            onAccent ? 'bg-canvas text-ink' : 'bg-surface',
          )}
        >
          <div className="grid gap-8 md:grid-cols-12">
            <Reveal className="min-w-0 md:col-span-4 md:col-start-2">
              <Heading className="max-w-[18ch] font-heading text-title font-normal">{heading}</Heading>
              <p className="mt-4 max-w-[46ch] text-muted">{line}</p>
              <IdeaMark marks={5} onAccent={onAccent} className="mt-8 w-32 md:mt-12 md:w-44" />
            </Reveal>
            <div className="min-w-0 md:col-span-6 md:col-start-6">
              <SiteForm id={formId} submitLabel={submitLabel} />
            </div>
          </div>
        </div>
      </Container>
    </Section>
  );
}
