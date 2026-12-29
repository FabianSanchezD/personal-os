// Draws the app icon (AppIcon.icns) and the web icons from the letter in web/static/icon.svg.
// Run from anywhere: swift desktop/icon.swift
import CoreGraphics
import Foundation
import ImageIO

let desktop = URL(fileURLWithPath: #filePath).deletingLastPathComponent()
let webStatic = desktop.deletingLastPathComponent().appendingPathComponent("web/static")
let space = CGColorSpace(name: CGColorSpace.sRGB)!

/// The letter of icon.svg, on its 100x100 grid. Its path only uses absolute M, Q and Z.
let letter: CGPath = {
    let svg = try! String(contentsOf: webStatic.appendingPathComponent("icon.svg"), encoding: .utf8)
    let data = svg.components(separatedBy: " d=\"")[1].components(separatedBy: "\"")[0]
    let path = CGMutablePath()
    let scan = Scanner(string: data)
    func point() -> CGPoint { CGPoint(x: scan.scanDouble()!, y: scan.scanDouble()!) }
    while let command = scan.scanCharacter() {
        switch command {
        case "M": path.move(to: point())
        case "Q":
            let control = point()
            path.addQuadCurve(to: point(), control: control)
        case "Z": path.closeSubpath()
        default: fatalError("unexpected \(command) in icon.svg")
        }
    }
    return path
}()

func color(_ hex: Int) -> CGColor {
    CGColor(colorSpace: space, components: [
        CGFloat(hex >> 16 & 255) / 255, CGFloat(hex >> 8 & 255) / 255, CGFloat(hex & 255) / 255, 1,
    ])!
}

/// `tile` is the side of the indigo square inside the canvas; `radius` 0 with tile == size is full bleed.
func draw(size: Int, tile: Int, radius: CGFloat, opaque: Bool) -> CGImage {
    let info = opaque ? CGImageAlphaInfo.noneSkipLast : CGImageAlphaInfo.premultipliedLast
    let ctx = CGContext(data: nil, width: size, height: size, bitsPerComponent: 8, bytesPerRow: 0,
                        space: space, bitmapInfo: info.rawValue)!
    let inset = CGFloat(size - tile) / 2
    let rect = CGRect(x: inset, y: inset, width: CGFloat(tile), height: CGFloat(tile))
    ctx.saveGState()
    ctx.addPath(CGPath(roundedRect: rect, cornerWidth: radius, cornerHeight: radius, transform: nil))
    ctx.clip()
    let gradient = CGGradient(colorsSpace: space, colors: [color(0x564cee), color(0x3f35d6)] as CFArray, locations: [0, 1])!
    ctx.drawLinearGradient(gradient, start: CGPoint(x: 0, y: rect.maxY), end: CGPoint(x: 0, y: rect.minY), options: [])
    ctx.restoreGState()

    // SVG coordinates grow downwards.
    let scale = CGFloat(tile) / 100
    ctx.translateBy(x: inset, y: CGFloat(size) - inset)
    ctx.scaleBy(x: scale, y: -scale)
    ctx.setFlatness(0.1)
    ctx.addPath(letter)
    ctx.setFillColor(color(0xffffff))
    ctx.fillPath()
    return ctx.makeImage()!
}

func write(_ image: CGImage, _ url: URL) {
    let dest = CGImageDestinationCreateWithURL(url as CFURL, "public.png" as CFString, 1, nil)!
    CGImageDestinationAddImage(dest, image, nil)
    guard CGImageDestinationFinalize(dest) else { fatalError("could not write \(url.path)") }
}

// macOS icon grid: an 824 px rounded square on a 1024 canvas, a bit larger at the smallest sizes.
func appIcon(_ size: Int) -> CGImage {
    let tile = size <= 32 ? size * 7 / 8 : size * 824 / 1024
    return draw(size: size, tile: tile, radius: CGFloat(tile) * 185 / 824, opaque: false)
}

let iconset = FileManager.default.temporaryDirectory.appendingPathComponent("fabian-os-\(getpid()).iconset")
try FileManager.default.createDirectory(at: iconset, withIntermediateDirectories: true)
defer { try? FileManager.default.removeItem(at: iconset) }
for points in [16, 32, 128, 256, 512] {
    write(appIcon(points), iconset.appendingPathComponent("icon_\(points)x\(points).png"))
    write(appIcon(points * 2), iconset.appendingPathComponent("icon_\(points)x\(points)@2x.png"))
}
let iconutil = Process()
iconutil.executableURL = URL(fileURLWithPath: "/usr/bin/iconutil")
iconutil.arguments = ["-c", "icns", iconset.path, "-o", desktop.appendingPathComponent("AppIcon.icns").path]
try iconutil.run()
iconutil.waitUntilExit()
guard iconutil.terminationStatus == 0 else { fatalError("iconutil failed") }

// Web icons are full bleed and opaque: the phone applies its own mask (the letter fits the safe zone).
for (name, size) in [("icon-192.png", 192), ("icon-512.png", 512), ("apple-touch-icon.png", 180)] {
    write(draw(size: size, tile: size, radius: 0, opaque: true), webStatic.appendingPathComponent(name))
}
