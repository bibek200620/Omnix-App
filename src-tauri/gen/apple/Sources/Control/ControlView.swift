import OmuxSessions
import SwiftUI
#if os(iOS)
import UIKit
#endif

private typealias ViewState<Value> = SwiftUI.State<Value>

private let controlAccent = Color(uiColor: UIColor { traits in
    traits.userInterfaceStyle == .dark
        ? UIColor(red: 205 / 255, green: 223 / 255, blue: 243 / 255, alpha: 1)
        : UIColor(red: 40 / 255, green: 73 / 255, blue: 110 / 255, alpha: 1)
})
private let terminalBackground = Color(red: 23 / 255, green: 35 / 255, blue: 51 / 255)

@MainActor
struct ControlView: View {
    private struct ResumeTerminal {
        let account: UUID?
        let device: String
        let id: UUID
    }

    private static var terminalToResume: ResumeTerminal?
    @ViewState private var connection = MobileConnection()
    @ViewState private var account: PhoneAccount
    @ViewState private var showInbox: Bool
    @ViewState private var reconnectTo: ResumeTerminal?
    @ViewState private var restoredTerminal: UUID?
    @Environment(\.scenePhase) private var scenePhase

    private let workspaceUser: UUID?
    private let close: () -> Void

    init(identity: WorkspaceIdentity?, showInbox: Bool,
         refreshIdentity: @escaping @MainActor () async -> WorkspaceIdentity?, close: @escaping () -> Void) {
        _account = ViewState(initialValue: PhoneAccount(workspaceIdentity: identity, refreshIdentity: refreshIdentity))
        _showInbox = ViewState(initialValue: showInbox)
        workspaceUser = identity?.userID
        if !showInbox {
            if let target = Self.terminalToResume, target.account == identity?.userID {
                _reconnectTo = ViewState(initialValue: target)
            }
            Self.terminalToResume = nil
        }
        self.close = close
    }

    var body: some View {
        NavigationStack {
            if connection.state == .connected {
                TerminalList(connection: connection, account: account, showInbox: $showInbox,
                             close: close, switchFromTerminal: switchFromTerminal)
                    .navigationDestination(item: $restoredTerminal) { id in
                        TerminalDetail(connection: connection, terminalID: id, title: "Terminal") {
                            switchFromTerminal(id)
                        }
                    }
            } else {
                DevicesView(connection: connection, account: account, close: close)
            }
        }
        .id(connection.state == .connected)
        .tint(controlAccent)
        .onChange(of: connection.state) { _, state in
            if state == .disconnected {
                restoredTerminal = nil
            } else if state == .connected, let target = reconnectTo {
                reconnectTo = nil
                if target.device == pairingFingerprint, connection.terminals.contains(where: { $0.id == target.id }) {
                    restoredTerminal = target.id
                }
            }
        }
        .task(id: scenePhase) {
            guard scenePhase == .active else { return }
            connection.reconnectToSavedMac()
            while !Task.isCancelled {
                if connection.state == .disconnected {
                    await account.refreshDevices()
                }
                try? await Task.sleep(for: .seconds(8))
            }
        }
        .onChange(of: scenePhase) { _, phase in
            if phase == .background {
                if let id = connection.selected, let device = pairingFingerprint, connection.remembersMac {
                    reconnectTo = ResumeTerminal(account: workspaceUser, device: device, id: id)
                }
                connection.disconnect()
            }
        }
        .onDisappear { connection.disconnect() }
    }

    private var pairingFingerprint: String? {
        (try? SessionPairing(link: connection.pairingLink))?.pairingFingerprint
    }

    private func switchFromTerminal(_ id: UUID) {
        if connection.remembersMac, let device = pairingFingerprint,
           connection.terminals.contains(where: { $0.id == id }) {
            Self.terminalToResume = ResumeTerminal(account: workspaceUser, device: device, id: id)
        }
        close()
    }
}

private struct OmuxModeMenu: View {
    let close: () -> Void

