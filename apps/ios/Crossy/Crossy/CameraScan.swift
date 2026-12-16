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
            view: { intake in AnyView(CameraScanView(onScan: intake)) },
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

/// One capture session filling its bounds (aspect-fill, the viewport clips),
/// reading QR codes only. Payloads are throttled — the same code lingering in
/// frame emits once a second at most — and delivered on the main queue; the
/// screen's ingest owns dedupe against attempts, this layer only stops the
/// firehose.
struct CameraScanView: UIViewRepresentable {
    let onScan: (String) -> Void

    func makeCoordinator() -> Coordinator {
        Coordinator(onScan: onScan)
    }

    func makeUIView(context: Context) -> PreviewView {
        let view = PreviewView()
        context.coordinator.attach(to: view)
        return view
    }

    func updateUIView(_ uiView: PreviewView, context: Context) {}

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
        private let onScan: (String) -> Void
        private let session = AVCaptureSession()
        private let queue = DispatchQueue(label: "crossy.join.scan")
        private var lastPayload: String?
        private var lastEmit = Date.distantPast

        init(onScan: @escaping (String) -> Void) {
            self.onScan = onScan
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
                let device = AVCaptureDevice.default(
                    .builtInWideAngleCamera, for: .video, position: .back),
                let input = try? AVCaptureDeviceInput(device: device),
                session.canAddInput(input)
            else { return }
            session.beginConfiguration()
            session.addInput(input)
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
                self.onScan(payload)
            }
        }
    }
}
