import AVFoundation
import UIKit

final class ScannerController: UIViewController, AVCaptureMetadataOutputObjectsDelegate {
    private let session = AVCaptureSession()
    private let queue = DispatchQueue(label: "dev.cenkcey.lovye.scanner")
    private let hint = UILabel()
    private var preview: AVCaptureVideoPreviewLayer?
    private var rotation: AVCaptureDevice.RotationCoordinator?
    private var finish: ((String?) -> Void)?

    init(finish: @escaping (String?) -> Void) {
        self.finish = finish
        super.init(nibName: nil, bundle: nil)
    }

    @available(*, unavailable)
    required init?(coder: NSCoder) { fatalError("init(coder:) is not supported") }

    override var supportedInterfaceOrientations: UIInterfaceOrientationMask { .landscape }

    override func viewDidLoad() {
        super.viewDidLoad()
        view.backgroundColor = UIColor(red: 0x0C / 255, green: 0x24 / 255, blue: 0x26 / 255, alpha: 1)

        hint.text = "Bilgisayardaki kodu çerçeveye al"
        hint.textColor = .white
        hint.numberOfLines = 0
        hint.textAlignment = .center
        hint.font = .preferredFont(forTextStyle: .headline)
        hint.translatesAutoresizingMaskIntoConstraints = false
        view.addSubview(hint)
        NSLayoutConstraint.activate([
            hint.leadingAnchor.constraint(equalTo: view.leadingAnchor, constant: 32),
            hint.trailingAnchor.constraint(equalTo: view.trailingAnchor, constant: -32),
            hint.bottomAnchor.constraint(equalTo: view.safeAreaLayoutGuide.bottomAnchor, constant: -40),
        ])
        Task { await start() }
    }

    override func viewDidLayoutSubviews() {
        super.viewDidLayoutSubviews()
        preview?.frame = view.bounds
        level()
    }

    private func level() {
        guard let angle = rotation?.videoRotationAngleForHorizonLevelPreview else { return }
        if let connection = preview?.connection, connection.isVideoRotationAngleSupported(angle) {
            connection.videoRotationAngle = angle
        }
    }

    override func viewDidDisappear(_ animated: Bool) {
        super.viewDidDisappear(animated)
        let session = session
        queue.async { session.stopRunning() }
        report(nil)
    }

    private func start() async {
        guard await AVCaptureDevice.requestAccess(for: .video) else {
            hint.text = "Kamera izni kapalı. Ayarlar, Lövye bölümünden kameraya izin ver."
            return
        }
        guard
            let camera = AVCaptureDevice.default(for: .video),
            let input = try? AVCaptureDeviceInput(device: camera),
            session.canAddInput(input)
        else {
            hint.text = "Kamera açılamadı."
            return
        }
        let output = AVCaptureMetadataOutput()
        session.addInput(input)
        guard session.canAddOutput(output) else { return }
        session.addOutput(output)
        output.setMetadataObjectsDelegate(self, queue: .main)
        output.metadataObjectTypes = [.qr]

        let layer = AVCaptureVideoPreviewLayer(session: session)
        layer.videoGravity = .resizeAspectFill
        layer.frame = view.bounds
        view.layer.insertSublayer(layer, at: 0)
        preview = layer
        rotation = AVCaptureDevice.RotationCoordinator(device: camera, previewLayer: layer)
        level()
        let session = session
        queue.async { session.startRunning() }
    }

    func metadataOutput(
        _ output: AVCaptureMetadataOutput,
        didOutput objects: [AVMetadataObject],
        from connection: AVCaptureConnection
    ) {
        guard
            let code = (objects.first as? AVMetadataMachineReadableCodeObject)?.stringValue,
            code.hasPrefix("lovye://")
        else { return }
        report(code)
        dismiss(animated: true)
    }

    private func report(_ code: String?) {
        finish?(code)
        finish = nil
    }
}
