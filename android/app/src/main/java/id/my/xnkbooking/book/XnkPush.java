package id.my.xnkbooking.book;

import android.Manifest;
import android.app.Activity;
import android.app.NotificationChannel;
import android.app.NotificationManager;
import android.content.Context;
import android.content.SharedPreferences;
import android.content.pm.PackageManager;
import android.net.Uri;
import android.os.Build;
import android.webkit.JavascriptInterface;
import android.webkit.WebView;

import com.google.firebase.FirebaseApp;
import com.google.firebase.FirebaseOptions;
import com.google.firebase.messaging.FirebaseMessaging;

import org.json.JSONObject;

// Fase AL Wave 4b (T-3304): native push for phones without a browser that can run a Trusted Web Activity.
// The WebView has no Web Push, so the page asks this bridge (window.XNKPush) for an FCM token and saves it on the
// server as "fcm:<token>"; the Supabase engine sends through FCM HTTP v1. Firebase is set up in code (no
// google-services.json in the repo); the API key comes from CI (XNK_FCM_API_KEY). Without it everything is off.
final class XnkPush {
    static final String CHANNEL = "xnk";
    private static final String PREFS = "xnk_push";
    private static volatile boolean ready;

    private XnkPush() { }

    static synchronized boolean init(Context ctx) {
        if (ready) return true;
        if (BuildConfig.FCM_API_KEY.isEmpty() || BuildConfig.FCM_APP_ID.isEmpty()) return false;
        try {
            if (FirebaseApp.getApps(ctx).isEmpty()) {
                FirebaseApp.initializeApp(ctx, new FirebaseOptions.Builder()
                    .setApplicationId(BuildConfig.FCM_APP_ID)
                    .setApiKey(BuildConfig.FCM_API_KEY)
                    .setProjectId(BuildConfig.FCM_PROJECT)
                    .setGcmSenderId(BuildConfig.FCM_SENDER)
                    .build());
            }
            if (Build.VERSION.SDK_INT >= 26) {   // the older message form (XnkMessagingService)
                NotificationChannel ch = new NotificationChannel(CHANNEL, "Notifikasi", NotificationManager.IMPORTANCE_HIGH);
                ctx.getSystemService(NotificationManager.class).createNotificationChannel(ch);
            }
            ready = true;
        } catch (Exception e) {
            ready = false;
        }
        return ready;
    }

    static SharedPreferences prefs(Context ctx) { return ctx.getSharedPreferences(PREFS, Context.MODE_PRIVATE); }

    static boolean enabled(Context ctx) {
        NotificationManager nm = ctx.getSystemService(NotificationManager.class);
        if (nm != null && !nm.areNotificationsEnabled()) return false;
        return Build.VERSION.SDK_INT < 33
            || ctx.checkSelfPermission(Manifest.permission.POST_NOTIFICATIONS) == PackageManager.PERMISSION_GRANTED;
    }

    /** A notification's "url": "/?buka=…" is relative to the page that saved the token (the coach's own page). */
    static String resolve(Context ctx, String url) {
        if (url == null || url.isEmpty()) return null;
        if (url.startsWith("/")) {
            String base = prefs(ctx).getString("base", BuildConfig.HOME);
            return base.replaceAll("/?$", "/") + url.substring(1);
        }
        Uri u = Uri.parse(url);
        return "https".equals(u.getScheme()) && WebActivity.isOurs(u) ? url : null;
    }

    /** window.XNKPush in WebActivity. Answers only while one of our pages is open (WebActivity.pageOurs). */
    static final class Bridge {
        private final Activity act;
        private final WebView web;
        Bridge(Activity act, WebView web) { this.act = act; this.web = web; }

        private boolean ours() { return WebActivity.pageOurs; }

        @JavascriptInterface public String ok() { return ours() && ready ? "1" : ""; }

        /** Form 2: this app draws its own notifications; the page saves the phone again with v 2 (part 15). */
        @JavascriptInterface public String v() { return ours() ? "2" : ""; }

        @JavascriptInterface public String perm() {
            if (!ours()) return "denied";
            if (enabled(act)) return "granted";
            return prefs(act).getBoolean("asked", false) ? "denied" : "default";
        }

        @JavascriptInterface public String token() { return ours() ? prefs(act).getString("token", "") : ""; }

        /** Ask for the permission (Android 13+), then get the token; the answer goes to window.xnkNativePush(token, perm). */
        @JavascriptInterface public void ask(String base) {
            if (!ours() || !ready) { answer("", "denied"); return; }
            Uri b = Uri.parse(String.valueOf(base));
            if ("https".equals(b.getScheme()) && WebActivity.isOurs(b)) prefs(act).edit().putString("base", b.toString()).apply();
            act.runOnUiThread(() -> {
                if (Build.VERSION.SDK_INT >= 33 && !enabled(act)) {
                    prefs(act).edit().putBoolean("asked", true).apply();
                    act.requestPermissions(new String[] { Manifest.permission.POST_NOTIFICATIONS }, WebActivity.ASK_NOTIF);
                } else fetch();
            });
        }

        void afterPermission() {
            if (enabled(act)) fetch(); else answer("", "denied");
        }

        private void fetch() {
            if (!enabled(act)) { answer("", "denied"); return; }
            FirebaseMessaging.getInstance().getToken().addOnCompleteListener(t -> {
                String tok = t.isSuccessful() && t.getResult() != null ? t.getResult() : "";
                if (!tok.isEmpty()) prefs(act).edit().putString("token", tok).apply();
                answer(tok, tok.isEmpty() ? "error" : "granted");
            });
        }

        @JavascriptInterface public void forget() {
            if (!ours()) return;
            prefs(act).edit().remove("token").apply();
            try { FirebaseMessaging.getInstance().deleteToken(); } catch (Exception ignored) { }
        }

        private void answer(String tok, String perm) {
            String js = "window.xnkNativePush&&window.xnkNativePush(" + JSONObject.quote(tok) + "," + JSONObject.quote(perm) + ")";
            act.runOnUiThread(() -> web.evaluateJavascript(js, null));
        }
    }
}
