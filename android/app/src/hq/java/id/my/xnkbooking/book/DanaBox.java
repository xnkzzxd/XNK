package id.my.xnkbooking.book;

import android.app.Notification;
import android.app.NotificationManager;
import android.app.PendingIntent;
import android.app.job.JobInfo;
import android.app.job.JobScheduler;
import android.content.ComponentName;
import android.content.Context;
import android.content.Intent;
import android.net.Uri;
import android.util.AtomicFile;

import org.json.JSONArray;
import org.json.JSONException;
import org.json.JSONObject;

import java.io.ByteArrayOutputStream;
import java.io.File;
import java.io.FileOutputStream;
import java.io.InputStream;
import java.io.OutputStream;
import java.net.HttpURLConnection;
import java.net.URL;
import java.nio.charset.StandardCharsets;
import java.security.MessageDigest;
import java.util.concurrent.ExecutorService;
import java.util.concurrent.Executors;

// T-4208: the phone's key and the payments not sent yet, in one small file that is never backed up. What goes out is
// {amount, time, fingerprint} with the key; the server counts a fingerprint once, so sending twice is safe.
final class DanaBox {
    static final int JOB_SEND = 4208, JOB_PING = 4209;
    private static final String URL_OK = "https://[a-z]{20}\\.supabase\\.co/functions/v1/xnk-engine/hq";
    private static final int KEEP = 200;
    private static final Object LOCK = new Object();
    private static final ExecutorService LINE = Executors.newSingleThreadExecutor();

    private DanaBox() { }

    // ── The file ──
    private static AtomicFile file(Context c) { return new AtomicFile(new File(c.getNoBackupFilesDir(), "dana.json")); }

    private static JSONObject read(Context c) {
        try { return new JSONObject(new String(file(c).readFully(), StandardCharsets.UTF_8)); } catch (Exception e) { return new JSONObject(); }
    }

    private static boolean write(Context c, JSONObject o) {
        AtomicFile f = file(c);
        FileOutputStream out = null;
        try { out = f.startWrite(); out.write(o.toString().getBytes(StandardCharsets.UTF_8)); f.finishWrite(out); return true; }
        catch (Exception e) { if (out != null) f.failWrite(out); return false; }
    }

    static boolean connect(Context c, String key, String url) {
        if (key == null || !key.matches("[a-f0-9]{64}") || url == null || !url.matches(URL_OK)) return false;
        synchronized (LOCK) {
            JSONObject o = read(c), n = new JSONObject();
            try {
                n.put("key", key).put("url", url).put("since", o.optLong("since", System.currentTimeMillis()));
                if (o.has("queue")) n.put("queue", o.getJSONArray("queue"));
            } catch (JSONException e) { return false; }
            return write(c, n);
        }
    }

    static void forget(Context c) { synchronized (LOCK) { file(c).delete(); } }
    static boolean ready(Context c) { synchronized (LOCK) { return read(c).has("key"); } }
    static boolean refused(Context c) { synchronized (LOCK) { return read(c).optBoolean("refused"); } }
    static int waiting(Context c) { synchronized (LOCK) { JSONArray q = read(c).optJSONArray("queue"); return q == null ? 0 : q.length(); } }

    static String print(String s) {
        try {
            StringBuilder b = new StringBuilder();
            for (byte x : MessageDigest.getInstance("SHA-256").digest(s.getBytes(StandardCharsets.UTF_8))) b.append(String.format("%02x", x));
            return b.toString();
        } catch (Exception e) { throw new IllegalStateException(e); }
    }

    /** One notification. False = nothing new to send. */
    static boolean add(Context c, String key, long at, long amount) {
        synchronized (LOCK) {
            JSONObject o = read(c);
            if (!o.has("key") || at < o.optLong("since") - 60000) return false;   // not connected, or older than the connection
            try {
                String fp = print(key + "|" + at + "|" + amount);
                JSONArray seen = o.optJSONArray("seen"), q = o.optJSONArray("queue");
                if (seen == null) seen = new JSONArray();
                if (q == null) q = new JSONArray();
                for (int i = 0; i < seen.length(); i++) if (fp.equals(seen.getString(i))) return false;
                seen.put(fp);
                while (seen.length() > KEEP) seen.remove(0);
                if (amount == DanaText.ODD) o.put("odd", o.optInt("odd") + 1);
                else q.put(new JSONObject().put("fp", fp).put("amount", amount).put("at", at));
                return write(c, o.put("seen", seen).put("queue", q));
            } catch (JSONException e) { return false; }
        }
    }

    // ── Sending ──
    /** Now, on one background line; without an answer Android tries again once there is a network. */
    static void sendSoon(Context c) {
        final Context app = c.getApplicationContext();
        LINE.execute(() -> { if (!send(app)) retry(app); });
    }

