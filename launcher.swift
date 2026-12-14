import AppKit
import Foundation

final class Launcher: NSObject, NSApplicationDelegate {
    let item = NSStatusBar.system.statusItem(withLength: NSStatusItem.variableLength)
    var child: Process?
    var ready = false
    var attempts = 0
    let home = URL(string: "http://127.0.0.1:48961/")!
    func applicationDidFinishLaunching(_ notification: Notification) {
        item.button?.title = "∿ Pulse"
        let m = NSMenu()
        for (t,a) in [("Open Pulse Studio",#selector(openChat)),("Campaigns and library",#selector(openStudio)),("Quit Pulse Studio",#selector(quit))] {
            let i = NSMenuItem(title:t, action:a, keyEquivalent:"");i.target = self;m.addItem(i)
        }
        item.menu = m
        let p = Process()
        let dir = Bundle.main.resourceURL!.appendingPathComponent("studio")
        p.executableURL = dir.appendingPathComponent("boot")
        p.currentDirectoryURL = dir
        p.standardError = FileHandle.nullDevice
        p.standardOutput = FileHandle.nullDevice
        do { try p.run();child=p } catch { fail("Cannot start the included runtime. Move the complete app to a writable folder and try again.");return }
        let ollama = URL(fileURLWithPath:"/Applications/Ollama.app")
        if FileManager.default.fileExists(atPath:ollama.path) {
            let c=NSWorkspace.OpenConfiguration();c.activates=false
            NSWorkspace.shared.openApplication(at:ollama,configuration:c,completionHandler:nil)
        }
        check()
    }
    func check() {
        var request=URLRequest(url:home.appendingPathComponent("local-health"))
        request.timeoutInterval=1
        URLSession.shared.dataTask(with:request){data,_,_ in
            DispatchQueue.main.async {
                if let d=data,String(decoding:d,as:UTF8.self).contains("pulse-local-1") {
                    self.ready=true;self.openChat()
                } else if self.attempts < 30 {
                    self.attempts += 1
                    DispatchQueue.main.asyncAfter(deadline:.now()+0.35){ self.check() }
                } else { self.fail("Studio could not start. Check that port 48961 is free and launch again.") }
            }
        }.resume()
    }
    func fail(_ message:String) {
        let a=NSAlert();a.messageText="Pulse Studio";a.informativeText=message;a.runModal();quit()
    }
    @objc func openChat(){if ready{NSWorkspace.shared.open(home)}}
    @objc func openStudio(){if ready{NSWorkspace.shared.open(home.appendingPathComponent("studio"))}}
    @objc func quit(){if let p=child,p.isRunning{p.terminate()};NSApp.terminate(nil)}
    func applicationShouldHandleReopen(_ sender:NSApplication,hasVisibleWindows flag:Bool)->Bool{openChat();return true}
    func applicationWillTerminate(_ notification:Notification){if let p=child,p.isRunning{p.terminate()}}
}
let app=NSApplication.shared
let delegate=Launcher()
app.delegate=delegate
app.setActivationPolicy(.accessory)
app.run()
