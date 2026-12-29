// Draws the app icon (AppIcon.icns) and the web icons from the pixel monogram in web/static/icon.svg.
// Run from anywhere: swift desktop/icon.swift
import CoreGraphics
import Foundation
import ImageIO

let desktop = URL(fileURLWithPath: #filePath).deletingLastPathComponent()
let webStatic = desktop.deletingLastPathComponent().appendingPathComponent("web/static")
let space = CGColorSpace(name: CGColorSpace.sRGB)!

/// The "FS" monogram in icon.svg's 17x17 grid; it spans x 3..<14, y 6..<11.
let monogram: [(x: Int, y: Int, w: Int, h: Int)] = [
    (3, 6, 5, 1), (3, 7, 1, 1), (3, 8, 4, 1), (3, 9, 1, 2),
    (9, 6, 5, 1), (9, 7, 1, 1), (9, 8, 5, 1), (13, 9, 1, 1), (9, 10, 5, 1),
]

func color(_ hex: Int) -> CGColor {
    CGColor(colorSpace: space, components: [
        CGFloat(hex >> 16 & 255) / 255, CGFloat(hex >> 8 & 255) / 255, CGFloat(hex & 255) / 255, 1,
    ])!
}

/// `tile` is the side of the indigo square inside the canvas; `radius` 0 with tile == size is full bleed.
func draw(size: Int, tile: Int, radius: CGFloat, unit: Int, opaque: Bool) -> CGImage {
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

    // Whole-pixel origin and unit keep the monogram sharp.
    let left = (size - 11 * unit) / 2
    let top = (size - 5 * unit) / 2
    ctx.setFillColor(color(0xffffff))
    for r in monogram {
        ctx.fill(CGRect(x: left + (r.x - 3) * unit, y: size - top - (r.y - 6 + r.h) * unit,
                        width: r.w * unit, height: r.h * unit))
    }
    return ctx.makeImage()!
}

func write(_ image: CGImage, _ url: URL) {
    let dest = CGImageDestinationCreateWithURL(url as CFURL, "public.png" as CFString, 1, nil)!
    CGImageDestinationAddImage(dest, image, nil)
    guard CGImageDestinationFinalize(dest) else { fatalError("could not write \(url.path)") }
}

// macOS icon grid: an 824 px rounded square on a 1024 canvas. Small sizes are hand-hinted.
func appIcon(_ size: Int) -> CGImage {
    let (tile, unit): (Int, Int) = switch size {
    case 16: (14, 1)
    case 32: (28, 2)
    case 64: (52, 3)
    default: (size * 824 / 1024, max(1, Int((Double(size) * 48 / 1024).rounded())))
    }
    return draw(size: size, tile: tile, radius: CGFloat(tile) * 185 / 824, unit: unit, opaque: false)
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

// Web icons are full bleed and opaque: the phone applies its own mask (the monogram fits the safe zone).
for (name, size) in [("icon-192.png", 192), ("icon-512.png", 512), ("apple-touch-icon.png", 180)] {
    write(draw(size: size, tile: size, radius: 0, unit: size / 17, opaque: true), webStatic.appendingPathComponent(name))
}
