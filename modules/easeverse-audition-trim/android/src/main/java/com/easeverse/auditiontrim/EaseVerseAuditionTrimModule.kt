package com.easeverse.auditiontrim

import android.media.MediaMetadataRetriever
import android.net.Uri
import android.os.Handler
import android.os.Looper
import androidx.media3.common.MediaItem
import androidx.media3.common.MimeTypes
import androidx.media3.common.util.UnstableApi
import androidx.media3.transformer.Composition
import androidx.media3.transformer.EditedMediaItem
import androidx.media3.transformer.ExportException
import androidx.media3.transformer.ExportResult
import androidx.media3.transformer.Transformer
import expo.modules.kotlin.Promise
import expo.modules.kotlin.modules.Module
import expo.modules.kotlin.modules.ModuleDefinition
import java.io.File
import java.util.UUID
import kotlin.math.roundToLong

@UnstableApi
class EaseVerseAuditionTrimModule : Module() {
  private val main = Handler(Looper.getMainLooper())
  private val jobs = mutableMapOf<Transformer, File>()

  override fun definition() = ModuleDefinition {
    Name("EaseVerseAuditionTrim")
    AsyncFunction("inspectTake") { raw: String, video: Boolean ->
      val uri = Uri.parse(raw)
      require(uri.scheme == "file" && uri.pathSegments.contains("audition-takes"))
      AuditionTakeInfo.read(requireNotNull(appContext.reactContext), uri, video)
    }
    AsyncFunction("trim") { raw: String, from: Double, to: Double, promise: Promise ->
      val context = requireNotNull(appContext.reactContext)
      val uri = Uri.parse(raw)
      require(uri.scheme == "file" && uri.pathSegments.contains("audition-takes"))
      require(from.isFinite() && to.isFinite() && from >= 0 && to > from)
      val retriever = MediaMetadataRetriever()
      val duration = try {
        retriever.setDataSource(context, uri)
        require(retriever.extractMetadata(MediaMetadataRetriever.METADATA_KEY_HAS_VIDEO) == "yes")
        requireNotNull(retriever.extractMetadata(MediaMetadataRetriever.METADATA_KEY_DURATION)).toLong()
      } finally { retriever.release() }
      val start = (from * 1000).roundToLong()
      val end = (to * 1000).roundToLong()
      require(start < duration && end > start && end <= duration + 40) { "Utsnittet ligger utenfor videoen." }
      val item = MediaItem.Builder().setUri(uri).setClippingConfiguration(
        MediaItem.ClippingConfiguration.Builder().setStartPositionMs(start)
          .setEndPositionMs(minOf(end, duration)).build()).build()
      val output = File(context.cacheDir, "audition-" + UUID.randomUUID() + ".mp4")
      main.post {
        var job: Transformer? = null
        try {
          val transformer = Transformer.Builder(context)
            .setVideoMimeType(MimeTypes.VIDEO_H264).setAudioMimeType(MimeTypes.AUDIO_AAC)
            .addListener(object : Transformer.Listener {
              override fun onCompleted(composition: Composition, result: ExportResult) {
                job?.let { jobs.remove(it) }
                promise.resolve(Uri.fromFile(output).toString())
              }
              override fun onError(composition: Composition, result: ExportResult, error: ExportException) {
                job?.let { jobs.remove(it) }
                output.delete()
                promise.reject("E_AUDITION_TRIM", "Kunne ikke trimme videoen.", error)
              }
            }).build()
          job = transformer
          jobs[transformer] = output
          transformer.start(EditedMediaItem.Builder(item).build(), output.absolutePath)
        } catch (e: Exception) {
          job?.let { jobs.remove(it) }
          output.delete()
          promise.reject("E_AUDITION_TRIM", "Kunne ikke starte videoeksporten.", e)
        }
      }
    }
    OnDestroy {
      main.post { jobs.toList().forEach { (job, output) -> job.cancel(); output.delete() }; jobs.clear() }
    }
  }
}
