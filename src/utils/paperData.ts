import { features } from "../config/pages-allow-list";
import type { Paper } from "../types/paper";
import type {
  NullableString,
  ProgramEventDefinition,
  ProgramPerson,
  ProgramSession,
  ProgramSessionList,
  ProgramTimeSlot,
} from "../types/program";
import type { Poster } from "../types/poster";
import { readFile } from "fs/promises";

type SourceKey = keyof (typeof features)["weekOfVis"]["prodSource"];

/** Row of the `events` table. */
interface RawEvent {
  event_prefix: string;
  event: string;
  long_name: NullableString;
  event_type: string;
  event_description: NullableString;
  event_url: string;
  organizers: string[] | null;
  slot_type_default: NullableString;
}

/** A `session_chairs` entry; `name` may be a comma-joined list of multiple chairs. */
interface RawSessionChair {
  name: NullableString;
  email: string;
  bluesky: string;
  affiliation: string;
}

/** Row of the `sessions2` table. */
interface RawSession {
  session_id: string;
  session_title: string;
  event_prefix: string;
  room_id: string;
  timeblock_id: string;
  session_chairs: RawSessionChair[] | null;
  session_youtube_url: NullableString;
  session_youtube_id?: NullableString;
  /** Seconds into the room's YouTube recording where this session starts. */
  youtube_start_time?: number | null;
  discord_url: NullableString;
  virtual: boolean;
  event_description?: NullableString;
  other_location?: NullableString;
  other_location_url?: NullableString;
}

/** Row of the `rooms` table. */
interface RawRoom {
  room_id: string;
  room_name: NullableString;
}

/** Row of the `timeblocks` table. */
interface RawTimeblock {
  time_id: string;
  start: string;
  end: string;
}

/** Row of the `slots` table. Times are minute offsets from the timeblock start. */
interface RawSlot {
  slot_id: string;
  session_id: string;
  paper_id: NullableString;
  title: string;
  contributors: ProgramPerson[] | null;
  presenters: ProgramPerson[] | null;
  paper_type: NullableString;
  offset_start: number | null;
  offset_end: number | null;
  /** Seconds into the session's YouTube recording where this talk starts. */
  youtube_start_time?: number | null;
  /** usually null, override recording from the session in exceptional circumstances */
  youtube_url?: string | null;
}

export const fetchAllPapers = async () => fetchAll<Paper>("paper");
export const fetchAllPosters = async () => fetchAll<Poster>("poster");

async function readSource(type: SourceKey): Promise<unknown> {
  if (!features.weekOfVis.enabled) {
    return [];
  }
  const folder =
    features.weekOfVis.sourceType === "prod"
      ? features.weekOfVis.prodSource
      : features.weekOfVis.localTestSources;
  try {
    const data = await readFile(`.${folder[type]}`, "utf-8");
    return JSON.parse(data);
  } catch (error) {
    console.error(
      `Error reading local ${type} data from ${folder[type]}:`,
      error,
    );
    return [];
  }
}

export async function fetchAll<T>(type: SourceKey): Promise<T[]> {
  const data = await readSource(type);
  return Array.isArray(data) ? (data as T[]) : [];
}

// The program database files VISAP under "associated" and Cluster under
// "conf", but each has its own event type (label, color, filter) in the
// program views.
function breakOutEventTypes(list: ProgramSessionList): ProgramSessionList {
  if (list["a-visap"]) {
    list["a-visap"].event_type = "visap";
  }
  // Cluster (the Practitioner's Summit) is filed as a conference session.
  const conf = list["conf"];
  if (conf) {
    const isCluster = (title: string) => /^cluster\b/i.test(title);
    const clusterSessions = conf.sessions.filter((s) => isCluster(s.title));
    if (clusterSessions.length > 0) {
      conf.sessions = conf.sessions.filter((s) => !isCluster(s.title));
      list["conf-cluster"] = {
        ...conf,
        event_type: "cluster",
        sessions: clusterSessions,
      };
    }
  }
  // The remaining conference sessions split into plenary (most of the
  // conference), governance (business meetings, next year's kickoff), and
  // invite-only (the Doctoral Colloquium).
  const dc = list["c-doctorial-colloquium"];
  if (dc) {
    dc.event_type = "invite-only";
  }
  const plenary = list["conf"];
  if (plenary) {
    const isGovernance = (title: string) =>
      /kick-?off|town ?hall|business meeting|governance/i.test(title);
    const governanceSessions = plenary.sessions.filter((s) =>
      isGovernance(s.title),
    );
    plenary.event_type = "plenary";
    if (governanceSessions.length > 0) {
      plenary.sessions = plenary.sessions.filter((s) => !isGovernance(s.title));
      list["conf-governance"] = {
        ...plenary,
        event_type: "governance",
        sessions: governanceSessions,
      };
    }
  }
  return list;
}

