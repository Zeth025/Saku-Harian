package id.sakuharian.app;

import org.junit.Test;
import static org.junit.Assert.*;

public class UpdatePolicyTest {
    private static final String GOOD = "https://saku-harian-updates.vercel.app/releases/Saku-Harian-Android-1.0.0.apk";
    @Test public void acceptsOnlyOurHttpsReleasePath() {
        assertTrue(UpdatePolicy.validApkUrl(GOOD));
        assertFalse(UpdatePolicy.validApkUrl(null));
        assertFalse(UpdatePolicy.validApkUrl(GOOD.replace("https:","http:")));
        assertFalse(UpdatePolicy.validApkUrl(GOOD.replace("saku-harian-updates.vercel.app","evil.example")));
        assertFalse(UpdatePolicy.validApkUrl(GOOD.replace("saku-harian-updates.vercel.app","saku-harian-updates.vercel.app.evil.example")));
        assertFalse(UpdatePolicy.validApkUrl(GOOD.replace("https://","https://evil.example@")));
        assertFalse(UpdatePolicy.validApkUrl(GOOD.replace(".app/", ".app:443/")));
        assertFalse(UpdatePolicy.validApkUrl(GOOD + "?redirect=https://evil.example"));
        assertFalse(UpdatePolicy.validApkUrl(GOOD + "#fragment"));
        assertFalse(UpdatePolicy.validApkUrl(GOOD.replace("/releases/", "/releases/../")));
        assertFalse(UpdatePolicy.validApkUrl(GOOD.replace("/releases/", "/releases%2F")));
        assertFalse(UpdatePolicy.validApkUrl(GOOD.replace(".apk", ".zip")));
    }
    @Test public void hashesMustBeFullSha256() {
        String hash="6B45A6FF1DBA6FB9467382FCC8539BD24BC9FAB90C6C48E48373F00EFD0202FA";
        assertTrue(UpdatePolicy.validSha256(hash));
        assertEquals(hash.toLowerCase(java.util.Locale.ROOT),UpdatePolicy.normalizedSha256(hash));
        assertFalse(UpdatePolicy.validSha256(hash.substring(1)));
        assertFalse(UpdatePolicy.validSha256(hash.substring(1)+"g"));
        assertFalse(UpdatePolicy.validSha256(null));
    }
    @Test public void versionsAreConstrainedAndDoNotWrap() {
        assertTrue(UpdatePolicy.validVersionCode(4));
        assertTrue(UpdatePolicy.validVersionCode(Integer.MAX_VALUE));
        assertFalse(UpdatePolicy.validVersionCode(0));
        assertFalse(UpdatePolicy.validVersionCode(-1));
        assertFalse(UpdatePolicy.validVersionCode((long)Integer.MAX_VALUE+1));
        assertTrue(UpdatePolicy.validVersionName("1.0.0"));
        assertFalse(UpdatePolicy.validVersionName("<script>"));
        assertFalse(UpdatePolicy.validVersionName(""));
        assertFalse(UpdatePolicy.validVersionName(null));
        assertFalse(UpdatePolicy.validVersionName("a".repeat(51)));
    }
}
