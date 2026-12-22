// The draft's colors that are not tokens, and the shadows they are drawn in.
//
// Approved draft 3 (design/app/premium/d3t/app.css) writes these colors into its rules
// rather than as named colors: the sheet's shadow (:19 light, :73 dark), the dark sheet's
// top (:222), the closed school marker's core, ring, halos and glows (:230 dark, :234
// light), the marker's stem (:232 dark, :238 light) and the crest's tile (:288 light, :290
// dark); and My School's own page (myschool-closed-dark.html, H) writes the dark card's thin
// top line (H:12). The chance's marker and chip (route step 6, sheet D's D1) are written into
// the script and the style sheet the same way: the ring's track and arc (app.js:163), the
// light ring's disc and shadow (CSS:235), the core (CSS:236 light, :231 dark), the chip's
// ground, ring and dark word (CSS:246-247) and its pie (app.js:174). Each value is written
// here once, with its line beside it, and nowhere else.
//
// The draft draws a marker and a chip for a closing alone. A delay, remote learning and an early
// dismissal have the same marker, each in its own color (lead R39), the one the live map draws that
// school's light and marker in (ios/tools/export-style.mjs), and a chip in the status's ink on its
// tint.
//
// A shadow is kept as the CSS writes it, `[inset] x y blur spread color`, in points; the
// views decide how to draw it (a layer with a spread is drawn as a shape of its own). An
// alpha is the CSS alpha times 255, rounded to the nearest whole number, a half up, as in
// Tokens.swift.

/// One layer of a CSS box-shadow.
public struct ShadowLayer: Equatable, Hashable, Sendable {
    /// Moved right by this many points.
    public let x: Double
    /// Moved down by this many points.
    public let y: Double
    /// The CSS blur radius. A browser blurs with a Gaussian whose standard deviation is
    /// half of it (CSS Backgrounds and Borders 3, box-shadow).
    public let blur: Double
    /// How far the shadow's shape grows past the box on every side, before the blur.
    public let spread: Double
    public let color: TokenColor
    /// Drawn inside the box, not outside it.
    public let inset: Bool

    init(x: Double, y: Double, blur: Double, spread: Double, color: TokenColor, inset: Bool = false) {
        self.x = x
        self.y = y
        self.blur = blur
        self.spread = spread
        self.color = color
        self.inset = inset
    }
}

/// A gradient drawn from the top down: its first color and its last.
public struct GradientEnds: Equatable, Hashable, Sendable {
    public let top: TokenColor
    public let bottom: TokenColor
}

/// The table.
public enum Shadows {
    /// The shadow of a sheet over the map (`--sheet-shadow`), its layers in the CSS's
    /// order, the first on top.
    public static func sheet(in look: ResolvedAppearance) -> [ShadowLayer] {
        switch look {
        case .light:
            // CSS:19: 0 -6px 24px rgba(38, 58, 88, 0.13), 0 -1px 3px rgba(38, 58, 88, 0.06),
            // 0 -0.5px 0 rgba(38, 58, 88, 0.08)
            return [
                ShadowLayer(x: 0, y: -6, blur: 24, spread: 0, color: TokenColor(0x263A58, alpha: 33)),
                ShadowLayer(x: 0, y: -1, blur: 3, spread: 0, color: TokenColor(0x263A58, alpha: 15)),
                ShadowLayer(x: 0, y: -0.5, blur: 0, spread: 0, color: TokenColor(0x263A58, alpha: 20)),
            ]
        case .dark:
            // CSS:73: 0 -14px 40px rgba(0, 0, 0, 0.62), inset 0 0.5px 0 rgba(255, 255, 255, 0.17),
            // inset 0 1.5px 0 rgba(255, 255, 255, 0.04)
            return [
                ShadowLayer(x: 0, y: -14, blur: 40, spread: 0, color: TokenColor(0x000000, alpha: 158)),
                ShadowLayer(x: 0, y: 0.5, blur: 0, spread: 0, color: TokenColor(0xFFFFFF, alpha: 43), inset: true),
                ShadowLayer(x: 0, y: 1.5, blur: 0, spread: 0, color: TokenColor(0xFFFFFF, alpha: 10), inset: true),
            ]
        }
    }