export async function fetchAllSessions(): Promise<ProgramSessionList> {
  return breakOutEventTypes(await loadAllSessions());
}

async function loadAllSessions(): Promise<ProgramSessionList> {
  const sessions = await readSource("session");
  // The localTest sources are a snapshot of an already-merged program, keyed by
  // event prefix; the prod sources are the raw `sessions2` rows and need joining.
  if (!Array.isArray(sessions)) {
    return (sessions ?? {}) as ProgramSessionList;
  }
  const [events, rooms, timeblocks, slots, papers] = await Promise.all([
    fetchAll<RawEvent>("event"),
    fetchAll<RawRoom>("room"),
    fetchAll<RawTimeblock>("timeblock"),
    fetchAll<RawSlot>("slot"),
    fetchAll<Paper>("paper"),
  ]);
  return buildSessionList({
    events,
    sessions: sessions as RawSession[],
    rooms,
    timeblocks,
    slots,
    papers,
  });
}

const addMinutes = (iso: string, minutes: number) =>
  new Date(new Date(iso).getTime() + minutes * 60_000).toISOString();

const splitChairNames = (value: NullableString) =>
  (value || "")
    .split(",")
    .map((name) => name.trim())
    .filter(Boolean);

// The program database links each session to the stream of its room, so it
// also links sessions whose recording the site should not show.
const hidesRecording = (event: ProgramEventDefinition, title: string) =>
  event.event_type?.toLowerCase() === "meetup" ||
  /^\s*coffee break\b/i.test(title);

function buildSessionList({
  events,
  sessions,
  rooms,
  timeblocks,
  slots,
  papers,
}: {
  events: RawEvent[];
  sessions: RawSession[];
  rooms: RawRoom[];
  timeblocks: RawTimeblock[];
  slots: RawSlot[];
  papers: Paper[];
}): ProgramSessionList {
  const roomsById = new Map(rooms.map((room) => [room.room_id, room]));
  const timeblocksById = new Map(
    timeblocks.map((timeblock) => [timeblock.time_id, timeblock]),
  );
  const papersById = new Map(papers.map((paper) => [paper.id, paper]));
  const slotsBySession = slots.reduce<Record<string, RawSlot[]>>(
    (acc, slot) => {
      (acc[slot.session_id] = acc[slot.session_id] || []).push(slot);
      return acc;
    },
    {},
  );

  const eventList: ProgramSessionList = {};
  const eventForPrefix = (prefix: string): ProgramEventDefinition => {
    if (!eventList[prefix]) {
      // Sessions can reference an event that is missing from the events table;
      // keep them in the program rather than dropping them on the floor.
      eventList[prefix] = {
        event: prefix,
        long_name: prefix,
        event_type: "other",
        event_prefix: prefix,
        event_description: "",
        event_url: "",
        organizers: [],
        sessions: [],
      };
    }
    return eventList[prefix];
  };

  events.forEach((event) => {
    eventList[event.event_prefix] = {
      event: event.event,
      long_name: event.long_name || event.event,
      event_type: event.event_type,
      event_prefix: event.event_prefix,
      event_description: event.event_description || "",
      event_url: event.event_url,
      organizers: event.organizers || [],
      sessions: [],
    };
  });

  const slotTypeDefaults = new Map(
    events.map((event) => [event.event_prefix, event.slot_type_default]),
  );

  // For multi-part events, only some sessions may carry a description. When
  // exactly one distinct description exists across the event's sessions, the
  // others inherit it.
  const descriptionsByPrefix = new Map<string, Set<string>>();
  sessions.forEach((session) => {
    const description = session.event_description?.trim();
    if (!description) return;
    const set = descriptionsByPrefix.get(session.event_prefix) ?? new Set();
    set.add(session.event_description!);
    descriptionsByPrefix.set(session.event_prefix, set);
  });
  const sharedDescription = (session: RawSession): string | null => {
    if (session.event_description) return session.event_description;
    const set = descriptionsByPrefix.get(session.event_prefix);
    return set?.size === 1 ? [...set][0] : null;
  };

  sessions.forEach((session) => {
    const event = eventForPrefix(session.event_prefix);
    const timeblock = timeblocksById.get(session.timeblock_id);
    if (!timeblock) {
      console.warn(
        `Session ${session.session_id} references unknown timeblock ${session.timeblock_id}`,
      );
    }
    const chairPeople = (session.session_chairs || []).flatMap((chair) => {
      const names = splitChairNames(chair?.name);
      // A shared chair row cannot identify which person owns the email.
      return names.map((name) => ({
        name,
        email: names.length === 1 ? chair.email : null,
      }));
    });
    event.sessions.push({
      title: session.session_title,
      session_id: session.session_id,
      event_prefix: session.event_prefix,
      track: session.room_id,
      room_name: roomsById.get(session.room_id)?.room_name || session.room_id,
      chair: chairPeople.map((chair) => chair.name),
      chairPeople,
      time_start: timeblock?.start || "",
      time_end: timeblock?.end || "",
      discord_link: session.discord_url,
      // The recording: the id column first, then the URL (as conferentech
      // reads it).
      youtube_url: hidesRecording(event, session.session_title)
        ? null
        : session.session_youtube_id
          ? `https://www.youtube.com/watch?v=${session.session_youtube_id}`
          : session.session_youtube_url,
      youtube_start_time: session.youtube_start_time ?? null,
      description: sharedDescription(session),
      other_location: session.other_location || null,
      other_location_url: session.other_location_url || null,
      time_slots: buildTimeSlots({
        session,
        slots: slotsBySession[session.session_id] || [],
        timeblock,
        papersById,
        slotTypeDefault: slotTypeDefaults.get(session.event_prefix) || null,
      }),
    });
  });

  Object.values(eventList).forEach((event) => {
    event.sessions.sort(sortByStart);
  });

  return eventList;
}

