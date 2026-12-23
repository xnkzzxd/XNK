package id.my.xnkbooking.book;

import android.app.Activity;
import android.content.Context;
import android.content.Intent;
import android.net.Uri;
import android.os.Build;
import android.provider.Settings;
import android.webkit.JavascriptInterface;
import android.webkit.WebView;

import androidx.core.content.FileProvider;

import org.json.JSONObject;

import java.io.ByteArrayOutputStream;
import java.io.File;
import java.io.FileOutputStream;
import java.io.InputStream;
import java.net.HttpURLConnection;
import java.net.URL;

// "Perbarui aplikasi" (2026-12-18, Zan): the app checks the app-latest release and installs a newer APK itself.
// window.XNKApp: info() → {code, name, apk}; check() and update() answer later through window.xnkAppCb(obj):
//   check  → {latest: n} | {error}
//   update → {pct: 0..100} while downloading, then {install: true} | {perm: true} (allow installs first) | {error}
// Only answers while the top page is on one of our app sites (WebActivity.pageOurs), like XNKPush / XNKFiles.
final class XnkUpdate {
    private static final String BASE = "https://github.com/xnkzzxd/XNK/releases/download/app-latest/";
    private final Activity act;
    private final WebView web;
    private volatile boolean busy;

    XnkUpdate(Activity act, WebView web) { this.act = act; this.web = web; }

    private void answer(JSONObject o) {
        final String js = "window.xnkAppCb && window.xnkAppCb(" + o.toString() + ")";
        act.runOnUiThread(() -> web.evaluateJavascript(js, null));
    }

    private void fail(String msg) {
        try { answer(new JSONObject().put("error", msg)); } catch (Exception ignored) { }
    }

    private static HttpURLConnection open(String url) throws Exception {
        HttpURLConnection c = (HttpURLConnection) new URL(url).openConnection();
        c.setInstanceFollowRedirects(true);
        c.setConnectTimeout(15000);
        c.setReadTimeout(30000);
        c.setRequestProperty("Cache-Control", "no-cache");
        return c;
    }

    @JavascriptInterface
    public String info() {
        if (!WebActivity.pageOurs) return "";
        try {
            return new JSONObject().put("code", BuildConfig.VERSION_CODE).put("name", BuildConfig.VERSION_NAME).put("apk", !BuildConfig.APK_NAME.isEmpty()).toString();
        } catch (Exception e) { return ""; }
    }

    /** The version code of the newest build in the release. */
    static int latest() throws Exception {
        HttpURLConnection c = open(BASE + "version.json?t=" + System.currentTimeMillis());
        if (c.getResponseCode() != 200) throw new Exception("http " + c.getResponseCode());
        ByteArrayOutputStream b = new ByteArrayOutputStream();
        try (InputStream in = c.getInputStream()) {
            byte[] buf = new byte[4096]; int n;
            while ((n = in.read(buf)) > 0 && b.size() < 4096) b.write(buf, 0, n);
        }
        return new JSONObject(b.toString("UTF-8")).optInt("code", 0);
    }

    interface Progress { void at(int pct); }

    /** Download this app's newest APK; returns the intent that opens Android's installer for it. */
    static Intent download(Context ctx, Progress progress) throws Exception {
        File dir = new File(ctx.getCacheDir(), "update");
        if (!dir.exists() && !dir.mkdirs()) throw new Exception("disk");
        File apk = new File(dir, "xnk.apk");
        HttpURLConnection c = open(BASE + BuildConfig.APK_NAME);
        if (c.getResponseCode() != 200) throw new Exception("http " + c.getResponseCode());
        long total = c.getContentLengthLong();
        long got = 0; int last = -1;
        try (InputStream in = c.getInputStream(); FileOutputStream out = new FileOutputStream(apk)) {
            byte[] buf = new byte[65536]; int n;
            while ((n = in.read(buf)) > 0) {
                out.write(buf, 0, n);
                got += n;
                int pct = total > 0 ? (int) (got * 100 / total) : 0;
                if (pct >= last + 5) { last = pct; progress.at(pct); }
            }
        }
        if (total > 0 && got != total) throw new Exception("net");
        Uri uri = FileProvider.getUriForFile(ctx, ctx.getPackageName() + ".files", apk);
        return new Intent(Intent.ACTION_VIEW).setDataAndType(uri, "application/vnd.android.package-archive")
            .addFlags(Intent.FLAG_GRANT_READ_URI_PERMISSION | Intent.FLAG_ACTIVITY_NEW_TASK);
    }

    @JavascriptInterface
    public void check() {
        if (!WebActivity.pageOurs) return;
        new Thread(() -> {
            try {
                answer(new JSONObject().put("latest", latest()));
            } catch (Exception e) { fail("net"); }
        }).start();
    }

    @JavascriptInterface
    public void update() {
        if (!WebActivity.pageOurs || busy || BuildConfig.APK_NAME.isEmpty()) return;
        if (Build.VERSION.SDK_INT >= 26 && !act.getPackageManager().canRequestPackageInstalls()) {
            try {
                act.runOnUiThread(() -> {
                    try {
                        act.startActivity(new Intent(Settings.ACTION_MANAGE_UNKNOWN_APP_SOURCES, Uri.parse("package:" + act.getPackageName())));
                    } catch (Exception ignored) { }
                });
                answer(new JSONObject().put("perm", true));
            } catch (Exception ignored) { }
            return;
        }
        busy = true;
        new Thread(() -> {
            try {
                final Intent i = download(act, pct -> {
                    try { answer(new JSONObject().put("pct", pct)); } catch (Exception ignored) { }
                });
                act.runOnUiThread(() -> { try { act.startActivity(i); } catch (Exception ignored) { } });
                answer(new JSONObject().put("install", true));
            } catch (Exception e) {
                fail("net");
            } finally {
                busy = false;
            }
        }).start();
    }
}
