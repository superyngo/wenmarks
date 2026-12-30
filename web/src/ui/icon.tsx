// Copied from design/system/components/icon.tsx (M2.1 handoff); change the design first.
import type { Markup } from "@app/jsx/jsx-runtime";

export type IconName =
  | "chevronRight"
  | "chevronDown"
  | "chevronLeft"
  | "foldAll"
  | "openAll"
  | "search"
  | "plus"
  | "more"
  | "check"
  | "sync"
  | "inbox"
  | "tree"
  | "tag"
  | "health"
  | "settings"
  | "folder"
  | "close"
  | "link"
  | "share"
  | "offline"
  | "alert"
  | "key"
  | "sort"
  | "sideOpen"
  | "sideClosed"
  | "detailOpen"
  | "detailClosed";

/// 24-unit stroke icons drawn in the current text colour. `size` is a Tailwind size class.
export function Icon(props: { name: IconName; size?: string }): Markup {
  return (
    <svg
      class={`${props.size ?? "size-4"} shrink-0`}
      viewBox="0 0 24 24"
      fill="none"
      stroke="currentColor"
      stroke-width="2"
      stroke-linecap="round"
      stroke-linejoin="round"
    >
      {paths(props.name)}
    </svg>
  );
}

function paths(name: IconName): Markup {
  switch (name) {
    case "chevronRight":
      return <path d="M9 6l6 6-6 6" />;
    case "chevronDown":
      return <path d="M6 9l6 6 6-6" />;
    case "foldAll":
      return <path d="M7 4l5 5 5-5M7 20l5-5 5 5" />;
    case "openAll":
      return <path d="M7 9l5-5 5 5M7 15l5 5 5-5" />;
    case "chevronLeft":
      return <path d="M15 6l-6 6 6 6" />;
    case "sideOpen":
      return (
        <>
          <rect x="3" y="4" width="18" height="16" rx="2" />
          <path d="M3 6a2 2 0 0 1 2-2h4v16H5a2 2 0 0 1-2-2z" fill="currentColor" />
        </>
      );
    case "sideClosed":
      return (
        <>
          <rect x="3" y="4" width="18" height="16" rx="2" />
          <path d="M9 4v16" />
        </>
      );
    case "detailOpen":
      return (
        <>
          <rect x="3" y="4" width="18" height="16" rx="2" />
          <path d="M21 6a2 2 0 0 0-2-2h-4v16h4a2 2 0 0 0 2-2z" fill="currentColor" />
        </>
      );
    case "detailClosed":
      return (
        <>
          <rect x="3" y="4" width="18" height="16" rx="2" />
          <path d="M15 4v16" />
        </>
      );
    case "search":
      return (
        <>
          <circle cx="11" cy="11" r="7" />
          <path d="M20 20l-4-4" />
        </>
      );
    case "plus":
      return <path d="M12 5v14M5 12h14" />;
    case "offline":
      return (
        <>
          <path d="M3 3l18 18" />
          <path d="M8.5 16.5a5 5 0 0 1 7 0" />
          <path d="M5 12.9a10 10 0 0 1 5-2.7" />
          <path d="M19 12.9a10 10 0 0 0-2-1.5" />
          <path d="M2 8.8a15 15 0 0 1 4-2.4" />
          <path d="M22 8.8A15 15 0 0 0 11 5" />
          <path d="M12 20h.01" />
        </>
      );
    case "alert":
      return (
        <>
          <path d="M12 3L2 20h20z" />
          <path d="M12 10v4M12 17h.01" />
        </>
      );
    case "key":
      return (
        <>
          <circle cx="8" cy="15" r="4" />
          <path d="M11 12l9-9M16 7l3 3" />
        </>
      );
    case "share":
      return (
        <>
          <path d="M12 3v12M8 7l4-4 4 4" />
          <path d="M7 11H5v10h14V11h-2" />
        </>
      );
    case "more":
      return (
        <>
          <circle cx="5" cy="12" r="1" />
          <circle cx="12" cy="12" r="1" />
          <circle cx="19" cy="12" r="1" />
        </>
      );
    case "check":
      return <path d="M5 12l5 5 9-10" />;
    case "sync":
      return (
        <>
          <path d="M20 11a8 8 0 0 0-14.6-4.5L4 8" />
          <path d="M4 4v4h4" />
          <path d="M4 13a8 8 0 0 0 14.6 4.5L20 16" />
          <path d="M20 20v-4h-4" />
        </>
      );
    case "inbox":
      return (
        <>
          <path d="M4 13l2.5-7h11L20 13v6H4z" />
          <path d="M4 13h5l1 2h4l1-2h5" />
        </>
      );
    case "tree":
      return (
        <>
          <path d="M6 4v16" />
          <path d="M6 8h6M6 15h6" />
          <rect x="13" y="5" width="7" height="5" rx="1" />
          <rect x="13" y="12.5" width="7" height="5" rx="1" />
        </>
      );
    case "tag":
      return (
        <>
          <path d="M4 4h7l9 9-7 7-9-9z" />
          <circle cx="8.5" cy="8.5" r="1.2" />
        </>
      );
    case "sort":
      return (
        <>
          <path d="M7 5v14M3.5 15.5L7 19l3.5-3.5" />
          <path d="M14 6h7M14 12h5M14 18h3" />
        </>
      );
    case "health":
      return (
        <>
          <path d="M12 3l8 3v6c0 4.5-3.4 8-8 9-4.6-1-8-4.5-8-9V6z" />
          <path d="M9 12l2 2 4-4" />
        </>
      );
    case "settings":
      return (
        <>
          <circle cx="12" cy="12" r="3" />
          <path d="M12 2v3M12 19v3M4.2 4.2l2.1 2.1M17.7 17.7l2.1 2.1M2 12h3M19 12h3M4.2 19.8l2.1-2.1M17.7 6.3l2.1-2.1" />
        </>
      );
    case "folder":
      return <path d="M3 6h6l2 2h10v11H3z" />;
    case "close":
      return <path d="M6 6l12 12M18 6L6 18" />;
    case "link":
      return (
        <>
          <path d="M10 14a4 4 0 0 0 5.7 0l3-3a4 4 0 0 0-5.7-5.7l-1 1" />
          <path d="M14 10a4 4 0 0 0-5.7 0l-3 3a4 4 0 0 0 5.7 5.7l1-1" />
        </>
      );
  }
}