    var body: some View {
        Menu {
            Button("Omnix", action: close)
            Button {} label: { Label("Omux", systemImage: "checkmark") }
        } label: {
            HStack(spacing: 5) {
                Path { mark in
                    mark.move(to: CGPoint(x: 3, y: 4))
                    mark.addLine(to: CGPoint(x: 9, y: 8.5))
                    mark.addLine(to: CGPoint(x: 3, y: 13))
                    mark.move(to: CGPoint(x: 12, y: 13))
                    mark.addLine(to: CGPoint(x: 19, y: 13))
                }
                .stroke(style: StrokeStyle(lineWidth: 2.2, lineCap: .round, lineJoin: .round))
                .frame(width: 21, height: 17)
                Text("Omux").fontWeight(.semibold)
                Image(systemName: "chevron.down").font(.caption)
            }
        }
        .accessibilityLabel("Switch app mode, Omux selected")
    }
}

private struct OmuxAccountAvatar: View {
    let account: PhoneAccount

    private var initials: String {
        let name = account.workspaceProfile?.name ?? ""
        return String(name.split(whereSeparator: \.isWhitespace).prefix(2).compactMap(\.first)).uppercased()
    }

    var body: some View {
        ZStack {
            Circle().fill(controlAccent.opacity(0.14))
            Text(initials.isEmpty ? "O" : initials)
                .font(.caption.weight(.bold))
            #if os(iOS)
            if let data = account.workspaceProfile?.photoData, let image = UIImage(data: data) {
                Image(uiImage: image).resizable().scaledToFill()
            } else if let url = account.workspaceProfile?.photoURL {
                AsyncImage(url: url) { phase in
                    phase.image?.resizable().scaledToFill()
                }
            }
            #endif
        }
        .frame(width: 34, height: 34)
        .clipShape(Circle())
        .frame(minWidth: 44, minHeight: 44)
        .contentShape(Rectangle())
        .accessibilityLabel("Account")
    }
}

private struct DevicesView: View {
    let connection: MobileConnection
    let account: PhoneAccount
    let close: () -> Void

    var body: some View {
        List {
            Section {
                VStack(alignment: .leading, spacing: 6) {
                    Text("Devices").font(.title.weight(.semibold))
                    Text("Connect to a Mac running Omux.").foregroundStyle(.secondary)
                }
                .listRowInsets(EdgeInsets(top: 8, leading: 0, bottom: 8, trailing: 0))
                .listRowBackground(Color.clear)
                if account.isSignedIn {
                    Label {
                        VStack(alignment: .leading, spacing: 3) {
                            Text("Signed in with Omnix").font(.headline)
                            if let name = account.workspaceProfile?.name, !name.isEmpty {
                                Text(name).font(.footnote).foregroundStyle(.secondary)
                            }
                        }
                    } icon: {
                        Image(systemName: "checkmark.shield").foregroundStyle(controlAccent)
                    }
                }
            }
            Section("Your Macs") {
                if !account.isSignedIn {
                    Button {
                        close()
                    } label: {
                        Label("Back to Omnix", systemImage: "person.crop.circle")
                    }
                    .disabled(connection.state == .connecting)
                    Text("Signing in shows available Macs. Add Device to pair with one.")
                        .font(.footnote)
                        .foregroundStyle(.secondary)
                }
                if account.checking {
                    ProgressView("Checking for Macs…")
                }
                if account.needsAuthorization {
                    Button("Back to Omnix", action: close)
                }
                ForEach(account.devices) { device in
                    NavigationLink {
                        AddDeviceView(connection: connection)
                    } label: {
                        Label(device.name, systemImage: "desktopcomputer")
                    }
                }
                if account.isSignedIn && account.devices.isEmpty && !account.checking && account.error == nil {
                    Text("Enable Mobile Access on a Mac signed in to this account.")
                        .foregroundStyle(.secondary)
                }
                if connection.state == .connecting {
                    ProgressView("Connecting to Mac…")
                    Button("Cancel") { connection.disconnect() }
                }
                if let error = connection.connectionError ?? account.error {
                    Text(error).foregroundStyle(.secondary)
                }
            }
            Section("Other Devices") {
                if connection.remembersMac {
                    Button {
                        connection.connect()
                    } label: {
                        Label("Paired Mac", systemImage: "desktopcomputer")
                    }
                    .disabled(connection.state == .connecting)
                }
                NavigationLink {
                    AddDeviceView(connection: connection)
                } label: {
                    Label("Add Device", systemImage: "plus.circle")
                }
                .disabled(connection.state == .connecting)
            }
        }
        .navigationBarTitleDisplayMode(.inline)
        .refreshable { await account.refreshDevices() }
        .toolbar {
            ToolbarItem(placement: .cancellationAction) {
                OmuxModeMenu(close: close)
            }
            ToolbarItem(placement: .primaryAction) {
                NavigationLink {
                    MobileAccountView(account: account, close: close)
                } label: {
                    OmuxAccountAvatar(account: account)
                }
            }
        }
    }
}

