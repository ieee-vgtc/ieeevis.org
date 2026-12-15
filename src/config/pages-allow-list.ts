/**
 * Feature flags for the IEEE VIS website
 * Control which features are enabled/disabled
 */

export const features = {
  weekOfVis: {
    enabled: false,
    sourceType:
      //
      "localTest",
    // "prod",
    // The prod sources are raw table dumps (see src/scripts/get-data.sh); the
    // session/event/room/timeblock/slot files are merged into a program by
    // fetchAllSessions. The localTest sources are a previous year's already
    // merged program, so only paper/session/poster are present there.
    prodSource: {
      paper: "/src/data/program/paper_list.json",
      session: "/src/data/program/session_list.json",
      poster: "/src/data/program/poster_list.json",
      event: "/src/data/program/event_list.json",
      room: "/src/data/program/room_list.json",
      timeblock: "/src/data/program/timeblock_list.json",
      slot: "/src/data/program/slot_list.json",
    },
    localTestSources: {
      paper: "/src/data/program_test/paper_list.json",
      session: "/src/data/program_test/session_list.json",
      poster: "/src/data/program_test/poster_list.json",
      event: "/src/data/program_test/event_list.json",
      room: "/src/data/program_test/room_list.json",
      timeblock: "/src/data/program_test/timeblock_list.json",
      slot: "/src/data/program_test/slot_list.json",
    },
  },

  /**
   * Explicit path overrides that are active even if their parent folder is
   * listed in `inactivePathPrefixes`. These are checked first, so a match here
   * always wins and the page is served normally.
   *
   * Use exact paths (no trailing slash), e.g.:
   *   "/info/awards/best-paper-awards"
   */
  activePathOverrides: [
    // "/info/invited-speakers/keynote-speaker",
    // "/info/awards/best-paper-awards",
    // "/info/awards/vgtc-awards",
    // "/info/awards/test-of-time-awards",
  ],

  /**
   * Inactive path prefixes (relative to the site base, without trailing slash).
   * Any URL whose path starts with one of these prefixes will be redirected to
   * the home page with a 302 (temporary) redirect until the content is ready.
   * Individual pages within an inactive folder can be re-enabled via
   * `activePathOverrides` above.
   *
   * Examples of matching paths for "/info/awards":
   *   /info/awards
   *   /info/awards/best-paper-awards
   */
  inactivePathPrefixes: [
    "/info/program/papers_list/",
    "/info/program/panels/",
    "/info/program/week-at-a-glance/",

    "/info/awards",
    "/info/invited-speakers",
    "/info/local-events",
    "/info/plenary",
    "/info/presenter-information",
    "/info/program",
    "/info/inclusion",
    "/info/registration-and-travel",
    "/info/social-events",
    "/info/visinpractice/",
    // for working on the program pages, we want to disable the program page until it's ready
    "/program",
  ],
} as const;

export type Features = typeof features;

/**
 * Strips the configured base path (e.g. "/year/2027") from a pathname so
 * `inactivePathPrefixes`/`activePathOverrides` can be written as plain paths
 * regardless of deployment base.
 */
export function stripBaseURL(pathname: string): string {
  const base = import.meta.env.BASE_URL.replace(/\/$/, "");
  return pathname.startsWith(base)
    ? pathname.slice(base.length) || "/"
    : pathname;
}

/**
 * Whether a path (already stripped of the base URL, see `stripBaseURL`) is
 * disabled per the allow-list and should be hidden from navigation, search
 * results, etc.
 */
export function isPathInactive(pathWithoutBase: string): boolean {
  const path = trimTrailingSlash(pathWithoutBase);

  const isOverridden = (features.activePathOverrides as readonly string[]).some(
    (override) => trimTrailingSlash(override) === path,
  );

  if (isOverridden) {
    return false;
  }

  return features.inactivePathPrefixes.some((rawPrefix) => {
    const prefix = trimTrailingSlash(rawPrefix);
    return path === prefix || path.startsWith(prefix + "/");
  });
}

// "/info/awards/" and "/info/awards" are the same page (pagefind result URLs
// and directory-style routes carry the slash; the config entries may or may not).
function trimTrailingSlash(path: string): string {
  return path.length > 1 ? path.replace(/\/+$/, "") : path;
}
