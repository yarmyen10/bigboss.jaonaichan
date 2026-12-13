// The cat / dog marks of the product list and the product form: the same emoji as the shop's product cards (theme page-home.php). Size comes from the caller.

export function CatIcon({ className = "text-sm" }: { className?: string }) {
  return <span className={`leading-none ${className}`} aria-hidden="true">🐱</span>;
}

export function DogIcon({ className = "text-sm" }: { className?: string }) {
  return <span className={`leading-none ${className}`} aria-hidden="true">🐶</span>;
}
