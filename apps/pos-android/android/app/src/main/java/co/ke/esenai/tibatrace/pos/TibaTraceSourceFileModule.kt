package co.ke.esenai.tibatrace.pos

import android.app.Activity
import android.content.Intent
import android.net.Uri
import android.provider.OpenableColumns
import android.util.Base64
import com.facebook.react.bridge.Arguments
import com.facebook.react.bridge.BaseActivityEventListener
import com.facebook.react.bridge.Promise
import com.facebook.react.bridge.ReactApplicationContext
import com.facebook.react.bridge.ReactContextBaseJavaModule
import com.facebook.react.bridge.ReactMethod
import java.io.ByteArrayOutputStream
import java.util.concurrent.Executors

class TibaTraceSourceFileModule(private val context: ReactApplicationContext) :
    ReactContextBaseJavaModule(context) {
  private val worker = Executors.newSingleThreadExecutor()
  private var pending: Promise? = null
  private var limit = 0

  init {
    context.addActivityEventListener(object : BaseActivityEventListener() {
      override fun onActivityResult(activity: Activity, requestCode: Int, resultCode: Int, data: Intent?) {
        if (requestCode != PICK_SOURCE) return
        val promise = pending ?: return
        val maximum = limit
        pending = null
        val uri = data?.data
        if (resultCode != Activity.RESULT_OK || uri == null) {
          promise.resolve(null)
          return
        }
        worker.execute { readSource(uri, maximum, promise) }
      }
    })
  }

  override fun getName() = "TibaTraceSourceFile"

  @ReactMethod
  fun pick(maximumBytes: Int, promise: Promise) {
    val activity = context.currentActivity
    if (activity == null || maximumBytes !in 1..MAX_SOURCE_SIZE) {
      promise.reject("SOURCE_UNAVAILABLE", "The prescription source picker is unavailable.")
      return
    }
    activity.runOnUiThread {
      if (pending != null) {
        promise.reject("SOURCE_PENDING", "Finish selecting the current attachment first.")
        return@runOnUiThread
      }
      val intent = Intent(Intent.ACTION_OPEN_DOCUMENT).apply {
        addCategory(Intent.CATEGORY_OPENABLE)
        type = "*/*"
        putExtra(Intent.EXTRA_MIME_TYPES, MIME_TYPES.toTypedArray())
      }
      pending = promise
      limit = maximumBytes
      try {
        activity.startActivityForResult(intent, PICK_SOURCE)
      } catch (_: Exception) {
        pending = null
        promise.reject("SOURCE_UNAVAILABLE", "No document picker is available on this device.")
      }
    }
  }

  private fun readSource(uri: Uri, maximum: Int, promise: Promise) {
    try {
      val resolver = context.contentResolver
      val contentType = resolver.getType(uri)
      if (uri.scheme != "content" || contentType == null || contentType !in MIME_TYPES) {
        promise.reject("SOURCE_TYPE", "Choose a JPEG image, PNG image or PDF.")
        return
      }
      val name = resolver.query(uri, arrayOf(OpenableColumns.DISPLAY_NAME), null, null, null)?.use { cursor ->
        if (cursor.moveToFirst()) cursor.getString(0) else null
      }?.substringAfterLast('/')?.substringAfterLast('\\')?.take(180)?.trim()
      val bytes = resolver.openInputStream(uri)?.use { stream ->
        val result = ByteArrayOutputStream()
        val buffer = ByteArray(8192)
        while (true) {
          val count = stream.read(buffer)
          if (count == -1) break
          if (result.size() + count > maximum) {
            promise.reject("SOURCE_SIZE", "This file exceeds the remaining attachment limit.")
            return
          }
          result.write(buffer, 0, count)
        }
        result.toByteArray()
      }
      if (bytes == null || bytes.isEmpty()) {
        promise.reject("SOURCE_EMPTY", "The selected file is empty or unreadable.")
        return
      }
      promise.resolve(Arguments.createMap().apply {
        putString("name", name?.takeIf { it.isNotEmpty() } ?: "Prescription attachment")
        putString("content_type", contentType)
        putString("content_base64", Base64.encodeToString(bytes, Base64.NO_WRAP))
        putInt("size_bytes", bytes.size)
      })
    } catch (_: Exception) {
      promise.reject("SOURCE_READ", "The selected prescription file could not be read.")
    }
  }

  companion object {
    private const val PICK_SOURCE = 5172
    private const val MAX_SOURCE_SIZE = 5 * 1024 * 1024
    private val MIME_TYPES = setOf("application/pdf", "image/jpeg", "image/png")
  }
}