private struct MobileAccountView: View {
    let account: PhoneAccount
    let close: () -> Void
    @AppStorage("terminalTextSize") private var textSize = 14
    @AppStorage("followTerminalOutput") private var followOutput = true

    var body: some View {
        Form {
            Section("Omnix") {
                if account.isSignedIn {
                    Label(account.workspaceProfile?.name ?? "Signed in with Omnix", systemImage: "person.crop.circle")
                    Button("Manage in Omnix", action: close)
                } else {
                    Button("Back to Omnix", action: close)
                }
                if let error = account.error {
                    Text(error).foregroundStyle(.secondary)
                }
            }
            Section("Terminal") {
                Stepper("Text Size · \(textSize)", value: $textSize, in: 11...22)
                Toggle("Follow New Output", isOn: $followOutput)
            }
            Section("Remote Access") {
                Link("Set Up Tailscale", destination: URL(string: "https://tailscale.com/download/ios")!)
                Link("Connect Tailscale When Omnix Opens",
                     destination: URL(string: "https://tailscale.com/docs/features/mac-ios-shortcuts/#tailnet-management")!)
            }
        }
        .navigationTitle("Account")
    }
}

private struct AddDeviceView: View {
    @Bindable var connection: MobileConnection
    @ViewState private var showsScanner = false
    @ViewState private var scannerError: String?

    var body: some View {
        ScrollView {
            VStack(alignment: .leading, spacing: 20) {
                Text("Scan a QR code or paste a pairing link from Mobile Access on a Mac.")
                    .foregroundStyle(.secondary)

                #if os(iOS)
                Button {
                    showsScanner = true
                } label: {
                    Label("Scan QR Code", systemImage: "qrcode.viewfinder")
                        .frame(maxWidth: .infinity)
                }
                .buttonStyle(.bordered)
                .controlSize(.large)
                .disabled(connection.state == .connecting)
                .sheet(isPresented: $showsScanner) {
                    NavigationStack {
                        PairingScanner { result in
                            showsScanner = false
                            switch result {
                            case .success(let link):
                                scannerError = nil
                                connection.pairingLink = link
                                connection.connect()
                            case .failure(let error):
                                scannerError = error.localizedDescription
                            }
                        }
                        .navigationTitle("Scan Pairing Code")
                        .navigationBarTitleDisplayMode(.inline)
                        .toolbar {
                            ToolbarItem(placement: .cancellationAction) {
                                Button("Cancel") { showsScanner = false }
                            }
                        }
                    }
                }
                #endif

                SecureField("Pairing link", text: $connection.pairingLink)
                    #if os(iOS)
                    .textInputAutocapitalization(.never)
                    .autocorrectionDisabled(true)
                    #endif
                    .textFieldStyle(.roundedBorder)
                    .disabled(connection.state == .connecting)
                    .onChange(of: connection.pairingLink) { _, _ in scannerError = nil }
                    .onSubmit { connection.connect() }

                if let error = scannerError ?? connection.connectionError {
                    Label(error, systemImage: "exclamationmark.circle")
                        .font(.footnote)
                        .accessibilityAddTraits(.updatesFrequently)
                }

                if connection.state == .connecting {
                    VStack(alignment: .leading, spacing: 8) {
                        if let code = connection.confirmationCode {
                            Text("Enter this code in Mobile Access on your Mac.")
                            Text(code)
                                .font(.title.monospacedDigit().weight(.semibold))
                                .accessibilityLabel(code.map(String.init).joined(separator: " "))
                        } else {
                            ProgressView("Connecting to Mac…")
                        }
                        Button("Cancel") { connection.disconnect() }
                            .frame(minHeight: 44)
                    }
                    .accessibilityElement(children: .contain)
                } else {
                    Button {
                        scannerError = nil
                        connection.connect()
                    } label: {
                        Text("Connect")
                            .frame(maxWidth: .infinity)
                    }
                    .buttonStyle(.borderedProminent)
                    .controlSize(.large)
                    .disabled(connection.pairingLink.trimmingCharacters(in: .whitespacesAndNewlines).isEmpty)

                    if connection.remembersMac {
                        Button("Forget Mac", role: .destructive) { connection.forgetMac() }
                            .font(.footnote)
                    }
                }
            }
            .frame(maxWidth: 400)
            .padding(24)
            .frame(maxWidth: .infinity)
        }
        .navigationTitle("Add Device")
    }
}

