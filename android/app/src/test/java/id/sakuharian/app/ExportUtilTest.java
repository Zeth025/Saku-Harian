package id.sakuharian.app;
import org.junit.Test;
import static org.junit.Assert.*;

public class ExportUtilTest {
    @Test public void replacesPathSeparatorsAndUsesSafeDefault() {
        assertEquals(".._my-backup.json", ExportUtil.safeFilename("../my-backup.json"));
        assertEquals("saku-harian.txt", ExportUtil.safeFilename(null));
        assertEquals("saku-harian.txt", ExportUtil.safeFilename(".."));
    }
    @Test public void limitsLengthAndMime() {
        StringBuilder longName = new StringBuilder(); for (int i=0;i<200;i++) longName.append('a');
        assertEquals(100, ExportUtil.safeFilename(longName.toString()).length());
        assertEquals("application/json", ExportUtil.safeMime("application/json"));
        assertEquals("text/csv", ExportUtil.safeMime("text/csv"));
        assertEquals("text/plain", ExportUtil.safeMime("text/html"));
        assertEquals("text/plain", ExportUtil.safeMime(null));
    }
}
