@preconcurrency import AVFoundation

enum AuditionVideoExport {
  static func export(input: URL, output: URL, from: Double, to: Double) async throws {
    guard input.isFileURL, output.isFileURL, from.isFinite, to.isFinite, from >= 0, to > from
    else { throw failure("Velg et gyldig tidsutsnitt.") }
    let asset = AVURLAsset(url: input, options: [AVURLAssetPreferPreciseDurationAndTimingKey: true])
    let duration = try await asset.load(.duration)
    let videos = try await asset.loadTracks(withMediaType: .video)
    guard !videos.isEmpty, duration.seconds.isFinite, to <= duration.seconds + 0.04
    else { throw failure("Utsnittet må ligge innenfor videoens varighet.") }

    let range = CMTimeRange(start: CMTime(seconds: from, preferredTimescale: 60000),
                            end: CMTime(seconds: min(to, duration.seconds), preferredTimescale: 60000))
    // Copy just the selected interval into a new timeline. Never modify the draft.
    let comp = AVMutableComposition()
    let audio = try await asset.loadTracks(withMediaType: .audio)
    for track in videos.prefix(1) + audio.prefix(1) {
      guard let dest = comp.addMutableTrack(withMediaType: track.mediaType, preferredTrackID: kCMPersistentTrackID_Invalid)
      else { throw failure("Kunne ikke opprette videokopien.") }
      let available = try await track.load(.timeRange)
      let segment = CMTimeRangeGetIntersection(range, otherRange: available)
      if segment.duration.seconds > 0 {
        try dest.insertTimeRange(segment, of: track, at: CMTimeSubtract(segment.start, range.start))
      }
      if track.mediaType == .video { dest.preferredTransform = try await track.load(.preferredTransform) }
    }
    guard let exporter = AVAssetExportSession(asset: comp, presetName: AVAssetExportPresetHighestQuality),
          exporter.supportedFileTypes.contains(.mp4)
    else { throw failure("Denne videoen kan ikke eksporteres som MP4.") }
    // A stream-copy export may retain discarded preroll before the MP4 edit list.
    // Render into the new timeline so only the chosen frames leave this device.
    let rendering = AVMutableVideoComposition(propertiesOf: comp)
    let step = try await videos[0].load(.minFrameDuration)
    if step.isValid && step.seconds > 0 { rendering.frameDuration = step }
    exporter.videoComposition = rendering
    exporter.outputURL = output
    exporter.outputFileType = .mp4
    exporter.timeRange = CMTimeRange(start: .zero, duration: range.duration)
    await withTaskCancellationHandler(operation: {
      await withCheckedContinuation { (continuation: CheckedContinuation<Void, Never>) in
        exporter.exportAsynchronously { continuation.resume() }
      }
    }, onCancel: { exporter.cancelExport() })
    guard exporter.status == .completed else {
      try? FileManager.default.removeItem(at: output)
      throw exporter.error ?? failure("Eksporten ble avbrutt.")
    }
  }
  private static func failure(_ message: String) -> NSError {
    NSError(domain: "EaseVerseAudition", code: 1, userInfo: [NSLocalizedDescriptionKey: message])
  }
}