private struct TerminalList: View {
    let connection: MobileConnection
    let account: PhoneAccount
    @Binding var showInbox: Bool
    let close: () -> Void
    let switchFromTerminal: (UUID) -> Void
    @ViewState private var search = ""

    private var matchingTerminals: [TerminalSessionInfo] {
        let terminals = showInbox ? connection.terminals.filter { inboxStatus($0) != nil } : connection.terminals
        guard !search.isEmpty else { return terminals }
        return terminals.filter {
            $0.title.localizedCaseInsensitiveContains(search)
            || $0.directory.localizedCaseInsensitiveContains(search)
        }
    }

    private func inboxStatus(_ terminal: TerminalSessionInfo) -> String? {
        guard terminal.isRunning else { return nil }
        switch terminal.activity {
        case "blocked": return "Needs input"
        case "done": return "Finished"
        case "error": return "Failed"
        default: return nil
        }
    }

    var body: some View {
        List {
            Picker("Terminal view", selection: $showInbox) {
                Text("All terminals").tag(false)
                Text("Agent inbox").tag(true)
            }
            .pickerStyle(.segmented)
            .onChange(of: showInbox) { _, _ in search = "" }

            if matchingTerminals.isEmpty {
                ContentUnavailableView(
                    showInbox ? "No Agent Updates" : "No Terminals", systemImage: showInbox ? "tray" : "terminal",
                    description: Text(search.isEmpty
                        ? (showInbox ? "Sessions that need input, finish, or fail appear here." : "Open a terminal in omux on your Mac.")
                        : "Try searching for a different title or folder.")
                )
            }

            ForEach(matchingTerminals) { terminal in
                terminalRow(terminal)
            }
        }
        .navigationTitle(showInbox ? "Agent Inbox" : "Terminals")
        .searchable(text: $search, prompt: "Find a terminal")
        .toolbar {
            ToolbarItem(placement: .cancellationAction) {
                OmuxModeMenu(close: close)
            }
            ToolbarItemGroup(placement: .primaryAction) {
                NavigationLink {
                    MobileAccountView(account: account, close: close)
                } label: {
                    OmuxAccountAvatar(account: account)
                }
                Button("Devices") { connection.disconnect() }
            }
        }
    }

    private func terminalRow(_ terminal: TerminalSessionInfo) -> some View {
        NavigationLink {
            TerminalDetail(connection: connection, terminalID: terminal.id, title: terminal.title) {
                switchFromTerminal(terminal.id)
            }
        } label: {
            VStack(alignment: .leading, spacing: 5) {
                Label(terminal.title.isEmpty ? "Terminal" : terminal.title, systemImage: "terminal")
                    .font(.headline)
                    .lineLimit(1)
                Text(terminal.directory)
                    .font(.caption.monospaced())
                    .foregroundStyle(.secondary)
                    .lineLimit(1)
                    .truncationMode(.middle)
                if let status = terminal.isRunning ? inboxStatus(terminal) : "Exited" {
                    Text(status)
                        .font(.caption)
                        .foregroundStyle(.secondary)
                }
            }
            .padding(.vertical, 5)
        }
    }
}

private struct TerminalOutputEnd: PreferenceKey {
    static let defaultValue: CGFloat = 0

