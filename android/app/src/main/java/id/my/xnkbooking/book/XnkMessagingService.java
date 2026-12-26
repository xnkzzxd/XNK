package id.my.xnkbooking.book;

import android.app.Notification;
import android.app.NotificationManager;
import android.app.PendingIntent;
import android.content.Intent;
import android.graphics.Bitmap;
import android.graphics.BitmapFactory;
import android.graphics.BitmapShader;
import android.graphics.Canvas;
import android.graphics.Color;
import android.graphics.Matrix;
import android.graphics.Paint;
import android.graphics.Shader;
import android.graphics.Typeface;
import android.os.Build;

import com.google.firebase.messaging.FirebaseMessagingService;
import com.google.firebase.messaging.RemoteMessage;

import org.json.JSONArray;
import org.json.JSONException;
import org.json.JSONObject;

import java.io.InputStream;
import java.net.HttpURLConnection;
import java.net.URL;
import java.util.concurrent.CountDownLatch;
import java.util.concurrent.TimeUnit;

// FCM for the WebView shell (all coach-side apps, client apps on phones without a TWA browser).
//   - v2 (Fase AS Wave 3, T-3752): a data message with the whole payload; the app draws it itself: its own channel with
//     Pulse or none, the coach photo, and the picture with today's hours and names. While the app is open the page shows its
//     own banner instead (window.xnkPesan, part 54).
//   - the older form (devices not saved again yet, or a payload too long): in the background Android shows it itself on
//     channel "xnk"; here only while the app is open.
public class XnkMessagingService extends FirebaseMessagingService {
    @Override
    public void onNewToken(String token) {
        XnkPush.prefs(this).edit().putString("token", token).apply();
    }

    @Override
    public void onMessageReceived(RemoteMessage msg) {
        if (!XnkPush.enabled(this)) return;
        String d = msg.getData().get("d");
        if (d != null) {
            try { draw(new JSONObject(d), d); return; } catch (JSONException e) { return; }
        }
        RemoteMessage.Notification n = msg.getNotification();
        if (n == null) return;
        show(n.getTitle(), n.getBody(), msg.getData().get("url"), n.getTag(), msg.getData().get("kind"), false, null, null, 0);
    }

    private void draw(JSONObject p, String raw) {
        String kind = p.optString("kind");
        boolean silent = p.optInt("s") == 1;
        if (shownInApp(p, silent)) return;
        JSONObject x = p.optJSONObject("x");
        Bitmap face = x == null ? null : face(x.optString("ikon"));
        JSONObject pic = x == null ? null : x.optJSONObject("pic");
        Bitmap day = pic != null && "hari".equals(pic.optString("t")) ? day(pic) : null;
        show(p.optString("title"), p.optString("body"), p.optString("url"), p.optString("tag"), kind, silent, face, day, p.optLong("ts"));
    }

    /** The open page answers true when it showed the message as its own banner. No answer in 1.5 s = a normal notification. */
    private boolean shownInApp(JSONObject p, boolean silent) {
        if (!WebActivity.front) return false;
        try {
            JSONObject o = new JSONObject().put("title", p.optString("title")).put("body", p.optString("body"))
                .put("url", p.optString("url")).put("kind", p.optString("kind")).put("senyap", silent);
            CountDownLatch wait = new CountDownLatch(1);
            boolean[] yes = { false };
            WebActivity.js("!!(window.xnkPesan&&window.xnkPesan(" + o + "))", r -> { yes[0] = "true".equals(r); wait.countDown(); });
            wait.await(1500, TimeUnit.MILLISECONDS);
            return yes[0];
        } catch (JSONException | InterruptedException e) { return false; }
    }

    private void show(String title, String body, String url, String tag, String kind, boolean silent, Bitmap face, Bitmap pic, long ts) {
        Intent open = new Intent(this, MainActivity.class).addFlags(Intent.FLAG_ACTIVITY_NEW_TASK);
        if (url != null) open.putExtra("url", url);
        if (tag == null || tag.isEmpty()) tag = "xnk";
        PendingIntent pi = PendingIntent.getActivity(this, tag.hashCode(), open,
            PendingIntent.FLAG_UPDATE_CURRENT | PendingIntent.FLAG_IMMUTABLE);
        Notification.Builder b = XnkChannels.builder(this, XnkChannels.pick(this, kind, silent));
        XnkChannels.old(this, b, silent);
        b.setSmallIcon(R.drawable.ic_notif).setContentTitle(title).setContentText(body).setAutoCancel(true).setContentIntent(pi);
        if (ts > 0) b.setWhen(ts).setShowWhen(true);
        if (face != null) b.setLargeIcon(face);
        if (pic != null) b.setStyle(new Notification.BigPictureStyle().bigPicture(pic).setSummaryText(""));
        else b.setStyle(new Notification.BigTextStyle().bigText(body));
        getSystemService(NotificationManager.class).notify(tag, 1, b.build());
    }

