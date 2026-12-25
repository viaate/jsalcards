// The search index's dictionary and the tree over it (web/src/search/trie.ts), ported: every
// indexed word, sorted by UTF-16 units, as one flat list; a tree over it in flat lists, so
// that "every word starting with x" is one range of word ids; and the distances typos are
// counted by. Held to the site by the golden family search.json (SearchTests).

/// Every indexed word, sorted by its UTF-16 units, back to back.
struct SearchDictionary {
    let units: [UInt16]
    /// Word id to the start of its units (one more than there are words).
    let offsets: [Int32]

    var count: Int {
        return offsets.count - 1
    }

    func length(_ id: Int) -> Int {
        return Int(offsets[id + 1] - offsets[id])
    }

    func word(_ id: Int) -> SearchWord {
        return Array(units[Int(offsets[id])..<Int(offsets[id + 1])])
    }
}

/// A tree over the sorted dictionary, its nodes in preorder. The words under a node are one
/// range of ids [lo, hi); a node's children start right after it, and each child's next
/// sibling where the child's own part ends.
struct SearchTrie {
    private let dictionary: SearchDictionary
    private let unit: [UInt16]
    private let end: [Int32]
    private let lo: [Int32]
    private let hi: [Int32]
    private let deepest: Int

    /// Nil unless the dictionary is sorted by UTF-16 units, without repeats or empty words.
    init?(_ dictionary: SearchDictionary) {
        let units = dictionary.units
        let offsets = dictionary.offsets
        let count = dictionary.count
        var shared = [Int](repeating: 0, count: count)
        var nodes = 1
        var deepest = 0
        for id in 0..<count {
            let start = Int(offsets[id])
            let length = Int(offsets[id + 1]) - start
            var same = 0
            if id > 0 {
                let before = Int(offsets[id - 1])
                let most = min(start - before, length)
                while same < most, units[before + same] == units[start + same] {
                    same += 1
                }
                if same < most, units[before + same] > units[start + same] {
                    return nil
                }
            }
            if same == length {
                return nil
            }
            shared[id] = same
            nodes += length - same
            deepest = max(deepest, length)
        }
        var unit = [UInt16](repeating: 0, count: nodes)
        var end = [Int32](repeating: 0, count: nodes)
        var lo = [Int32](repeating: 0, count: nodes)
        var hi = [Int32](repeating: 0, count: nodes)
        var stack = [Int](repeating: 0, count: deepest + 1)
        var top = 0
        var next = 1
        for id in 0..<count {
            let start = Int(offsets[id])
            let length = Int(offsets[id + 1]) - start
            let same = shared[id]
            while top > same {
                let node = stack[top]
                top -= 1
                end[node] = Int32(next)
                hi[node] = Int32(id)
            }
            for depth in same..<length {
                unit[next] = units[start + depth]
                lo[next] = Int32(id)
                top += 1
                stack[top] = next
                next += 1
            }
        }
        while top >= 0 {
            let node = stack[top]
            top -= 1
            end[node] = Int32(next)
            hi[node] = Int32(count)
        }
        self.dictionary = dictionary
        self.unit = unit
        self.end = end
        self.lo = lo
        self.hi = hi
        self.deepest = deepest
    }

    /// The node spelling exactly `word`, or nil.
    private func find(_ word: SearchWord) -> Int? {
        var node = 0
        for want in word {
            let stop = Int(end[node])
            var child = node + 1
            var found: Int?
            while child < stop {
                let here = unit[child]
                if here == want {
                    found = child
                    break
                }
                if here > want {
                    break
                }
                child = Int(end[child])
            }
            guard let one = found else {
                return nil
            }
            node = one
        }
        return node
    }

    /// The id of exactly `word`, or nil.
    func exact(_ word: SearchWord) -> Int? {
        guard let node = find(word), dictionary.count > 0 else {
            return nil
        }
        let first = Int(lo[node])
        return dictionary.length(first) == word.count ? first : nil
    }

    /// The ids of every word starting with `word`; empty when there are none.
    func prefix(_ word: SearchWord) -> Range<Int> {
        guard let node = find(word) else {
            return 0..<0
        }
        return Int(lo[node])..<Int(hi[node])
    }

    /// The id ranges of every word that starts with some text within `most` edits of `word`:
    /// a letter more, a letter less, another letter, or two neighbours swapped (optimal string
    /// alignment). Ranges may overlap.
    func fuzzy(_ word: SearchWord, most: Int) -> [Range<Int>] {
        let size = word.count
        guard size > 0, most > 0 else {
            return []
        }
        var found: [Range<Int>] = []
        let width = size + 1
        var rows = [Int](repeating: 0, count: (deepest + 2) * width)
        for column in 0...size {
            rows[column] = column
        }
        var path = [UInt16](repeating: 0, count: deepest + 1)

        func visit(_ node: Int, _ depth: Int) {
            let stop = Int(end[node])
            let before = depth * width
            let row = before + width
            var child = node + 1
            while child < stop {
                let here = unit[child]
                rows[row] = depth + 1
                var least = depth + 1
                for column in 1...size {
                    let typed = word[column - 1]
                    var value = rows[before + column - 1] + (typed == here ? 0 : 1)
                    value = min(value, rows[before + column] + 1, rows[row + column - 1] + 1)
                    if column > 1, depth > 0, typed == path[depth - 1], word[column - 2] == here {
                        value = min(value, rows[before - width + column - 2] + 1)
                    }
                    rows[row + column] = value
                    least = min(least, value)
                }
                if rows[row + size] <= most {
                    found.append(Int(lo[child])..<Int(hi[child]))
                } else if least <= most {
                    path[depth] = here
                    visit(child, depth + 1)
                }
                child = Int(end[child])
            }
        }
        visit(0, 0)
        return found
    }
}

/// How far `typed` is from the closest start of `text`, and how long that start is, the longest
/// of equally close ones (`prefixDistance`).
func prefixDistance(_ typed: SearchWord, _ text: SearchWord) -> (distance: Int, length: Int) {
    let table = distances(typed, text)
    var best = typed.count
    var length = 0
    for row in 0..<text.count where table[(row + 1) * (typed.count + 1) + typed.count] <= best {
        best = table[(row + 1) * (typed.count + 1) + typed.count]
        length = row + 1
    }
    return (distance: best, length: length)
}

/// How far two whole texts are apart (`editDistance`).
func editDistance(_ one: SearchWord, _ other: SearchWord) -> Int {
    return distances(other, one)[one.count * (other.count + 1) + other.count]
}

/// The optimal string alignment table of `typed` (its columns) against `text` (its rows).
private func distances(_ typed: SearchWord, _ text: SearchWord) -> [Int] {
    let width = typed.count + 1
    var rows = [Int](repeating: 0, count: (text.count + 1) * width)
    for column in 0..<width {
        rows[column] = column
    }
    guard !text.isEmpty else {
        return rows
    }
    for line in 1...text.count {
        let here = text[line - 1]
        let row = line * width
        rows[row] = line
        guard width > 1 else {
            continue
        }
        for column in 1..<width {
            let letter = typed[column - 1]
            var value = rows[row - width + column - 1] + (letter == here ? 0 : 1)
            value = min(value, rows[row - width + column] + 1, rows[row + column - 1] + 1)
            if line > 1, column > 1, letter == text[line - 2], typed[column - 2] == here {
                value = min(value, rows[row - 2 * width + column - 2] + 1)
            }
            rows[row + column] = value
        }
    }
    return rows
}
