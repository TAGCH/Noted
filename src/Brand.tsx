export function Brand({ className = "" }: { className?: string }) {
  return (
    <div className={`brand ${className}`.trim()}>
      <img src="/logo.svg" alt="" />
      <span className="brand-name" role="img" aria-label="Noted">
        noted<span className="brand-dot">.</span>
      </span>
    </div>
  );
}
