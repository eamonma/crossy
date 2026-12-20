//
//  CameraScan.swift
//  Crossy
//
//  The camera half of the camera sheet, Join a room's and Show on a TV's (AD-2:
//  AVFoundation stays in the app target; CrossyUI renders the verdict and the
//  chrome). Three pieces: the authority that resolves whether scanning can
//  happen at all, the UIViewRepresentable that runs one capture session with a
//  QR metadata output, emitting raw payloads for the sheet's intake (InviteScan
//  and ScreenCode digest them), and the CodeCamera that hands both to CrossyUI.
//
//  The sheet's model decides the zoom and the focus (CodeZoom); this file carries
//  them to the lens. The camera is the phone's best zooming one: a virtual
//  multi-camera where there is one, so 2x and past are the telephoto lens where
//  the phone has it, and the sheet's 1x is always the wide lens's own picture.
//

import AVFoundation
import CrossyUI
import SwiftUI
import UIKit

extension CodeCamera {
    /// The rear camera reading QR codes, asking for it the first time (the simulator has none
    /// and resolves refused, so the sheet is its squares alone), with the way to this app's
    /// page in Settings, where a refused camera is turned back on.
    @MainActor
    static var rear: CodeCamera {
        CodeCamera(
            authority: { await CameraScanAuthority.resolve() },
            view: { feed in AnyView(CameraScanView(feed: feed)) },
            openSettings: {
                guard let url = URL(string: UIApplication.openSettingsURLString) else { return }
                UIApplication.shared.open(url)
            })
    }

    /// The camera a launch line asks for: a debug build's stand-in (-demoCamera), else the rear
    /// camera.
    @MainActor
    static var launch: CodeCamera {
        #if DEBUG
            if let standIn = CodeCameraStandIn.requested(ProcessInfo.processInfo.arguments) {
                return standIn
            }
        #endif
        return .rear
    }
}

/// Whether this device can scan right now: a rear camera exists and the person
/// allowed it (asking first when the question was never put). The sheet's model
/// maps the verdict to its standing (CodeCameraStanding); the simulator has no
/// camera and resolves false, landing the sheet on its squares alone.
enum CameraScanAuthority {
    static func resolve() async -> Bool {
        guard
            AVCaptureDevice.default(.builtInWideAngleCamera, for: .video, position: .back)
                != nil
        else { return false }
        switch AVCaptureDevice.authorizationStatus(for: .video) {
        case .authorized:
            return true
        case .notDetermined:
            return await AVCaptureDevice.requestAccess(for: .video)
        case .denied, .restricted:
            return false
        @unknown default:
            return false
        }
    }
}

/// The back camera that zooms best: a virtual device over every lens the phone has,
/// so it moves to the telephoto at that lens's own factor and to the ultra wide
/// when a code is too close for the wide lens to focus. The wide lens alone where
/// there is no other.
enum CameraScanLens {
    static func best() -> AVCaptureDevice? {
        let kinds: [AVCaptureDevice.DeviceType] = [
            .builtInTripleCamera, .builtInDualWideCamera, .builtInDualCamera,
            .builtInWideAngleCamera,
        ]
        for kind in kinds {
            if let device = AVCaptureDevice.default(kind, for: .video, position: .back) {
                return device
            }
        }
        return nil
    }

    /// The device's zoom factor that is the wide lens's own picture, the sheet's 1x.
    /// A virtual device that starts on the ultra wide reaches the wide lens at its
    /// first switch-over factor (2 on every iPhone so far); any other starts on it.
    static func wide(_ device: AVCaptureDevice) -> CGFloat {
        guard device.constituentDevices.first?.deviceType == .builtInUltraWideCamera,
            let first = device.virtualDeviceSwitchOverVideoZoomFactors.first
        else { return 1 }
        return CGFloat(truncating: first)
    }
}

/// One capture session filling its bounds (aspect-fill, the viewport clips),
/// reading QR codes only. Payloads are throttled (the same code lingering in
/// frame emits once a second at most) and delivered on the main queue; the
/// screen's ingest owns dedupe against attempts, this layer only stops the
/// firehose. The zoom and the focus the sheet asks for are carried to the lens.
struct CameraScanView: UIViewRepresentable {
    let feed: CodeCameraFeed

    func makeCoordinator() -> Coordinator {
        Coordinator(feed: feed)
    }

    func makeUIView(context: Context) -> PreviewView {
        let view = PreviewView()
        context.coordinator.attach(to: view)
        return view
    }

    func updateUIView(_ uiView: PreviewView, context: Context) {
        context.coordinator.feed = feed
        context.coordinator.zoom(to: feed.zoom, ramp: feed.ramp)
        context.coordinator.focus(feed.focus, in: uiView)
    }

    static func dismantleUIView(_ uiView: PreviewView, coordinator: Coordinator) {
        coordinator.stop()
    }

    /// The preview layer IS the view's backing layer, so it tracks bounds through
    /// the viewport's resize (full window to compact strip) without a layout
    /// observer, and the session stays live the whole way.
    final class PreviewView: UIView {
        override class var layerClass: AnyClass { AVCaptureVideoPreviewLayer.self }
        var previewLayer: AVCaptureVideoPreviewLayer {
            layer as! AVCaptureVideoPreviewLayer
        }
    }

