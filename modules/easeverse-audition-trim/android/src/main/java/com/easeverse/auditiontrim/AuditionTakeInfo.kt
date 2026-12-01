package com.easeverse.auditiontrim

import android.content.Context
import android.graphics.Bitmap
import android.media.MediaMetadataRetriever
import android.net.Uri
import android.os.Build
import android.util.Base64
import java.io.ByteArrayOutputStream
import kotlin.math.roundToInt

internal object AuditionTakeInfo {
  fun read(context: Context, uri: Uri, video: Boolean): Map<String, Any> {
    val info = mutableMapOf<String, Any>()
    val media = MediaMetadataRetriever()
    try {
      media.setDataSource(context, uri)
      val durationMs = media.extractMetadata(MediaMetadataRetriever.METADATA_KEY_DURATION)?.toLongOrNull() ?: 0L
      if (durationMs > 0) info["durationSec"] = durationMs / 1000.0
      if (!video) return info
      val timeUs = minOf(500_000L, durationMs * 1000 / 3)
      val frame = if (Build.VERSION.SDK_INT >= 27) {
        media.getScaledFrameAtTime(timeUs, MediaMetadataRetriever.OPTION_CLOSEST_SYNC, 240, 240)
      } else {
        media.getFrameAtTime(timeUs, MediaMetadataRetriever.OPTION_CLOSEST_SYNC)
      } ?: return info
      try {
        val scale = minOf(1.0, 240.0 / maxOf(frame.width, frame.height))
        val thumb = Bitmap.createScaledBitmap(frame, maxOf(1, (frame.width * scale).roundToInt()), maxOf(1, (frame.height * scale).roundToInt()), true)
        try {
          val bytes = ByteArrayOutputStream()
          if (thumb.compress(Bitmap.CompressFormat.JPEG, 68, bytes)) {
            info["thumbnailUri"] = "data:image/jpeg;base64," + Base64.encodeToString(bytes.toByteArray(), Base64.NO_WRAP)
          }
        } finally { if (thumb !== frame) thumb.recycle() }
      } finally { frame.recycle() }
    } finally { media.release() }
    return info
  }
}
