export function BrandMark({ className = 'w-6 h-6' }: { className?: string }) {
  return (
    <svg
      viewBox="0 0 28 28"
      fill="none"
      xmlns="http://www.w3.org/2000/svg"
      className={className}
      aria-hidden="true"
    >
      <rect width="28" height="28" rx="7" className="fill-[#111418] dark:fill-[#F1F3F5]" />
      <path
        d="M14 5.5L20 13.8L16.2 21.5H11.8L8 13.8L14 5.5Z"
        className="stroke-white dark:stroke-[#111418]"
        strokeWidth="1.6"
        strokeLinejoin="round"
      />
      <path
        d="M14 5.5V14.2"
        className="stroke-white dark:stroke-[#111418]"
        strokeWidth="1.4"
        strokeLinecap="round"
      />
      <circle cx="14" cy="15.2" r="1.4" className="fill-[#3B93FF] dark:fill-[#0066CC]" />
    </svg>
  );
}
