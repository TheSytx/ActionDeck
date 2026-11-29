import { cn } from '@/lib/utils';

interface BrandLogoProps {
  className?: string;
}

export function BrandLogo({ className }: BrandLogoProps) {
  return (
    <svg
      xmlns="http://www.w3.org/2000/svg"
      viewBox="0 0 64 64"
      fill="none"
      aria-hidden="true"
      className={cn('h-7 w-7 shrink-0', className)}
    >
      {/* Top bar & upper arrow arm */}
      <polygon points="8,12 32,12 31,22 8,12" fill="#00c48c" />
      <polygon points="8,12 31,22 8,22" fill="#05e3a4" />
      <polygon points="32,12 56,32 45,32 31,22" fill="#05d7a0" />
      <polygon points="32,12 45,32 31,22" fill="#00b884" opacity="0.55" />
      {/* Middle bar & inner arrow tip */}
      <polygon points="8,27 32,27 45,32 8,32" fill="#05e3a4" />
      <polygon points="8,32 45,32 32,37 8,37" fill="#00b884" />
      {/* Bottom bar & lower arrow arm */}
      <polygon points="8,42 31,42 8,52" fill="#05e3a4" />
      <polygon points="8,52 31,42 32,52" fill="#00c48c" />
      <polygon points="31,42 45,32 56,32 32,52" fill="#05d7a0" />
      <polygon points="31,42 45,32 32,52" fill="#009e70" opacity="0.5" />
    </svg>
  );
}
