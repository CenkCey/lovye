import LocalAuthentication
import OSLog
import UIKit
import WebKit

@MainActor
final class Shell: NSObject, WKScriptMessageHandlerWithReply {
    weak var presenter: HandheldController?

    private let logger = Logger(subsystem: "dev.cenkcey.lovye", category: "web")
    private let vault = Vault()
    private let downloads = Downloads()
    private let selection = UISelectionFeedbackGenerator()
    private let light = UIImpactFeedbackGenerator(style: .light)
    private let rigid = UIImpactFeedbackGenerator(style: .rigid)
    private let notification = UINotificationFeedbackGenerator()

    func userContentController(
        _ controller: WKUserContentController,
        didReceive message: WKScriptMessage
    ) async -> (Any?, String?) {
        guard let body = message.body as? [String: Any], let name = body["name"] as? String else {
            return (nil, "Geçersiz istek.")
        }
        do {
            return (try await handle(name, body) ?? NSNull(), nil)
        } catch {
            return (nil, error.localizedDescription)
        }
    }

    private func handle(_ name: String, _ body: [String: Any]) async throws -> Any? {
        func text(_ key: String) -> String { body[key] as? String ?? "" }

        switch name {
        case "feel":
            feel(text("kind"))
        case "read":
            return try vault.read(text("key"))
        case "write":
            try vault.write(body["value"] as? String, for: text("key"))
        case "link":
            return presenter?.takeLink()
        case "log":
            logger.error("\(text("text"), privacy: .public)")
        case "device":
            return UIDevice.current.name
        case "unlock":
            return await unlock()
        case "scan":
            return await scan()
        case "clipboard.read":
            return UIPasteboard.general.string ?? ""
        case "clipboard.write":
            UIPasteboard.general.string = text("text")
        case "file.begin":
            return try downloads.begin(named: text("file"))
        case "file.add":
            try downloads.add(text("data"), to: text("id"))
        case "file.share":
            share(try downloads.finish(text("id")))
        case "file.cancel":
            downloads.cancel(text("id"))
        default:
            throw ShellError.unknown
        }
        return nil
    }

    private func feel(_ kind: String) {
        switch kind {
        case "tick":
            selection.selectionChanged()
            selection.prepare()
        case "press":
            light.impactOccurred()
        case "detent":
            rigid.impactOccurred()
            rigid.prepare()
        case "success":
            notification.notificationOccurred(.success)
        default:
            notification.notificationOccurred(.warning)
        }
    }

    private func unlock() async -> Bool {
        let context = LAContext()
        let reason = "Bilgisayarının kumandasını açmak için"
        return (try? await context.evaluatePolicy(.deviceOwnerAuthentication, localizedReason: reason)) ?? false
    }

    private func scan() async -> String? {
        guard let presenter, presenter.presentedViewController == nil else { return nil }
        return await withCheckedContinuation { continuation in
            presenter.present(ScannerController { continuation.resume(returning: $0) }, animated: true)
        }
    }

    private func share(_ file: URL) {
        guard let presenter else { return }
        let sheet = UIActivityViewController(activityItems: [file], applicationActivities: nil)
        sheet.popoverPresentationController?.sourceView = presenter.view
        sheet.completionWithItemsHandler = { [downloads] _, _, _, _ in downloads.discard(file) }
        presenter.present(sheet, animated: true)
    }
}

enum ShellError: LocalizedError {
    case unknown
    case transfer
    case keychain(OSStatus)

    var errorDescription: String? {
        switch self {
        case .unknown: "Bilinmeyen istek."
        case .transfer: "Dosya telefona yazılamadı."
        case .keychain(let status): "Anahtar zinciri hatası (\(status))."
        }
    }
}
