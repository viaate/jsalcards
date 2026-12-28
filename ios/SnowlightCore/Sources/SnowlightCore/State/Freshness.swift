import Foundation

// The update line for a data file, and whether it calls the file live
// (web/src/state/freshness.ts `updateState`). The time on the line is always the file's own
// generated_at. The clock decides two things only: whether the file is recent enough to
// call live, and whether the line needs a day because the file is from another day.
//
// The clock, the viewer's zone and how long the app has held the file are parameters: the
// line is told on the viewer's clock.

/// How long after its generated_at a live file still counts as live while the app is
/// online (`LIVE_FRESH_MS`).
let liveFreshMs: Int64 = 20 * minuteMs

/// How far ahead of the viewer's clock a live file's generated_at may be and still count as
/// live (`LIVE_LEAD_MS`). The site allows it only in a build that reads its closings file
/// from a live root, and the app reads from the live root, as the deployed site does.
let liveLeadMs: Int64 = 2 * minuteMs

/// Whether a file is called live on a phone that is online: no older than `withinMs` by the clock, no further ahead of
/// it than the lead, and held no longer, whatever the clock says. The game's prices stand by it too (State/CallIt.swift).
func isLive(generated: Int64, now: Int64, heldMs: Int64, withinMs: Int64 = liveFreshMs) -> Bool {
    let age = now - generated
    return age >= -liveLeadMs && age <= withinMs && heldMs <= withinMs
}

/// The moment a file called live stops being called so, one millisecond on, as the site's
/// UpdateTime sets its timers: twenty minutes after it was made, or after the app took it,
/// whichever comes first.
func liveEnds(generatedAt: Int64, heldMs: Int64, now: Int64) -> Int64 {
    let byHold = now + max(0, liveFreshMs - heldMs) + 1
    let byAge = generatedAt + liveFreshMs + 1
    return byAge > now ? min(byHold, byAge) : byHold
}

/// The update line, and whether it calls the file live (freshness.ts `UpdateState`).
struct UpdateState: Equatable {
    let text: ShownText
    let live: Bool
}

/// "Live · 6:42 AM", "Updated 6:42 AM" or "Offline · Updated 6:42 AM", with the day added
/// when the file is from another day; nil when `generatedAt` is not an instant, so nothing
/// false is shown (freshness.ts `updateState`). A file held longer than `liveWithinMs` is no
/// longer live, whatever the clock says of its age. It throws where the site's does: for a
/// viewer's zone with no clock.
func updateState(generatedAt: String, online: Bool, zone: String, now: Int64, heldMs: Int64 = 0, liveWithinMs: Int64 = liveFreshMs) throws -> UpdateState? {
    guard let generated = parseInstant(generatedAt) else {
        return nil
    }
    if !online {
        let text = try SiteFormat.offline(generated, zone: zone, now: now)
        return UpdateState(text: text, live: false)
    }
    if isLive(generated: generated, now: now, heldMs: heldMs, withinMs: liveWithinMs) {
        let text = try SiteFormat.liveAt(generated, zone: zone)
        return UpdateState(text: text, live: true)
    }
    let text = try SiteFormat.updatedAt(generated, zone: zone, now: now)
    return UpdateState(text: text, live: false)
}
