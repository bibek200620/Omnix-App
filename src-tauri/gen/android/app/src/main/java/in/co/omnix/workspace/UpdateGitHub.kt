package `in`.co.omnix.workspace

import org.json.JSONObject
import java.io.ByteArrayOutputStream
import java.io.IOException
import java.io.InputStream
import java.io.OutputStream
import java.net.URI
import javax.net.ssl.HttpsURLConnection

internal object UpdateGitHub {
    private const val API = "https://api.github.com"
    private const val SITE = "https://github.com"
    private const val REPOSITORY_ID = 1482620717L
    private const val JSON = "application/vnd.github+json"
    private const val BINARY = "application/octet-stream"
    private val repositories = listOf("bibek200620/Omnix-App", "Omnix-hq/Omnix-App")
    private val assetPath = Regex(
        "/github-production-release-asset/$REPOSITORY_ID/[0-9a-fA-F]{8}-[0-9a-fA-F]{4}-" +
            "[0-9a-fA-F]{4}-[0-9a-fA-F]{4}-[0-9a-fA-F]{12}"
    )

    fun repository(release: JSONObject, tag: String): String? {
        val id = release.optLong("id")
        if (id <= 0) return null
        return repositories.firstOrNull { repository ->
            release.optString("url") == "$API/repos/$repository/releases/$id" &&
                release.optString("html_url") == "$SITE/$repository/releases/tag/$tag"
        }
    }

    fun matchesAsset(item: JSONObject, repository: String, tag: String, asset: String, id: Long) =
        item.optString("url") == "$API/repos/$repository/releases/assets/$id" &&
            item.optString("browser_download_url") == "$SITE/$repository/releases/download/$tag/$asset"

    fun latest(): JSONObject = request(URI.create("$API/repositories/$REPOSITORY_ID/releases/latest"), JSON) {
        if (it.responseCode != 200) throw IOException("The update source is unavailable.")
        val body = ByteArrayOutputStream()
        it.inputStream.use { input -> copyBounded(input, body, 1_048_576) }
        JSONObject(body.toString(Charsets.UTF_8.name()))
    }

    fun assetRedirect(location: String?): URI? {
        val uri = location?.let { runCatching { URI(it) }.getOrNull() } ?: return null
        return uri.takeIf {
            it.scheme == "https" && it.host == "release-assets.githubusercontent.com" &&
                it.rawUserInfo == null && it.port == -1 && it.rawFragment == null &&
                assetPath.matches(it.rawPath.orEmpty())
        }
    }

    fun download(update: AppUpdateRelease, file: java.io.File, progress: (Long) -> Unit) {
        fun receive(connection: HttpsURLConnection) {
            if (connection.responseCode != 200) throw IOException("The update download is unavailable.")
            val length = connection.contentLengthLong
            if (length != -1L && length != update.size) throw IOException("Unexpected update size.")
            connection.inputStream.use { input ->
                file.outputStream().buffered().use { output ->
                    if (copyBounded(input, output, update.size, progress) != update.size) {
                        throw IOException("The download is incomplete.")
                    }
                }
            }
        }

        // The numeric API route survives ownership changes and never resolves an owner-controlled alias.
        val asset = URI.create("$API/repositories/$REPOSITORY_ID/releases/assets/${update.assetId}")
        request(asset, BINARY) { response ->
            if (response.responseCode in listOf(301, 302, 303, 307, 308)) {
                val redirect = assetRedirect(response.getHeaderField("Location"))
                    ?: throw IOException("Unexpected update download location.")
                request(redirect, BINARY, ::receive)
            } else {
                receive(response)
            }
        }
    }

    fun copyBounded(input: InputStream, output: OutputStream, limit: Long, progress: (Long) -> Unit = {}): Long {
        val buffer = ByteArray(65_536)
        var received = 0L
        while (true) {
            val count = input.read(buffer)
            if (count == -1) return received
            received += count
            if (received > limit) throw IOException("The update response is too large.")
            progress(received)
            output.write(buffer, 0, count)
        }
    }

    fun retryAt(now: Long, retryAfter: String?, remaining: String?, reset: String?): Long {
        val retry = retryAfter?.toLongOrNull()?.takeIf { it in 0..(Long.MAX_VALUE - now) / 1000 }
            ?.let { now + it * 1000 }
        val resetTime = reset?.toLongOrNull()?.takeIf { remaining == "0" && it in 0..Long.MAX_VALUE / 1000 }
            ?.let { it * 1000 }
        return maxOf(now + 15 * 60_000L, retry ?: 0, resetTime ?: 0)
    }

    private fun <T> request(uri: URI, accept: String, read: (HttpsURLConnection) -> T): T {
        val connection = uri.toURL().openConnection() as HttpsURLConnection
        try {
            connection.instanceFollowRedirects = false
            connection.connectTimeout = 8_000
            connection.readTimeout = 8_000
            connection.setRequestProperty("Accept", accept)
            connection.setRequestProperty("Accept-Encoding", "identity")
            connection.setRequestProperty("User-Agent", "Omnix-Android/${BuildConfig.VERSION_NAME}")
            if (connection.responseCode in listOf(403, 429)) {
                throw UpdateCheckDeferred(retryAt(System.currentTimeMillis(),
                    connection.getHeaderField("Retry-After"), connection.getHeaderField("X-RateLimit-Remaining"),
                    connection.getHeaderField("X-RateLimit-Reset")))
            }
            return read(connection)
        } finally {
            connection.disconnect()
        }
    }
}
