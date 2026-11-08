import { Reveal, cn } from '@/kit';
import { IdeaMark } from '@/components/idea-mark';
import { ActionSlab } from '@/components/action-slab';

type OfferBillProps = {
  name: string;
  price: string;
  text: string;
  href: string;
  cta: string;
  /** The heading level the offer name takes on this page. */
  level?: 'h2' | 'h3';
  className?: string;
};

export function OfferBill({ name, price, text, href, cta, level = 'h2', className }: OfferBillProps) {
  const Name = level;

  return (
    <div className={cn('text-left', className)}>
      <Reveal x={-96} y={0}>
        <Name className="break-words font-heading text-[clamp(2.5rem,10vw,9rem)] font-normal uppercase leading-[0.88]">
          {name}
        </Name>
      </Reveal>
      <p className="mt-2 font-heading text-[clamp(1.75rem,5.5vw,4.5rem)] font-normal uppercase leading-none text-mark">
        {price}
      </p>
      <IdeaMark className="mt-6" />
      <p className="mt-6 max-w-xl text-lede">{text}</p>
      <ActionSlab href={href} label={cta} className="mt-8" />
    </div>
  );
}
