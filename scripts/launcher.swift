import Foundation
import AppKit

let urlString = "http://127.0.0.1:18421"
let healthURL = URL(string: "http://127.0.0.1:18421/api/health")!
let dataDir = NSHomeDirectory() + "/Library/Application Support/GPTQuotaBoard"
let logDir = NSHomeDirectory() + "/Library/Logs"
let logFile = logDir + "/gpt-quota-board.log"
let serverPath = (Bundle.main.resourcePath ?? "") + "/app/server.mjs"

func isHealthy() -> Bool {
    let config = URLSessionConfiguration.ephemeral
    config.connectionProxyDictionary = [:]
    config.timeoutIntervalForRequest = 1.0
    config.timeoutIntervalForResource = 1.0
    let session = URLSession(configuration: config)
    let sem = DispatchSemaphore(value: 0)
    var ok = false
    let task = session.dataTask(with: healthURL) { _, response, error in
        if error == nil, let http = response as? HTTPURLResponse, http.statusCode == 200 {
            ok = true
        }
        sem.signal()
    }
    task.resume()
    _ = sem.wait(timeout: .now() + 1.2)
    session.invalidateAndCancel()
    return ok
}

func findNodeBinary() -> String? {
    let candidates = [
        "/usr/local/bin/node",
        "/opt/homebrew/bin/node",
        "/usr/bin/node"
    ]
    let fm = FileManager.default
    for path in candidates {
        if fm.isExecutableFile(atPath: path) {
            return path
        }
    }
    return nil
}

func showAlert(title: String, message: String) {
    let app = NSApplication.shared
    app.setActivationPolicy(.accessory)
    app.activate(ignoringOtherApps: true)
    let alert = NSAlert()
    alert.messageText = title
    alert.informativeText = message
    alert.alertStyle = .critical
    alert.addButton(withTitle: "好")
    alert.runModal()
}

if !isHealthy() {
    let fm = FileManager.default
    guard fm.fileExists(atPath: serverPath) else {
        showAlert(title: "启动失败", message: "应用内部缺少服务端文件：\(serverPath)")
        exit(1)
    }
    guard let nodeBin = findNodeBinary() else {
        showAlert(title: "未找到 Node.js", message: "未找到 Node.js 运行环境，无法启动 GPT 额度管家。")
        exit(1)
    }

    try? fm.createDirectory(atPath: dataDir, withIntermediateDirectories: true)
    try? fm.createDirectory(atPath: logDir, withIntermediateDirectories: true)

    let spawnScript = """
    const fs = require('fs'), cp = require('child_process');
    const fd = fs.openSync(process.argv[3], 'a');
    const c = cp.spawn(process.argv[1], [process.argv[2]], {
      detached: true,
      stdio: ['ignore', fd, fd],
      env: { ...process.env, DATA_DIR: process.argv[4], PORT: '18421' }
    });
    c.unref();
    """

    let proc = Process()
    proc.executableURL = URL(fileURLWithPath: nodeBin)
    proc.arguments = ["-e", spawnScript, nodeBin, serverPath, logFile, dataDir]
    proc.standardOutput = FileHandle.nullDevice
    proc.standardError = FileHandle.nullDevice

    do {
        try proc.run()
        proc.waitUntilExit()
    } catch {
        showAlert(title: "启动失败", message: "拉起本地服务失败：\(error.localizedDescription)")
        exit(1)
    }

    var ready = false
    for _ in 0..<45 {
        if isHealthy() {
            ready = true
            break
        }
        Thread.sleep(forTimeInterval: 0.15)
    }

    if !ready {
        showAlert(title: "启动失败", message: "GPT 额度管家本地服务启动超时，请查看日志：\(logFile)")
        exit(1)
    }
}

if let url = URL(string: urlString) {
    NSWorkspace.shared.open(url)
}
exit(0)