    /// Session lifecycle and the metadata delegate, confined to one serial queue
    /// (start/stop/configure block, so none of it runs on main).
    final class Coordinator: NSObject, AVCaptureMetadataOutputObjectsDelegate,
        @unchecked Sendable
    {
        /// The sheet's latest feed; read and written on main only.
        var feed: CodeCameraFeed
        private let session = AVCaptureSession()
        private let queue = DispatchQueue(label: "crossy.join.scan")
        private var lastPayload: String?
        private var lastEmit = Date.distantPast
        /// The lens, once configured; touched on `queue` only.
        private var device: AVCaptureDevice?
        private var wide: CGFloat = 1
        /// What was last carried to the lens, on main, so a redraw that changes
        /// neither carries nothing.
        private var zoomed: Double = 1
        private var focused: CodeFocus?

        init(feed: CodeCameraFeed) {
            self.feed = feed
        }

        func attach(to view: PreviewView) {
            view.previewLayer.session = session
            view.previewLayer.videoGravity = .resizeAspectFill
            queue.async {
                self.configureIfNeeded()
                if !self.session.isRunning {
                    self.session.startRunning()
                }
            }
        }

        func stop() {
            queue.async {
                if self.session.isRunning {
                    self.session.stopRunning()
                }
            }
        }

        private func configureIfNeeded() {
            guard session.inputs.isEmpty,
                let device = CameraScanLens.best(),
                let input = try? AVCaptureDeviceInput(device: device),
                session.canAddInput(input)
            else { return }
            session.beginConfiguration()
            session.addInput(input)
            self.device = device
            wide = CameraScanLens.wide(device)
            // The sheet opens at 1x, the wide lens, focusing and metering by itself.
            if (try? device.lockForConfiguration()) != nil {
                device.videoZoomFactor = clampedZoom(wide, on: device)
                Self.findByItself(device)
                device.unlockForConfiguration()
            }
            let reach = Double(device.maxAvailableVideoZoomFactor / wide)
            DispatchQueue.main.async {
                self.feed.reach(reach)
            }
            let output = AVCaptureMetadataOutput()
            if session.canAddOutput(output) {
                session.addOutput(output)
                output.setMetadataObjectsDelegate(self, queue: queue)
                if output.availableMetadataObjectTypes.contains(.qr) {
                    output.metadataObjectTypes = [.qr]
                }
            }
            session.commitConfiguration()
        }

        // MARK: Zoom and focus

        /// Carry the sheet's factor to the lens: eased for a double-tap or a reader's
        /// step, at once for a pinch.
        func zoom(to factor: Double, ramp: Bool) {
            guard factor != zoomed else { return }
            zoomed = factor
            queue.async {
                guard let device = self.device,
                    (try? device.lockForConfiguration()) != nil
                else { return }
                defer { device.unlockForConfiguration() }
                let target = self.clampedZoom(CGFloat(factor) * self.wide, on: device)
                if ramp {
                    // The rate is in doublings a second: any jump takes about a quarter second.
                    let doublings = abs(log2(target / max(device.videoZoomFactor, 1)))
                    device.ramp(toVideoZoomFactor: target, withRate: Float(max(doublings, 0.5) * 4))
                } else {
                    device.cancelVideoZoomRamp()
                    device.videoZoomFactor = target
                }
            }
        }

        /// Focus and meter where a tap landed, once, held there until the sheet lets
        /// go; nil lets the lens find both by itself again. A bright TV in a dim room
        /// is metered on its own light.
        func focus(_ focus: CodeFocus?, in view: PreviewView) {
            guard focus != focused else { return }
            focused = focus
            // The tap's place in the preview's points, then in the sensor's own frame
            // (the preview layer knows the rotation and the aspect-fill crop).
            let point = focus.map { focus in
                view.previewLayer.captureDevicePointConverted(
                    fromLayerPoint: CGPoint(
                        x: focus.x * view.bounds.width, y: focus.y * view.bounds.height))
            }
            queue.async {
                guard let device = self.device,
                    (try? device.lockForConfiguration()) != nil
                else { return }
                defer { device.unlockForConfiguration() }
                guard let point else {
                    Self.findByItself(device)
                    return
                }
                if device.isFocusPointOfInterestSupported,
                    device.isFocusModeSupported(.autoFocus)
                {
                    device.focusPointOfInterest = point
                    device.focusMode = .autoFocus
                }
                if device.isExposurePointOfInterestSupported,
                    device.isExposureModeSupported(.autoExpose)
                {
                    device.exposurePointOfInterest = point
                    device.exposureMode = .autoExpose
                }
            }
        }

        /// Focus and exposure found continuously, on the middle of the picture. Called
        /// with the device locked.
        private static func findByItself(_ device: AVCaptureDevice) {
            let middle = CGPoint(x: 0.5, y: 0.5)
            if device.isFocusPointOfInterestSupported { device.focusPointOfInterest = middle }
            if device.isFocusModeSupported(.continuousAutoFocus) {
                device.focusMode = .continuousAutoFocus
            }
            if device.isExposurePointOfInterestSupported {
                device.exposurePointOfInterest = middle
            }
            if device.isExposureModeSupported(.continuousAutoExposure) {
                device.exposureMode = .continuousAutoExposure
            }
        }

        private func clampedZoom(_ factor: CGFloat, on device: AVCaptureDevice) -> CGFloat {
            min(device.maxAvailableVideoZoomFactor, max(device.minAvailableVideoZoomFactor, factor))
        }

        func metadataOutput(
            _ output: AVCaptureMetadataOutput,
            didOutput metadataObjects: [AVMetadataObject],
            from connection: AVCaptureConnection
        ) {
            guard
                let payload = metadataObjects
                    .compactMap({ $0 as? AVMetadataMachineReadableCodeObject })
                    .first(where: { $0.type == .qr })?
                    .stringValue
            else { return }
            let now = Date()
            if payload == lastPayload, now.timeIntervalSince(lastEmit) < 1.0 { return }
            lastPayload = payload
            lastEmit = now
            DispatchQueue.main.async {
                self.feed.intake(payload)
            }
        }
    }
}
