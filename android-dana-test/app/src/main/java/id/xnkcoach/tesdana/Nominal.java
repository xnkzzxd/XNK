package id.xnkcoach.tesdana;

import java.util.ArrayList;
import java.util.List;
import java.util.regex.Matcher;
import java.util.regex.Pattern;

/** Rupiah amounts in a text, and which apps count as DANA. Pure, so it is tested without a phone. */
final class Nominal {
    // "Rp1.037", "Rp 1.037", "Rp1037", "IDR 1,037", "Rp1.037,00". A separator counts only before exactly three digits.
    private static final Pattern RP = Pattern.compile("(?i)(?<![a-z])(?:rp|idr)\\.?[\\s\\u00a0]*([0-9]{1,3}(?:[.,][0-9]{3})+(?![0-9])|[0-9]+)");

    private Nominal() {}

    static List<Long> all(String text) {
        List<Long> out = new ArrayList<>();
        if (text == null) return out;
        Matcher m = RP.matcher(text);
        while (m.find()) {
            String d = m.group(1).replaceAll("[.,]", "");
            if (d.length() > 12) continue;
            long n = Long.parseLong(d);
            if (!out.contains(n)) out.add(n);
        }
        return out;
    }

    /** The DANA app is "id.dana". Related packages are kept in this test only, because DANA Bisnis may use another name. */
    static boolean isDana(String pkg) {
        return pkg != null && (pkg.equals("id.dana") || pkg.startsWith("id.dana."));
    }
}