    /// The shadow of a card on the panel (`.mod`): none in the light look; in the dark look a
    /// thin light line inside its top edge (lead ruling R21, B3).
    public static func card(in look: ResolvedAppearance) -> [ShadowLayer] {
        switch look {
        case .light:
            return []
        case .dark:
            // H:12: html[data-theme="dark"] .mod { box-shadow: inset 0 0.5px 0 rgba(255,255,255,0.07); }
            return [
                ShadowLayer(x: 0, y: 0.5, blur: 0, spread: 0, color: TokenColor(0xFFFFFF, alpha: 18), inset: true),
            ]
        }
    }

    /// A card, and every control drawn on the card's color, on the open Duo's glass panel
    /// (design/app/duo/html/duo.css, `.gpanel` --card): a denser layer over the glass.
    public static func glassCard(in look: ResolvedAppearance) -> TokenColor {
        switch look {
        case .light:
            return TokenColor(0xFFFFFF, alpha: 153) // rgba(255, 255, 255, 0.60)
        case .dark:
            return TokenColor(0xFFFFFF, alpha: 20) // rgba(255, 255, 255, 0.08)
        }
    }

    /// What stands in for the glass panel's own color where a drawing cuts a line behind a dot or
    /// a ring (duo.css, `.gpanel` --panel-solid): the panel's glass as measured over the map.
    public static func glassGround(in look: ResolvedAppearance) -> TokenColor {
        switch look {
        case .light:
            return TokenColor(0xF3F6FA)
        case .dark:
            return TokenColor(0x161616)
        }
    }

    /// The glass panel's grabber (duo.css, `.gpanel .ggrab`).
    public static func glassGrabber(in look: ResolvedAppearance) -> TokenColor {
        switch look {
        case .light:
            return TokenColor(0x0D0E12, alpha: 46) // rgba(13, 14, 18, 0.18)
        case .dark:
            return TokenColor(0xFFFFFF, alpha: 84) // rgba(255, 255, 255, 0.33)
        }
    }

    /// The color at the top edge of a sheet over the map. The dark sheet's ground is a
    /// gradient from it down to the token `sheet` (CSS:222: linear-gradient(180deg,
    /// #202127 0, var(--sheet) 120px)); the light sheet is `sheet` all through, so nil.
    public static func sheetTop(in look: ResolvedAppearance) -> TokenColor? {
        switch look {
        case .light:
            return nil
        case .dark:
            return TokenColor(0x202127) // CSS:222
        }
    }

    /// The closed school marker's core. In the light look it is the token `closed`
    /// (CSS:234, background: var(--closed)); in the dark look the CSS writes it (CSS:230).
    public static func closedMarkerCore(in look: ResolvedAppearance) -> TokenColor {
        switch look {
        case .light:
            return Tokens.color(.closed, in: .light) // CSS:234
        case .dark:
            return TokenColor(0x7FD4FF) // CSS:230: background: #7fd4ff
        }
    }

    /// The closed school marker's ring, halos, glows and shadow, laid on its 16 point
    /// core, in the CSS's order, the first on top.
    public static func closedMarker(in look: ResolvedAppearance) -> [ShadowLayer] {
        switch look {
        case .light:
            // CSS:234: 0 0 0 3px #fff, 0 0 0 10px rgba(29,155,230,0.20),
            // 0 0 0 10.5px rgba(29,155,230,0.16), 0 3px 8px 3px rgba(20,60,110,0.22)
            return [
                ShadowLayer(x: 0, y: 0, blur: 0, spread: 3, color: TokenColor(0xFFFFFF)),
                ShadowLayer(x: 0, y: 0, blur: 0, spread: 10, color: TokenColor(0x1D9BE6, alpha: 51)),
                ShadowLayer(x: 0, y: 0, blur: 0, spread: 10.5, color: TokenColor(0x1D9BE6, alpha: 41)),
                ShadowLayer(x: 0, y: 3, blur: 8, spread: 3, color: TokenColor(0x143C6E, alpha: 56)),
            ]
        case .dark:
            // CSS:230: 0 0 0 2.5px rgba(255,255,255,0.95), 0 0 16px 7px rgba(127,212,255,0.55),
            // 0 0 44px 16px rgba(127,212,255,0.22)
            return [
                ShadowLayer(x: 0, y: 0, blur: 0, spread: 2.5, color: TokenColor(0xFFFFFF, alpha: 242)),
                ShadowLayer(x: 0, y: 0, blur: 16, spread: 7, color: TokenColor(0x7FD4FF, alpha: 140)),
                ShadowLayer(x: 0, y: 0, blur: 44, spread: 16, color: TokenColor(0x7FD4FF, alpha: 56)),
            ]
        }
    }

