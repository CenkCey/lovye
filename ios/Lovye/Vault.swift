import Foundation
import Security

struct Vault {
    private func query(_ key: String) -> [CFString: Any] {
        [kSecClass: kSecClassGenericPassword, kSecAttrService: "dev.cenkcey.lovye", kSecAttrAccount: key]
    }

    func read(_ key: String) throws -> String? {
        var request = query(key)
        request[kSecReturnData] = true
        var item: CFTypeRef?
        let status = SecItemCopyMatching(request as CFDictionary, &item)
        if status == errSecItemNotFound { return nil }
        guard status == errSecSuccess, let data = item as? Data else { throw ShellError.keychain(status) }
        return String(data: data, encoding: .utf8)
    }

    func write(_ value: String?, for key: String) throws {
        let removed = SecItemDelete(query(key) as CFDictionary)
        guard removed == errSecSuccess || removed == errSecItemNotFound else { throw ShellError.keychain(removed) }
        guard let value else { return }
        var item = query(key)
        item[kSecValueData] = Data(value.utf8)
        item[kSecAttrAccessible] = kSecAttrAccessibleWhenUnlockedThisDeviceOnly
        let status = SecItemAdd(item as CFDictionary, nil)
        guard status == errSecSuccess else { throw ShellError.keychain(status) }
    }
}
