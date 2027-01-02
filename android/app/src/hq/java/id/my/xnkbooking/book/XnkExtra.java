package id.my.xnkbooking.book;

import android.content.ComponentName;
import android.content.Intent;
import android.os.Build;
import android.provider.Settings;
import android.webkit.JavascriptInterface;
import android.webkit.WebView;

import org.json.JSONException;
import org.json.JSONObject;

// T-4208: window.XNKDana in XNK HQ. state() → {allowed, mine, connected, waiting, refused}; connect(key, url) keeps the key the
// server made for this phone; allow() opens the phone's own permission screen; forget() drops everything.
// The page hears news through window.xnkDanaCb().
final class XnkExtra {
    private static boolean asked;

    private XnkExtra() { }

    static void attach(WebActivity act, WebView web) {
        web.addJavascriptInterface(new Bridge(act), "XNKDana");
        DanaBox.schedule(act);
    }

    static void resume(WebActivity act) {
        if (!DanaBox.ready(act)) return;
        if (asked) { asked = false; DanaListener.rebind(act); }
        DanaBox.sendSoon(act);
    }

    static final class Bridge {
        private final WebActivity act;
        Bridge(WebActivity act) { this.act = act; }

        /** Only our own HQ page gets answers, no other page and no frame of another site. */
        private static boolean page() {
            String u = WebActivity.pageUrl;
            return WebActivity.pageOurs && u != null && u.startsWith("https://xnkcoach.id/adminxnk/");
        }

        @JavascriptInterface
        public String state() {
            if (!page()) return "null";
            try {
                return new JSONObject().put("allowed", DanaListener.allowed(act)).put("mine", DanaBox.ready(act)).put("connected", DanaListener.connected)
                    .put("waiting", DanaBox.waiting(act)).put("refused", DanaBox.refused(act)).toString();
            } catch (JSONException e) { return "null"; }
        }

        @JavascriptInterface
        public boolean connect(String key, String url) {
            if (!page() || !DanaBox.connect(act, key, url)) return false;
            DanaBox.schedule(act);
            DanaListener.rebind(act);
            DanaBox.sendSoon(act);
            return true;
        }

        @JavascriptInterface
        public void allow() {
            if (!page()) return;
            asked = true;
            act.runOnUiThread(() -> {
                ComponentName me = new ComponentName(act, DanaListener.class);
                try {
                    if (Build.VERSION.SDK_INT >= 30) {
                        act.startActivity(new Intent(Settings.ACTION_NOTIFICATION_LISTENER_DETAIL_SETTINGS)
                            .putExtra(Settings.EXTRA_NOTIFICATION_LISTENER_COMPONENT_NAME, me.flattenToString()));
                        return;
                    }
                } catch (RuntimeException e) { /* some phones have only the list */ }
                try { act.startActivity(new Intent(Settings.ACTION_NOTIFICATION_LISTENER_SETTINGS)); } catch (RuntimeException e) { asked = false; }
            });
        }

        @JavascriptInterface
        public void forget() { if (page()) DanaBox.forget(act); }
    }
}
