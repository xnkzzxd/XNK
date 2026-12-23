package id.my.xnkbooking.book;

import android.app.Activity;
import android.content.ContentValues;
import android.content.Intent;
import android.net.Uri;
import android.os.Build;
import android.os.Environment;
import android.provider.MediaStore;
import android.util.Base64;
import android.webkit.JavascriptInterface;
import android.widget.Toast;

import androidx.core.content.FileProvider;

import org.json.JSONArray;
import org.json.JSONObject;

import java.io.File;
import java.io.FileOutputStream;
import java.io.OutputStream;
import java.util.ArrayList;

// Share cards in the WebView shell (2026-12-18, Zan: "the share button on app doesnt work"). Android's WebView has no
// navigator.share and cannot download blob: links, so the page (Bagikan.html) hands the finished image or video to
// window.XNKFiles as base64. share() opens Android's share sheet, save() writes to Pictures/XNK (Movies/XNK for video).
// Since 2026-12-18 save() also takes PDF / Excel / CSV (any <a download> of a blob in the page, see part 42).
// Only answers while the top page is on one of our app sites (WebActivity.pageOurs), like XNKPush.
final class XnkFiles {
    private final Activity act;

    XnkFiles(Activity act) { this.act = act; }

    private static String safeName(String name, String mime) {
        String n = name == null ? "" : name.replaceAll("[^A-Za-z0-9._-]", "-");
        if (n.isEmpty() || n.length() > 80) n = "xnk-" + System.currentTimeMillis() + (mime != null && mime.startsWith("video") ? ".webm" : mime != null && mime.equals("application/pdf") ? ".pdf" : ".png");
        return n;
    }

    private static String mimeOf(String mime) {
        if (mime == null) return "image/png";
        if (mime.matches("(image|video)/[a-z0-9.+-]+") || mime.equals("application/pdf") || mime.equals("text/csv")
            || mime.equals("application/vnd.openxmlformats-officedocument.spreadsheetml.sheet")) return mime;
        return "image/png";
    }

    @JavascriptInterface
    public String ok() { return WebActivity.pageOurs ? "1" : ""; }

    /** files = JSON array of {d: base64, n: name, m: mime}, 1–5 items (the JS bridge takes strings only).
     *  Returns "1" when the share sheet opens. */
    @JavascriptInterface
    public String share(String files) {
        if (!WebActivity.pageOurs || files == null) return "";
        try {
            JSONArray a = new JSONArray(files);
            int n = a.length();
            if (n == 0 || n > 5) return "";
            String[] data = new String[n], names = new String[n], mimes = new String[n];
            for (int i = 0; i < n; i++) {
                JSONObject o = a.getJSONObject(i);
                data[i] = o.optString("d"); names[i] = o.optString("n"); mimes[i] = o.optString("m");
            }
            return shareAll(data, names, mimes);
        } catch (Exception e) {
            return "";
        }
    }

    private String shareAll(String[] data, String[] names, String[] mimes) {
        try {
            File dir = new File(act.getCacheDir(), "share");
            if (!dir.exists() && !dir.mkdirs()) return "";
            File[] old = dir.listFiles();
            if (old != null) for (File f : old) if (System.currentTimeMillis() - f.lastModified() > 3600_000L) f.delete();
            ArrayList<Uri> uris = new ArrayList<>();
            String type = null;
            for (int i = 0; i < data.length; i++) {
                String mime = mimeOf(mimes != null && i < mimes.length ? mimes[i] : null);
                File f = new File(dir, safeName(names != null && i < names.length ? names[i] : null, mime));
                try (FileOutputStream out = new FileOutputStream(f)) { out.write(Base64.decode(data[i], Base64.DEFAULT)); }
                uris.add(FileProvider.getUriForFile(act, act.getPackageName() + ".files", f));
                type = type == null ? mime : (type.equals(mime) ? type : "*/*");
            }
            Intent send;
            if (uris.size() == 1) {
                send = new Intent(Intent.ACTION_SEND).putExtra(Intent.EXTRA_STREAM, uris.get(0));
            } else {
                send = new Intent(Intent.ACTION_SEND_MULTIPLE).putParcelableArrayListExtra(Intent.EXTRA_STREAM, uris);
            }
            send.setType(type).addFlags(Intent.FLAG_GRANT_READ_URI_PERMISSION);
            final Intent chooser = Intent.createChooser(send, null);
            act.runOnUiThread(() -> { try { act.startActivity(chooser); } catch (Exception ignored) { } });
            return "1";
        } catch (Exception e) {
            return "";
        }
    }

    @JavascriptInterface
    public String save(String data, String name, String mime) {
        if (!WebActivity.pageOurs || data == null) return "";
        String type = mimeOf(mime);
        boolean video = type.startsWith("video"), image = type.startsWith("image");
        String file = safeName(name, type);
        try {
            byte[] bytes = Base64.decode(data, Base64.DEFAULT);
            if (Build.VERSION.SDK_INT >= 29) {
                ContentValues v = new ContentValues();
                v.put(MediaStore.MediaColumns.DISPLAY_NAME, file);
                v.put(MediaStore.MediaColumns.MIME_TYPE, type);
                // Images → Pictures/XNK, video → Movies/XNK, documents (PDF report, invoice, Excel) → Download/XNK.
                v.put(MediaStore.MediaColumns.RELATIVE_PATH, (video ? Environment.DIRECTORY_MOVIES : image ? Environment.DIRECTORY_PICTURES : Environment.DIRECTORY_DOWNLOADS) + "/XNK");
                Uri base = video ? MediaStore.Video.Media.EXTERNAL_CONTENT_URI : image ? MediaStore.Images.Media.EXTERNAL_CONTENT_URI : MediaStore.Downloads.EXTERNAL_CONTENT_URI;
                Uri uri = act.getContentResolver().insert(base, v);
                if (uri == null) return "";
                try (OutputStream out = act.getContentResolver().openOutputStream(uri)) {
                    if (out == null) return "";
                    out.write(bytes);
                }
                act.runOnUiThread(() -> Toast.makeText(act, image || video ? "Tersimpan di Galeri (XNK)." : "Tersimpan di Download (XNK).", Toast.LENGTH_SHORT).show());
                return "1";
            }
            // Android 7–9 need a storage permission to write to Pictures: open the share sheet instead.
            return shareAll(new String[] { data }, new String[] { file }, new String[] { type });
        } catch (Exception e) {
            return "";
        }
    }
}
