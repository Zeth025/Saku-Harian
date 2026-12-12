package id.sakuharian.app;

import java.net.URI;
import java.util.Locale;

/** Pure validation rules: the updater must never become a general-purpose URL loader. */
final class UpdatePolicy {
    static final String HOST = "saku-harian-updates.vercel.app";
    static final String MANIFEST_URL = "https://" + HOST + "/latest.json";
    static final int MAX_MANIFEST_BYTES = 16 * 1024;
    static final long MAX_APK_BYTES = 50L * 1024 * 1024;
    private UpdatePolicy() {}

    static boolean validVersionCode(long code) {
        return code > 0 && code <= Integer.MAX_VALUE;
    }
    static boolean validVersionName(String name) {
        return name != null && name.matches("[A-Za-z0-9][A-Za-z0-9._-]{0,49}");
    }
    static boolean validSha256(String hash) {
        return hash != null && hash.matches("[0-9a-fA-F]{64}");
    }
    static String normalizedSha256(String hash) {
        return validSha256(hash) ? hash.toLowerCase(Locale.ROOT) : "";
    }
    static boolean validApkUrl(String value) {
        if (value == null || value.length() > 300) return false;
        try {
            URI uri = new URI(value);
            return "https".equals(uri.getScheme()) && HOST.equals(uri.getHost())
                && uri.getPort() == -1 && uri.getRawUserInfo() == null
                && uri.getRawQuery() == null && uri.getRawFragment() == null
                && uri.getRawPath() != null
                && uri.getRawPath().matches("/releases/Saku-Harian-Android-[A-Za-z0-9][A-Za-z0-9._-]{0,70}\\.apk");
        } catch (Exception e) { return false; }
    }
}
