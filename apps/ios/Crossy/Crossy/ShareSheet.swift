//
//  ShareSheet.swift
//  Crossy
//
//  The system share sheet. CrossyUI reports the intent (the invite menu's "Share…"
//  row, ShareMenuPill's onShare; the same menu's "Share card" row, ShareCardModel)
//  as a plain closure and stays free of UIKit (AD-2: CrossyUI depends only on
//  CrossyStore/CrossyDesign); the app target owns UIActivityViewController, exactly as
//  it already owns the pasteboard write for Copy link.
//
//  Two payloads ride this one presenter. The invite share sends ShareInvite.url (the same
//  link the menu's QR sheet encodes and its Copy link row carries), alone while the room
//  invites. Once the room is solved it sends the solve's share link instead, as Copy link and
//  the QR do (ShareMenuLink; the invite link's own preview always reads "Saved you a seat"),
//  with the solve in words (ShareInvite.message, "Solved together in 20:37"), which also title
//  the link's preview, so a finished room's share describes the solve instead of inviting
//  anyone to join. The completion share card (Wave 14.5) sends the SERVER-rendered card image
//  plus the minted share URL, with the puzzle title as the mail subject.
//
//  A link's preview, the sheet's header and the bubble Messages sends, comes from one of two
//  places. Left alone, LinkPresentation fetches the page: the header waits on it (two to six
//  seconds against crossy.ing, measured with LPMetadataProvider) and Messages fetches again.
//  Supplied (activityViewControllerLinkMetadata), the header draws at once and Messages takes
//  the metadata as it is, fetching nothing: a preview with no image sends as a small bubble.
//  So every share supplies its preview (ShareInvite.preview): the app's icon, the title, and a
//  picture. The invite carries its page's own title (join.link.title) and picture (og-invite.jpg,
//  bundled as the InvitePreview asset); a solved room's share link carries the solve's words and
//  its card. LPLinkMetadata has no public description, so the page's description is not sent.
//

import CrossyUI
import LinkPresentation
import SwiftUI
import UIKit

/// A thin UIViewControllerRepresentable around UIActivityViewController, presented via
/// `.sheet`. Nothing here decides the payload; it only presents the activity items the
/// composition root hands it.
struct ShareSheet: UIViewControllerRepresentable {
    let activityItems: [Any]

    init(activityItems: [Any]) {
        self.activityItems = activityItems
    }

    /// The invite payload: the shareable URL alone while the room invites; with the solve's
    /// words, which also title the link's preview, once it is solved. Either way the link carries
    /// its preview, so the sheet's header draws at once.
    init(invite: ShareInvitePayload) {
        let preview = ShareInvite.preview(url: invite.url, message: invite.message)
        let link = ShareLinkItemSource(
            url: invite.url, title: preview.title, image: PreviewPicture.provider(preview.picture))
        self.activityItems = invite.message.map { [$0, link] } ?? [link]
    }

    func makeUIViewController(context: Context) -> UIActivityViewController {
        UIActivityViewController(activityItems: activityItems, applicationActivities: nil)
    }

    func updateUIViewController(_ uiViewController: UIActivityViewController, context: Context) {}
}

/// The Share… row's payload: the room's link (a solved room's share link once it is solved),
/// and the words that go with it (nil while the room invites; ShareInvite.message once solved).
struct ShareInvitePayload: Equatable {
    let url: URL
    let message: String?
}

/// The link as an activity item with its preview supplied: `title`, the app's icon, and `image`
/// when the link has a picture. The sheet's header draws it at once, and Messages sends it as it
/// is, a large card when there is an image.
final class ShareLinkItemSource: NSObject, UIActivityItemSource {
    let url: URL
    let title: String
    let image: NSItemProvider?

    init(url: URL, title: String, image: NSItemProvider?) {
        self.url = url
        self.title = title
        self.image = image
    }

    func activityViewControllerPlaceholderItem(_ controller: UIActivityViewController) -> Any {
        url
    }

    func activityViewController(
        _ controller: UIActivityViewController, itemForActivityType type: UIActivity.ActivityType?
    ) -> Any? {
        url
    }

    func activityViewControllerLinkMetadata(_ controller: UIActivityViewController)
        -> LPLinkMetadata?
    {
        let metadata = LPLinkMetadata()
        metadata.originalURL = url
        metadata.url = url
        metadata.title = title
        if let icon = AppIconImage.current() {
            metadata.iconProvider = NSItemProvider(object: icon)
        }
        metadata.imageProvider = image
        return metadata
    }
}

