"use client";
import { useCallback, useEffect, useRef, useState } from "react";
import { createPortal } from "react-dom";
import { usePathname, useRouter, useSearchParams } from "next/navigation";
import type { FollowState } from "@/lib/following";

// Idle tabs check every 12 s to stay visible as online and catch incoming invites without hammering the DB.
const IDLE_MILLISECONDS = 12_000;
// While a request, invite, or picker dropdown is open, check every 2.5 s so responses feel snappy.
const PENDING_MILLISECONDS = 2500;
// While following or being followed, check 4 times a second so the mouse pointer moves smoothly.
const LIVE_MILLISECONDS = 250;
// While live, every 4th check (1 s) is a full one; the others only move the pointer.
const FULL_EVERY = 4;
const shortName = (email: string) => { const name = email.split("@")[0] || email; return name.charAt(0).toUpperCase() + name.slice(1); };
const here = () => window.location.pathname + window.location.search;
// Safari/WebKit disagrees with Chrome and Firefox on which element reports the page height and scroll position (html vs body, innerHeight vs the shrinking iOS address bar), so take the largest honest value of each.
const pageMax = () => Math.max(0, Math.max(document.documentElement.scrollHeight, document.body.scrollHeight) - document.documentElement.clientHeight);
const pageTop = () => window.scrollY || window.pageYOffset || document.documentElement.scrollTop || document.body.scrollTop || 0;
const readScroll = () => {
  const max = pageMax();
  return { y: max > 0 ? Math.min(1, Math.max(0, pageTop() / max)) : 0, path: here() };
};

type QueuedAction = { action: string; person?: string; people?: string[] };

const ROW: React.CSSProperties = { display: "flex", flexWrap: "wrap", alignItems: "center", gap: 8, padding: "8px 12px", background: "var(--panel)", border: "1px solid var(--line-strong)", borderRadius: 10, color: "var(--ink)", fontSize: 13, boxShadow: "0 6px 20px rgba(0,0,0,.35)" };
const POPOVER: React.CSSProperties = { position: "absolute", top: "calc(100% + 8px)", insetInlineEnd: 0, zIndex: 40, minWidth: 240, maxWidth: "min(360px, calc(100vw - 32px))", display: "grid", gap: 8, padding: "10px 12px", background: "var(--panel)", border: "1px solid var(--line-strong)", borderRadius: 10, color: "var(--ink)", fontSize: 13, boxShadow: "0 8px 24px rgba(0,0,0,.4)" };

