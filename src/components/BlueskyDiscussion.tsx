/**
 * The Bluesky discussion of a page's post: the announcement itself, its reply
 * thread, and — where the reader is allowed — a comment box and a like button.
 *
 * It reads from either of two sources, which deliver the same shaped thread
 * (`bluesky/types.ts`):
 *
 *   - `paperId` reads it from the conference discussion service, which
 *     addresses threads by the paper's stable id, reaches readers behind
 *     networks that cannot see Bluesky, and is the only source that accepts
 *     guest writes.
 *   - `atUri` reads the thread straight from the public Bluesky AppView. This
 *     is what pages use once the real post URIs are known and baked in.
 *
 * Given both, the service is tried first and the AppView is the fallback: only
 * the service has the full moderation state, and only it takes writes.
 *
 * There are two ways to write, and the reader may have either or both:
 *
 *   - As a VIS attendee, through the service. Needs a thread from the service
 *     and a token minted from the reader's Auth0 sign-in. The comment is
 *     posted by the shared discuss account and credited to the attendee in
 *     its text.
 *   - From their own Bluesky account, once they log in with Bluesky here
 *     (`bluesky/useBlueskySession.ts`). Comments, likes and removals then go
 *     straight from the browser to their own PDS and the service is not
 *     involved — which also means this works on a thread read straight from
 *     the AppView, and after guest posting has closed. A Bluesky sign-in takes
 *     precedence unless the reader selects "Hide my name" for a comment.
 *
 * Everything else is read-only.
 *
 * Guest likes live in the service alone, so a thread read from the AppView shows
 * no reply likes, no sort control, and its comments newest first. The
 * announcement keeps its own Bluesky like count, which is right either way.
 *
 * A reader can remove their own comments. That deletes the post from Bluesky as
 * well as taking it off this page and cannot be undone, so the control confirms
 * before it acts. For a guest comment it also says that the conference keeps
 * its own record, since removing is not a way to take back something harmful.
 * A reply from the reader's own account is removable while they are logged in
 * to that account here; otherwise it is marked as theirs but is theirs to
 * delete on Bluesky.
 *
 * The reader can comment on the announcement or reply to any reply in the
 * thread, a guest comment or a native Bluesky post alike, in either writing
 * mode. A reply nests under its parent at once and stays there until the
 * thread carries it. Past `maxDepth` the thread shows no replies, so the posts
 * there offer no Reply either.
 *
 * A guest comment carries the attendee's real name unless they tick "Hide my
 * name", which swaps it for their stable pseudonym. Such a post is unnamed
 * rather than untraceable — organizers can still tell who wrote it — so the
 * label says what it does instead of calling the post anonymous, and the hint
 * beside it spells out the difference. Selecting it while logged into Bluesky
 * also sends the comment through the guest service.
 */

import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import type { CSSProperties } from "react";
import CommentComposer from "./bluesky/CommentComposer";
import PostCard from "./bluesky/PostCard";
import type {
  PostLikeContext,
  PostOwnContext,
  PostReplyContext,
} from "./bluesky/PostCard";
import ReplyList, { prefersReducedMotion } from "./bluesky/ReplyList";
import SaveHandlePrompt from "./bluesky/SaveHandlePrompt";
import BlueskyLoginSection from "./bluesky/BlueskyLoginSection";
import SortToggle from "./bluesky/SortToggle";
import VisSignInBox from "./bluesky/VisSignInBox";
import { fetchAppViewThread } from "./bluesky/direct";
import { formatOpensAt, likeCountOf } from "./bluesky/format";
import { NATIVE_TEXT_LIMIT } from "./bluesky/native";
import { createServiceClient } from "./bluesky/service";
import type {
  MeResponse,
  MyComment,
  MyCommentsResponse,
  MyLikesResponse,
  ServiceClient,
} from "./bluesky/service";
import type {
  ReplySort,
  RootPost,
  ShapedPost,
  ThreadResponse,
  ThreadSource,
} from "./bluesky/types";
import { errorTextStyle } from "./bluesky/styles";
import { useBlueskySession } from "./bluesky/useBlueskySession";
import { usePolledThread } from "./bluesky/usePolledThread";
import { normalizeBskyHandle } from "../utils/bskyHandle";
import { currentPagePath, getIdToken, login } from "../lib/auth0Client";
import { BSKY_API_BASE } from "../lib/bskyApi";

const DEFAULT_API_BASES = [BSKY_API_BASE];
const DEFAULT_REFRESH_MS = 5_000;
const MAX_DEPTH = 5;
// While a just-posted comment waits for the shared cache, polling stays at the
// base interval instead of backing off — but not for ever, in case the post
// never shows up (a moderation label can hide it).
const PENDING_POLL_HOLD_MS = 60_000;
const COMMENT_LIMIT = 250; // graphemes; mirrors CONFERENCE.guestTextLimit
// The announce bot posts each thread this long before the session starts.
const THREAD_LEAD_MS = 45 * 60_000; // mirrors CONFERENCE.leadMinutes

interface BlueskyDiscussionProps {
  /** `slots.slot_id` (e.g. "v-full-1234") or the paper UUID — the API takes both. */
  paperId?: string;
  /** `at://did/app.bsky.feed.post/rkey` of the post the thread hangs off. */
  atUri?: string;
  /**
   * Service origins in priority order; the next one is tried when a request
   * fails to reach the current one.
   */
  apiBases?: string[];
  refreshMs?: number;
  maxDepth?: number;
  /** Initial order of top-level replies; the reader can toggle. Service only. */
  defaultSort?: ReplySort;
  /** Whether to show the original post at the top of the discussion. Defaults to `true`. */
  showPost?: boolean;
  /** Bluesky handles of the paper's authors, whose posts get an "Author" badge. */
  authorHandles?: string[];
  /** ISO start of the session, to tell readers when the thread will be posted. */
  sessionStart?: string;
}

interface LoadedThread {
  source: ThreadSource;
  thread: ThreadResponse;
  /** Bypassed the service's shared cache, which may still disagree. */
  bypassedCache: boolean;
}

