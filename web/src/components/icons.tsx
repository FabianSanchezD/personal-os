import type { ReactNode } from "react";

const icon = (children: ReactNode) =>
  function Icon({ size = 18 }: { size?: number }) {
    return (
      <svg
        width={size}
        height={size}
        viewBox="0 0 20 20"
        fill="none"
        stroke="currentColor"
        strokeWidth="1.4"
        strokeLinecap="round"
        strokeLinejoin="round"
        aria-hidden
      >
        {children}
      </svg>
    );
  };

export const HomeIcon = icon(<path d="M3.5 8.5 10 3l6.5 5.5V16a1 1 0 0 1-1 1h-3.5v-4.5h-4V17H4.5a1 1 0 0 1-1-1z" />);
export const NewsIcon = icon(
  <>
    <path d="M3 5a1 1 0 0 1 1-1h9.5a1 1 0 0 1 1 1v9.5a1.5 1.5 0 0 0 3 0V8h-3" />
    <path d="M3 5v9.5A1.5 1.5 0 0 0 4.5 16H16M6 7.5h5.5M6 10.5h5.5M6 13h3" />
  </>,
);
export const PlusIcon = icon(<path d="M10 4.5v11M4.5 10h11" />);
export const CheckIcon = icon(<path d="m4.5 10.5 3.5 3.5 7.5-8" />);
export const CloseIcon = icon(<path d="m5.5 5.5 9 9M14.5 5.5l-9 9" />);
export const ChevronIcon = icon(<path d="m6 8 4 4 4-4" />);
export const RefreshIcon = icon(<path d="M16 10a6 6 0 1 1-1.8-4.3M16 3.5V6.5h-3" />);
export const EyeIcon = icon(
  <>
    <path d="M2.5 10S5.2 5 10 5s7.5 5 7.5 5-2.7 5-7.5 5-7.5-5-7.5-5z" />
    <circle cx="10" cy="10" r="2.2" />
  </>,
);
export const EyeOffIcon = icon(<path d="M2.5 8.5C4 10.8 6.7 12.5 10 12.5s6-1.7 7.5-4M10 12.5v2.5M5.8 11.5l-1.3 2.2M14.2 11.5l1.3 2.2" />);
export const SearchIcon = icon(
  <>
    <circle cx="9" cy="9" r="5" />
    <path d="m13 13 3.5 3.5" />
  </>,
);

