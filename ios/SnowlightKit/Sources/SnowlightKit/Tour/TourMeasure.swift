// The parse's seconds and size (route step 3, route-to-phone.md LR-3). Debug builds only.
//
// On a launch with -tour.measure parse (with -tour.screen myschool, which shows M0a's plain My
// School tab meanwhile), the tour builds in memory a predictions file of today's size, reads it
// as the app will read the live file, off the main thread, three times in a row, and writes
// what it measured to Documents/tour/<picture>.txt, which tools/tour.sh waits for and prints.
// It is never judged: it prints and never fails. LR-3 moves server piece S2 up if the
// simulator's read takes over 0.5 s or 100 MB (and the real Duo's, part 7's check k, over 1 s
// or 150 MB).
//
// The file. Today's predictions/latest.json was 4,379,213 bytes raw with 18,227 districts on
// Dec 12, 2026 (route-to-phone.md LR-3 and part 7's check l). The tour fixture tour-chance holds
// the pipeline's examples predictions file (two districts, two days). The measure keeps those
// two districts as they are, so the fixture's school keeps its chance, and adds districts up to
// 18,227: each either a copy of the first (a chance on both days, with its hours, its why and
// its record) or one with nothing to forecast on either day in one of seven US zones, with as
// many copies of the first as bring the file to today's size. The whole fixture, that file in
// it, is read through MySchoolInput.decode, the app's one public read of its input: what is
// measured is JSONValue's read of the bytes and parsePredictions' check of every district, its
// zone among them. That the file was taken is read off the model: the fixture's school has its
// chance only when the file was accepted.
//
// The seconds are read on DeviceClock's forward clock (Net/DeviceClock.swift), the app's own.
// The memory is the app's footprint as the system counts it (task_info's TASK_VM_INFO:
// phys_footprint, which Xcode's memory gauge shows, and the peak of it so far), before the
// first read and after each, while what the read made is still held. The peak is the highest
// since the app started, so the reads' own rise shows only where they set a new one; where
// they do not, the launch's own peak hides it, and the measure says so and gives the least and
// the most it can be. That task_info read is the one place the kit and the app use raw memory
// (README rule 2, check-ios code.unsafe), since task_info hands its answer back only through a
// pointer.

#if DEBUG

import Darwin
import Foundation
import SnowlightCore

enum TourMeasure {
    /// Today's file, as read on Dec 12, 2026: its bytes and its districts.
    static let todaysBytes = 4_379_213
    static let todaysDistricts = 18_227
    /// How many times the file is read.
    static let reads = 3
    /// LR-3's limits on the simulator: seconds and megabytes.
    static let limitSeconds = 0.5
    static let limitMegabytes = 100.0
    /// The zones of the districts added with nothing to forecast, each on the app's list.
    static let quietZones = ["America/New_York", "America/Chicago", "America/Denver", "America/Phoenix", "America/Los_Angeles", "America/Anchorage", "Pacific/Honolulu"]

    /// Measures off the main thread, then writes what it measured, on the main thread.
    static func run(for plan: TourPlan) {
        Tour.note("measuring the read of a predictions file of today's size for the picture " + plan.name)
        DispatchQueue.global(qos: .userInitiated).async {
            let lines = TourMeasure.measure()
            DispatchQueue.main.async {
                for line in lines {
                    Tour.note(line)
                }
                Tour.write(lines, for: plan)
            }
        }
    }

