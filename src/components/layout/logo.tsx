/** One continuous ink stroke swelling through a wave, with its dot. */
export function Logo({ size = 24 }: { size?: number }) {
  return (
    <svg width={size} height={size} viewBox="0 0 32 32" aria-hidden>
      <path fill="var(--primary)" d="M3 21.5C6.5 11 12.5 7 16 11.5c2.6 3.4.6 8.7 3.6 9.8 2.7 1 5.4-2.3 9.4-9.8-2.3 9-6 15.5-11 14.8-5.6-.8-3.6-8.2-5.7-10.6C10.2 13.3 6.8 15.8 3 21.5Z" />
      <circle cx="24.5" cy="6.5" r="2.8" fill="#8B5CF6" />
    </svg>
  );
}
