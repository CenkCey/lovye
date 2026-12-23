import UIKit
import WebKit

final class HandheldController: UIViewController, WKNavigationDelegate, WKUIDelegate {
    static let shared = HandheldController()

    private static let backdrop = UIColor(resource: .backdrop)
    private let shell = Shell()
    private var webView: WKWebView!
    private var pendingLink: String?
    private var isReady = false

    override var prefersStatusBarHidden: Bool { true }
    override var supportedInterfaceOrientations: UIInterfaceOrientationMask { .landscape }
    override var preferredScreenEdgesDeferringSystemGestures: UIRectEdge { .bottom }

    override func viewDidLoad() {
        super.viewDidLoad()
        view.backgroundColor = Self.backdrop

        let configuration = WKWebViewConfiguration()
        configuration.allowsInlineMediaPlayback = true
        configuration.mediaTypesRequiringUserActionForPlayback = []
        configuration.setURLSchemeHandler(BundleFiles(), forURLScheme: BundleFiles.scheme)
        configuration.userContentController.addScriptMessageHandler(shell, contentWorld: .page, name: "lovye")

        webView = HandheldWebView(frame: view.bounds, configuration: configuration)
        webView.autoresizingMask = [.flexibleWidth, .flexibleHeight]
        webView.navigationDelegate = self
        webView.uiDelegate = self
        webView.isOpaque = false
        webView.backgroundColor = Self.backdrop
        webView.scrollView.isScrollEnabled = false
        webView.scrollView.bounces = false
        webView.scrollView.contentInsetAdjustmentBehavior = .never
        #if DEBUG
        webView.isInspectable = true
        pendingLink = UserDefaults.standard.string(forKey: "pairLink")
        #endif
        view.addSubview(webView)
        shell.presenter = self
        load()

        NotificationCenter.default.addObserver(forName: UIApplication.didBecomeActiveNotification, object: nil, queue: .main) { _ in
            UIApplication.shared.isIdleTimerDisabled = true
        }
        NotificationCenter.default.addObserver(forName: UIDevice.orientationDidChangeNotification, object: nil, queue: .main) { [weak self] _ in
            DispatchQueue.main.asyncAfter(deadline: .now() + 0.4) { self?.tellIslandSide() }
        }
    }

    override func viewDidLayoutSubviews() {
        super.viewDidLayoutSubviews()
        tellIslandSide()
    }

    private func tellIslandSide() {
        guard let orientation = view.window?.windowScene?.effectiveGeometry.interfaceOrientation, orientation.isLandscape else { return }
        let side = orientation == .landscapeRight ? "left" : "right"
        webView.evaluateJavaScript("document.documentElement.dataset.island = '\(side)'")
    }

    func webView(_ webView: WKWebView, didFinish navigation: WKNavigation!) {
        tellIslandSide()
    }

    func open(_ url: URL) {
        guard url.scheme == "lovye" else { return }
        pendingLink = url.absoluteString
        if isReady { deliverLink() }
    }

    private func load() {
        isReady = false
        webView.load(URLRequest(url: URL(string: "\(BundleFiles.scheme)://app/index.html")!))
    }

    func takeLink() -> String? {
        isReady = true
        defer { pendingLink = nil }
        return pendingLink
    }

    private func deliverLink() {
        guard let link = takeLink() else { return }
        webView.callAsyncJavaScript("window.lovyeOpen(link)", arguments: ["link": link], in: nil, in: .page)
    }

    func webViewWebContentProcessDidTerminate(_ webView: WKWebView) {
        load()
    }

    func webView(
        _ webView: WKWebView,
        decidePolicyFor action: WKNavigationAction,
        decisionHandler: @escaping @MainActor (WKNavigationActionPolicy) -> Void
    ) {
        decisionHandler(action.request.url?.scheme == BundleFiles.scheme ? .allow : .cancel)
    }

    func webView(
        _ webView: WKWebView,
        runJavaScriptTextInputPanelWithPrompt prompt: String,
        defaultText: String?,
        initiatedByFrame frame: WKFrameInfo,
        completionHandler: @escaping @MainActor (String?) -> Void
    ) {
        let alert = UIAlertController(title: prompt, message: nil, preferredStyle: .alert)
        alert.addTextField { $0.text = defaultText }
        alert.addAction(UIAlertAction(title: "Vazgeç", style: .cancel) { _ in completionHandler(nil) })
        alert.addAction(UIAlertAction(title: "Tamam", style: .default) { _ in completionHandler(alert.textFields?.first?.text) })
        present(alert, animated: true)
    }
}

final class HandheldWebView: WKWebView {
    override var inputAccessoryView: UIView? { nil }
}
