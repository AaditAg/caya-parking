import type { ReactNode } from "react";
const icon = (children: ReactNode, name: string) => {
  const Icon = ({ size = 20 }: { size?: number }) => (
    <svg width={size} height={size} viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">{children}</svg>
  );
  Icon.displayName = name;
  return Icon;
};
export const IconPlus = icon(<path d="M12 5v14M5 12h14" />, "IconPlus");
export const IconMinus = icon(<path d="M5 12h14" />, "IconMinus");
export const IconReset = icon(<path d="M4 9V4h5M20 9V4h-5M4 15v5h5M20 15v5h-5" />, "IconReset");
export const IconHome = icon(<path d="M3 11l9-8 9 8M5.5 9.5V20h13V9.5" />, "IconHome");
export const IconBell = icon(<path d="M6 9a6 6 0 1 1 12 0c0 6 2.5 7 2.5 7h-17S6 15 6 9M10 20a2 2 0 0 0 4 0" />, "IconBell");
export const IconClose = icon(<path d="M6 6l12 12M18 6L6 18" />, "IconClose");
export const IconUser = icon(<><circle cx="12" cy="8" r="4" /><path d="M4 21c0-4 3.6-6 8-6s8 2 8 6" /></>, "IconUser");
/** A parking sign. */
export const IconParking = icon(<><rect x="3.5" y="3.5" width="17" height="17" rx="4" /><path d="M9.5 17V7.500h3.300a2.900 2.900 0 0 1 0 5.800H9.500" /></>, "IconParking");
export const IconCar = icon(<><path d="M4 16v-4l2-5h12l2 5v4zM4 12h16" /><path d="M6 16v2.5M18 16v2.5" /></>, "IconCar");
export const IconMap = icon(<path d="M9 4L3 6.5V20l6-2.5L15 20l6-2.5V4l-6 2.5zM9 4v13.5M15 6.5V20" />, "IconMap");
export const IconList = icon(<path d="M8 6h12M8 12h12M8 18h12M4 6h.01M4 12h.01M4 18h.01" />, "IconList");
export const IconPhone = icon(<path d="M5 3h4l2 5-2.5 1.5a11 11 0 0 0 6 6L16 13l5 2v4a2 2 0 0 1-2 2A16 16 0 0 1 3 5a2 2 0 0 1 2-2" />, "IconPhone");
export const IconChat = icon(<path d="M4 20l1.3-4A8 8 0 1 1 8 18.700z" />, "IconChat");
export const IconSearch = icon(<><circle cx="11" cy="11" r="6.500" /><path d="M16 16l5 5" /></>, "IconSearch");
export const IconWalk = icon(<><circle cx="13" cy="4" r="1.500" /><path d="M9 21l2.500-6L9.500 13l1-5L7 10v3M10.500 8l3 1 1.500 3h3M11.500 15l3 2 1 4" /></>, "IconWalk");
export const IconSettings = icon(<path d="M4 7h10M18 7h2M4 17h2M10 17h10M14 4.500v5M6 14.500v5" />, "IconSettings");
