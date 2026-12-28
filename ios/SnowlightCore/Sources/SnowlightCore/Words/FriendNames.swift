// The made-up names of a group of friends: two words by chance, as the server numbers them (api/src/friend-names.json, which
// FriendsBookTests holds this list to). A name's number is its first word's place times 40 and its second word's.
//
// Not public: no code outside SnowlightCore can name this table.

enum FriendNames {
    static let first = [
        "Frosty", "Snowy", "Wintry", "Icy", "Chilly", "Sparkly", "Shiny", "Starry",
        "Sunny", "Breezy", "Cozy", "Jolly", "Merry", "Happy", "Cheery", "Festive",
        "Lucky", "Plucky", "Peppy", "Zippy", "Speedy", "Swift", "Nimble", "Brave",
        "Bold", "Mighty", "Noble", "Gentle", "Kind", "Clever", "Wise", "Witty",
        "Helpful", "Daring", "Friendly", "Loyal", "Trusty", "Nifty", "Dapper", "Steady",
    ]

    static let second = [
        "Penguin", "Puffin", "Owl", "Robin", "Cardinal", "Sparrow", "Falcon", "Eagle",
        "Bluebird", "Finch", "Kestrel", "Moose", "Elk", "Reindeer", "Caribou", "Lynx",
        "Marmot", "Badger", "Hedgehog", "Chipmunk", "Squirrel", "Narwhal", "Orca", "Dolphin",
        "Turtle", "Panda", "Koala", "Alpaca", "Llama", "Yeti", "Seahorse", "Mitten",
        "Snowshoe", "Lantern", "Comet", "Toboggan", "Blizzard", "Snowdrift", "Glacier", "Pinecone",
    ]

    /// "Frosty Penguin"
    static func whole(_ name: FriendName) -> String {
        return first[name.number / second.count] + " " + second[name.number % second.count]
    }
}
