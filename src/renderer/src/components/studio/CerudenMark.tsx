import type { SVGProps } from 'react'

/** The Ceruden fox in currentColor. */
export function CerudenMark(props: SVGProps<SVGSVGElement>): React.JSX.Element {
  return (
    <svg
      viewBox="2 2 60 60"
      fill="none"
      xmlns="http://www.w3.org/2000/svg"
      aria-hidden="true"
      {...props}
    >
      <g stroke="currentColor" strokeLinecap="round" strokeLinejoin="round">
        <path d="M24 22L16 10L8 26.8V30L32 54L56 30V26.8L48 10L40 22" strokeWidth="8" />
        <path d="M18.8 29.6q3.2 3 6.4 0M38.8 29.6q3.2 3 6.4 0" strokeWidth="4" />
        <path d="M28.8 40.8H35.2L32 45Z" fill="currentColor" strokeWidth="2.8" />
      </g>
    </svg>
  )
}
