// Everything the floor is drawn with, compiled on the phone from FloorShaders, once for every floor there is. What a
// floor cannot do without is made first and all at once. The rest is only finish, comes after, and is done without
// where it cannot be made.

#if canImport(Metal)
    import Foundation
    import Metal
    import OSLog

    /// What was done on the way to the first frame, and how long each step took: for a debug build to show, and
    /// for the phone's own log.
    final class FloorSteps: @unchecked Sendable {
        struct Step: Equatable, Sendable {
            let name: String
            let seconds: Double
            /// Why it could not be done.
            let error: String?
        }
        private let lock = NSLock()
        private var all: [Step] = []
        private static let log = Logger(subsystem: "CrossyUI", category: "floor")

        func add(_ name: String, since: Date, error: (any Error)? = nil) {
            let step = Step(name: name, seconds: Date().timeIntervalSince(since), error: error.map { String(describing: $0) })
            lock.lock()
            all.append(step)
            lock.unlock()
            if let why = step.error { Self.log.error("\(name, privacy: .public): \(why, privacy: .public)") }
        }
        var steps: [Step] {
            lock.lock()
            defer { lock.unlock() }
            return all
        }
    }

    @MainActor
    final class FloorKit {
        enum Wrong: Error, Equatable {
            /// The shaders have no function of this name.
            case noFunction(String)
        }
        nonisolated static let format = MTLPixelFormat.bgra8Unorm
        nonisolated static let samples = 4

        /// Made and handed over once, so that no two threads ever have it.
        private struct Made: @unchecked Sendable {
            let name: String
            var drawn: (any MTLRenderPipelineState)?
            var painted: (any MTLComputePipelineState)?
        }
        private struct Library: @unchecked Sendable { let library: any MTLLibrary }

        /// How a pipeline draws: its fragment function is its name's, its vertex function `vertex`'s.
        private struct Recipe: Sendable {
            let name: String
            var vertex: String?
            /// Its fragment function is this one's, where that is another.
            var fragment: String?
            /// What is under what it draws shows through. `.one` adds to that instead.
            var over: MTLBlendFactor?
            var format = FloorKit.format
            var samples = FloorKit.samples
            var hasDepth = true
            /// It is only in the way of what comes after, and is not seen.
            var isSeen = true
        }
        private nonisolated static let needed = [
            Recipe(name: "ground", vertex: "page"), Recipe(name: "shade", vertex: "shade", over: .oneMinusSourceAlpha),
            Recipe(name: "slab", vertex: "slab"), Recipe(name: "solid", vertex: "solid"),
            Recipe(name: "thrown", vertex: "thrown", over: .oneMinusSourceAlpha),
            Recipe(name: "figure", vertex: "figure", over: .oneMinusSourceAlpha), Recipe(name: "copy", vertex: "page"),
            Recipe(name: "gem", vertex: "gem"), Recipe(name: "field"), Recipe(name: "blocks"),
        ]
        /// The crystal's shoulder drawn finer, the light and shade it throws on the floor, and what is on the back of a
        /// puzzle, which is the clay alone without; and air hockey, which there is none of without.
        private nonisolated static let finish = [
            Recipe(name: "edge", vertex: "gem"),
            Recipe(name: "caustic", vertex: "caustic", over: .one, format: .rgba16Float, hasDepth: false),
            Recipe(name: "kept", vertex: "page", over: .one, format: .rgba16Float, hasDepth: false),
            Recipe(name: "soft", vertex: "page", format: .rgba16Float, samples: 1, hasDepth: false),
            Recipe(name: "under", vertex: "under", samples: 1, hasDepth: false),
            Recipe(name: "plate", vertex: "plate", over: .oneMinusSourceAlpha),
            Recipe(name: "ice", vertex: "ice", over: .oneMinusSourceAlpha), Recipe(name: "lid", vertex: "ice", isSeen: false),
            Recipe(name: "veil", vertex: "page", over: .oneMinusSourceAlpha), Recipe(name: "wall", vertex: "wall", fragment: "solid"),
        ]

        let steps = FloorSteps()
        private(set) var drawn: [String: any MTLRenderPipelineState] = [:]
        private(set) var painted: [String: any MTLComputePipelineState] = [:]
        private var needs: Task<Library, any Error>!
        private var whole: Task<Void, Never>!

        /// The one kit of each device.
        private static var kits: [ObjectIdentifier: FloorKit] = [:]
        static func shared(_ device: any MTLDevice) -> FloorKit {
            if let kit = kits[ObjectIdentifier(device)] { return kit }
            let kit = FloorKit(device, source: FloorShaders.source)
            kits[ObjectIdentifier(device)] = kit
            return kit
        }
        /// So that the next is made from nothing.
        static func forget(_ device: any MTLDevice) { kits[ObjectIdentifier(device)] = nil }

        /// `source` is another than the floor's own only in the tests.
        init(_ device: any MTLDevice, source: String) {
            let steps = steps
            needs = Task { [weak self] in
                let library = try await Self.library(device, source, steps)
                try await Self.make(Self.needed, device, library, steps) { self?.take($0) }
                return library
            }
            let needs = needs!
            whole = Task { [weak self] in
                guard let library = try? await needs.value else { return }
                for recipe in Self.finish {
                    try? await Self.make([recipe], device, library, steps) { self?.take($0) }
                }
            }
        }
        private func take(_ made: Made) {
            if let state = made.drawn { drawn[made.name] = state }
            if let state = made.painted { painted[made.name] = state }
        }

        /// Back when a floor can be drawn. It throws what kept one from being.
        func ready() async throws { _ = try await needs.value }
        /// Back when nothing more will come.
        func finished() async { await whole.value }
        /// Air hockey can be drawn: its ice, its wall and all that goes with them.
        var hasIce: Bool { ["ice", "lid", "veil", "wall"].allSatisfy { drawn[$0] != nil } }
        /// The light the crystal gathers can be drawn whole or not at all.
        var gathers: Bool { ["caustic", "kept", "soft"].allSatisfy { drawn[$0] != nil } }

        private nonisolated static func library(
            _ device: any MTLDevice, _ source: String, _ steps: FloorSteps
        ) async throws -> Library {
            var began = Date()
            do {
                let library = try await device.makeLibrary(source: source, options: nil)
                steps.add("library", since: began)
                return Library(library: library)
            } catch {
                steps.add("library", since: began, error: error)
            }
            // Read by the rules of the oldest system this runs on, by a compiler that is asked to do less.
            began = Date()
            let options = MTLCompileOptions()
            options.languageVersion = .version3_1
            options.optimizationLevel = .size
            do {
                let library = try await device.makeLibrary(source: source, options: options)
                steps.add("library, 3.1", since: began)
                return Library(library: library)
            } catch {
                steps.add("library, 3.1", since: began, error: error)
                throw error
            }
        }

        /// All of these at once. The first that cannot be made is thrown, once the rest are done.
        private static func make(
            _ recipes: [Recipe], _ device: any MTLDevice, _ library: Library, _ steps: FloorSteps, done: (Made) -> Void
        ) async throws {
            try await withThrowingTaskGroup(of: Result<Made, any Error>.self) { group in
                for recipe in recipes {
                    group.addTask {
                        let began = Date()
                        do {
                            let made = try await one(recipe, device, library.library)
                            steps.add(recipe.name, since: began)
                            return .success(made)
                        } catch {
                            steps.add(recipe.name, since: began, error: error)
                            return .failure(error)
                        }
                    }
                }
                var wrong: (any Error)?
                for try await result in group {
                    switch result {
                    case .success(let made): done(made)
                    case .failure(let error): wrong = wrong ?? error
                    }
                }
                if let wrong { throw wrong }
            }
        }
        private nonisolated static func one(
            _ recipe: Recipe, _ device: any MTLDevice, _ library: any MTLLibrary
        ) async throws -> Made {
            func function(_ name: String) throws -> any MTLFunction {
                guard let made = library.makeFunction(name: name) else { throw Wrong.noFunction(name) }
                return made
            }
            guard let vertex = recipe.vertex else {
                let state = try await device.makeComputePipelineState(function: function("\(recipe.name)_k"))
                return Made(name: recipe.name, painted: state)
            }
            let how = MTLRenderPipelineDescriptor()
            how.label = recipe.name
            how.vertexFunction = try function("\(vertex)_v")
            how.fragmentFunction = try function("\(recipe.fragment ?? recipe.name)_f")
            how.rasterSampleCount = recipe.samples
            let colour = how.colorAttachments[0]!
            colour.pixelFormat = recipe.format
            if !recipe.isSeen { colour.writeMask = [] }
            if recipe.hasDepth { how.depthAttachmentPixelFormat = .depth32Float }
            if let over = recipe.over {
                colour.isBlendingEnabled = true
                (colour.sourceRGBBlendFactor, colour.sourceAlphaBlendFactor) = (.one, .one)
                (colour.destinationRGBBlendFactor, colour.destinationAlphaBlendFactor) = (over, over)
            }
            return Made(name: recipe.name, drawn: try await device.makeRenderPipelineState(descriptor: how))
        }
    }
#endif
