// The colors of the friends' letters in the game Call it: a colored disc with a white letter in it. The page's picture of
// the game has four (rose, slate, green, ochre); the other four are of the same weight. None is near a color that says
// something on the map: no blue of a closing, no orange of a delay, no teal of a chance. White on each is easy to read
// (TokensTests' measure, held in FriendsModelTests), so they are the same in the dark look.

public enum FriendColors {
    private static let all: [TokenColor] = [
        TokenColor(0xB9607A), TokenColor(0x5D6A83), TokenColor(0x55855F), TokenColor(0xA3762F),
        TokenColor(0x8A6099), TokenColor(0xA8614C), TokenColor(0x75793A), TokenColor(0x6E6A64),
    ]

    /// The soft shadow under a letter on the map.
    public static let shadow: TokenColor = TokenColor(0x263A58, alpha: 77)

    /// How many there are, as the server has it.
    public static let count: Int = 8

    /// One of them; the first for a number that is none.
    public static func color(_ number: Int) -> TokenColor {
        return element(all, number) ?? all[0]
    }
}
