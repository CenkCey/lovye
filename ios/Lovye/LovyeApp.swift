import SwiftUI

@main
struct LovyeApp: App {
    var body: some Scene {
        WindowGroup {
            HandheldView()
                .ignoresSafeArea()
                .statusBarHidden()
                .persistentSystemOverlays(.hidden)
                .onOpenURL { HandheldController.shared.open($0) }
        }
    }
}

struct HandheldView: UIViewControllerRepresentable {
    func makeUIViewController(context: Context) -> HandheldController { .shared }
    func updateUIViewController(_ controller: HandheldController, context: Context) {}
}