export function FollowMode() {
  const router = useRouter();
  const pathname = usePathname();
  const search = useSearchParams().toString();
  const [state, setState] = useState<FollowState | null>(null);
  const [message, setMessage] = useState("");
  const [picking, setPicking] = useState<"follow" | "invite" | null>(null);
  const [choice, setChoice] = useState("");
  const [invitees, setInvitees] = useState<string[]>([]);
  const navRef = useRef<HTMLDivElement>(null);
  const busy = useRef(false);
  const again = useRef(false);
  const pendingActions = useRef<QueuedAction[]>([]);
  const mouse = useRef<{ x: number; y: number } | null>(null);
  const scrollPos = useRef<{ y: number; path: string } | null>(null);
  const live = useRef(false);
  const hasFollowers = useRef(false);
  const pendingRef = useRef(false);
  const followingRef = useRef<FollowState["following"]>(null);
  const moved = useRef(false);
  const ticks = useRef(0);
  // Kept in sessionStorage so a full page reload (not only a soft navigation) cannot make the follower jump to the leader's page again.
  const applied = useRef(typeof window === "undefined" ? "" : window.sessionStorage.getItem("followApplied") ?? "");
  const appliedScroll = useRef<number | null>(null);

  const applyLeaderScroll = useCallback((scroll: { y: number; path: string | null } | null | undefined) => {
    if (!scroll) return;
    if (scroll.path && scroll.path !== here()) return;
    if (appliedScroll.current !== null && Math.abs(scroll.y - appliedScroll.current) < 0.005) return;
    const max = pageMax();
    if (max === 0 && scroll.y > 0) return; // page not tall enough yet (still loading): try again on the next poll
    appliedScroll.current = scroll.y;
    const top = Math.round(scroll.y * max);
    // Plain scrollTo(x, y): mobile browsers ignore or cancel the smooth options form when it is called several times a second.
    window.scrollTo(0, top);
    // Some WebKit builds ignore window.scrollTo while the other element is the scroller; set both directly.
    if (Math.abs(pageTop() - top) > 2 && top <= max) { document.documentElement.scrollTop = top; document.body.scrollTop = top; }
  }, []);

  const call = useCallback(async (action?: string, person?: string, light = false, people?: string[]) => {
    if (busy.current) {
      // Never drop a user click (Cancel, Stop, Remove, Accept, Decline, Invite) if a poll is mid-flight.
      if (action) pendingActions.current.push({ action, person, people });
      else if (!light) again.current = true;
      return;
    }
    busy.current = true;
    try {
      const response = await fetch("/api/follow", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          path: here(),
          action,
          person,
          people,
          light,
          cursor: hasFollowers.current ? mouse.current : undefined,
          scroll: hasFollowers.current ? (scrollPos.current ?? readScroll()) : undefined,
        }),
      });
      if (!response.ok) return;
      if (light) {
        const answer = (await response.json()) as {
          cursor: { x: number; y: number } | null;
          scroll: { y: number; path: string | null } | null;
        };
        setState((now) => (now && now.following && !now.following.blocked ? { ...now, following: { ...now.following, cursor: answer.cursor, scroll: answer.scroll } } : now));
        if (followingRef.current && followingRef.current.online && !followingRef.current.blocked) {
          applyLeaderScroll(answer.scroll);
        }
        return;
      }
      const next = (await response.json()) as FollowState & { error?: string };
      if (action) setMessage(next.error ?? "");
      setState(next);
      const target = next.following;
      if (!target) { applied.current = ""; window.sessionStorage.removeItem("followApplied"); appliedScroll.current = null; return; }
      // Move only when the person being followed moves, so a page that redirects the follower away does not loop.
      if (target.online && !target.blocked && target.path && target.path !== applied.current) {
        applied.current = target.path;
        window.sessionStorage.setItem("followApplied", target.path);
        appliedScroll.current = null;
        if (target.path !== here()) { router.push(target.path); return; }
      }
      if (target.online && !target.blocked) applyLeaderScroll(target.scroll);
    } catch {
      // A missed poll is fine; the next one catches up.
    } finally {
      busy.current = false;
      const queued = pendingActions.current.shift();
      if (queued) void call(queued.action, queued.person, false, queued.people);
      else if (again.current) { again.current = false; void call(); }
    }
  }, [router, applyLeaderScroll]);

  useEffect(() => {
    let timer: ReturnType<typeof setTimeout>;
    const nextDelay = () => (live.current ? LIVE_MILLISECONDS : pendingRef.current ? PENDING_MILLISECONDS : IDLE_MILLISECONDS);
    const tick = () => {
      ticks.current += 1;
      const full = !live.current || ticks.current % FULL_EVERY === 0;
      if (!document.hidden) {
        if (full) { moved.current = false; void call(); }
        // Between full checks: a leader only sends when the mouse moved, a follower only asks when someone is being followed.
        else if (followingRef.current || moved.current) { moved.current = false; void call(undefined, undefined, true); }
      }
      timer = setTimeout(tick, nextDelay());
    };
    const onVisible = () => {
      if (!document.hidden) {
        clearTimeout(timer);
        void call();
        timer = setTimeout(tick, nextDelay());
      }
    };
    tick();
    const trackPointer = (event: PointerEvent) => {
      if (!hasFollowers.current) return;
      mouse.current = { x: event.clientX / window.innerWidth, y: event.clientY / window.innerHeight };
      moved.current = true;
    };
    const trackScroll = () => {
      if (!hasFollowers.current) return;
      scrollPos.current = readScroll();
      moved.current = true;
    };
    window.addEventListener("pointermove", trackPointer, { passive: true });
    window.addEventListener("pointerdown", trackPointer, { passive: true });
    window.addEventListener("scroll", trackScroll, { passive: true });
    document.addEventListener("visibilitychange", onVisible);
    return () => {
      clearTimeout(timer);
      window.removeEventListener("pointermove", trackPointer);
      window.removeEventListener("pointerdown", trackPointer);
      window.removeEventListener("scroll", trackScroll);
      document.removeEventListener("visibilitychange", onVisible);
    };
  }, [call]);

  // Report a page change at once instead of waiting for the next poll, so followers see it sooner.
  useEffect(() => {
    appliedScroll.current = null;
    scrollPos.current = null;
    void call();
  }, [pathname, search, call]);

  // Refresh the online list immediately when opening the Follow/Invite picker.
  useEffect(() => { if (picking) void call(); }, [picking, call]);

  // On phones the Follow/Invite buttons live inside the account card (the slot in the layout), not the top bar.
  const [slot, setSlot] = useState<HTMLElement | null>(null);
  useEffect(() => {
    const query = window.matchMedia("(max-width: 640px)");
    const update = () => setSlot(query.matches ? document.getElementById("rail-follow-slot") : null);
    update();
    query.addEventListener("change", update);
    return () => query.removeEventListener("change", update);
  }, []);

  // Close the navbar dropdown when clicking outside or pressing Escape.
  useEffect(() => {
    if (!picking) return;
    const onDown = (event: MouseEvent) => {
      if (navRef.current && !navRef.current.contains(event.target as Node)) setPicking(null);
    };
    const onKey = (event: KeyboardEvent) => {
      if (event.key === "Escape") setPicking(null);
    };
    window.addEventListener("mousedown", onDown);
    window.addEventListener("keydown", onKey);
    return () => {
      window.removeEventListener("mousedown", onDown);
      window.removeEventListener("keydown", onKey);
    };
  }, [picking]);

  if (!state) return null;
  const { incoming, followers, requested, invitedBy, invited, following, online } = state;
  hasFollowers.current = followers.length > 0;
  live.current = Boolean(following) || hasFollowers.current;
  pendingRef.current = Boolean(picking) || Boolean(requested) || incoming.length > 0 || invitedBy.length > 0 || invited.length > 0;
  followingRef.current = following;
  const pointer = following && following.online && !following.blocked ? following.cursor : null;
  const act = (action: string, person: string) => { void call(action, person); };
  const invitable = online.filter((person) => !followers.includes(person) && !invited.includes(person));
  const toggleInvitee = (person: string) => {
    setInvitees((list) => (list.includes(person) ? list.filter((p) => p !== person) : [...list, person]));
  };
  const selectedInvitees = invitees.filter((person) => invitable.includes(person));
  const hasBanners = incoming.length > 0 || invitedBy.length > 0 || followers.length > 0 || invited.length > 0 || Boolean(following) || Boolean(requested) || Boolean(message);

  // Portal fixed overlays to document.body so the sticky navbar's backdrop-filter never traps fixed positioning.
  const overlays = typeof document !== "undefined" && (pointer || hasBanners)
    ? createPortal(
      <>
        {pointer && following && (
          <div aria-hidden="true" style={{ position: "fixed", left: pointer.x * 100 + "vw", top: pointer.y * 100 + "vh", zIndex: 60, pointerEvents: "none", transition: "left 250ms linear, top 250ms linear" }}>
            <svg width="20" height="20" viewBox="0 0 20 20" style={{ display: "block", filter: "drop-shadow(0 1px 2px rgba(0,0,0,.6))" }}><path d="M2 2 L2 16 L6 12 L9 18 L11.5 17 L8.5 11 L14 11 Z" fill="var(--accent)" stroke="#fff" strokeWidth="1.2" strokeLinejoin="round" /></svg>
            <span style={{ position: "absolute", left: 14, top: 16, background: "var(--accent)", color: "#fff", fontSize: 11, padding: "1px 6px", borderRadius: 6, whiteSpace: "nowrap" }}>{shortName(following.leader)}</span>
          </div>
        )}
        {hasBanners && (
          <div className="follow-bar">
            {incoming.map((person) => (
              <div key={`in-${person}`} style={ROW}>
                <span><b>{shortName(person)}</b> wants to follow you</span>
                <button type="button" className="btn primary" onClick={() => act("accept", person)}>Accept</button>
                <button type="button" className="btn" onClick={() => act("decline", person)}>Decline</button>
              </div>
            ))}
            {invitedBy.map((leader) => (
              <div key={`invby-${leader}`} style={{ ...ROW, borderColor: "var(--brand)" }}>
                <span><b>{shortName(leader)}</b> invited you to follow them</span>
                <button type="button" className="btn primary" onClick={() => act("accept-invite", leader)}>Follow</button>
                <button type="button" className="btn" onClick={() => act("decline-invite", leader)}>Decline</button>
              </div>
            ))}
            {followers.map((person) => (
              <div key={`fol-${person}`} style={ROW}>
                <span><b>{shortName(person)}</b> is following you</span>
                <button type="button" className="btn" onClick={() => act("stop", person)}>Remove</button>
              </div>
            ))}
            {invited.map((person) => (
              <div key={`inv-${person}`} style={ROW}>
                <span>Invited <b>{shortName(person)}</b> to follow you</span>
                <button type="button" className="btn" onClick={() => act("cancel-invite", person)}>Cancel</button>
              </div>
            ))}
            {following && (
              <div style={{ ...ROW, borderColor: "var(--brand)" }}>
                <span>Following <b>{shortName(following.leader)}</b>{!following.online ? " (offline, waiting)" : following.blocked ? " (on a page you cannot open)" : ""}</span>
                <button type="button" className="btn" onClick={() => act("stop", following.leader)}>Stop</button>
              </div>
            )}
            {requested && (
              <div style={ROW}>
                <span>Waiting for <b>{shortName(requested)}</b> to accept</span>
                <button type="button" className="btn" onClick={() => act("stop", requested)}>Cancel</button>
              </div>
            )}
            {message && <div style={{ ...ROW, borderColor: "var(--accent)" }} role="alert">{message}</div>}
          </div>
        )}
      </>,
      document.body,
    )
    : null;

  const popover: React.CSSProperties = slot ? { ...POPOVER, position: "static", minWidth: 0, maxWidth: "none", width: "100%" } : POPOVER;
  const controls = !following && (
        <div ref={navRef} style={{ position: "relative", display: "flex", gap: 8, alignItems: "center", flexWrap: "wrap" }}>
          {!requested && (
            <button type="button" className="btn" onClick={() => setPicking((open) => (open === "follow" ? null : "follow"))} aria-expanded={picking === "follow"}>
              {picking === "follow" ? "Close" : `Follow someone${online.length ? ` · ${online.length} online` : ""}`}
            </button>
          )}
          <button type="button" className="btn" onClick={() => setPicking((open) => (open === "invite" ? null : "invite"))} aria-expanded={picking === "invite"}>
            {picking === "invite" ? "Close" : `Invite followers${invitable.length ? ` · ${invitable.length}` : ""}`}
          </button>

          {picking === "follow" && !requested && (
            <div style={popover}>
              {online.length === 0 ? <span>No one else is online.</span> : (
                <div style={{ display: "flex", gap: 8, alignItems: "center", flexWrap: "wrap" }}>
                  <select value={choice} onChange={(event) => setChoice(event.target.value)} aria-label="Person to follow" style={{ flex: 1, minWidth: 140, background: "var(--bg)", color: "var(--ink)", border: "1px solid var(--line-strong)", borderRadius: 8, padding: "6px 8px" }}>
                    <option value="">Choose a person</option>
                    {online.map((person) => <option key={person} value={person}>{shortName(person)}</option>)}
                  </select>
                  <button type="button" className="btn primary" disabled={!choice} onClick={() => { act("request", choice); setPicking(null); setChoice(""); }}>Request follow</button>
                </div>
              )}
            </div>
          )}

          {picking === "invite" && (
            <div style={popover}>
              {invitable.length === 0 ? <span>No one else is available to invite.</span> : (
                <>
                  <div style={{ display: "grid", gap: 6 }}>
                    {invitable.map((person) => (
                      <label key={person} style={{ display: "inline-flex", alignItems: "center", gap: 8, cursor: "pointer" }}>
                        <input type="checkbox" checked={selectedInvitees.includes(person)} onChange={() => toggleInvitee(person)} />
                        <span>{shortName(person)}</span>
                      </label>
                    ))}
                  </div>
                  <button
                    type="button"
                    className="btn primary"
                    disabled={selectedInvitees.length === 0}
                    onClick={() => {
                      void call("invite", undefined, false, selectedInvitees);
                      setPicking(null);
                      setInvitees([]);
                    }}
                  >
                    Invite{selectedInvitees.length > 0 ? ` (${selectedInvitees.length})` : ""}
                  </button>
                </>
              )}
            </div>
          )}
        </div>
  );

  return (
    <>
      {overlays}
      {slot ? createPortal(controls, slot) : controls}
    </>
  );
}