/** A just-posted comment, shown under its parent until the thread carries it. */
interface PendingReply {
  /** Null for a comment on the announcement itself. */
  parentUri: string | null;
  post: ShapedPost;
  /** ms timestamp of the post, on this reader's clock. */
  postedAt: number;
}

// ─── helpers ─────────────────────────────────────────────────────────────────

/** Top-level ordering. "top" = most liked first (oldest first as tie-break);
 *  "newest" = most recent first. Nested replies stay chronological.
 *
 *  The optimistic like `deltas` fold into the sort key as well as the count, so
 *  a just-liked post rises immediately and holds that spot until the server
 *  agrees (the delta is retired only once the server count passes its baseline);
 *  without this a stale cached poll could shuffle it back for a beat. */
function sortReplies(
  replies: ShapedPost[],
  sort: ReplySort,
  deltas: Map<string, number>,
): ShapedPost[] {
  const likesOf = (post: ShapedPost) =>
    likeCountOf(post) + (deltas.get(post.uri) ?? 0);
  const byRecency = (a: ShapedPost, b: ShapedPost) =>
    (b.createdAt ?? "").localeCompare(a.createdAt ?? "");
  const byAge = (a: ShapedPost, b: ShapedPost) =>
    (a.createdAt ?? "").localeCompare(b.createdAt ?? "");
  const byLikes = (a: ShapedPost, b: ShapedPost) =>
    likesOf(b) - likesOf(a) || byAge(a, b);
  return [...replies].sort(sort === "top" ? byLikes : byRecency);
}

/** Pending (just-posted) replies sort in on recency; under "top" they have no
 *  likes yet, so they are pinned at the end instead of being buried. */
function orderReplies(
  replies: ShapedPost[],
  pending: ShapedPost[],
  sort: ReplySort,
  deltas: Map<string, number>,
): ShapedPost[] {
  return sort === "newest"
    ? sortReplies([...replies, ...pending], sort, deltas)
    : [...sortReplies(replies, sort, deltas), ...pending];
}

/** The replies with each pending nested reply appended under its parent. */
function attachPending(
  replies: ShapedPost[],
  nested: PendingReply[],
): ShapedPost[] {
  if (nested.length === 0) {
    return replies;
  }
  return replies.map((reply) => {
    const children = attachPending(reply.replies || [], nested);
    const added = nested
      .filter((pending) => pending.parentUri === reply.uri)
      .map((pending) => pending.post);
    return added.length > 0 || children !== reply.replies
      ? { ...reply, replies: [...children, ...added] }
      : reply;
  });
}

/** Every reply URI in a thread, at any depth. */
function collectUris(
  replies: ShapedPost[],
  into = new Set<string>(),
): Set<string> {
  for (const reply of replies) {
    if (reply.uri) {
      into.add(reply.uri);
    }
    if (reply.replies?.length) {
      collectUris(reply.replies, into);
    }
  }
  return into;
}

/**
 * A reply list minus the given URIs and everything under them — the same reach
 * removing a comment has, applied locally between the click and the poll that
 * stops returning it.
 */
function dropUris(replies: ShapedPost[], uris: Set<string>): ShapedPost[] {
  if (uris.size === 0) {
    return replies;
  }
  return replies
    .filter((reply) => !uris.has(reply.uri))
    .map((reply) =>
      reply.replies?.length
        ? { ...reply, replies: dropUris(reply.replies, uris) }
        : reply,
    );
}

/** The server's merged like count for every post in a thread, keyed by URI. */
function collectLikeCounts(
  replies: ShapedPost[],
  into = new Map<string, number>(),
): Map<string, number> {
  for (const reply of replies) {
    if (reply.uri) {
      into.set(reply.uri, likeCountOf(reply));
    }
    if (reply.replies?.length) {
      collectLikeCounts(reply.replies, into);
    }
  }
  return into;
}

/**
 * The optimistic deltas still worth applying against the given server counts.
 *
 * A delta is dropped the moment the server count has moved past the baseline it
 * was toggled against (in the delta's direction) — the server now reflects the
 * change, so applying the delta too would double-count it. Doing this at read
 * time (not only when pruning the stored state in an effect) closes the one
 * render between fresh data arriving and that prune, where server + delta were
 * briefly counted together — a transient that reordered the list and snapped it
 * straight back. A post not yet in the thread (a just-posted comment) keeps its
 * delta, as does one whose baseline we somehow lack.
 */
function reconcileDeltas(
  deltas: Map<string, number>,
  baselines: Map<string, number>,
  serverCounts: Map<string, number>,
): Map<string, number> {
  const active = new Map<string, number>();
  for (const [uri, delta] of deltas) {
    const server = serverCounts.get(uri);
    const baseline = baselines.get(uri);
    if (server !== undefined && baseline !== undefined) {
      const reflected = delta > 0 ? server > baseline : server < baseline;
      if (reflected) {
        continue;
      }
    }
    active.set(uri, delta);
  }
  return active;
}

/**
 * A cheap fingerprint of a loaded thread: its state, how many replies it holds
 * at any depth, and the merged like count. When any of these move, a poll
 * brought something new and the polling cadence resets to the base interval.
 */
function threadSignature(loaded: LoadedThread): string {
  const thread = loaded.thread;
  if (thread.state !== "open" || !thread.post) {
    return thread.state;
  }
  const replyCount = collectUris(thread.post.replies || []).size;
  return `open:${replyCount}:${thread.post.totalLikeCount}`;
}

/** "updated 3s ago", "updated 2m ago", … for the freshness indicator. */
function formatAgo(sinceMs: number): string {
  const seconds = Math.max(0, Math.round(sinceMs / 1000));
  if (seconds < 60) {
    return `${seconds}s ago`;
  }
  const minutes = Math.floor(seconds / 60);
  if (minutes < 60) {
    return `${minutes}m ago`;
  }
  return `${Math.floor(minutes / 60)}h ago`;
}