    private static void retry(Context c) {
        c.getSystemService(JobScheduler.class).schedule(new JobInfo.Builder(JOB_SEND, new ComponentName(c, DanaJob.class))
            .setRequiredNetworkType(JobInfo.NETWORK_TYPE_ANY).setBackoffCriteria(30000, JobInfo.BACKOFF_POLICY_EXPONENTIAL).setPersisted(true).build());
    }

    /** Every 6 hours "I am here", also when nobody pays and after a restart. */
    static void schedule(Context c) {
        JobScheduler s = c.getSystemService(JobScheduler.class);
        if (!ready(c)) { s.cancel(JOB_PING); return; }
        if (s.getPendingJob(JOB_PING) != null) return;
        s.schedule(new JobInfo.Builder(JOB_PING, new ComponentName(c, DanaJob.class))
            .setRequiredNetworkType(JobInfo.NETWORK_TYPE_ANY).setPeriodic(6 * 3600000L).setPersisted(true).build());
    }

    /** True = done (also when this phone is not connected any more); false = try again later. */
    static boolean send(Context c) {
        JSONObject o;
        synchronized (LOCK) { o = read(c); }
        if (!o.has("key")) return true;
        try {
            JSONArray q = o.optJSONArray("queue"), part = new JSONArray();
            for (int i = 0; q != null && i < q.length() && i < 50; i++) part.put(q.get(i));
            JSONObject data = new JSONObject().put("ok", DanaListener.allowed(c) && DanaListener.connected).put("odd", o.optInt("odd")).put("items", part);
            JSONObject r = post(o.getString("url"), new JSONObject().put("fn", "hqPayIn").put("args", new JSONArray().put(o.getString("key")).put(data)));
            boolean more;
            if (!r.optBoolean("ok")) {
                boolean out = r.optString("error").contains("tidak dikenal");   // cut off in HQ: stop asking until connected again
                if (out) synchronized (LOCK) { JSONObject n = read(c); if (o.getString("key").equals(n.optString("key"))) write(c, n.put("refused", true)); }
                return out;
            }
            JSONObject d = r.optJSONObject("data");
            JSONArray done = d == null ? null : d.optJSONArray("done"), say = d == null ? null : d.optJSONArray("say");
            synchronized (LOCK) {
                JSONObject n = read(c);
                JSONArray old = n.optJSONArray("queue"), left = new JSONArray();
                String got = done == null ? "" : done.toString();
                for (int i = 0; old != null && i < old.length(); i++) if (!got.contains(old.getJSONObject(i).getString("fp"))) left.put(old.get(i));
                n.put("queue", left); n.remove("refused");
                if (n.has("key")) write(c, n);
                more = left.length() > 0 && done != null && done.length() > 0;
            }
            for (int i = 0; say != null && i < say.length(); i++) show(c, say.getJSONObject(i).optString("title"), say.getJSONObject(i).optString("body"));
            WebActivity.js("window.xnkDanaCb && window.xnkDanaCb(" + part.length() + ")", null);
            return !more || send(c);
        } catch (Exception e) { return false; }
    }

    private static JSONObject post(String url, JSONObject body) throws Exception {
        HttpURLConnection h = (HttpURLConnection) new URL(url).openConnection();
        try {
            h.setInstanceFollowRedirects(false);
            h.setConnectTimeout(15000); h.setReadTimeout(30000);
            h.setRequestMethod("POST"); h.setDoOutput(true);
            h.setRequestProperty("Content-Type", "text/plain");
            try (OutputStream w = h.getOutputStream()) { w.write(body.toString().getBytes(StandardCharsets.UTF_8)); }
            if (h.getResponseCode() != 200) throw new Exception("http " + h.getResponseCode());
            ByteArrayOutputStream b = new ByteArrayOutputStream();
            try (InputStream in = h.getInputStream()) { byte[] buf = new byte[4096]; int n; while ((n = in.read(buf)) > 0 && b.size() < 65536) b.write(buf, 0, n); }
            return new JSONObject(b.toString("UTF-8"));
        } finally { h.disconnect(); }
    }

    private static void show(Context c, String title, String text) {
        if (title.isEmpty()) return;
        Intent open = new Intent(c, MainActivity.class).setData(Uri.parse(BuildConfig.HOME + "#uang")).addFlags(Intent.FLAG_ACTIVITY_NEW_TASK);
        Notification.Builder b = XnkChannels.builder(c, XnkChannels.PENTING).setSmallIcon(R.drawable.ic_notif).setContentTitle(title).setContentText(text)
            .setStyle(new Notification.BigTextStyle().bigText(text)).setAutoCancel(true)
            .setContentIntent(PendingIntent.getActivity(c, title.hashCode(), open, PendingIntent.FLAG_UPDATE_CURRENT | PendingIntent.FLAG_IMMUTABLE));
        XnkChannels.old(c, b, false);
        try { c.getSystemService(NotificationManager.class).notify("bayar-" + System.nanoTime(), 1, b.build()); } catch (RuntimeException e) { /* not allowed: HQ still shows it */ }
    }
}
