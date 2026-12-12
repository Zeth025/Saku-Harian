package id.sakuharian.app;

import android.content.ContentProvider;
import android.content.ContentValues;
import android.database.Cursor;
import android.database.MatrixCursor;
import android.net.Uri;
import android.os.ParcelFileDescriptor;
import android.provider.OpenableColumns;
import java.io.File;
import java.io.FileNotFoundException;

/** Shares exactly one validated, private-cache APK with the system installer. */
public final class UpdateFileProvider extends ContentProvider {
    static final String FILE_NAME = "update.apk";
    static File cachedApk(android.content.Context context) {
        return new File(new File(context.getCacheDir(), "updates"), FILE_NAME);
    }
    static Uri updateUri(android.content.Context context) {
        return new Uri.Builder().scheme("content").authority(context.getPackageName()+".updates").appendPath(FILE_NAME).build();
    }
    private boolean allowed(Uri uri) {
        return getContext() != null && uri != null && "content".equals(uri.getScheme())
            && (getContext().getPackageName()+".updates").equals(uri.getAuthority())
            && ("/"+FILE_NAME).equals(uri.getPath()) && uri.getQuery() == null && uri.getFragment() == null;
    }
    @Override public boolean onCreate() { return true; }
    @Override public String getType(Uri uri) { return allowed(uri) ? "application/vnd.android.package-archive" : null; }
    @Override public ParcelFileDescriptor openFile(Uri uri, String mode) throws FileNotFoundException {
        if (!allowed(uri) || !"r".equals(mode)) throw new FileNotFoundException("Berkas tidak tersedia");
        return ParcelFileDescriptor.open(cachedApk(getContext()), ParcelFileDescriptor.MODE_READ_ONLY);
    }
    @Override public Cursor query(Uri uri, String[] projection, String selection, String[] selectionArgs, String sortOrder) {
        if (!allowed(uri)) return null;
        String[] columns = projection != null ? projection : new String[]{OpenableColumns.DISPLAY_NAME, OpenableColumns.SIZE};
        MatrixCursor result = new MatrixCursor(columns, 1);
        MatrixCursor.RowBuilder row = result.newRow();
        for (String column : columns) {
            if (OpenableColumns.DISPLAY_NAME.equals(column)) row.add("Saku-Harian-update.apk");
            else if (OpenableColumns.SIZE.equals(column)) row.add(cachedApk(getContext()).length());
            else row.add(null);
        }
        return result;
    }
    @Override public Uri insert(Uri uri, ContentValues values) { throw new SecurityException("Read only"); }
    @Override public int delete(Uri uri, String selection, String[] selectionArgs) { throw new SecurityException("Read only"); }
    @Override public int update(Uri uri, ContentValues values, String selection, String[] selectionArgs) { throw new SecurityException("Read only"); }
}