/**
 * The bearer credential for the service's guest writes: the reader's Auth0 ID
 * token itself, which bsky-api verifies against Auth0's public keys.
 * `getIdToken` refreshes it when it is about to expire. A signed-out reader
 * simply gets no token: that means "no guest UI" and is not an error worth
 * showing.
 */
function useGuestToken(enabled: boolean) {
  const [hasToken, setHasToken] = useState(false);
  // False until the first check returns, so a signed-in reader is not offered
  // the sign-in for a moment while it runs.
  const [tokenChecked, setTokenChecked] = useState(false);

  const getToken = useCallback(async (): Promise<string | null> => {
    if (!enabled) {
      return null;
    }
    const token = await getIdToken();
    setHasToken(Boolean(token));
    setTokenChecked(true);
    return token;
  }, [enabled]);

  useEffect(() => {
    void getToken();
  }, [getToken]);

  return { hasToken, tokenChecked, getToken };
}

/**
 * Who the reader will be credited as, read once the token exists. A miss leaves
 * this null, and the form falls back to promising only the pseudonym — the
 * weaker claim of the two, and so the safe one to make when we cannot check.
 */
function useIdentity(
  client: ServiceClient,
  getToken: () => Promise<string | null>,
  enabled: boolean,
) {
  const [identity, setIdentity] = useState<MeResponse | null>(null);

  useEffect(() => {
    if (!enabled) {
      return;
    }

    const controller = new AbortController();
    void (async () => {
      try {
        const token = await getToken();
        if (!token) {
          return;
        }

        const response = await client.fetchMe(token, {
          signal: controller.signal,
        });
        if (!response.ok) {
          return;
        }

        const me = (await response.json()) as Partial<MeResponse>;
        if (typeof me.pseudonym === "string") {
          setIdentity({
            name: me.name ?? null,
            pseudonym: me.pseudonym,
            bluesky: typeof me.bluesky === "string" ? me.bluesky : null,
          });
        }
      } catch {
        // Cosmetic: the checkbox still works, the preview is just vaguer.
      }
    })();

    return () => controller.abort();
  }, [client, enabled, getToken]);

  return identity;
}

// ─── component ───────────────────────────────────────────────────────────────

