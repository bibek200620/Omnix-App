import Foundation
import Observation
import OmuxSessions
import Security

@MainActor @Observable
final class MobileConnection {
    enum State {
        case disconnected, connecting, connected
    }

    var pairingLink: String
    private(set) var state: State = .disconnected
    private(set) var terminals: [TerminalSessionInfo] = []
    private(set) var screen: TerminalSnapshot?
    private(set) var confirmationCode: String?
    private(set) var isViewOnly = true
    private(set) var outputError: String?
    private(set) var sending = false
    private(set) var connectionError: String?
    private(set) var inputError: String?
    private(set) var remembersMac: Bool

    @ObservationIgnored private let client = RemoteTerminalClient()
    @ObservationIgnored private var refreshTask: Task<Void, Never>?
    @ObservationIgnored private var generation = UUID()
    @ObservationIgnored private(set) var selected: UUID?
    @ObservationIgnored private var inputRequest: UUID?
    @ObservationIgnored private var deviceID: String?
    @ObservationIgnored private var drafts: [DraftKey: String] = [:]

    private struct DraftKey: Hashable {
        let device: String
        let session: UUID
    }

    init() {
        let saved = PairingKeychain.load()
        pairingLink = saved ?? ""
        remembersMac = saved != nil
        client.onDisconnect = { [weak self] error in
            if self?.state == .connected { self?.reset(error: error.localizedDescription) }
        }
    }

    func connect() {
        guard state == .disconnected else { return }
        guard let pairing = try? SessionPairing(link: pairingLink) else {
            connectionError = RemoteSessionError.invalidPairing.localizedDescription
            return
        }
        state = .connecting
        connectionError = nil
        let attempt = generation
        refreshTask = Task { [weak self, client] in
            do {
                let credential = try await client.connect(to: pairing) { [weak self] code in
                    guard self?.generation == attempt else { return }
                    self?.confirmationCode = code
                }
                guard self?.generation == attempt else { return }
                self?.confirmationCode = nil
                self?.isViewOnly = client.isViewOnly
                guard let self, generation == attempt, !Task.isCancelled else { return }
                deviceID = credential.pairingFingerprint
                pairingLink = credential.link
                if PairingKeychain.save(credential.link) { remembersMac = true }
                while !Task.isCancelled, generation == attempt {
                    try await refresh(on: attempt)
                    try await Task.sleep(for: .milliseconds(750))
                }
            } catch {
                guard let self, generation == attempt, !Task.isCancelled else { return }
                reset(error: error.localizedDescription)
            }
        }
    }

    func reconnectToSavedMac() {
        guard state == .disconnected, let saved = PairingKeychain.load(),
              let pairing = try? SessionPairing(link: saved), !pairing.isInvitation else { return }
        pairingLink = saved
        remembersMac = true
        connect()
    }

    func disconnect() {
        reset(error: nil)
    }

    func resetAccount() {
        disconnect()
        drafts.removeAll()
    }

    func forgetMac() {
        guard state == .disconnected else { return }
        if PairingKeychain.remove() {
            drafts.removeAll()
            pairingLink = ""
            remembersMac = false
            connectionError = nil
        } else {
            connectionError = "The saved pairing could not be removed."
        }
    }

    func select(_ id: UUID?) {
        guard selected != id else { return }
        selected = id
        screen = nil
        outputError = nil
        inputError = nil
    }

    func draft(for id: UUID) -> String {
        guard let deviceID else { return "" }
        return drafts[DraftKey(device: deviceID, session: id)] ?? ""
    }

    func updateDraft(_ text: String, for id: UUID) {
        guard let deviceID, selected == id else { return }
        drafts[DraftKey(device: deviceID, session: id)] = text.isEmpty ? nil : text
    }

    func send(_ bytes: Data, to id: UUID, approval: UUID? = nil) async -> Bool {
        guard state == .connected, !isViewOnly, selected == id, !sending,
              let terminal = terminals.first(where: { $0.id == id && $0.isRunning }),
              !terminal.needsMacReview else { return false }
        if let approval {
            guard terminal.canApproveCodexPermission == true, terminal.attentionID == approval,
                  screen?.session.canApproveCodexPermission == true, screen?.session.attentionID == approval else { return false }
        } else if terminal.codexAction == "permission" {
            return false
        }

        let request = UUID()
        inputRequest = request
        sending = true
        inputError = nil
        defer {
            if inputRequest == request {
                sending = false
                inputRequest = nil
            }
        }
        do {
            try await client.send(bytes, to: id, attention: approval)
            return inputRequest == request
        } catch {
            if inputRequest == request, selected == id {
                if case RemoteSessionError.rejected(let reason) = error {
                    inputError = reason
                } else {
                    inputError = "Delivery could not be confirmed. Check the terminal before retrying."
                }
            }
            return false
        }
    }

    private func refresh(on attempt: UUID) async throws {
        let sessions = try await client.sessions()
        guard generation == attempt else { return }
        terminals = sessions
        state = .connected
        guard let id = selected, let terminal = sessions.first(where: { $0.id == id }) else {
            screen = nil
            outputError = nil
            return
        }
        if terminal.needsMacReview {
            screen = nil
            outputError = "Review this request in Omux on your Mac."
            return
        }
        do {
            let snapshot = try await client.screen(for: id)
            guard generation == attempt, selected == id else { return }
            screen = snapshot
            outputError = nil
        } catch RemoteSessionError.rejected(let message) {
            guard generation == attempt, selected == id else { return }
            screen = nil
            outputError = message
        }
    }

    private func reset(error: String?) {
        generation = UUID()
        refreshTask?.cancel()
        refreshTask = nil
        client.disconnect()
        select(nil)
        terminals = []
        sending = false
        inputRequest = nil
        deviceID = nil
        confirmationCode = nil
        isViewOnly = true
        state = .disconnected
        connectionError = error
    }
}

private enum PairingKeychain {
    private static var query: [String: Any] {
        [
            kSecClass as String: kSecClassGenericPassword,
            kSecAttrService as String: "app.omux.mobile",
            kSecAttrAccount as String: "paired-mac"
        ]
    }

    static func load() -> String? {
        var request = query
        request[kSecReturnData as String] = true
        var result: CFTypeRef?
        guard SecItemCopyMatching(request as CFDictionary, &result) == errSecSuccess,
              let data = result as? Data else { return nil }
        return String(data: data, encoding: .utf8)
    }

    static func save(_ link: String) -> Bool {
        let data = Data(link.utf8)
        let update = [kSecValueData as String: data]
        let status = SecItemUpdate(query as CFDictionary, update as CFDictionary)
        if status == errSecSuccess { return true }
        guard status == errSecItemNotFound else { return false }

        var item = query
        item[kSecValueData as String] = data
        item[kSecAttrAccessible as String] = kSecAttrAccessibleWhenUnlockedThisDeviceOnly
        return SecItemAdd(item as CFDictionary, nil) == errSecSuccess
    }

    static func remove() -> Bool {
        let status = SecItemDelete(query as CFDictionary)
        return status == errSecSuccess || status == errSecItemNotFound
    }
}
