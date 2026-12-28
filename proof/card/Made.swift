// For the proof alone: the texts of made-up days of a made-up school, made by the app's own code from made-up files, as the app
// makes one when its button is tapped.

import Foundation
@testable import SnowlightCore

struct Made: Identifiable {
    let id: String
    var name = "Maple Street School"
    /// When it is sent; the evening before the school day, at 9:20 PM in New York.
    var now = "2027-01-12T02:20:40Z"
    /// 0 closed, 1 delayed, 2 remote, 3 early.
    var status: Int?
    var ago = 18
    var chance: Double?

    static let all: [Made] = [
        Made(id: "chance", chance: 0.41), Made(id: "delayed", status: 1), Made(id: "closed", status: 0), Made(id: "most", chance: 0.99),
        Made(id: "early", status: 3), Made(id: "remote", status: 2), Made(id: "nothing"),
        Made(id: "long", name: "Northeast Metropolitan Academy of Science and Technology No. 4", status: 1),
        Made(id: "morning", now: "2027-01-12T10:50:00Z", status: 0, ago: 8), Made(id: "least", chance: 0.01),
        Made(id: "longchance", name: "Northeast Metropolitan Academy of Science and Technology No. 4", chance: 0.87),
    ]

    private static let stamp = #""directory": {"generated_on": "2026-09-24", "schools": 6, "districts": 2}"#

    private static func json(_ text: String) -> JSONValue {
        JSONValue.read(Data(text.utf8))!
    }

    var text: LiveText? {
        let row = Made.json(#"["000000000002", "\#(name)", 0, 0, "0000001", "Synthetic District One", null, null, "GA", null, null, "06", "08", null, null, []]"#)
        guard let record = recordOf(row, index: 1, directory: DirectoryStamp(generatedOn: "2026-09-24", schools: 6, districts: 2), shown: name, districtShown: "Synthetic District One"),
              let at = parseInstant(now) else {
            return nil
        }
        var days = ""
        if let code = status {
            let shift = code == 1 ? "120" : code == 3 ? "null" : ""
            let clock = code == 1 ? "600" : code == 3 ? "750" : ""
            days = #"{"day": "2027-01-12", "gaps": [1], "statuses": [\#(code)], "announced": [\#(ago)], "reasons": [0], "shifts": [\#(shift)], "clocks": [\#(clock)], "manual": [], "details": []}"#
        }
        let closings = parseClosings(Made.json(#"{"schema_version": 1, "generated_at": "\#(now)", \#(Made.stamp), "days": [\#(days)]}"#))
        let none = #"{"state": "no_threat"}"#
        let first = now < "2027-01-12T05" ? "2027-01-11" : "2027-01-12"
        let own = (chance ?? (status == nil ? nil : 0.71)).map { #"{"state": "forecast", "p_no_school": \#($0), "p_delay": 0, "reasons": [0]}"# } ?? none
        let two = first == "2027-01-12" ? [own, none] : [none, own]
        let predictions = parsePredictions(Made.json(
            #"{"schema_version": 1, "generated_at": "\#(now)", \#(Made.stamp), "days": ["\#(first)", "\#(siteNextDay(first)!)"], "districts": [{"district": 0, "time_zone": "America/New_York", "neighbors": [], "days": [\#(two.joined(separator: ", "))]}, {"district": 1, "time_zone": "America/New_York", "neighbors": [], "days": [\#(none), \#(none)]}], "schools": [], "outlooks": [], "zones": []}"#
        ))
        return mySchoolModel(MySchoolInput(
            closings: closings, predictions: predictions, season: nil, school: record.index, record: record, schoolZone: toldSchoolZone(predictions, record: record),
            viewerZone: "America/New_York", now: at
        )).text
    }
}