    static func reduce(value: inout CGFloat, nextValue: () -> CGFloat) {
        value = nextValue()
    }
}

private struct TerminalDetail: View {
    let connection: MobileConnection
    let terminalID: UUID
    let title: String
    let switchMode: () -> Void
    @ViewState private var input = ""
    @ViewState private var confirmsOmnixCli = false
    @AppStorage("terminalTextSize") private var textSize = 14
    @ScaledMetric(relativeTo: .body) private var fontScale = 1.0
    @AppStorage("followTerminalOutput") private var followOutput = true
    @ViewState private var atLatestOutput = true

    private var terminal: TerminalSessionInfo? {
        connection.terminals.first { $0.id == terminalID }
    }

    private var canSend: Bool {
        terminal?.isRunning == true && !connection.sending && !connection.isViewOnly && connection.outputError == nil
    }

    private var canStartOmnixCli: Bool {
        canSend && terminal?.activity != "working" && terminal?.activity != "blocked"
    }

    var body: some View {
        VStack(spacing: 0) {
            if let screen = connection.screen, screen.session.id == terminalID {
                let visibleLines = screen.lines.reversed().drop(while: \.isEmpty).reversed()
                let output = ((screen.scrollback ?? []) + visibleLines).joined(separator: "\n")
                GeometryReader { viewport in
                    ScrollViewReader { proxy in
                        ScrollView([.vertical, .horizontal]) {
                            VStack(alignment: .leading, spacing: 0) {
                                Text(verbatim: output)
                                    .font(.system(size: Double(textSize) * fontScale, design: .monospaced))
                                    .lineSpacing(2)
                                    .fixedSize(horizontal: true, vertical: true)
                                    .textSelection(.enabled)
                                Color.clear.frame(width: 1, height: 1).id("latest")
                                    .background {
                                        GeometryReader { marker in
                                            Color.clear.preference(key: TerminalOutputEnd.self,
                                                                   value: marker.frame(in: .named("terminal-output")).maxY)
                                        }
                                    }
                            }
                            .padding(16)
                        }
                        .frame(maxWidth: .infinity, maxHeight: .infinity, alignment: .topLeading)
                        .background(terminalBackground)
                        .foregroundStyle(.white)
                        .coordinateSpace(name: "terminal-output")
                        .onChange(of: output, initial: true) { _, _ in
                            if followOutput && atLatestOutput { proxy.scrollTo("latest", anchor: .bottomLeading) }
                        }
                        .onPreferenceChange(TerminalOutputEnd.self) { bottom in
                            atLatestOutput = bottom <= viewport.size.height + 16
                        }
                        .toolbar {
                            Menu {
                                Button("Start Omnix CLI", systemImage: "terminal") { confirmsOmnixCli = true }
                                    .disabled(!canStartOmnixCli)
                                #if os(iOS)
                                Button("Copy Output") { UIPasteboard.general.string = output }
                                #endif
                                Button("Jump to Latest") { proxy.scrollTo("latest", anchor: .bottomLeading) }
                                Button("Increase Text Size") { textSize = min(22, textSize + 1) }
                                Button("Decrease Text Size") { textSize = max(11, textSize - 1) }
                                Toggle("Follow New Output", isOn: $followOutput)
                            } label: {
                                Label("Terminal Options", systemImage: "ellipsis.circle")
                            }
                        }
                    }
                }
            } else if let reason = connection.outputError {
                ContentUnavailableView("Output Unavailable", systemImage: "lock", description: Text(reason))
            } else if terminal != nil {
                ProgressView("Loading terminal…")
                    .frame(maxWidth: .infinity, maxHeight: .infinity)
            } else {
                ContentUnavailableView("Terminal Closed", systemImage: "terminal")
            }

            if let terminal {
                Divider()
                if connection.isViewOnly {
                    Label("View-only access", systemImage: "eye")
                        .font(.footnote)
                        .foregroundStyle(.secondary)
                        .padding(12)
                } else if terminal.isRunning && terminal.codexAction == "permission" && terminal.canApproveCodexPermission == true {
                    approvalControls
                } else if terminal.isRunning && connection.outputError == nil && !terminal.needsMacReview {
                    controls
                } else if terminal.isRunning {
                    EmptyView()
                } else {
                    Text("Shell exited")
                        .font(.footnote)
                        .foregroundStyle(.secondary)
                        .padding()
                }
            }
        }
        .navigationTitle(terminal?.title ?? title)
        #if os(iOS)
        .navigationBarTitleDisplayMode(.inline)
        #endif
        .toolbar {
            ToolbarItem(placement: .primaryAction) { OmuxModeMenu(close: switchMode) }
        }
        .alert("Start Omnix CLI", isPresented: $confirmsOmnixCli) {
            Button("Cancel", role: .cancel) {}
            Button("Run omnix") {
                guard canStartOmnixCli else { return }
                Task { _ = await connection.send(Data("omnix\r".utf8), to: terminalID) }
            }
        } message: {
            Text("Run omnix in this Mac terminal. Make sure it’s at a shell prompt.")
        }
        .onAppear {
            connection.select(terminalID)
            input = connection.draft(for: terminalID)
        }
        .onChange(of: input) { _, value in
            connection.updateDraft(value, for: terminalID)
        }
        .onDisappear { connection.select(nil) }
    }

