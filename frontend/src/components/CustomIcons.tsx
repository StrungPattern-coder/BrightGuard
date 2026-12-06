import React from "react";

interface IconProps {
  className?: string;
}

export function BrandPrismMark({ className = "h-8 w-8" }: IconProps) {
  return (
    <svg
      viewBox="0 0 36 36"
      fill="none"
      xmlns="http://www.w3.org/2000/svg"
      className={className}
    >
      <rect width="36" height="36" rx="11" fill="#0e1e14" />
      <path
        d="M18 8L27 14.5L23.5 26H12.5L9 14.5L18 8Z"
        stroke="#17c95f"
        strokeWidth="2.1"
        strokeLinejoin="round"
      />
      <path
        d="M18 8V18M18 18L26.5 14.8M18 18L9.5 14.8M18 18L23.2 25.6M18 18L12.8 25.6"
        stroke="#bae8cb"
        strokeWidth="1.4"
        strokeLinecap="round"
      />
      <rect x="16.5" y="16.5" width="3" height="3" rx="0.8" fill="#17c95f" />
    </svg>
  );
}

export function PixelArrowIcon({ className = "h-3.5 w-3.5" }: IconProps) {
  return (
    <svg
      viewBox="0 0 16 16"
      fill="currentColor"
      xmlns="http://www.w3.org/2000/svg"
      className={className}
    >
      <rect x="2" y="7" width="8" height="2" rx="0.5" />
      <rect x="8" y="3" width="2" height="2" rx="0.4" />
      <rect x="10" y="5" width="2" height="2" rx="0.4" />
      <rect x="12" y="7" width="2" height="2" rx="0.4" />
      <rect x="10" y="9" width="2" height="2" rx="0.4" />
      <rect x="8" y="11" width="2" height="2" rx="0.4" />
    </svg>
  );
}

export function RadarLensIcon({ className = "h-4 w-4" }: IconProps) {
  return (
    <svg
      viewBox="0 0 20 20"
      fill="none"
      xmlns="http://www.w3.org/2000/svg"
      className={className}
    >
      <circle cx="8.5" cy="8.5" r="5.5" stroke="#15a450" strokeWidth="1.8" />
      <circle cx="8.5" cy="8.5" r="2" fill="#17c95f" />
      <path
        d="M13 13L17 17"
        stroke="#0e1e14"
        strokeWidth="2"
        strokeLinecap="round"
      />
    </svg>
  );
}

export function RiskGateMark({ className = "h-4 w-4" }: IconProps) {
  return (
    <svg
      viewBox="0 0 20 20"
      fill="none"
      xmlns="http://www.w3.org/2000/svg"
      className={className}
    >
      <rect x="2.5" y="2.5" width="15" height="15" rx="5" fill="#e3f1e7" />
      <path
        d="M6.5 10.5L9 13L13.8 7.5"
        stroke="#15a450"
        strokeWidth="2"
        strokeLinecap="round"
        strokeLinejoin="round"
      />
    </svg>
  );
}

export function PixelSparkMark({ className = "h-4 w-4" }: IconProps) {
  return (
    <svg
      viewBox="0 0 20 20"
      fill="none"
      xmlns="http://www.w3.org/2000/svg"
      className={className}
    >
      <rect x="9" y="2" width="2" height="4" rx="0.6" fill="#17c95f" />
      <rect x="9" y="14" width="2" height="4" rx="0.6" fill="#17c95f" />
      <rect x="2" y="9" width="4" height="2" rx="0.6" fill="#17c95f" />
      <rect x="14" y="9" width="4" height="2" rx="0.6" fill="#17c95f" />
      <rect x="8.5" y="8.5" width="3" height="3" rx="0.8" fill="#0e1e14" />
      <rect x="5" y="5" width="2" height="2" rx="0.5" fill="#bae8cb" />
      <rect x="13" y="5" width="2" height="2" rx="0.5" fill="#bae8cb" />
      <rect x="5" y="13" width="2" height="2" rx="0.5" fill="#bae8cb" />
      <rect x="13" y="13" width="2" height="2" rx="0.5" fill="#bae8cb" />
    </svg>
  );
}

export function VaultCheckIcon({ className = "h-3.5 w-3.5" }: IconProps) {
  return (
    <svg
      viewBox="0 0 16 16"
      fill="none"
      xmlns="http://www.w3.org/2000/svg"
      className={className}
    >
      <path
        d="M3.5 8.5L6.5 11.5L12.5 5"
        stroke="currentColor"
        strokeWidth="2"
        strokeLinecap="round"
        strokeLinejoin="round"
      />
    </svg>
  );
}

export function PulseSyncIcon({ className = "h-3.5 w-3.5" }: IconProps) {
  return (
    <svg
      viewBox="0 0 16 16"
      fill="none"
      xmlns="http://www.w3.org/2000/svg"
      className={className}
    >
      <path
        d="M13.5 8A5.5 5.5 0 0 0 4.2 4M2.5 8A5.5 5.5 0 0 0 11.8 12"
        stroke="currentColor"
        strokeWidth="1.7"
        strokeLinecap="round"
      />
      <rect x="11.5" y="3" width="2.2" height="2.2" rx="0.5" fill="currentColor" />
      <rect x="2.3" y="10.8" width="2.2" height="2.2" rx="0.5" fill="currentColor" />
    </svg>
  );
}

export function LedgerCloneIcon({ className = "h-3.5 w-3.5" }: IconProps) {
  return (
    <svg
      viewBox="0 0 16 16"
      fill="none"
      xmlns="http://www.w3.org/2000/svg"
      className={className}
    >
      <rect
        x="5"
        y="5"
        width="8"
        height="8"
        rx="2"
        stroke="currentColor"
        strokeWidth="1.6"
      />
      <path
        d="M3 10.5V4.5C3 3.67 3.67 3 4.5 3H10.5"
        stroke="#17c95f"
        strokeWidth="1.6"
        strokeLinecap="round"
      />
    </svg>
  );
}
