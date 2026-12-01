import ExpoModulesCore

public final class EaseVerseAuditionTrimModule: Module {
  public func definition() -> ModuleDefinition {
    Name("EaseVerseAuditionTrim")
    AsyncFunction("inspectTake") { (uri: String, video: Bool) async throws -> [String: Any] in
      let url = try self.privateTake(uri)
      return try await AuditionTakeInfo.read(url, video: video)
    }
    AsyncFunction("trim") { (uri: String, from: Double, to: Double) async throws -> String in
      let input = try self.privateTake(uri)
      let output = FileManager.default.temporaryDirectory.appendingPathComponent(UUID().uuidString + ".mp4")
      try await AuditionVideoExport.export(input: input, output: output, from: from, to: to)
      return output.absoluteString
    }
  }
  private func privateTake(_ uri: String) throws -> URL {
    guard let input = URL(string: uri), input.isFileURL,
          input.standardizedFileURL.pathComponents.contains("audition-takes") else {
      throw NSError(domain: "EaseVerseAudition", code: 2, userInfo: [NSLocalizedDescriptionKey: "Velg et privat auditionopptak."])
    }
    return input
  }

}