    /** The coach photo, round. None in 5 seconds = the notification comes without it. */
    private static Bitmap face(String url) {
        if (url == null || !url.startsWith("https://")) return null;
        HttpURLConnection c = null;
        try {
            c = (HttpURLConnection) new URL(url).openConnection();
            c.setConnectTimeout(3000);
            c.setReadTimeout(3000);
            if (c.getResponseCode() != 200 || c.getContentLength() > 6000000) return null;
            Bitmap in;
            try (InputStream s = c.getInputStream()) {
                BitmapFactory.Options o = new BitmapFactory.Options();
                o.inSampleSize = c.getContentLength() > 1000000 ? 4 : 1;
                in = BitmapFactory.decodeStream(s, null, o);
            }
            if (in == null) return null;
            int side = 192, k = Math.min(in.getWidth(), in.getHeight());
            Bitmap out = Bitmap.createBitmap(side, side, Bitmap.Config.ARGB_8888);
            BitmapShader sh = new BitmapShader(in, Shader.TileMode.CLAMP, Shader.TileMode.CLAMP);
            Matrix m = new Matrix();
            m.setTranslate(-(in.getWidth() - k) / 2f, -(in.getHeight() - k) / 2f);
            m.postScale((float) side / k, (float) side / k);
            sh.setLocalMatrix(m);
            Paint p = new Paint(Paint.ANTI_ALIAS_FLAG | Paint.FILTER_BITMAP_FLAG);
            p.setShader(sh);
            new Canvas(out).drawCircle(side / 2f, side / 2f, side / 2f, p);
            return out;
        } catch (Exception | OutOfMemoryError e) {
            return null;
        } finally {
            if (c != null) c.disconnect();
        }
    }

    /** Today's sessions, hour and first name. The same drawing as kabarGambar "hari" (part 52); change both together. */
    private Bitmap day(JSONObject pic) {
        try {
            JSONArray l = pic.getJSONArray("l");
            int more = pic.optInt("m"), n = l.length() + (more > 0 ? 1 : 0);
            if (n == 0) return null;
            Bitmap out = Bitmap.createBitmap(1024, 512, Bitmap.Config.ARGB_8888);
            Canvas g = new Canvas(out);
            g.drawColor(0xFF0B0B0B);
            Typeface anton = Build.VERSION.SDK_INT >= 26 ? getResources().getFont(R.font.anton) : Typeface.create("sans-serif-condensed", Typeface.BOLD);
            Typeface bold = Typeface.create("sans-serif-medium", Typeface.NORMAL);
            Paint p = new Paint(Paint.ANTI_ALIAS_FLAG);
            p.setColor(Color.WHITE);
            boolean two = n > 3;
            int half = two ? (n + 1) / 2 : n;
            float step = 456f / Math.max(half, two ? 1 : 2), size = Math.min(104, step * 0.66f), wide = two ? 452 : 944;
            for (int i = 0; i < n; i++) {
                String hour = i < l.length() ? l.getJSONArray(i).optString(0) : "+" + more;
                String who = i < l.length() ? l.getJSONArray(i).optString(1) : "";
                float x = 40 + (two ? (i / half) * 492 : 0), y = 28 + step * (i % half) + step / 2 + size * 0.4f;
                p.setTypeface(anton); p.setTextSize(size); p.setTextScaleX(1);
                g.drawText(hour, x, y, p);
                float w = p.measureText(hour) + 26;
                p.setTypeface(bold); p.setTextSize(46);
                float need = p.measureText(who);
                if (need > wide - w) p.setTextSize(46 * (wide - w) / need);
                g.drawText(who, x + w, y - size * 0.07f, p);
            }
            if (two) { p.setColor(0xFF4A4A47); p.setStrokeWidth(3); g.drawLine(512, 48, 512, 464, p); }
            return out;
        } catch (Exception | OutOfMemoryError e) {
            return null;
        }
    }
}