    /// A posted status's marker: the closed one's form in the status's own color. Its core is the
    /// color the live map draws the chosen school in, and its halos or glows are that color at the
    /// closed marker's own strengths; the white ring and the shadow are the closed marker's.
    public static func statusMarker(_ status: StatusKey, in look: ResolvedAppearance) -> (core: TokenColor, layers: [ShadowLayer]) {
        let closed = closedMarker(in: look)
        guard status != .closed else {
            return (core: closedMarkerCore(in: look), layers: closed)
        }
        let own = Tokens.color(status.markToken, in: look)
        let colored: Range<Int> = 1..<3
        return (core: own, layers: closed.enumerated().map { place, layer in
            guard colored.contains(place) else {
                return layer
            }
            return ShadowLayer(x: layer.x, y: layer.y, blur: layer.blur, spread: layer.spread, color: own.faded(to: layer.color.alpha))
        })
    }

    /// A posted status's chip: a closing's is the draft's solid one (CSS:244-245, `closedOn` on
    /// `closedChip`); each other's is its word in the status's ink on its tint, the status's color as
    /// strong as the chance chip's own tint (CSS:246-247: 0.13 by day, 0.16 at night) over the panel's
    /// ground. The tint is solid, so what the map shows under the glass never dims the word, which
    /// stands out from it by 4.5 to 1 or more.
    public static func statusChip(_ status: StatusKey, in look: ResolvedAppearance) -> (ground: TokenColor, word: TokenColor) {
        guard status != .closed else {
            return (ground: Tokens.color(.closedChip, in: look), word: Tokens.color(.closedOn, in: look))
        }
        let strength: Double = look == .light ? 0.13 : 0.16
        let ground = Tokens.color(status.markToken, in: look).over(Tokens.color(.sheet, in: look), strength: strength)
        return (ground: ground, word: Tokens.color(status.inkToken, in: look))
    }

    /// The chance marker's ring (app.js:163, `gauge`): the track, a full circle, and the arc
    /// over it from 12 o'clock, clockwise, with round ends. Its stroke is a band
    /// (`chanceGaugeStrokeLight`, `chanceGaugeStrokeDark`).
    public static func chanceRing(in look: ResolvedAppearance) -> (track: TokenColor, arc: TokenColor) {
        switch look {
        case .light:
            // JS:163: gauge(o.pct, { size: 34, sw: 4, color: '#12a594', track: '#0d0e12', trackOp: 0.10 })
            return (track: TokenColor(0x0D0E12, alpha: 26), arc: TokenColor(0x12A594))
        case .dark:
            // JS:163: gauge(o.pct, { size: 34, sw: 3, color: '#5fe3cc', track: '#fff', trackOp: 0.2 })
            return (track: TokenColor(0xFFFFFF, alpha: 51), arc: TokenColor(0x5FE3CC))
        }
    }

    /// The marker of a school nothing lights (sheet D's D3, draft 3's `.mk.none`): its core, 16
    /// round, `ink` by day (CSS:237) and white at night (CSS:231), and its ring, shadow or glow,
    /// in the CSS's order, the first on top.
    public static func unlitMarker(in look: ResolvedAppearance) -> (fill: TokenColor, layers: [ShadowLayer]) {
        switch look {
        case .light:
            // CSS:237: html[data-theme="light"] .mk.none .core { background: var(--ink);
            // box-shadow: 0 0 0 3px #fff, 0 3px 8px 2px rgba(20,40,70,0.28) }
            return (fill: Tokens.color(.ink, in: .light), layers: [
                ShadowLayer(x: 0, y: 0, blur: 0, spread: 3, color: TokenColor(0xFFFFFF)),
                ShadowLayer(x: 0, y: 3, blur: 8, spread: 2, color: TokenColor(0x142846, alpha: 71)),
            ])
        case .dark:
            // CSS:231: the chance's core and this one's are one rule.
            return Shadows.chanceCore(in: .dark)
        }
    }