    private var approvalControls: some View {
        VStack(alignment: .leading, spacing: 10) {
            Text(connection.inputError ?? "Review the Codex request. Use the arrow keys and Return to choose.")
                .font(.footnote)
                .foregroundStyle(.secondary)
            HStack {
                approvalKey("Up", "\u{1B}[A")
                approvalKey("Down", "\u{1B}[B")
                approvalKey("Return", "\r")
                approvalKey("Esc", "\u{1B}")
            }
            .buttonStyle(.bordered)
        }
        .padding(12)
    }

    private func approvalKey(_ label: String, _ value: String) -> some View {
        Button(label) {
            guard let attention = terminal?.attentionID else { return }
            Task { _ = await connection.send(Data(value.utf8), to: terminalID, approval: attention) }
        }
        .disabled(!canSend || terminal?.attentionID == nil
                  || connection.screen?.session.canApproveCodexPermission != true
                  || connection.screen?.session.attentionID != terminal?.attentionID)
    }

    private var controls: some View {
        VStack(alignment: .leading, spacing: 10) {
            if let error = connection.inputError {
                Text(error)
                    .font(.footnote)
                    .foregroundStyle(.secondary)
            }
            ScrollView(.horizontal) {
                HStack {
                    terminalKey("Return", "\r")
                    terminalKey("Ctrl-C", "\u{03}")
                    terminalKey("Esc", "\u{1B}")
                    terminalKey("↑", "\u{1B}[A").accessibilityLabel("Up arrow")
                    terminalKey("↓", "\u{1B}[B").accessibilityLabel("Down arrow")
                    terminalKey("Tab", "\t")
                    terminalKey("Left", "\u{1B}[D")
                    terminalKey("Right", "\u{1B}[C")
                    terminalKey("Ctrl-L", "\u{0C}")
                }
            }
            .font(.system(.footnote, design: .monospaced))
            .buttonStyle(.bordered)
            .disabled(!canSend)

            HStack {
                TextField("Command or reply", text: $input)
                    #if os(iOS)
                    .textInputAutocapitalization(.never)
                    .autocorrectionDisabled(true)
                    .submitLabel(.send)
                    #endif
                    .textFieldStyle(.roundedBorder)
                    .onSubmit(sendInput)
                Button(action: sendInput) {
                    Label("Send", systemImage: "arrow.up")
                        .labelStyle(.iconOnly)
                    .frame(minWidth: 28, minHeight: 32)
                }
                .buttonStyle(.borderedProminent)
                .disabled(!canSend || input.isEmpty)
            }
        }
        .padding(12)
    }

    private func terminalKey(_ label: String, _ value: String) -> some View {
        Button(label) {
            Task { _ = await connection.send(Data(value.utf8), to: terminalID) }
        }
    }

    private func sendInput() {
        guard canSend, !input.isEmpty else { return }
        let submitted = input
        Task {
            if await connection.send(Data((submitted + "\r").utf8), to: terminalID), input == submitted {
                input = ""
            }
        }
    }
}
