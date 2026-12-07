// Three dots that move while something loads or saves (owner 2026-12-07: never a still "…").
// Inherits the text colour and size; styles in app/globals.css (.cl-dots).
//   <LoadingDots />              inline, e.g. inside a busy button
//   <LoadingDots block />        a page / section loading line
export default function LoadingDots({ block = false, label = 'Loading', className = '' }) {
  const dots = (
    <span className={`cl-dots ${className}`} role="status" aria-label={label}>
      <span /><span /><span />
    </span>
  );
  if (!block) return dots;
  return <div className="py-6 flex justify-center text-ink/40 text-[15px]">{dots}</div>;
}
