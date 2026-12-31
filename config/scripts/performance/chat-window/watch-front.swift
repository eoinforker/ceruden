// Prints when an app's window appears, when macOS calls it frontmost, and each change to its Dock icons.
import AppKit

let name = CommandLine.arguments[1]
let seconds = Double(CommandLine.arguments[2]) ?? 5
let from = Date()
var said = Set<String>()

func say(_ what: String) {
  if said.insert(what).inserted {
    print("\(Int(Date().timeIntervalSince(from) * 1000)) \(what)")
  }
}

let dock = NSRunningApplication.runningApplications(withBundleIdentifier: "com.apple.dock").first
  .map { AXUIElementCreateApplication($0.processIdentifier) }

func children(_ element: AXUIElement) -> [AXUIElement] {
  var value: CFTypeRef?
  AXUIElementCopyAttributeValue(element, kAXChildrenAttribute as CFString, &value)
  return value as? [AXUIElement] ?? []
}

func icons(titled title: String) -> Int {
  let all = dock.map { children($0).flatMap(children) } ?? []
  if all.isEmpty { return -1 }
  return all.filter {
    var value: CFTypeRef?
    AXUIElementCopyAttributeValue($0, kAXTitleAttribute as CFString, &value)
    return value as? String == title
  }.count
}

var had = Int.min
var regular = Set<String>()

while Date().timeIntervalSince(from) < seconds {
  RunLoop.current.run(mode: .default, before: Date(timeIntervalSinceNow: 0.005))
  let has = icons(titled: "Ceruden")
  if has != had {
    had = has
    print("\(Int(Date().timeIntervalSince(from) * 1000)) icons:\(has)")
  }
  let apps = NSWorkspace.shared.runningApplications.filter { $0.bundleIdentifier == name }
  let front = NSWorkspace.shared.frontmostApplication?.processIdentifier
  let shown = CGWindowListCopyWindowInfo([.optionOnScreenOnly], kCGNullWindowID) as? [[String: Any]] ?? []
  for app in apps {
    let program = app.executableURL?.lastPathComponent ?? "?"
    if app.activationPolicy == .regular {
      if regular.insert(program).inserted { print("\(Int(Date().timeIntervalSince(from) * 1000)) dock:\(program)") }
    } else if regular.remove(program) != nil {
      print("\(Int(Date().timeIntervalSince(from) * 1000)) undock:\(program)")
    }
    if app.processIdentifier == front { say("front:\(program)") }
    if shown.contains(where: {
      $0[kCGWindowOwnerPID as String] as? Int32 == app.processIdentifier
        && $0[kCGWindowLayer as String] as? Int == 0
    }) {
      say("window:\(program)")
    }
  }
}
print("end front:\(NSWorkspace.shared.frontmostApplication?.executableURL?.lastPathComponent ?? "nothing")")