function sortByStart(a: ProgramSession, b: ProgramSession) {
  return (
    (Date.parse(a.time_start) || 0) - (Date.parse(b.time_start) || 0) ||
    a.session_id.localeCompare(b.session_id)
  );
}

function buildTimeSlots({
  session,
  slots,
  timeblock,
  papersById,
  slotTypeDefault,
}: {
  session: RawSession;
  slots: RawSlot[];
  timeblock: RawTimeblock | undefined;
  papersById: Map<string, Paper>;
  slotTypeDefault: NullableString;
}): ProgramTimeSlot[] {
  return slots
    .slice()
    .sort((a, b) => (a.offset_start ?? 0) - (b.offset_start ?? 0))
    .map((slot) => {
      const paper = slot.paper_id ? papersById.get(slot.paper_id) : undefined;
      const start =
        timeblock && slot.offset_start != null
          ? addMinutes(timeblock.start, slot.offset_start)
          : timeblock?.start || "";
      const end =
        timeblock && slot.offset_end != null
          ? addMinutes(timeblock.start, slot.offset_end)
          : timeblock?.end || "";
      return {
        slot_id: slot.slot_id,
        session_id: slot.session_id,
        title: slot.title || paper?.title || "",
        // The program shows who is presenting, not the full author list.
        contributors:
          slot.presenters?.map((presenter) => presenter.name) || null,
        presenters: slot.presenters,
        paper_type: slot.paper_type || slotTypeDefault || "",
        presentation_mode: session.virtual ? "Virtual" : "Premise",
        time_stamp: start,
        time_start: start,
        time_end: end,
        youtube_start_time: slot.youtube_start_time ?? null,
        youtube_url: slot.youtube_url ?? null,
        authors: paper?.authors || slot.contributors || [],
        abstract: paper?.abstract || null,
        uid: slot.paper_id || "",
        keywords: paper?.keywords || null,
        preprint_link: paper?.preprint_link || null,
        has_pdf: paper?.has_pdf ?? false,
        paper_award: paper?.award || null,
        doi: paper?.doi || null,
        fno: paper?.fno || null,
        open_access_supplemental_question:
          paper?.open_access_supplemental_question || null,
        open_access_supplemental_link:
          paper?.open_access_supplemental_link || null,
      };
    });
}
