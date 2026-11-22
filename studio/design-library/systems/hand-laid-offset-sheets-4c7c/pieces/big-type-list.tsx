import { Stagger, StaggerItem, cn } from '@/kit';
import { PlateWithSlip } from '@/components/plate-with-slip';

const INDENTS = ['md:ml-0', 'md:ml-[18%]', 'md:ml-[8%]'];

/**
 * One thing at a time in very large type, each laid at its own indent.
 * Goes inside a sheet. At most one item carries a plate, chosen by `plate.at`.
 * Six items at most to a list: split longer ones over two sheets.
 */
export function BigTypeList({
  items,
  plate,
  nameAs = 'h3',
  className,
}: {
  items: { name: string; text?: string }[];
  plate?: { at: number; src: string; alt: string; slip: string };
  nameAs?: 'h2' | 'h3' | 'p';
  className?: string;
}) {
  const Name = nameAs;

  return (
    <Stagger as="ul" gap={0.2} className={cn('space-y-12 md:space-y-20', className)}>
      {items.map((item, i) => {
        const words = (
          <>
            <Name className="break-words font-heading text-display font-normal">{item.name}</Name>
            {item.text ? <p className="mt-3 max-w-[38ch] text-lede text-muted">{item.text}</p> : null}
          </>
        );

        return (
          <StaggerItem as="li" key={item.name} className={INDENTS[i % INDENTS.length]}>
            {plate && plate.at === i ? (
              <div className="grid gap-8 md:grid-cols-12">
                <div className="min-w-0 md:col-span-8">{words}</div>
                <PlateWithSlip
                  src={plate.src}
                  alt={plate.alt}
                  slip={plate.slip}
                  aspect="4/5"
                  lean="right"
                  sizes="(min-width: 768px) 24vw, 70vw"
                  className="ml-auto w-[70%] md:col-span-4 md:w-full"
                />
              </div>
            ) : (
              words
            )}
          </StaggerItem>
        );
      })}
    </Stagger>
  );
}
