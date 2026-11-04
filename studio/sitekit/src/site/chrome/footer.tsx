import Link from 'next/link';
import { Container, Logo, Section } from '@/kit';
import { site } from '@/site/config';

export function Footer() {
  const { footer, contact } = site;
  return (
    <Section as="footer" tone="ink" pad="md">
      <Container width="wide">
        <div className="grid gap-12 md:grid-cols-12">
          <div className="md:col-span-5">
            <Logo mode="wordmark" height={56} className="whitespace-normal" />
            <p className="mt-5 max-w-[30rem] text-muted">{footer.note}</p>
          </div>
          {footer.columns.map((column) => (
            <nav key={column.title} aria-label={column.title} className="md:col-span-2">
              <h2 className="font-body text-sm text-muted">{column.title}</h2>
              <ul className="mt-3 space-y-2">
                {column.links.map((link) => (
                  <li key={link.href}>
                    <Link href={link.href} className="underline-offset-4 hover:underline">
                      {link.label}
                    </Link>
                  </li>
                ))}
              </ul>
            </nav>
          ))}
          <address className="not-italic md:col-span-3">
            <h2 className="font-body text-sm text-muted">Talk to us</h2>
            <ul className="mt-3 space-y-2">
              <li>
                <a href={`mailto:${contact.email}`} className="underline-offset-4 hover:underline">
                  {contact.email}
                </a>
              </li>
              <li>
                <a href={`tel:${contact.phone.replace(/\s/g, '')}`} className="underline-offset-4 hover:underline">
                  {contact.phone}
                </a>
              </li>
              <li className="text-muted">{contact.address}</li>
            </ul>
          </address>
        </div>
        <p className="mt-16 border-t border-rule pt-6 text-sm text-muted">
          © {new Date().getFullYear()} {site.name}
        </p>
      </Container>
    </Section>
  );
}
