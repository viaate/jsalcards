// The small menu on a saved school's row in Settings (SnowlightKit's Picture/PicturePicker.swift): a person adds a picture
// of their own there, changes it or takes it away. No other page asks for one or points here.

/// What the menu says, for a school with a picture or without.
public struct PictureMenu: Equatable, Sendable {
    /// What VoiceOver says of its button.
    public let title: ShownText
    /// Where the picture stays, over the choices.
    public let note: ShownText
    /// "Add a picture", or with one there "Change picture".
    public let choose: ShownText
    /// "Remove picture"; nil with none there.
    public let remove: ShownText?
    /// Said where the photo a person chose cannot be opened, and the button under it.
    public let failed: ShownText
    public let closes: ShownText

    public init(hasPicture: Bool) {
        title = AppWords.picture
        note = AppWords.pictureStays
        choose = hasPicture ? AppWords.changePicture : AppWords.addPicture
        remove = hasPicture ? AppWords.removePicture : nil
        failed = AppWords.pictureFailed
        closes = SiteWords.mapClosePopup
    }
}
