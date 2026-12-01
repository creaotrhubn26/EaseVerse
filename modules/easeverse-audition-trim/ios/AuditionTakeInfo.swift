import AVFoundation
import ImageIO
import UniformTypeIdentifiers

enum AuditionTakeInfo {
  static func read(_ url: URL, video: Bool) async throws -> [String: Any] {
    let asset = AVURLAsset(url: url)
    let duration = try await asset.load(.duration).seconds
    var info: [String: Any] = [:]
    if duration.isFinite && duration > 0 { info["durationSec"] = duration }
    guard video else { return info }
    let generator = AVAssetImageGenerator(asset: asset)
    generator.appliesPreferredTrackTransform = true
    generator.maximumSize = CGSize(width: 240, height: 240)
    let position = duration.isFinite && duration > 0 ? min(0.5, duration / 3) : 0
    let time = CMTime(seconds: position, preferredTimescale: 600)
    guard let frame = try? await generator.image(at: time).image else { return info }
    let data = NSMutableData()
    if let destination = CGImageDestinationCreateWithData(data, UTType.jpeg.identifier as CFString, 1, nil) {
      CGImageDestinationAddImage(destination, frame, [kCGImageDestinationLossyCompressionQuality: 0.68] as CFDictionary)
      if CGImageDestinationFinalize(destination) {
        info["thumbnailUri"] = "data:image/jpeg;base64," + (data as Data).base64EncodedString()
      }
    }
    return info
  }
}
