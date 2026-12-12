package id.sakuharian.app;

import android.content.ClipData;
import android.content.Intent;
import android.content.pm.PackageInfo;
import android.content.pm.PackageManager;
import android.content.pm.Signature;
import android.net.Uri;
import android.os.Build;
import android.provider.Settings;
import org.json.JSONException;
import org.json.JSONObject;
import java.io.ByteArrayOutputStream;
import java.io.File;
import java.io.FileOutputStream;
import java.io.IOException;
import java.io.InputStream;
import java.net.URL;
import java.nio.charset.StandardCharsets;
import java.security.MessageDigest;
import java.util.Locale;
import java.util.concurrent.ExecutorService;
import java.util.concurrent.Executors;
import java.util.concurrent.atomic.AtomicBoolean;
import javax.net.ssl.HttpsURLConnection;

/** User-initiated updater. No ledger data or arbitrary URL crosses this boundary. */
final class UpdateManager {
    private final MainActivity activity;
    private final ExecutorService executor = Executors.newSingleThreadExecutor();
    private final AtomicBoolean busy = new AtomicBoolean(false);
    private volatile UpdateInfo available;

    UpdateManager(MainActivity activity) { this.activity = activity; }
    void shutdown() { executor.shutdownNow(); }

    private static final class UpdateInfo {
        final int code;
        final String version, url, sha256;
        UpdateInfo(int code, String version, String url, String sha256) {
            this.code=code; this.version=version; this.url=url; this.sha256=sha256;
        }
    }
    private static final class VerificationFailure extends Exception {
        VerificationFailure() { super("APK tidak lolos pemeriksaan keamanan."); }
    }
    private void emit(String channel, String status, String latest, String message) {
        JSONObject result = new JSONObject();
        try {
            result.put("status", status);
            if (latest != null) result.put("latest", latest);
            if (message != null) result.put("message", message);
        } catch (JSONException ignored) { return; }
        activity.sendUpdateResult(channel, result);
    }
    private static String stringField(JSONObject json, String key) throws JSONException {
        Object value = json.get(key);
        if (!(value instanceof String)) throw new JSONException("Invalid string");
        return (String) value;
    }
    private static long integerField(JSONObject json, String key) throws JSONException {
        Object value = json.get(key);
        if (!(value instanceof Integer) && !(value instanceof Long)) throw new JSONException("Invalid integer");
        return ((Number)value).longValue();
    }
    private UpdateInfo parseManifest(byte[] bytes) throws JSONException {
        JSONObject json = new JSONObject(new String(bytes, StandardCharsets.UTF_8));
        long schema = integerField(json, "schemaVersion");
        long code = integerField(json, "versionCode");
        String version = stringField(json, "versionName");
        String url = stringField(json, "apkUrl");
        String sha = stringField(json, "sha256");
        String packageName = stringField(json, "packageName");
        if (schema != 1 || !activity.getPackageName().equals(packageName)
                || !UpdatePolicy.validVersionCode(code) || !UpdatePolicy.validVersionName(version)
                || !UpdatePolicy.validApkUrl(url) || !UpdatePolicy.validSha256(sha)) {
            throw new JSONException("Invalid update manifest");
        }
        return new UpdateInfo((int)code, version, url, UpdatePolicy.normalizedSha256(sha));
    }
    private static HttpsURLConnection connect(String url, String accept) throws IOException {
        HttpsURLConnection conn = (HttpsURLConnection)new URL(url).openConnection();
        conn.setInstanceFollowRedirects(false); // Do not leave the allowlisted update host.
        conn.setConnectTimeout(12000);
        conn.setReadTimeout(20000);
        conn.setUseCaches(false);
        conn.setRequestMethod("GET");
        conn.setRequestProperty("Accept", accept);
        conn.setRequestProperty("Cache-Control", "no-cache");
        conn.setRequestProperty("User-Agent", "SakuHarian-Updater");
        return conn;
    }
    private static byte[] readManifest() throws IOException {
        HttpsURLConnection conn = connect(UpdatePolicy.MANIFEST_URL, "application/json");
        try {
            if (conn.getResponseCode() != 200 || conn.getContentLengthLong() > UpdatePolicy.MAX_MANIFEST_BYTES) throw new IOException("Update server unavailable");
            try (InputStream in = conn.getInputStream(); ByteArrayOutputStream out = new ByteArrayOutputStream()) {
                byte[] buffer = new byte[4096]; int n, total=0;
                while ((n=in.read(buffer)) != -1) {
                    total += n;
                    if (total > UpdatePolicy.MAX_MANIFEST_BYTES) throw new IOException("Update manifest too large");
                    out.write(buffer,0,n);
                }
                return out.toByteArray();
            }
        } finally { conn.disconnect(); }
    }
    private long installedVersion() throws PackageManager.NameNotFoundException {
        PackageInfo info = activity.getPackageManager().getPackageInfo(activity.getPackageName(), 0);
        return Build.VERSION.SDK_INT >= 28 ? info.getLongVersionCode() : info.versionCode;
    }
    void check() {
        if (!busy.compareAndSet(false,true)) { emit("check", "error", null, "Pemeriksaan lain masih berlangsung."); return; }
        available = null;
        try {
            executor.execute(() -> {
                String status, latest=null, message=null;
                try {
                    UpdateInfo info = parseManifest(readManifest());
                    long current = installedVersion();
                    latest=info.version;
                    if (info.code > current) { available=info; status="available"; }
                    else if (info.code == current) status="current";
                    else status="newer";
                } catch (JSONException e) {
                    status="error"; message="Informasi pembaruan tidak valid. Coba lagi nanti.";
                } catch (Exception e) {
                    status="error"; message="Tidak bisa menghubungi server. Periksa internet dan coba lagi.";
                }
                busy.set(false);
                emit("check", status, latest, message);
            });
        } catch (RuntimeException e) {
            busy.set(false); emit("check", "error", null, "Pemeriksaan tidak dapat dimulai.");
        }
    }
    void install() {
        final UpdateInfo info = available;
        if (info == null) { emit("install", "error", null, "Periksa pembaruan kembali sebelum memasang."); return; }
        if (!busy.compareAndSet(false,true)) { emit("install", "error", null, "Proses pembaruan lain masih berlangsung."); return; }
        activity.runOnUiThread(() -> {
            if (activity.isFinishing() || activity.isDestroyed()) { busy.set(false); return; }
            if (!activity.getPackageManager().canRequestPackageInstalls()) {
                busy.set(false);
                emit("install", "permission", null, "Izinkan pemasangan dari Saku Harian di pengaturan Android, kembali, lalu ketuk Unduh & pasang lagi.");
                try {
                    Intent permission = new Intent(Settings.ACTION_MANAGE_UNKNOWN_APP_SOURCES, Uri.parse("package:"+activity.getPackageName()));
                    activity.startActivity(permission);
                } catch (Exception e) { emit("install", "error", null, "Pengaturan izin pemasangan tidak tersedia di perangkat ini."); }
                return;
            }
            emit("install", "downloading", null, null);
            try {
                executor.execute(() -> {
                    try {
                        if (info.code <= installedVersion()) throw new VerificationFailure();
                        File apk = downloadAndVerify(info);
                        activity.runOnUiThread(() -> openInstaller(apk));
                    } catch (VerificationFailure e) {
                        emit("install", "error", null, "APK tidak cocok, rusak, atau tanda tangannya berbeda. Pemasangan dibatalkan.");
                    } catch (Exception e) {
                        emit("install", "error", null, "Unduhan gagal. Periksa internet dan ruang penyimpanan, lalu coba lagi.");
                    } finally { busy.set(false); }
                });
            } catch (RuntimeException e) { busy.set(false); emit("install", "error", null, "Unduhan tidak dapat dimulai."); }
        });
    }
    private File downloadAndVerify(UpdateInfo info) throws Exception {
        // Revalidate the URL even though the manifest was already checked.
        if (!UpdatePolicy.validApkUrl(info.url)) throw new VerificationFailure();
        File target = UpdateFileProvider.cachedApk(activity);
        File directory = target.getParentFile();
        if (directory == null || (!directory.exists() && !directory.mkdirs()) || !directory.isDirectory()) throw new IOException("Cache unavailable");
        File partial = new File(directory, "update-partial.apk");
        if (partial.exists() && !partial.delete()) throw new IOException("Cannot clear partial download");
        HttpsURLConnection conn = connect(info.url, "application/vnd.android.package-archive, application/octet-stream");
        try {
            if (conn.getResponseCode() != 200 || conn.getContentLengthLong() > UpdatePolicy.MAX_APK_BYTES) throw new IOException("APK unavailable");
            MessageDigest digest = MessageDigest.getInstance("SHA-256");
            long total=0;
            try (InputStream in = conn.getInputStream(); FileOutputStream out = new FileOutputStream(partial)) {
                byte[] buffer=new byte[16384]; int n;
                while ((n=in.read(buffer)) != -1) {
                    total += n;
                    if (total > UpdatePolicy.MAX_APK_BYTES) throw new IOException("APK too large");
                    digest.update(buffer,0,n); out.write(buffer,0,n);
                }
                out.getFD().sync();
            }
            if (total == 0 || !hex(digest.digest()).equals(info.sha256)) throw new VerificationFailure();
            verifyArchive(partial, info);
            if (target.exists() && !target.delete()) throw new IOException("Cannot replace old APK");
            if (!partial.renameTo(target)) throw new IOException("Cannot save APK");
            return target;
        } finally { conn.disconnect(); if (partial.exists()) partial.delete(); }
    }
    private static String hex(byte[] bytes) {
        StringBuilder result = new StringBuilder(bytes.length*2);
        for (byte b : bytes) result.append(String.format(Locale.ROOT, "%02x", b & 0xff));
        return result.toString();
    }
    @SuppressWarnings("deprecation")
    private static Signature[] signers(PackageInfo info) {
        if (info == null) return null;
        if (Build.VERSION.SDK_INT >= 28) return info.signingInfo == null ? null : info.signingInfo.getApkContentsSigners();
        return info.signatures;
    }
    private static boolean sameSigners(Signature[] first, Signature[] second) {
        if (first == null || second == null || first.length == 0 || first.length != second.length) return false;
        boolean[] used = new boolean[second.length];
        for (Signature signer : first) {
            boolean found=false;
            for (int i=0; i<second.length; i++) if (!used[i] && signer.equals(second[i])) { used[i]=true; found=true; break; }
            if (!found) return false;
        }
        return true;
    }
    @SuppressWarnings("deprecation")
    private void verifyArchive(File apk, UpdateInfo expected) throws Exception {
        PackageManager pm=activity.getPackageManager();
        int flags = Build.VERSION.SDK_INT >= 28 ? PackageManager.GET_SIGNING_CERTIFICATES : PackageManager.GET_SIGNATURES;
        PackageInfo archive=pm.getPackageArchiveInfo(apk.getAbsolutePath(), flags);
        PackageInfo installed=pm.getPackageInfo(activity.getPackageName(), flags);
        if (archive == null || !activity.getPackageName().equals(archive.packageName)) throw new VerificationFailure();
        long archiveCode = Build.VERSION.SDK_INT >= 28 ? archive.getLongVersionCode() : archive.versionCode;
        if (archiveCode != expected.code || !expected.version.equals(archive.versionName) || !sameSigners(signers(installed), signers(archive))) throw new VerificationFailure();
    }
    private void openInstaller(File apk) {
        if (activity.isFinishing() || activity.isDestroyed()) return;
        if (!activity.getPackageManager().canRequestPackageInstalls()) {
            emit("install", "permission", null, "Izin pemasangan diperlukan. Ketuk Unduh & pasang lagi untuk membukanya."); return;
        }
        try {
            Uri uri=UpdateFileProvider.updateUri(activity);
            Intent intent=new Intent(Intent.ACTION_VIEW);
            intent.setDataAndType(uri, "application/vnd.android.package-archive");
            intent.setClipData(ClipData.newRawUri("APK pembaruan", uri));
            intent.addFlags(Intent.FLAG_GRANT_READ_URI_PERMISSION);
            activity.startActivity(intent);
            emit("install", "installer", null, "Lanjutkan di layar Android dan pilih Perbarui. Data biasanya tetap ada; simpan cadangan terlebih dahulu.");
        } catch (Exception e) { emit("install", "error", null, "Pemasang Android tidak tersedia. Coba lagi."); }
    }
}
