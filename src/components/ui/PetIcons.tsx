// The cat / dog marks of the product list and the product form (designer: list.html / product-form.html). Size and colour come from the caller.

export function CatIcon({ className = "size-3" }: { className?: string }) {
  return (
    <svg className={className} viewBox="0 0 24 24" fill="currentColor" aria-hidden="true"><path d="M8 3 5.5 8.5 8 8Z" /><path d="M16 3l2.5 5.5L16 8Z" /><circle cx="12" cy="14" r="7" /></svg>
  );
}

export function DogIcon({ className = "size-3" }: { className?: string }) {
  return (
    <svg className={className} viewBox="0 0 24 24" fill="currentColor" aria-hidden="true"><ellipse cx="5.5" cy="11" rx="3" ry="5" transform="rotate(-20 5.5 11)" /><ellipse cx="18.5" cy="11" rx="3" ry="5" transform="rotate(20 18.5 11)" /><circle cx="12" cy="14" r="7" /></svg>
  );
}