    /// The disc under the chance marker's ring, and its hairline and shadow in the CSS's order,
    /// the first on top: in the light look only (CSS:235); the dark ring lies on the map.
    public static func chanceDisc(in look: ResolvedAppearance) -> (fill: TokenColor, layers: [ShadowLayer])? {
        switch look {
        case .light:
            // CSS:235: html[data-theme="light"] .mk.chance .gauge { background: #fff; border-radius: 50%;
            // box-shadow: 0 0 0 0.5px rgba(38,58,88,0.14), 0 3px 9px rgba(38,58,88,0.28) }
            return (fill: TokenColor(0xFFFFFF), layers: [
                ShadowLayer(x: 0, y: 0, blur: 0, spread: 0.5, color: TokenColor(0x263A58, alpha: 36)),
                ShadowLayer(x: 0, y: 3, blur: 9, spread: 0, color: TokenColor(0x263A58, alpha: 71)),
            ])
        case .dark:
            return nil
        }
    }

    /// The chance marker's core: in the light look the token `ink`, 12 round, with no shadow
    /// (CSS:236); in the dark look white, 16 round, with a dark ring and a soft glow (CSS:231).
    public static func chanceCore(in look: ResolvedAppearance) -> (fill: TokenColor, layers: [ShadowLayer]) {
        switch look {
        case .light:
            return (fill: Tokens.color(.ink, in: .light), layers: []) // CSS:236 background: var(--ink)
        case .dark:
            // CSS:231: html[data-theme="dark"] .mk.chance .core { background: #fff;
            // box-shadow: 0 0 0 2.5px rgba(0,0,0,0.65), 0 0 14px 5px rgba(255,255,255,0.22) }
            return (fill: TokenColor(0xFFFFFF), layers: [
                ShadowLayer(x: 0, y: 0, blur: 0, spread: 2.5, color: TokenColor(0x000000, alpha: 166)),
                ShadowLayer(x: 0, y: 0, blur: 14, spread: 5, color: TokenColor(0xFFFFFF, alpha: 56)),
            ])
        }
    }

    /// The chance chip (CSS:246-247): its ground, the ring inside its edge (its width a band,
    /// `chipRing`) and its word's color. The light word is the token `chanceInk`; the dark
    /// one the CSS writes.
    public static func chanceChip(in look: ResolvedAppearance) -> (ground: TokenColor, ring: TokenColor, word: TokenColor) {
        switch look {
        case .light:
            // CSS:246: .chip.chance { background: rgba(18,165,148,0.13); color: var(--chance-ink);
            // box-shadow: inset 0 0 0 1.2px rgba(18,165,148,0.55) }
            return (ground: TokenColor(0x12A594, alpha: 33), ring: TokenColor(0x12A594, alpha: 140), word: Tokens.color(.chanceInk, in: .light))
        case .dark:
            // CSS:247: html[data-theme="dark"] .chip.chance { background: rgba(95,227,204,0.16); color: #8ff0de;
            // box-shadow: inset 0 0 0 1.2px rgba(95,227,204,0.62) }
            return (ground: TokenColor(0x5FE3CC, alpha: 41), ring: TokenColor(0x5FE3CC, alpha: 158), word: TokenColor(0x8FF0DE))
        }
    }