/// A preview's picture (ShareLinkPreview.Picture) as LinkPresentation takes it. The invite's is
/// the bundled InvitePreview asset, the web's og-invite.jpg. A solve's card is the picture its
/// share link's own page shows (`/s/{token}/card.png`, the landscape card the server renders for
/// link previews), loaded only when the preview asks. Off the main actor: the load runs on
/// whatever thread LinkPresentation and URLSession call it on.
nonisolated enum PreviewPicture {
    static func provider(_ picture: ShareLinkPreview.Picture) -> NSItemProvider? {
        switch picture {
        case .none:
            return nil
        case .invite:
            return UIImage(named: ShareLinkPreview.invitePicture).map {
                NSItemProvider(object: $0)
            }
        case .card(let card):
            let provider = NSItemProvider()
            provider.registerObject(ofClass: UIImage.self, visibility: .all) { @Sendable done in
                let task = URLSession.shared.dataTask(with: card) {
                    @Sendable data, response, error in
                    let ok = (response as? HTTPURLResponse)?.statusCode == 200
                    if ok, let data, let image = UIImage(data: data) {
                        done(image, nil)
                    } else {
                        done(nil, error ?? URLError(.badServerResponse))
                    }
                }
                task.resume()
                return task.progress
            }
            return provider
        }
    }
}

/// The icon the home screen shows for the app right now, the chosen alternate icon included,
/// as a picture for a link preview's icon.
enum AppIconImage {
    static func current() -> UIImage? {
        if let alternate = UIApplication.shared.alternateIconName,
            let image = UIImage(named: alternate)
        {
            return image
        }
        let icons = Bundle.main.object(forInfoDictionaryKey: "CFBundleIcons") as? [String: Any]
        let primary = icons?["CFBundlePrimaryIcon"] as? [String: Any]
        let name =
            (primary?["CFBundleIconFiles"] as? [String])?.last
            ?? primary?["CFBundleIconName"] as? String
        return name.flatMap { UIImage(named: $0) }
    }
}

/// The completion share card's presented payload (Wave 14.5): the SERVER-rendered card
/// image and the minted share URL, the two activity items the sheet carries, plus the
/// optional puzzle title for the mail subject. Identifiable so `.sheet(item:)` re-presents
/// on a fresh mint rather than reusing a stale controller.
struct ShareCardPayload: Identifiable {
    let id = UUID()
    let image: UIImage
    let url: URL
    /// The puzzle title (GameView.puzzleTitle), used as the subject line where a share
    /// target has one (mail); nil when the document carried no title.
    let subject: String?
}

/// Supplies the share URL as an activity item and the puzzle title as the whole share's
/// subject (a plain [image, url] array cannot carry a subject; UIActivityItemSource can).
/// The image is a separate item, so a photo-shaped target takes the card and a link-shaped
/// one takes the URL.
final class ShareCardURLItemSource: NSObject, UIActivityItemSource {
    let url: URL
    let subject: String?

    init(url: URL, subject: String?) {
        self.url = url
        self.subject = subject
    }

    func activityViewControllerPlaceholderItem(_ controller: UIActivityViewController) -> Any {
        url
    }

    func activityViewController(
        _ controller: UIActivityViewController, itemForActivityType type: UIActivity.ActivityType?
    ) -> Any? {
        url
    }

    func activityViewController(
        _ controller: UIActivityViewController, subjectForActivityType type: UIActivity.ActivityType?
    ) -> String {
        subject ?? ""
    }
}

extension View {
    /// Presents the system share sheet for `invite` whenever it is non-nil, clearing it on
    /// dismissal so a repeat tap on "Share…" re-presents rather than reusing a stale
    /// controller.
    func shareInviteSheet(invite: Binding<ShareInvitePayload?>) -> some View {
        sheet(
            isPresented: Binding(
                get: { invite.wrappedValue != nil },
                set: { presented in if !presented { invite.wrappedValue = nil } })
        ) {
            if let payload = invite.wrappedValue {
                ShareSheet(invite: payload)
            }
        }
    }

    /// Presents the completion share card sheet for a minted payload (the image plus the
    /// share URL, subject-tagged with the title). `.sheet(item:)` clears the payload on
    /// dismissal, so a canceled sheet leaves no stale controller and a fresh mint
    /// re-presents. Canceling the sheet is not a failure (the user simply chose not to
    /// share), so nothing is reported back on dismiss.
    func shareCardSheet(payload: Binding<ShareCardPayload?>) -> some View {
        sheet(item: payload) { card in
            ShareSheet(activityItems: [
                card.image,
                ShareCardURLItemSource(url: card.url, subject: card.subject),
            ])
        }
    }
}
