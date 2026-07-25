import { redirect } from 'next/navigation';

/** Visiting /template lands on the template's flagship dashboard. */
export default function TemplateIndex() {
  redirect('/template/dashboard');
}