    /// The chance chip's pie (app.js:174, `pie`): a soft disc of the chance's color and a
    /// solid sector of it over the disc, from 12 o'clock, clockwise.
    public static func chancePie(in look: ResolvedAppearance) -> (disc: TokenColor, sector: TokenColor) {
        switch look {
        case .light:
            // JS:174: pie(o.pct, { size: 14, color: '#12a594', disc: 0.3 }); JS:53 fill-opacity disc
            return (disc: TokenColor(0x12A594, alpha: 77), sector: TokenColor(0x12A594))
        case .dark:
            // JS:174: DARK ? '#5fe3cc'
            return (disc: TokenColor(0x5FE3CC, alpha: 77), sector: TokenColor(0x5FE3CC))
        }
    }

    /// The marker's stem, a gradient from its top down.
    public static func stem(in look: ResolvedAppearance) -> GradientEnds {
        switch look {
        case .light:
            // CSS:238: linear-gradient(rgba(13,14,18,0.50), rgba(13,14,18,0.30))
            return GradientEnds(top: TokenColor(0x0D0E12, alpha: 128), bottom: TokenColor(0x0D0E12, alpha: 77))
        case .dark:
            // CSS:232: linear-gradient(rgba(255,255,255,0.75), rgba(255,255,255,0.25))
            return GradientEnds(top: TokenColor(0xFFFFFF, alpha: 191), bottom: TokenColor(0xFFFFFF, alpha: 64))
        }
    }

    /// The crest's round tile: always light, so a school's own colors stay true at night.
    public static func crestTile(in look: ResolvedAppearance) -> TokenColor {
        switch look {
        case .light:
            return TokenColor(0xFFFFFF) // CSS:288: background: #fff
        case .dark:
            return TokenColor(0xF3F4F6) // CSS:290: background: #f3f4f6
        }
    }

    /// The crest's hairline and shadow, in the CSS's order, the first on top.
    public static func crest(in look: ResolvedAppearance) -> [ShadowLayer] {
        switch look {
        case .light:
            // CSS:288: 0 0 0 0.5px rgba(0,0,0,0.16), 0 1px 2px rgba(0,0,0,0.06)
            return [
                ShadowLayer(x: 0, y: 0, blur: 0, spread: 0.5, color: TokenColor(0x000000, alpha: 41)),
                ShadowLayer(x: 0, y: 1, blur: 2, spread: 0, color: TokenColor(0x000000, alpha: 15)),
            ]
        case .dark:
            // CSS:290: 0 0 0 0.5px rgba(255,255,255,0.35), 0 1px 3px rgba(0,0,0,0.5)
            return [
                ShadowLayer(x: 0, y: 0, blur: 0, spread: 0.5, color: TokenColor(0xFFFFFF, alpha: 89)),
                ShadowLayer(x: 0, y: 1, blur: 3, spread: 0, color: TokenColor(0x000000, alpha: 128)),
            ]
        }
    }
}

extension StatusKey {
    /// The color of the status's shape: its dots, bars and arcs (CSS:30, :35, :37, :39), and its light
    /// and marker on the map.
    public var markToken: Token {
        switch self {
        case .closed:
            return Token.closed
        case .delayed:
            return Token.delayed
        case .remote:
            return Token.remote
        case .earlyDismissal:
            return Token.early
        }
    }

    /// The color of the status's text on the panel: its fact line, and its line where it is another
    /// day's.
    public var inkToken: Token {
        switch self {
        case .closed:
            return Token.closedInk
        case .delayed:
            return Token.delayedInk
        case .remote:
            return Token.remoteInk
        case .earlyDismissal:
            return Token.earlyInk
        }
    }
}

extension TokenColor {
    /// The same color at another alpha, 0 to 255.
    fileprivate func faded(to alpha: Int) -> TokenColor {
        return TokenColor(UInt32(red) << 16 | UInt32(green) << 8 | UInt32(blue), alpha: alpha)
    }

    /// This color laid over another at a strength from 0 to 1: a color of its own that covers what
    /// lies under it.
    fileprivate func over(_ ground: TokenColor, strength: Double) -> TokenColor {
        let mixed: (Int, Int) -> UInt32 = { top, under in
            UInt32((Double(top) * strength + Double(under) * (1 - strength)).rounded())
        }
        return TokenColor(mixed(red, ground.red) << 16 | mixed(green, ground.green) << 8 | mixed(blue, ground.blue))
    }
}
