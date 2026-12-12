package id.sakuharian.app;

/** Restrict data sent to the Android document picker to simple names and MIME types. */
final class ExportUtil {
    private ExportUtil() {}
    static String safeFilename(String filename) {
        String safe = filename == null ? "" : filename.replaceAll("[^A-Za-z0-9._ -]", "_").trim();
        if (safe.isEmpty() || ".".equals(safe) || "..".equals(safe)) return "saku-harian.txt";
        return safe.length() > 100 ? safe.substring(0, 100) : safe;
    }
    static String safeMime(String type) {
        return "text/csv".equals(type) || "application/json".equals(type) ? type : "text/plain";
    }
}
