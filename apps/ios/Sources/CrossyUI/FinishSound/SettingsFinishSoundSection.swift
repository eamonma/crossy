// The switch for the sound of a finished puzzle, on the Settings root (design/settings/UX.md, "Sound"). One switch
// in a group of its own, in place, as Live Activity is. Turning it on plays the piece once, softly, so people know
// what they turned on.

import CrossyCopy
import CrossyFinishSound
import SwiftUI

@available(iOS 17.0, macOS 14.0, *)
struct SettingsFinishSoundSection: View {
    let g: SettingsGround
    @AppStorage(FinishSoundPreference.key) private var isOn = FinishSoundPreference.defaultValue
    @State private var speaker = FinishSpeaker()

    /// A puzzle with no black square, whose tune is the same upside down.
    private static let plain = FinishGrid(cols: 5, rows: 5, blocks: [])
    private static let softly: Float = 0.4
    /// The files are read with this press.
    private static let within = 2.0

    var body: some View {
        Section {
            Toggle(isOn: $isOn) {
                VStack(alignment: .leading, spacing: 2) {
                    Text(verbatim: Copy.settings.sound.finish.title)
                        .foregroundStyle(g.ink)
                    Text(verbatim: isOn ? Copy.settings.sound.finish.on : Copy.settings.sound.finish.off)
                        .font(.footnote)
                        .foregroundStyle(g.explanation)
                        .fixedSize(horizontal: false, vertical: true)
                }
            }
            .toggleStyle(.ink)
            .onChange(of: isOn) { _, on in
                if on { speaker.play(Self.plain, loud: Self.softly, within: Self.within) } else { speaker.stop() }
            }
            .onDisappear { speaker.stop() }
            .settingsRow(g)
            .listRowInsets(EdgeInsets(top: 11, leading: 16, bottom: 12, trailing: 16))
        } footer: {
            SettingsFooter(text: Copy.settings.sound.deviceFooter, g: g)
        }
    }
}
