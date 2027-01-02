package id.xnkcoach.tesdana;

import android.content.Context;
import android.content.SharedPreferences;

import org.json.JSONArray;
import org.json.JSONException;
import org.json.JSONObject;

/** What was seen, newest first, at most 100 rows. Stays in this app on this phone. */
final class Catatan {
    private static final int MAX = 100;

    private Catatan() {}

    static SharedPreferences prefs(Context c) { return c.getSharedPreferences("tes", Context.MODE_PRIVATE); }

    static synchronized JSONArray all(Context c) {
        try { return new JSONArray(prefs(c).getString("log", "[]")); } catch (JSONException e) { return new JSONArray(); }
    }

    static synchronized void add(Context c, JSONObject row) {
        JSONArray old = all(c), out = new JSONArray();
        out.put(row);
        for (int i = 0; i < old.length() && out.length() < MAX; i++) out.put(old.opt(i));
        prefs(c).edit().putString("log", out.toString()).commit();
    }

    /** The same notification, unchanged, is not written twice (the phone hands over old ones again after a restart). */
    static synchronized boolean has(Context c, String id) {
        JSONArray a = all(c);
        for (int i = 0; i < a.length(); i++) if (id.equals(a.optJSONObject(i).optString("id"))) return true;
        return false;
    }

    static void clear(Context c) { prefs(c).edit().remove("log").commit(); }
}