export const SunIcon = icon(
  <>
    <circle cx="10" cy="10" r="3.2" />
    <path d="M10 2.8v1.6M10 15.6v1.6M2.8 10h1.6M15.6 10h1.6M4.9 4.9 6 6M14 14l1.1 1.1M15.1 4.9 14 6M6 14l-1.1 1.1" />
  </>,
);
export const MoonIcon = icon(<path d="M16.2 11.8A6.6 6.6 0 0 1 8.2 3.8a6.6 6.6 0 1 0 8 8z" />);
export const TasksIcon = icon(<path d="M3.5 5.5 5 7l2.5-3M3.5 13.5 5 15l2.5-3M10.5 5.5h6M10.5 13.5h6" />);
export const PlannerIcon = icon(
  <>
    <rect x="3" y="4.5" width="14" height="12.5" rx="1.5" />
    <path d="M3 8.5h14M7 2.8v3M13 2.8v3" />
  </>,
);
/** A sprout: habits grow with their streak. */
export const HabitsIcon = icon(<path d="M10 17V9.5M10 10c0-3-2-5-5.5-5C4.5 8 6.5 10 10 10zM10 12c0-2.5 1.7-4.2 5-4.2 0 2.7-1.7 4.2-5 4.2zM6.5 17h7" />);
export const GoalsIcon = icon(
  <>
    <circle cx="10" cy="10" r="7" />
    <circle cx="10" cy="10" r="3.5" />
    <path d="M10 10h.01" />
  </>,
);
export const FitnessIcon = icon(<path d="M7 10h6M5.5 6v8M7 5v10M13 5v10M14.5 6v8M3.5 8.5v3M16.5 8.5v3" />);
export const FinanceIcon = icon(<path d="M3 16.5h14M4 12.5l3.8-4 3 2.5L16 5M12.5 5H16v3.5" />);
export const LearnIcon = icon(<path d="M10 5.5C8.5 4.3 6.5 4 3.5 4v11c3 0 5 .3 6.5 1.5 1.5-1.2 3.5-1.5 6.5-1.5V4c-3 0-5 .3-6.5 1.5zM10 5.5v11" />);
export const PixelsIcon = icon(
  <>
    <rect x="3.5" y="3.5" width="5" height="5" rx="1" />
    <rect x="11.5" y="3.5" width="5" height="5" rx="1" />
    <rect x="3.5" y="11.5" width="5" height="5" rx="1" />
    <rect x="11.5" y="11.5" width="5" height="5" rx="1" />
  </>,
);
export const WinsIcon = icon(<path d="M6 3.5h8v4a4 4 0 0 1-8 0zM6 5H3.5c0 2.5 1 3.8 2.8 4M14 5h2.5c0 2.5-1 3.8-2.8 4M10 11.5V14M7 16.5h6M8 14h4v2.5H8z" />);
export const CountdownIcon = icon(
  <>
    <circle cx="10" cy="11" r="6" />
    <path d="M10 7.5V11l2 1.5M8 2.8h4" />
  </>,
);
export const SubsIcon = icon(
  <>
    <rect x="2.8" y="4.8" width="14.4" height="10.8" rx="1.5" />
    <path d="M2.8 8.5h14.4M5.8 12.5h3" />
  </>,
);
export const WishesIcon = icon(<path d="M4.5 7h11l.8 10H3.7zM7.2 9V6a2.8 2.8 0 0 1 5.6 0v3" />);
export const ContentIcon = icon(<path d="M3 5.5h14v11H3zM3 9h14M6.5 5.5 5 9M11 5.5 9.5 9M15.5 5.5 14 9M8.8 11v3.6l3-1.8z" />);
export const SidebarIcon = icon(
  <>
    <rect x="3" y="4" width="14" height="12" rx="1.5" />
    <path d="M8 4v12" />
  </>,
);
export const SettingsIcon = icon(
  <>
    <path d="M3 6h8M15 6h2M3 14h2M9 14h8" />
    <circle cx="13" cy="6" r="2" />
    <circle cx="7" cy="14" r="2" />
  </>,
);
export const MoreIcon = icon(
  <g fill="currentColor" stroke="none">
    <circle cx="4.5" cy="10" r="1.3" />
    <circle cx="10" cy="10" r="1.3" />
    <circle cx="15.5" cy="10" r="1.3" />
  </g>,
);
export const FlameIcon = icon(<path d="M10 2.8c.5 3 4.8 4.7 4.8 9a4.8 4.8 0 0 1-9.6 0c0-1.8.8-3 1.8-4 .2 1.3.8 2 1.6 2.3C8.3 7.5 8.5 5 10 2.8z" />);
export const BellIcon = icon(<path d="M5 13.5V9a5 5 0 0 1 10 0v4.5l1.5 1.5h-13zM8.3 17h3.4" />);
export const LinkIcon = icon(<path d="M8 5H4.5a1 1 0 0 0-1 1v9.5a1 1 0 0 0 1 1H14a1 1 0 0 0 1-1V12M11.5 3.5h5v5M16.5 3.5 9 11" />);
export const TrashIcon = icon(<path d="M4 6h12M8 6V4h4v2M5.5 6l.7 10.5h7.6L14.5 6" />);
export const EditIcon = icon(<path d="m4 16 .8-3.5L13 4.3l2.7 2.7-8.2 8.2z" />);

/** The F of Montserrat Bold in web/static/icon.svg, cropped to the letter. The app icons are drawn from that file. */
export function Monogram({ size = 22 }: { size?: number }) {
  return (
    <svg width={size} height={size} viewBox="20 20 60 60" fill="currentColor" aria-hidden>
      <path d="M32 25L69.75 25L69.75 34.31L43.6 34.31L43.6 47.49L66.74 47.49L66.74 56.8L43.6 56.8L43.6 75L32 75Z" />
    </svg>
  );
}
