import { cn } from '@/kit';

type RoomHeadingProps = {
  /** The room's name, sentence case, e.g. "Room name". */
  room?: string;
  title: string;
  as?: 'h1' | 'h2';
  /** One opening sentence beneath the plinth. */
  lede?: string;
  className?: string;
};

/** A band's heading: italic room name, the title, and the accent plinth bar it stands on. */
export function RoomHeading({ room, title, as = 'h2', lede, className }: RoomHeadingProps) {
  const Tag = as;
  return (
    <header className={cn('mx-auto text-center', className)}>
      {room ? <p className="text-sm italic text-mark-text">{room}</p> : null}
      <Tag
        className={cn(
          'mx-auto mt-3 max-w-[20ch] font-heading font-normal',
          as === 'h1' ? 'text-display' : 'text-title',
        )}
      >
        {title}
      </Tag>
      <span aria-hidden="true" className="mx-auto mt-6 block h-1.5 w-16 rounded-site bg-accent" />
      {lede ? <p className="mx-auto mt-6 max-w-xl text-lede text-muted">{lede}</p> : null}
    </header>
  );
}
