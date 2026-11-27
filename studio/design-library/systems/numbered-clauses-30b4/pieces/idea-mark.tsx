export function IdeaMark({ className = '' }: { className?: string }) {
  return (
    <svg viewBox="0 0 120 80" role="img" aria-label="Ruled lines with a marked line" className={`h-auto w-full max-w-[7.5rem] ${className}`}>
      {[14, 26, 38, 50, 62].map((y) => (
        <line key={y} x1="0" y1={y} x2="120" y2={y} className="stroke-rule" strokeWidth="1" />
      ))}
      <line x1="34" y1="0" x2="34" y2="80" className="stroke-mark" strokeWidth="1.5" />
      <path d="M34 80 L28 72 M34 80 L40 72" className="stroke-mark" strokeWidth="1.5" fill="none" />
    </svg>
  );
}