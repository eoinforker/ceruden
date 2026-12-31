// swift-tools-version: 6.0

import PackageDescription

let package = Package(
    name: "CerudenComputerUseMacOS",
    platforms: [
        // Keep equal to MACOS_DEPLOYMENT_TARGET, the helper's LSMinimumSystemVersion (#20418).
        .macOS("13.4")
    ],
    products: [
        .library(
            name: "CerudenComputerUseMacOSCore",
            targets: ["CerudenComputerUseMacOSCore"]
        ),
        .executable(
            name: "ceruden-computer-use-macos",
            targets: ["CerudenComputerUseMacOS"]
        )
    ],
    targets: [
        .target(
            name: "CerudenComputerUseMacOSCore",
            path: "Sources/CerudenComputerUseMacOSCore"
        ),
        .executableTarget(
            name: "CerudenComputerUseMacOS",
            dependencies: ["CerudenComputerUseMacOSCore"],
            path: "Sources/CerudenComputerUseMacOS"
        ),
        .testTarget(
            name: "CerudenComputerUseMacOSTests",
            dependencies: ["CerudenComputerUseMacOSCore"],
            path: "Tests/CerudenComputerUseMacOSTests"
        )
    ]
)
