package id.my.xnkbooking.book;

import java.util.regex.Matcher;
import java.util.regex.Pattern;

/** Reads the amount in DANA's payment notification: "Pembayaran Masuk" / "Rp1.037 diterima di <toko>." (seen 2 Jan 2027). */
final class DanaText {
    static final long NONE = 0, ODD = -1;
    private static final Pattern PAID = Pattern.compile("^\\s*Rp\\.?[\\s\\u00a0]*([0-9]{1,3}(?:\\.[0-9]{3})+|[0-9]+)(?:,00)?\\s+diterima\\s+di\\s", Pattern.CASE_INSENSITIVE);

    private DanaText() { }

    /** The amount; NONE = not a payment; ODD = it says a payment came in, but the amount cannot be read (the text changed). */
    static long amount(String title, String text) {
        Matcher m = PAID.matcher(text == null ? "" : text);
        if (m.find()) {
            String d = m.group(1).replace(".", "");
            long n = d.length() > 10 ? 0 : Long.parseLong(d);
            return n > 0 ? n : ODD;
        }
        return title != null && title.toLowerCase().contains("pembayaran masuk") && text != null && !text.trim().isEmpty() ? ODD : NONE;
    }
}