    /// The lines the measure writes.
    static func measure() -> [String] {
        var lines: [String] = []
        let wall = DeviceClock.wall()
        let forward = DeviceClock.forward()
        let zone = DeviceClock.zone()
        lines.append("clocks: the wall clock reads " + String(wall) + " ms since 1970, the forward clock " + String(forward) + " ms")
        guard let base = TourFixtures.bytes(named: "tour-chance") else {
            lines.append("measure: there is no tour fixture tour-chance to build the file from")
            return lines
        }
        let zoneTaken = MySchoolInput.decode(base, viewerZone: zone) != nil
        lines.append("zone: the phone's zone, " + String(zone.count) + " bytes, is on the app's list: " + (zoneTaken ? "yes" : "no"))
        guard let built = TourMeasure.build(from: base) else {
            lines.append("measure: the file of today's size could not be built from the tour fixture tour-chance")
            return lines
        }
        lines.append("file: " + String(built.fileBytes) + " bytes (today's " + String(todaysBytes) + "), " + String(built.districts) + " districts (today's " + String(todaysDistricts) + "): the examples' two, " + String(built.copies) + " copies of the first and the rest with nothing to forecast; the whole fixture " + String(built.fixture.count) + " bytes")
        let before = TourMeasure.footprint()
        lines.append("memory before the first read: " + TourMeasure.said(before))
        var slowest = 0.0
        // The most a read left held, and the highest peak after a read, both in bytes.
        var heldMost: Int64 = 0
        var peakAfter: Int64?
        for run in 1...reads {
            let started = DeviceClock.forward()
            let input = MySchoolInput.decode(built.fixture, viewerZone: nil)
            let ended = DeviceClock.forward()
            let after = TourMeasure.footprint()
            let seconds = Double(ended - started) / 1000
            var taken = "no"
            if let read = input, mySchoolModel(read).chance != nil {
                taken = "yes"
            }
            withExtendedLifetime(input) {}
            slowest = max(slowest, seconds)
            if let now = after {
                heldMost = max(heldMost, now.now - (before?.now ?? now.now))
                peakAfter = max(peakAfter ?? now.peak, now.peak)
            }
            lines.append("read " + String(run) + ": " + String(format: "%.3f", seconds) + " s; the file was taken: " + taken + "; memory with what the read made still held: " + TourMeasure.said(after))
        }
        lines.append(TourMeasure.judged(slowest: slowest, before: before, heldMost: heldMost, peakAfter: peakAfter))
        return lines
    }

    /// LR-3's line: the slowest read, and how far the reads took the footprint above where it
    /// stood before them. Over when either is over its limit; under when both are known to be
    /// under; else not known.
    static func judged(slowest: Double, before: (now: Int64, peak: Int64)?, heldMost: Int64, peakAfter: Int64?) -> String {
        let seconds = "LR-3: the slowest read took " + String(format: "%.3f", slowest) + " s"
        let held = megabytes(heldMost)
        var memory = "the memory was not read"
        // Whether the reads' memory is over its limit: nil where it is not known.
        var big: Bool?
        if let first = before, let peak = peakAfter, first.peak >= first.now {
            if peak > first.peak {
                let rose = megabytes(peak - first.now)
                memory = "the reads set a new peak, " + String(format: "%.1f", rose) + " MB over the memory before the first read"
                big = rose > limitMegabytes
            } else {
                let most = megabytes(first.peak - first.now)
                memory = "the reads set no new peak, so the launch's own hides theirs: they rose at least " + String(format: "%.1f", held) + " MB (the most a read left held) and at most " + String(format: "%.1f", most) + " MB (the peak before them) over the memory before the first read"
                big = held > limitMegabytes ? true : (most <= limitMegabytes ? false : nil)
            }
        } else if before != nil {
            memory = "the peak was not read: the most a read left held is " + String(format: "%.1f", held) + " MB over the memory before the first read"
            big = held > limitMegabytes ? true : nil
        }
        var verdict = "not known"
        if slowest > limitSeconds || big == true {
            verdict = "over"
        } else if big == false {
            verdict = "under"
        }
        return seconds + "; " + memory + "; over 0.5 s or 100 MB moves S2 up: " + verdict
    }

    /// The fixture the measure reads, and what its predictions file holds.
    struct Built {
        let fixture: Data
        /// The predictions file's own bytes.
        let fileBytes: Int
        let districts: Int
        /// How many of the added districts are copies of the first.
        let copies: Int
    }