export default function BlueskyDiscussion({
  paperId,
  atUri,
  showPost = true,
  apiBases = DEFAULT_API_BASES,
  refreshMs = DEFAULT_REFRESH_MS,
  maxDepth = MAX_DEPTH,
  defaultSort = "top",
  authorHandles = [],
  sessionStart,
}: BlueskyDiscussionProps) {
  // Where Bluesky sends the reader back to after the login: this discussion.
  const sectionId = `bsky-discussion-${paperId || "direct"}`;
  // Without the post, the discussion sits inside the paper page's own card,
  // which already spaces it.
  const sectionStyle = showPost ? standaloneSectionStyle : undefined;
  const [sort, setSort] = useState<ReplySort>(defaultSort);
  const [anonymous, setAnonymous] = useState(false);
  const [actionError, setActionError] = useState<string | null>(null);
  const [pendingReplies, setPendingReplies] = useState<PendingReply[]>([]);
  // A just-posted top-level comment lands at the end of a "Most liked" list,
  // far below the composer, so the page scrolls to it once it is rendered.
  const revealUriRef = useRef<string | null>(null);
  const [openReplyUri, setOpenReplyUri] = useState<string | null>(null);
  const [postingReplyUri, setPostingReplyUri] = useState<string | null>(null);
  // Focus moves once the closed composer is gone and the button is enabled.
  const focusAfterRenderId = useRef<string | null>(null);
  useEffect(() => {
    if (focusAfterRenderId.current) {
      document.getElementById(focusAfterRenderId.current)?.focus();
      focusAfterRenderId.current = null;
    }
  });
  // Which comments in this thread are the reader's own. The thread response is
  // shared between readers and cannot say, so it comes from the per-user
  // endpoint — and it is what puts the remove control on their posts only.
  const [myComments, setMyComments] = useState<MyComment[]>([]);
  // Comments removed in this session, applied over the thread until a poll stops
  // returning them; put back if the removal turns out to have failed.
  const [removedLocally, setRemovedLocally] = useState<Set<string>>(
    () => new Set(),
  );
  // Which posts *this reader* has liked, and — while an optimistic toggle is in
  // flight — a per-post adjustment laid over the server's total. The thread
  // response is shared between readers (nginx-cached) and so cannot carry either.
  const [likedUris, setLikedUris] = useState<Set<string>>(() => new Set());
  const [likeDeltas, setLikeDeltas] = useState<Map<string, number>>(
    () => new Map(),
  );
  // The server count each in-flight like was toggled against. A delta clears
  // only once the server has moved past its baseline in the right direction, so
  // a stale (cached) poll that predates the like cannot drop the count back.
  const likeBaselinesRef = useRef<Map<string, number>>(new Map());
  // The latest per-post server counts, so a fresh toggle can capture its
  // baseline from what is currently on screen.
  const serverCountsRef = useRef<Map<string, number>>(new Map());
  // A live mirror of `likedUris` so the toggle can read the current state
  // without being re-created on every like.
  const likedUrisRef = useRef(likedUris);
  useEffect(() => {
    likedUrisRef.current = likedUris;
  }, [likedUris]);

  // Also minted for an AppView-only thread: it buys no writes there, but it is
  // what tells us the reader's own Bluesky handle, and so which replies in a
  // read-only thread are theirs.
  const { hasToken, tokenChecked, getToken } = useGuestToken(
    Boolean(paperId || atUri),
  );

  // The reader's own Bluesky account, when they have logged in with it here.
  // Comments use it unless the reader chooses to hide their name.
  const bluesky = useBlueskySession();
  const native =
    bluesky.session.status === "signed-in" ? bluesky.session.writer : null;
  // The handle the reader saved to their profile in this session, ahead of the
  // token and identity catching up.
  const [savedHandle, setSavedHandle] = useState<string | null>(null);

  // Callers pass an inline array literal, so depend on its contents rather than
  // its identity — otherwise every render would build a new client and restart
  // the polling effect.
  const basesKey = apiBases.join(",");
  const client = useMemo(
    () => createServiceClient(basesKey.split(",")),
    [basesKey],
  );
  const authorHandlesKey = authorHandles.join(",");
  const authorHandleSet = useMemo(
    () =>
      new Set(
        authorHandlesKey.split(",").filter(Boolean).map(normalizeBskyHandle),
      ),
    [authorHandlesKey],
  );

  const identity = useIdentity(client, getToken, hasToken);
  /** What the service will put in front of the post, as best we can predict. */
  const attribution = anonymous
    ? identity?.pseudonym
    : identity?.name || identity?.pseudonym;
  // The Bluesky handle on the reader's VIS profile: it pre-fills the login and
  // marks that account's replies as theirs even without a Bluesky sign-in here.
  const linkedHandle =
    savedHandle ??
    (identity?.bluesky ? normalizeBskyHandle(identity.bluesky) : null);

  const load = useCallback(
    async (signal: AbortSignal, uncached: boolean): Promise<LoadedThread> => {
      if (paperId) {
        try {
          const thread = await client.fetchThread(paperId, {
            signal,
            fresh: uncached,
          });
          // Down, or holding no thread for this paper: with a post URI the
          // AppView can still show it, so let it try.
          if (thread.state !== "unavailable" || !atUri) {
            return { source: "service", thread, bypassedCache: uncached };
          }
        } catch (err) {
          if ((err as Error).name === "AbortError" || !atUri) {
            throw err;
          }
        }
      }

      if (!atUri) {
        throw new Error("No Bluesky post URI or paper id was given.");
      }

      return {
        source: "direct",
        thread: await fetchAppViewThread(atUri, { signal }),
        bypassedCache: false,
      };
    },
    [atUri, client, paperId],
  );

  // A once-a-second tick so the "updated Xs ago" label counts up on its own.
  const [now, setNow] = useState(() => Date.now());
  useEffect(() => {
    const id = setInterval(() => setNow(Date.now()), 1000);
    return () => clearInterval(id);
  }, []);

  const awaitingOwnPost = pendingReplies.some(
    ({ postedAt }) => now - postedAt < PENDING_POLL_HOLD_MS,
  );
  const {
    data,
    loading,
    error,
    refresh,
    lastUpdatedAt,
    sectionRef,
    markInteraction,
  } = usePolledThread({
    load,
    refreshMs,
    signature: threadSignature,
    keepBaseRate: awaitingOwnPost,
  });

  // Scroll a just-posted top-level comment into view and move focus to it, so
  // a screen reader lands on it too.
  useEffect(() => {
    const uri = revealUriRef.current;
    if (!uri) {
      return;
    }
    const card = document
      .getElementById(sectionId)
      ?.querySelector<HTMLElement>(`[data-post-uri="${CSS.escape(uri)}"]`);
    if (!card) {
      return;
    }
    revealUriRef.current = null;
    card.scrollIntoView({
      behavior: prefersReducedMotion() ? "auto" : "smooth",
      block: "center",
    });
    card.focus({ preventScroll: true });
  }, [pendingReplies, sectionId]);

  const thread = data?.thread;
  const root: RootPost | undefined =
    thread?.state === "open" ? thread.post : undefined;
  /** Guest writes are bridged by the service; the AppView is read-only here. */
  const canWriteAsGuest = data?.source === "service" && hasToken;
  // Guest writes are possible here, but the reader has not signed in to VIS.
  const needsVisSignIn =
    data?.source === "service" && tokenChecked && !hasToken;
  /** A Bluesky sign-in writes to the reader's own PDS, whatever the source. */
  const interactive = native !== null || canWriteAsGuest;
  /** Only the service knows the guest likes, so only it may show or rank by them. */
  const showLikes = data?.source === "service";
  const effectiveSort: ReplySort = showLikes ? sort : "newest";

  /**
   * Which posts in this thread *this reader* has liked. The thread response
   * cannot carry it — that response is cached by nginx and shared between
   * readers — so it comes from the per-user endpoint, which needs the token.
   */
  const syncMyLikes = useCallback(async () => {
    const token = paperId ? await getToken() : null;
    if (!token || !paperId) {
      return;
    }

    try {
      const response = await client.fetchMyLikes(paperId, token);
      if (!response.ok) {
        return;
      }

      const likes = (await response.json()) as MyLikesResponse;
      if (Array.isArray(likes.postUris)) {
        setLikedUris(new Set(likes.postUris));
      }
    } catch {
      // A like-state miss is cosmetic; never surface it over the thread itself.
    }
  }, [client, getToken, paperId]);

  /** The same question asked of Bluesky for the logged-in account. */
  const syncNativeLikes = useCallback(
    async (rootUri: string, replyUris: Set<string>) => {
      if (!native) {
        return;
      }
      try {
        setLikedUris(await native.syncLikes([rootUri, ...replyUris]));
      } catch {
        // Cosmetic, as for the guest likes; the next poll asks again.
      }
    },
    [native],
  );

  /**
   * The reader's own comments in this thread, which is what marks their posts in
   * the thread so the remove control can go on them.
   *
   * Unlike the likes this is not re-read on every poll: it only changes when the
   * reader posts or removes something, and both do it themselves.
   */
  const syncMyComments = useCallback(async () => {
    const token = paperId ? await getToken() : null;
    if (!token || !paperId) {
      return;
    }

    try {
      const response = await client.fetchMyComments(paperId, token);
      if (!response.ok) {
        return;
      }

      const body = (await response.json()) as MyCommentsResponse;
      if (Array.isArray(body.comments)) {
        setMyComments(body.comments);
      }
    } catch {
      // Without the list the reader just gets no remove control; the thread
      // reads the same. Never surface this over the discussion itself.
    }
  }, [client, getToken, paperId]);

  // Read once the guest UI is live. The list only changes when the reader posts
  // or removes something, and both re-read it themselves, so it stays off the
  // polling path.
  useEffect(() => {
    if (canWriteAsGuest) {
      void syncMyComments();
    }
  }, [canWriteAsGuest, syncMyComments]);

  // Logging in or out of Bluesky changes whose likes `likedUris` holds, so it
  // starts over: the next poll reads them from whichever side is now in charge.
  useEffect(() => {
    setLikedUris(new Set());
  }, [native]);

  useEffect(() => {
    if (!data || data.thread.state !== "open") {
      return;
    }

    // Only a response the shared cache could also have served may retire
    // optimistic state. A cache-bypassing read runs ahead of that cache, so
    // retiring on one lets the next ordinary poll undo what the reader just did.
    const cacheHasCaughtUp = !data.bypassedCache;

    // Drop optimistic replies only once they appear in the real thread — a
    // cached response may not include them yet, and clearing on every poll
    // would make a just-posted comment flicker out and back.
    const known = collectUris(data.thread.post?.replies || []);
    if (cacheHasCaughtUp) {
      setPendingReplies((current) =>
        current.filter(({ post }) => !known.has(post.uri)),
      );
    }

    // Record the server's own counts, both so a new toggle can capture its
    // baseline and so pending deltas can be reconciled against them.
    const counts = data.thread.post
      ? collectLikeCounts([data.thread.post])
      : new Map<string, number>();
    serverCountsRef.current = counts;

    // Retire an optimistic delta only once the server count has actually moved
    // past the baseline it was toggled against — a cached poll returning the
    // pre-like count leaves the delta in place, so the count never drops back.
    setLikeDeltas((current) => {
      if (!current.size || !cacheHasCaughtUp) {
        return current;
      }
      let changed = false;
      const next = new Map(current);
      for (const [uri, delta] of current) {
        const server = counts.get(uri);
        if (server === undefined) {
          continue; // not read back yet (e.g. a just-posted comment)
        }
        const baseline = likeBaselinesRef.current.get(uri) ?? server;
        const reflected = delta > 0 ? server > baseline : server < baseline;
        if (reflected) {
          next.delete(uri);
          likeBaselinesRef.current.delete(uri);
          changed = true;
        }
      }
      return changed ? next : current;
    });

    if (native && data.thread.post) {
      void syncNativeLikes(data.thread.post.uri, known);
    } else if (data.source === "service") {
      void syncMyLikes();
    }
  }, [data, native, syncMyLikes, syncNativeLikes]);

  const postAsNative = native !== null && !anonymous;
  const commentLimit = postAsNative ? NATIVE_TEXT_LIMIT : COMMENT_LIMIT;

  /** Post from the reader's own Bluesky account, under the announcement or a reply. */
  const submitNativeComment = useCallback(
    async (text: string, parent: ShapedPost | null, onPosted: () => void) => {
      if (!native || !root?.cid) {
        throw new Error("The discussion is not ready for a comment yet.");
      }

      const announcement = { uri: root.uri, cid: root.cid };
      let parentRef = announcement;
      if (parent) {
        if (!parent.cid) {
          throw new Error("This post cannot be replied to yet.");
        }
        parentRef = { uri: parent.uri, cid: parent.cid };
      }
      const created = await native.reply(announcement, parentRef, text);
      if (!parent) {
        revealUriRef.current = created.uri;
      }

      // Show it immediately, signed by the account; the next refetch replaces
      // it with the real post once the AppView has indexed it.
      const { profile } = native;
      setPendingReplies((current) => [
        ...current,
        {
          parentUri: parent?.uri ?? null,
          post: {
            uri: created.uri,
            cid: created.cid,
            author: {
              did: profile.did,
              handle: profile.handle,
              displayName: profile.displayName,
              avatar: profile.avatar,
            },
            text,
            links: [],
            createdAt: new Date().toISOString(),
            guest: false,
            pseudonym: null,
            likeCount: 0,
            guestLikeCount: 0,
            totalLikeCount: 0,
            embedImages: [],
            replies: [],
          },
          postedAt: Date.now(),
        },
      ]);
      onPosted();
      await refresh({ force: true, uncached: true });
    },
    [native, refresh, root],
  );

  /** Post through the service, credited to the attendee in the text. */
  const submitGuestComment = useCallback(
    async (
      paperId: string,
      text: string,
      parent: ShapedPost | null,
      onPosted: () => void,
    ) => {
      const token = await getToken();
      if (!token) {
        throw new Error("Your session expired. Reload the page to comment.");
      }

      const response = await client.postComment(
        paperId,
        token,
        text,
        anonymous,
        parent?.uri,
      );

      if (response.status === 429) {
        const retryAfter = response.headers.get("retry-after");
        throw new Error(
          retryAfter
            ? `You are commenting too quickly. Try again in ${retryAfter}s.`
            : "You are commenting too quickly. Try again shortly.",
        );
      }
      if (response.status === 409) {
        throw new Error("This discussion is not open yet.");
      }
      if (response.status === 400 && parent) {
        throw new Error(
          "The post you are replying to is no longer in the discussion. It may have been removed.",
        );
      }
      if (response.status === 503) {
        throw new Error(
          "Bluesky cannot be reached right now. Please try again in a minute.",
        );
      }
      if (!response.ok) {
        throw new Error(`The service returned ${response.status}.`);
      }

      const created = (await response.json()) as {
        uri?: string;
        author?: string;
      };
      const uri = created.uri || `pending-${Date.now()}`;
      if (!parent) {
        revealUriRef.current = uri;
      }

      // Show it immediately; the next refetch replaces it with the real post.
      // The service credits the post by prefixing its text, which the local
      // draft has none of, so the name it reports back rides in `pseudonym` —
      // where `displayPost` looks first — for these few seconds.
      setPendingReplies((current) => [
        ...current,
        {
          parentUri: parent?.uri ?? null,
          post: {
            uri,
            author: { displayName: null, avatar: null },
            text,
            links: [],
            createdAt: new Date().toISOString(),
            guest: true,
            pseudonym: created.author || attribution || null,
            likeCount: 0,
            guestLikeCount: 0,
            totalLikeCount: 0,
            embedImages: [],
            replies: [],
          },
          postedAt: Date.now(),
        },
      ]);
      onPosted();

      await refresh({ force: true, uncached: true });
      await syncMyComments();
    },
    [anonymous, attribution, client, getToken, refresh, syncMyComments],
  );

  const submitComment = useCallback(
    async (text: string, parent: ShapedPost | null, onPosted: () => void) => {
      setActionError(null);
      if (postAsNative) {
        await submitNativeComment(text, parent, onPosted);
      } else if (paperId && canWriteAsGuest) {
        await submitGuestComment(paperId, text, parent, onPosted);
      } else {
        throw new Error("Guest posting is unavailable for this discussion.");
      }
    },
    [
      postAsNative,
      paperId,
      canWriteAsGuest,
      submitGuestComment,
      submitNativeComment,
    ],
  );

  const toggleLike = useCallback(
    async (post: ShapedPost) => {
      const postUri = post.uri;
      const next = !likedUrisRef.current.has(postUri);

      const applyOptimistic = (like: boolean) => {
        setLikedUris((current) => {
          const updated = new Set(current);
          if (like) {
            updated.add(postUri);
          } else {
            updated.delete(postUri);
          }
          return updated;
        });
      };
      const bumpDelta = (by: number) => {
        setLikeDeltas((current) => {
          const updated = new Map(current);
          const value = (updated.get(postUri) ?? 0) + by;
          if (value === 0) {
            // Back to the server's own count (e.g. a like then unlike, or a
            // rollback): no adjustment to reconcile, so drop the baseline too.
            updated.delete(postUri);
            likeBaselinesRef.current.delete(postUri);
          } else {
            updated.set(postUri, value);
            // Capture the count this like is measured against, once.
            if (!likeBaselinesRef.current.has(postUri)) {
              likeBaselinesRef.current.set(
                postUri,
                serverCountsRef.current.get(postUri) ?? 0,
              );
            }
          }
          return updated;
        });
      };

      // Optimistic: flip the liked state and nudge the shown count now.
      applyOptimistic(next);
      bumpDelta(next ? 1 : -1);
      setActionError(null);

      const rollBack = () => {
        applyOptimistic(!next);
        bumpDelta(next ? -1 : 1);
      };

      try {
        if (native) {
          if (!post.cid) {
            throw new Error("This post cannot be liked yet.");
          }
          await native.setLike({ uri: postUri, cid: post.cid }, next);
        } else {
          const token = paperId ? await getToken() : null;
          if (!token || !paperId) {
            rollBack();
            setActionError("Your session expired. Reload the page to like.");
            return;
          }

          const response = await client.setLike(paperId, token, postUri, next);
          if (!response.ok && response.status !== 204) {
            throw new Error(`The service returned ${response.status}.`);
          }
        }

        await refresh({ force: true, uncached: true });
      } catch (err) {
        rollBack();
        setActionError(
          (err as Error).message || "Your like could not be saved.",
        );
      }
    },
    [client, getToken, native, paperId, refresh],
  );

  /**
   * Remove one of the reader's own comments.
   *
   * The comment leaves the rendered thread straight away and comes back if the
   * write fails. Nothing here can undo a removal that succeeded: the service
   * deletes the post from Bluesky, and the confirmation in the control is the
   * only step between the reader and that.
   */
  const removeOwnComment = useCallback(
    async (postUri: string) => {
      markInteraction();
      setActionError(null);

      const applyLocally = (removed: boolean) => {
        setRemovedLocally((current) => {
          const updated = new Set(current);
          if (removed) {
            updated.add(postUri);
          } else {
            updated.delete(postUri);
          }
          return updated;
        });
        setMyComments((current) =>
          current.map((comment) =>
            comment.postUri === postUri ? { ...comment, removed } : comment,
          ),
        );
      };

      applyLocally(true);

      try {
        // A guest comment goes through the service; anything else the reader
        // may remove is a post of the Bluesky account they are logged in to.
        const isGuestComment = myComments.some(
          (comment) => comment.postUri === postUri,
        );
        if (native && !isGuestComment) {
          await native.remove(postUri);
          await refresh({ force: true, uncached: true });
          return;
        }

        const token = paperId ? await getToken() : null;
        if (!token || !paperId) {
          applyLocally(false);
          setActionError(
            "Your session expired. Reload the page and try again.",
          );
          return;
        }

        const response = await client.removeComment(paperId, token, postUri);
        if (!response.ok) {
          throw new Error(`The service returned ${response.status}.`);
        }

        await refresh({ force: true, uncached: true });
        await syncMyComments();
      } catch (err) {
        applyLocally(false);
        setActionError(
          (err as Error).message || "Your comment could not be removed.",
        );
      }
    },
    [
      client,
      getToken,
      markInteraction,
      myComments,
      native,
      paperId,
      refresh,
      syncMyComments,
    ],
  );

  // ── render ──

  // Nothing is mapped for this paper (no session, withdrawn, or not in the
  // program).
  if (thread?.state === "unavailable") {
    const postTime = sessionStart
      ? Date.parse(sessionStart) - THREAD_LEAD_MS
      : Number.NaN;
    const postsAtIso =
      postTime > Date.now() ? new Date(postTime).toISOString() : "";
    return (
      <section ref={sectionRef} style={sectionStyle}>
        <div style={headingRowStyle}>
          <DiscussionHeading />
        </div>
        <p style={{ color: "var(--color-gray-600)", margin: 0 }}>
          {postsAtIso ? (
            <>
              There is no discussion yet. It will be posted on{" "}
              <time dateTime={postsAtIso}>{formatOpensAt(postsAtIso)}</time>.
            </>
          ) : (
            "There is no discussion yet. It will be added closer to the session time."
          )}
        </p>
      </section>
    );
  }

  if (loading && !thread) {
    // don't show the discussion loading yet, it is still in development
    return <></>;
    // return (
    //   <section ref={sectionRef} style={sectionStyle} aria-live="polite">
    //     <h2 style={{ marginBottom: "0.5rem" }}>Discussion</h2>
    //     <p style={{ color: "#6b7280" }}>Loading the discussion…</p>
    //   </section>
    // );
  }

  if (thread?.state === "not_open") {
    const opensAt = formatOpensAt(thread.opensAt);
    return (
      <section ref={sectionRef} style={sectionStyle} aria-live="polite">
        <div style={headingRowStyle}>
          <DiscussionHeading />
        </div>
        <p style={{ color: "var(--color-gray-600)", margin: 0 }}>
          {opensAt ? (
            <>
              The discussion opens shortly before the session, on{" "}
              <time dateTime={new Date(thread.opensAt!).toISOString()}>
                {opensAt}
              </time>
              .
            </>
          ) : (
            "The discussion opens shortly before the session."
          )}
        </p>
      </section>
    );
  }

  // Apply optimistic deltas only where the server has not already caught up, so
  // the shown count and the sort order never briefly double-count a like being
  // reconciled (see reconcileDeltas). Both the counts and the ordering read from
  // the same reconciled map.
  const serverCounts = root
    ? collectLikeCounts([root])
    : new Map<string, number>();
  const activeDeltas = reconcileDeltas(
    likeDeltas,
    likeBaselinesRef.current,
    serverCounts,
  );
  // A pending reply is held until the cache agrees, so hide the copy whenever
  // the thread on screen already carries it. A comment the reader has just
  // removed is dropped from both until the service stops returning it.
  const shown = dropUris(root?.replies || [], removedLocally);
  const shownUris = collectUris(shown);
  const unseenPending = pendingReplies.filter(
    ({ post }) => !shownUris.has(post.uri) && !removedLocally.has(post.uri),
  );
  const replies = orderReplies(
    attachPending(
      shown,
      unseenPending.filter(({ parentUri }) => parentUri !== null),
    ),
    unseenPending
      .filter(({ parentUri }) => parentUri === null)
      .map(({ post }) => post),
    effectiveSort,
    activeDeltas,
  );

  const signInToVis = () => {
    markInteraction();
    void login(`${currentPagePath()}#${sectionId}`);
  };

  const composerProps = {
    limit: commentLimit,
    nativeHandle: native?.profile.handle ?? null,
    realNameByline: identity?.name || identity?.pseudonym || null,
    pseudonymByline: identity?.pseudonym || null,
    anonymous,
    canHideName: canWriteAsGuest || anonymous,
    // Hiding the name needs the guest service, which needs a VIS sign-in. A
    // reader with only a Bluesky sign-in sees the option with a way to get it.
    onSignInToHideName: native && needsVisSignIn ? signInToVis : undefined,
    onAnonymousChange: setAnonymous,
    onActivity: markInteraction,
    onSignOutOfBluesky: () => void bluesky.signOut(),
  };

  // The like control is the same on the root and every reply; the discussion
  // owns the state so they all read and update one shared source.
  const likeContext: PostLikeContext | undefined = showLikes
    ? {
        canLike: interactive,
        likedUris,
        deltas: activeDeltas,
        onToggle: toggleLike,
      }
    : undefined;

  const replyComposerId = (post: ShapedPost) =>
    `${sectionId}-reply-${post.uri}`;
  const replyButtonId = (post: ShapedPost) => `${replyComposerId(post)}-button`;
  const closeReply = (post: ShapedPost) => {
    setOpenReplyUri((current) => (current === post.uri ? null : current));
    focusAfterRenderId.current = replyButtonId(post);
  };

  // The service checks the parent against the thread, so a just-posted comment
  // takes replies once the thread carries it.
  const replyContext: PostReplyContext | undefined = interactive
    ? {
        canReplyTo: (post) =>
          shownUris.has(post.uri) && (!postAsNative || Boolean(post.cid)),
        openUri: openReplyUri,
        posting: postingReplyUri !== null,
        buttonId: replyButtonId,
        composerId: replyComposerId,
        onToggle: (post) => {
          markInteraction();
          setOpenReplyUri((current) =>
            current === post.uri ? null : post.uri,
          );
        },
        renderComposer: (post) => (
          <CommentComposer
            {...composerProps}
            autoFocus
            id={replyComposerId(post)}
            onCancel={() => closeReply(post)}
            onSubmit={async (text, clearDraft) => {
              setPostingReplyUri(post.uri);
              try {
                await submitComment(text, post, () => {
                  clearDraft();
                  setPostingReplyUri(null);
                  closeReply(post);
                });
              } finally {
                setPostingReplyUri((current) =>
                  current === post.uri ? null : current,
                );
              }
            }}
            placeholder="Write a reply"
            style={{ marginTop: "0.5rem" }}
            verb="Reply"
          />
        ),
      }
    : undefined;

  // Which posts are the reader's: the guest comments they wrote through this
  // page (by URI), the replies of the Bluesky account they are logged in to
  // (by DID), and the replies of the account on their VIS profile (by handle).
  // The card marks all three "(me)"; the first two it can also remove.
  //
  // Marking does not need the service. A thread read straight from the AppView
  // carries no guest attribution at all (every post comes back `guest: false`
  // with no pseudonym), but it does carry author DIDs and handles, so the
  // reader's own Bluesky replies are still theirs to recognise.
  const ownUris = new Set(
    myComments
      .filter((comment) => !comment.removed)
      .map((comment) => comment.postUri),
  );
  const ownContext: PostOwnContext | undefined =
    identity || native || ownUris.size > 0 || pendingReplies.length > 0
      ? {
          ownUris,
          postedAt: new Map(
            pendingReplies.map(({ post, postedAt }) => [post.uri, postedAt]),
          ),
          did: native?.profile.did ?? null,
          handle: linkedHandle,
          canRemove: interactive,
          onRemove: (postUri) => void removeOwnComment(postUri),
        }
      : undefined;

  // Offer the VIS sign-in only where it lets the reader write (the service
  // bridges guest comments) and only to a reader with no way to write yet.
  const offerVisSignIn = needsVisSignIn && bluesky.session.status === "none";

  const signInWithBluesky = (input: string) => {
    markInteraction();
    const { pathname, search } = window.location;
    void bluesky.signIn(input, `${pathname}${search}#${sectionId}`);
  };

  // Offer to put the handle on the VIS profile after a login, when the site
  // knows the reader and the profile does not carry this handle already. The
  // prompt itself remembers a "Not now".
  const offerHandleSave =
    native !== null &&
    hasToken &&
    identity !== null &&
    linkedHandle !== native.profile.handle;

  return (
    <section
      id={sectionId}
      ref={sectionRef}
      style={sectionStyle}
      aria-live="polite"
      // Any click, tap or scroll gesture on the section counts as activity and
      // resets the polling cadence to the base interval.
      onPointerDown={markInteraction}
    >
      <style>{".bsky-view-link:hover{text-decoration:underline}"}</style>

      <div style={headingRowStyle}>
        <DiscussionHeading />
        {root?.bskyUrl && (
          <a
            className="bsky-view-link"
            href={root.bskyUrl}
            rel="noopener noreferrer"
            style={blueskyLinkStyle}
            target="_blank"
          >
            <img
              alt=""
              aria-hidden="true"
              src={`${import.meta.env.BASE_URL.replace(/\/?$/, "/")}assets/theme/bluesky-logo.svg`}
              style={blueskyLinkIconStyle}
            />
            View on Bluesky
          </a>
        )}
      </div>

      {root && (
        <div style={announcementCardStyle}>
          {showPost && (
            <PostCard
              authorHandles={authorHandleSet}
              like={likeContext}
              own={ownContext}
              post={root}
              variant="root"
            />
          )}
        </div>
      )}

      {/* The same login as on the account page; saving the handle is offered
          by SaveHandlePrompt below instead, so it is not offered twice. Once
          signed in, the composer says so and offers the sign-out. */}
      {!native && (
        <div
          className={offerVisSignIn ? "grid gap-3 md:grid-cols-2" : undefined}
          style={{ margin: "0.75rem 0" }}
        >
          <BlueskyLoginSection
            bluesky={bluesky}
            blueskyUrl={root?.bskyUrl}
            headingLevel="h3"
            linkedHandle={linkedHandle}
            onSignIn={signInWithBluesky}
          />
          {offerVisSignIn && <VisSignInBox onSignIn={signInToVis} />}
        </div>
      )}

      {offerHandleSave && (
        <SaveHandlePrompt
          key={native.profile.handle}
          handle={native.profile.handle}
          onSaved={() => setSavedHandle(native.profile.handle)}
        />
      )}

      {interactive && (
        <CommentComposer
          {...composerProps}
          id={`${sectionId}-comment`}
          onSubmit={(text, clearDraft) => submitComment(text, null, clearDraft)}
          placeholder="Add a comment"
          style={{ margin: "1rem 0" }}
          verb="Comment"
        />
      )}

      <hr
        style={{
          margin: "1rem 0",
          border: "none",
          borderTop: "1px solid var(--color-gray-300)",
        }}
      />

      {actionError && (
        <p style={{ ...errorTextStyle, marginTop: 0 }}>{actionError}</p>
      )}

      {error && (
        <p
          style={{
            color:
              replies.length > 0
                ? "var(--color-primary-800)"
                : errorTextStyle.color,
          }}
        >
          {replies.length > 0
            ? error
            : `Could not load the discussion: ${error}`}
        </p>
      )}

      {!error && replies.length === 0 && (
        <p style={{ color: "var(--color-gray-600)" }}>
          No comments yet.{interactive ? " Start the conversation." : ""}
        </p>
      )}

      <div
        style={{
          display: "flex",
          alignItems: "center",
          flexWrap: "wrap",
          gap: "0.5rem 0.75rem",
          margin: "0.9rem 0 0.2rem",
        }}
      >
        {showLikes && replies.length > 1 && (
          <SortToggle
            onChange={(next) => {
              markInteraction();
              setSort(next);
            }}
            sort={sort}
          />
        )}

        <div
          style={{
            marginLeft: "auto",
            display: "flex",
            alignItems: "center",
            gap: "0.6rem",
            fontSize: "0.8rem",
            color: "var(--color-gray-600)",
          }}
        >
          {lastUpdatedAt !== null && (
            <span aria-live="off">
              updated {formatAgo(now - lastUpdatedAt)}
            </span>
          )}
        </div>
      </div>

      <ReplyList
        authorHandles={authorHandleSet}
        like={likeContext}
        maxDepth={maxDepth}
        own={ownContext}
        replies={replies}
        reply={replyContext}
      />
    </section>
  );
}

const standaloneSectionStyle: CSSProperties = {
  marginTop: "2.5rem",
};

function DiscussionHeading() {
  return <h2 style={{ margin: 0 }}>Discussion</h2>;
}

const headingRowStyle: CSSProperties = {
  display: "flex",
  flexWrap: "wrap",
  alignItems: "baseline",
  justifyContent: "space-between",
  gap: "0.25rem 1rem",
  marginBottom: "0.75rem",
};

const blueskyLinkStyle: CSSProperties = {
  display: "inline-flex",
  alignItems: "center",
  gap: "0.4rem",
  color: "var(--color-primary)",
  fontSize: "0.85rem",
  fontWeight: 600,
  textDecoration: "none",
};

const blueskyLinkIconStyle: CSSProperties = {
  height: "1.1em",
  width: "auto",
};

/**
 * The announcement and the Bluesky callout share one bordered box; `overflow`
 * clips the callout's shaded footer band to the rounded bottom corners.
 */
const announcementCardStyle: CSSProperties = {
  marginBottom: "0.75rem",
};
