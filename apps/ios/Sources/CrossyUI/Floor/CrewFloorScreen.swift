// A crew's floor, opened from the crew's page: every puzzle they have solved, round their table, over the whole
// screen. Its places are there at once, and the colours come in as they are read.

/// What somebody goes to a crew's floor for.
public enum CrewFloorVisit: Hashable, Sendable {
    case puzzles
    /// This one, taken up in the glass.
    case puzzle(gameId: String)
    case hockey
}

#if os(iOS)
    import CrossyCopy
    import CrossyFloor
    import CrossyProtocol
    import SwiftUI

    public struct CrewFloorScreen: View {
        private let floor: CrewFloorModel
        private let crews: CrewsModel
        private let comesFor: CrewFloorVisit
        /// Into a solved puzzle's room, by its game and when it was solved.
        private let onSolved: (_ gameId: String, _ completedAt: String) -> Void
        @State private var laid: FloorLaid?
        @State private var showsTimes = false
        @Environment(\.gridGround) private var ground
        @Environment(\.dismiss) private var dismiss

        public init(
            crewId: String, crews: CrewsModel, comesFor: CrewFloorVisit = .puzzles,
            onSolved: @escaping (_ gameId: String, _ completedAt: String) -> Void
        ) {
            floor = crews.floor(of: crewId)
            self.crews = crews
            self.comesFor = comesFor
            self.onSolved = onSolved
        }

        private var crew: Crew? { crews.crew(floor.crewId) }
        /// The puzzle they came for, by its place, once its colours are there.
        private var takesUp: Int? {
            guard case .puzzle(let gameId) = comesFor else { return nil }
            return laid?.tiles.first { $0.value.face.gameId == gameId }.map { $0.key - 1 }
        }

        public var body: some View {
            let people = crew?.people ?? []
            let name = crew.map { CrewWords.name($0.brief, you: crews.you) } ?? ""
            FloorScreen(
                laid: laid, tiles: laid?.tiles ?? floor.tiles, words: FloorWords(people: people, you: crews.you),
                chairs: FloorChair.of(people, you: crews.you), ground: ground, name: name,
                onOpen: { onSolved($0.face.gameId, $0.completedAt) }, showsTimes: $showsTimes,
                hockey: FloorHockeyWay(keeps: crews.hockey, crewId: floor.crewId, isAsked: comesFor == .hockey),
                takesUp: takesUp
            )
            .navigationTitle(name)
            .task {
                await floor.look()
                await floor.fill()
            }
            // The last of them was taken out of the crew, and there is no floor to be on.
            .onChange(of: floor.isThere) { was, isThere in if was, !isThere { dismiss() } }
            .task(id: FloorKey(floor)) { laid = await FloorLaid.of(floor, known: laid?.plan) ?? laid }
        }
    }

    extension FloorLaid {
        /// The crew's puzzles as they are known now, worked out away from the main thread.
        @MainActor static func of(_ floor: CrewFloorModel, known: FloorPlan?) async -> FloorLaid? {
            guard let stones = floor.stones, !stones.isEmpty else { return nil }
            let tiles = floor.tiles
            let laid = await Task.detached { FloorLaid(stones: stones, tiles: tiles, known: known) }.value
            return Task.isCancelled ? nil : laid
        }
    }

    /// The way to the floor on the crew's page: a picture of it.
    struct CrewFloorWay: View {
        let floor: CrewFloorModel
        let chairs: [FloorChair]
        let action: () -> Void
        @State private var picture: CGImage?
        @State private var size = CGSize.zero
        @Environment(\.gridGround) private var ground
        @Environment(\.displayScale) private var scale

        private struct Wants: Equatable {
            let floor: FloorKey
            let chairs: [FloorChair]
            let ground: GridGround
            let size: CGSize
        }

        var body: some View {
            Button(action: action) {
                ZStack {
                    Color(rgb: ground.tokens.canvas)
                    if let picture {
                        Image(decorative: picture, scale: scale).resizable().aspectRatio(contentMode: .fill)
                            .transition(.opacity)
                    }
                }
                .frame(height: 216)
                .overlay(alignment: .bottomTrailing) {
                    Text(verbatim: Copy.crews.laid.see(count: floor.stones?.count ?? 0))
                        .font(.subheadline.weight(.semibold))
                        .padding(.horizontal, 14).padding(.vertical, 9)
                        .background(.regularMaterial, in: Capsule())
                        .padding(12)
                }
                .clipped()
                .contentShape(Rectangle())
                .onGeometryChange(for: CGSize.self) { $0.size } action: { size = $0 }
            }
            .buttonStyle(CrewPressStyle())
            .task(id: Wants(floor: FloorKey(floor), chairs: chairs, ground: ground, size: size)) {
                guard size.width > 0, let laid = await FloorLaid.of(floor, known: nil) else { return }
                let drawn = await FloorGlimpse.draw(
                    laid, chairs: chairs, look: FloorLook(ground), size: SIMD2(Float(size.width), Float(size.height)),
                    scale: Float(scale))
                if !Task.isCancelled, let drawn { withAnimation(.easeOut(duration: 0.3)) { picture = drawn } }
            }
        }
    }
#endif
