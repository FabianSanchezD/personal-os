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
/** A sprout: habits grow in the garden of the dashboard. */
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

/** The script F of web/static/icon.svg, cropped to the letter. The app icons are drawn from that file. */
export function Monogram({ size = 22 }: { size?: number }) {
  return (
    <svg width={size} height={size} viewBox="20 20 60 60" fill="currentColor" aria-hidden>
      <path d="M30.02 39.38Q31.31 39.29 31.56 37.69Q31.8 36.1 32.31 35.07Q32.82 34.05 33.52 33.38Q34.21 32.7 35.08 32.23Q35.95 31.76 37.04 31.42Q38.13 31.09 39.44 30.9Q40.76 30.72 42.26 30.69Q43.76 30.67 45.39 30.83Q47.02 30.99 48.83 31.35Q50.63 31.71 52.37 32.07Q54.11 32.44 55.91 32.65Q57.72 32.86 59.49 32.88Q61.27 32.9 62.99 32.69Q64.71 32.48 66.35 32.01Q67.99 31.55 69.51 30.81Q71.03 30.07 72.37 29.06Q73.72 28.05 74.85 26.77Q75.98 25.49 76.8 23.98Q77.62 22.46 76.64 21.62Q75.66 20.78 74.39 21.7Q73.13 22.61 71.98 23.23Q70.82 23.85 69.68 24.24Q68.55 24.62 67.4 24.83Q66.25 25.03 65.06 25.09Q63.86 25.15 62.59 25.09Q61.32 25.03 59.95 24.86Q58.58 24.69 57.11 24.41Q55.64 24.14 53.99 23.75Q52.33 23.37 50.2 22.99Q48.08 22.62 45.9 22.53Q43.73 22.45 41.65 22.69Q39.57 22.94 37.64 23.53Q35.72 24.12 34.04 25.08Q32.36 26.04 31.04 27.39Q29.72 28.73 28.92 30.41Q28.12 32.09 27.94 33.95Q27.76 35.81 28.24 37.64Q28.73 39.47 30.02 39.38ZM58.14 29.02Q56.1 28.15 54.99 29.96Q53.88 31.76 52.9 33.7Q51.93 35.63 51.07 37.62Q50.21 39.6 49.43 41.6Q48.65 43.6 47.93 45.59Q47.21 47.58 46.52 49.53Q45.83 51.48 45.15 53.37Q44.47 55.26 43.78 57.08Q43.09 58.89 42.37 60.59Q41.65 62.28 40.88 63.77Q40.11 65.27 39.3 66.37Q38.49 67.47 37.63 68.31Q36.78 69.14 35.92 69.73Q35.06 70.32 34.22 70.69Q33.39 71.06 32.57 71.22Q31.76 71.38 30.91 71.29Q30.06 71.21 29.15 70.77Q28.23 70.33 27.5 69.12Q26.78 67.9 24.84 68.98Q22.9 70.06 23.72 71.62Q24.53 73.17 25.68 74.64Q26.82 76.12 28.43 77.11Q30.04 78.09 31.93 78.5Q33.82 78.91 35.82 78.73Q37.82 78.54 39.78 77.79Q41.74 77.04 43.55 75.77Q45.37 74.5 46.95 72.74Q48.53 70.98 49.74 68.89Q50.95 66.8 51.83 64.72Q52.71 62.64 53.41 60.55Q54.1 58.46 54.65 56.35Q55.21 54.25 55.66 52.15Q56.12 50.05 56.51 47.97Q56.9 45.89 57.27 43.84Q57.63 41.79 58 39.78Q58.38 37.77 58.79 35.8Q59.21 33.83 59.69 31.86Q60.18 29.89 58.14 29.02ZM37.42 51.22Q38.04 52.14 39.25 51.92Q40.45 51.71 41.4 51.74Q42.35 51.77 43.32 51.89Q44.29 52.02 45.43 52.16Q46.56 52.31 47.9 52.41Q49.24 52.51 50.79 52.49Q52.34 52.47 54.06 52.24Q55.78 52 57.61 51.46Q59.44 50.92 61.31 50Q63.18 49.08 64.97 47.69Q66.75 46.31 66.28 45.3Q65.81 44.29 63.73 44.71Q61.65 45.12 59.91 45.29Q58.17 45.46 56.63 45.45Q55.09 45.45 53.66 45.36Q52.23 45.28 50.85 45.2Q49.46 45.12 48.07 45.11Q46.68 45.11 45.26 45.28Q43.85 45.44 42.45 45.88Q41.05 46.31 39.79 47.12Q38.52 47.92 37.66 49.11Q36.8 50.3 37.42 51.22Z" />
    </svg>
  );
}