    /// The tour fixture with a predictions file of today's size in place of its own, built as
    /// text: the fixture's other keys and the file's other keys as JSONSerialization writes
    /// them, and each district as its own text after `{"district":<n>,`.
    static func build(from base: Data) -> Built? {
        guard var outer = (try? JSONSerialization.jsonObject(with: base)) as? [String: Any],
              var file = outer["predictions"] as? [String: Any],
              let districts = file["districts"] as? [[String: Any]], districts.count == 2,
              let days = file["days"] as? [Any] else {
            return nil
        }
        outer["predictions"] = nil
        file["districts"] = nil
        var quietDays: [[String: Any]] = []
        for _ in days {
            quietDays.append(["state": "no_threat"])
        }
        guard let outerText = text(of: outer), let headText = text(of: file),
              let first = text(of: districts[0]), let second = text(of: districts[1]),
              let chance = rest(of: districts[0]) else {
            return nil
        }
        var quiet: [Data] = []
        for zone in quietZones {
            guard let made = rest(of: ["time_zone": zone, "days": quietDays]) else {
                return nil
            }
            quiet.append(made)
        }
        let added = todaysDistricts - 2
        // How many of the added districts are a copy of the first, to bring the file to today's
        // size: the file with every added district one with nothing to forecast is its opening
        // `{"districts":[` (14 bytes), the two districts and the comma between them, each added
        // district with its comma and its `{"district":<n>,` (14 bytes and the number), and
        // `],` (2) with the file's other keys after its opening brace.
        var fixed = 14 + first.count + 1 + second.count + 2 + headText.count - 1
        for index in 0..<added {
            fixed += 14 + String(index + 2).utf8.count + quiet[index % quiet.count].count
        }
        let quietAverage = quiet.reduce(0) { $0 + $1.count } / quiet.count
        let step = max(chance.count - quietAverage, 1)
        let withChance = min(max((todaysBytes - fixed) / step, 0), added)
        var body = Data()
        body.reserveCapacity(todaysBytes + outerText.count + 4096)
        body.append(Data("{\"districts\":[".utf8))
        body.append(first)
        body.append(Data(",".utf8))
        body.append(second)
        for index in 0..<added {
            let district = index + 2
            // Spread evenly: a copy of the first wherever the count of copies so far steps up.
            let copies = (index + 1) * withChance / added
            let earlier = index * withChance / added
            body.append(Data((",{\"district\":" + String(district) + ",").utf8))
            body.append(copies > earlier ? chance : quiet[index % quiet.count])
        }
        body.append(Data("],".utf8))
        body.append(headText.dropFirst())
        let fileBytes = body.count
        var whole = Data()
        whole.reserveCapacity(outerText.count + fileBytes + 32)
        whole.append(outerText.dropLast())
        whole.append(Data(",\"predictions\":".utf8))
        whole.append(body)
        whole.append(Data("}".utf8))
        return Built(fixture: whole, fileBytes: fileBytes, districts: todaysDistricts, copies: withChance)
    }

    /// An object as JSON text, its keys sorted.
    private static func text(of object: [String: Any]) -> Data? {
        try? JSONSerialization.data(withJSONObject: object, options: [.sortedKeys])
    }

    /// A district's text after its own `{"district":<n>,`: the object without its district, as
    /// JSON text, less its opening brace.
    private static func rest(of district: [String: Any]) -> Data? {
        var other = district
        other["district"] = nil
        guard let made = text(of: other), made.count > 2 else {
            return nil
        }
        return Data(made.dropFirst())
    }

    /// The app's footprint as the system counts it, now and its peak so far, in bytes; nil
    /// where it cannot be read.
    static func footprint() -> (now: Int64, peak: Int64)? {
        var info = task_vm_info_data_t()
        var count = mach_msg_type_number_t(MemoryLayout<task_vm_info_data_t>.size / MemoryLayout<natural_t>.size)
        let result: kern_return_t = withUnsafeMutablePointer(to: &info) { pointer in
            pointer.withMemoryRebound(to: integer_t.self, capacity: Int(count)) { words in
                task_info(mach_task_self_, task_flavor_t(TASK_VM_INFO), words, &count)
            }
        }
        guard result == KERN_SUCCESS else {
            return nil
        }
        return (Int64(info.phys_footprint), info.ledger_phys_footprint_peak)
    }

    /// Bytes as megabytes (2^20 bytes).
    static func megabytes(_ bytes: Int64) -> Double {
        Double(bytes) / 1_048_576
    }

    /// A footprint in words.
    static func said(_ footprint: (now: Int64, peak: Int64)?) -> String {
        guard let found = footprint else {
            return "unread"
        }
        return String(format: "%.1f MB, its peak so far %.1f MB", megabytes(found.now), megabytes(found.peak))
    }
}

#endif
