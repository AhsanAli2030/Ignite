/**
 * The row that opens every section: the sheet's number and name on the left,
 * the page name on the right. `sheet` is written out whole: "Sheet 02 — What we build".
 */
export function SheetLine({ sheet, page }: { sheet: string; page: string }) {
  return (
    <div className="flex justify-between gap-4 border-b border-rule px-5 py-3 text-xs uppercase tracking-[0.18em] text-muted md:px-10">
      <span className="min-w-0">{sheet}</span>
      <span className="shrink-0">{page}</span>
    </div>
  );
}
