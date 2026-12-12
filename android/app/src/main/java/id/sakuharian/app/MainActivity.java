package id.sakuharian.app;

import android.Manifest;
import android.app.Activity;
import android.app.AlertDialog;
import android.content.Intent;
import android.content.pm.PackageManager;
import android.content.res.Configuration;
import android.graphics.Color;
import android.graphics.Insets;
import android.net.Uri;
import android.os.Build;
import android.os.Bundle;
import android.print.PrintManager;
import android.view.View;
import android.view.WindowInsets;
import android.view.WindowInsetsController;
import android.webkit.JavascriptInterface;
import android.webkit.JsResult;
import android.webkit.PermissionRequest;
import android.webkit.ValueCallback;
import android.webkit.WebChromeClient;
import android.webkit.WebResourceRequest;
import android.webkit.WebResourceResponse;
import android.webkit.WebSettings;
import android.webkit.WebView;
import android.webkit.WebViewClient;
import android.widget.FrameLayout;
import android.widget.Toast;
import java.io.ByteArrayInputStream;
import java.io.IOException;
import java.io.InputStream;
import java.io.OutputStream;
import java.nio.charset.StandardCharsets;
import java.util.ArrayList;
import org.json.JSONObject;

public final class MainActivity extends Activity {
    private static final String HOST="appassets.androidplatform.net";
    private static final String HOME="https://"+HOST+"/index.html";
    private static final int PICK_FILE=100, SAVE_FILE=101, CAMERA_PERMISSION=102;
    private WebView webView;
    private FrameLayout root;
    private UpdateManager updates;
    private ValueCallback<Uri[]> fileCallback;
    private PermissionRequest cameraRequest;
    private byte[] pendingExport;

    @Override public void onCreate(Bundle savedInstanceState) {
        super.onCreate(savedInstanceState);
        getWindow().setStatusBarColor(Color.rgb(255,210,30));
        getWindow().setNavigationBarColor(Color.rgb(251,249,244));
        getWindow().getDecorView().setSystemUiVisibility(View.SYSTEM_UI_FLAG_LIGHT_STATUS_BAR | (Build.VERSION.SDK_INT>=26 ? View.SYSTEM_UI_FLAG_LIGHT_NAVIGATION_BAR : 0));
        root=new FrameLayout(this); root.setBackgroundColor(Color.rgb(255,210,30));
        if (Build.VERSION.SDK_INT>=30) {
            getWindow().setDecorFitsSystemWindows(false);
            root.setOnApplyWindowInsetsListener((view,insets)->{
                Insets bars=insets.getInsets(WindowInsets.Type.systemBars() | WindowInsets.Type.displayCutout());
                view.setPadding(bars.left,bars.top,bars.right,bars.bottom);return insets;
            });
        } else root.setFitsSystemWindows(true);
        webView=new WebView(this);
        webView.setBackgroundColor(Color.rgb(255,210,30));
        WebSettings ws=webView.getSettings();
        ws.setJavaScriptEnabled(true); ws.setDomStorageEnabled(true);
        ws.setAllowFileAccess(false); ws.setAllowContentAccess(true);
        ws.setJavaScriptCanOpenWindowsAutomatically(false); ws.setSupportMultipleWindows(false);
        ws.setMixedContentMode(WebSettings.MIXED_CONTENT_NEVER_ALLOW);
        if (Build.VERSION.SDK_INT>=26) ws.setSafeBrowsingEnabled(true);
        updates=new UpdateManager(this);
        webView.addJavascriptInterface(new NativeBridge(),"AndroidBridge");
        webView.setWebViewClient(new LockedClient());
        webView.setWebChromeClient(new Chrome());
        root.addView(webView,new FrameLayout.LayoutParams(-1,-1)); setContentView(root);
        webView.loadUrl(HOME);
    }
    @Override public void onBackPressed(){if(webView!=null)webView.evaluateJavascript("window.handleAndroidBack && window.handleAndroidBack()",null);else super.onBackPressed();}
    @Override protected void onDestroy(){ if(updates!=null)updates.shutdown();if(cameraRequest!=null){cameraRequest.deny();cameraRequest=null;}if(fileCallback!=null){fileCallback.onReceiveValue(null);fileCallback=null;}if(webView!=null){webView.removeJavascriptInterface("AndroidBridge");webView.destroy();webView=null;}super.onDestroy(); }

    private static String systemTheme(Configuration config) {
        return (config.uiMode & Configuration.UI_MODE_NIGHT_MASK) == Configuration.UI_MODE_NIGHT_YES ? "dark" : "light";
    }
    @Override public void onConfigurationChanged(Configuration config) {
        super.onConfigurationChanged(config);
        if (webView != null) webView.evaluateJavascript("window.sakuSystemThemeChanged && window.sakuSystemThemeChanged("+JSONObject.quote(systemTheme(config))+")",null);
    }
    private void applySystemBars(String theme, String palette) {
        if (!"dark".equals(theme) && !"light".equals(theme)) return;
        int accent;
        if ("sun".equals(palette)) accent=Color.rgb(255,210,30);
        else if ("sky".equals(palette)) accent=Color.rgb(139,211,249);
        else if ("mint".equals(palette)) accent=Color.rgb(140,224,181);
        else return;
        boolean dark="dark".equals(theme);
        int background=dark?Color.rgb(17,20,27):accent;
        getWindow().setStatusBarColor(background);
        getWindow().setNavigationBarColor(dark?Color.rgb(32,35,43):Color.rgb(251,249,244));
        if (root!=null) root.setBackgroundColor(background);
        if (webView!=null) webView.setBackgroundColor(background);
        if (Build.VERSION.SDK_INT>=30) {
            WindowInsetsController controller=getWindow().getInsetsController();
            if (controller!=null) {
                int mask=WindowInsetsController.APPEARANCE_LIGHT_STATUS_BARS|WindowInsetsController.APPEARANCE_LIGHT_NAVIGATION_BARS;
                controller.setSystemBarsAppearance(dark?0:mask,mask);
            }
        } else {
            getWindow().getDecorView().setSystemUiVisibility(dark?0:View.SYSTEM_UI_FLAG_LIGHT_STATUS_BAR|View.SYSTEM_UI_FLAG_LIGHT_NAVIGATION_BAR);
        }
    }
    void sendUpdateResult(String channel, JSONObject result) {
        final String callback="check".equals(channel)?"sakuUpdateCheckResult":"install".equals(channel)?"sakuUpdateInstallResult":null;
        if (callback==null || result==null) return;
        runOnUiThread(()->{if(webView!=null && !isFinishing() && !isDestroyed())webView.evaluateJavascript("window."+callback+" && window."+callback+"("+result.toString()+")",null);});
    }
    private static boolean isTrusted(Uri uri){return uri!=null && "https".equals(uri.getScheme()) && HOST.equals(uri.getHost()) && uri.getPort()==-1;}
    private final class LockedClient extends WebViewClient {
        @Override public boolean shouldOverrideUrlLoading(WebView view,WebResourceRequest req){return !isTrusted(req.getUrl()) || !"/index.html".equals(req.getUrl().getPath());}
        @Override public WebResourceResponse shouldInterceptRequest(WebView view,WebResourceRequest req){
            Uri uri=req.getUrl();
            if(isTrusted(uri)){
                String path=uri.getPath(); String asset=null, mime="text/html", encoding="UTF-8";
                if("/index.html".equals(path) || "/".equals(path)) asset="index.html";
                else if("/archivo-latin.woff2".equals(path)){asset="archivo-latin.woff2";mime="font/woff2";encoding=null;}
                if(asset!=null)try{return new WebResourceResponse(mime,encoding,getAssets().open(asset));}catch(IOException ignored){}
            }
            return new WebResourceResponse("text/plain","UTF-8",403,"Blocked",null,new ByteArrayInputStream(new byte[0]));
        }
    }
    private final class Chrome extends WebChromeClient {
        @Override public void onPermissionRequest(PermissionRequest request){
            if(!isTrusted(request.getOrigin())){request.deny();return;}
            ArrayList<String> allowed=new ArrayList<>();
            for(String resource:request.getResources()) if(PermissionRequest.RESOURCE_VIDEO_CAPTURE.equals(resource))allowed.add(resource);
            if(allowed.size()!=1 || request.getResources().length!=1){request.deny();return;}
            if(checkSelfPermission(Manifest.permission.CAMERA)==PackageManager.PERMISSION_GRANTED)request.grant(new String[]{PermissionRequest.RESOURCE_VIDEO_CAPTURE});
            else { if(cameraRequest!=null)cameraRequest.deny();cameraRequest=request;requestPermissions(new String[]{Manifest.permission.CAMERA},CAMERA_PERMISSION); }
        }
        @Override public void onPermissionRequestCanceled(PermissionRequest request){if(cameraRequest==request)cameraRequest=null;}
        @Override public boolean onJsConfirm(WebView view,String url,String message,JsResult result){
            if(!isTrusted(Uri.parse(url))){result.cancel();return true;}
            new AlertDialog.Builder(MainActivity.this).setMessage(message).setPositiveButton("Ya",(d,w)->result.confirm()).setNegativeButton("Batal",(d,w)->result.cancel()).setOnCancelListener(d->result.cancel()).show();return true;
        }
        @Override public boolean onJsAlert(WebView view,String url,String message,JsResult result){
            if(!isTrusted(Uri.parse(url))){result.cancel();return true;}
            new AlertDialog.Builder(MainActivity.this).setMessage(message).setPositiveButton("OK",(d,w)->result.confirm()).setOnCancelListener(d->result.cancel()).show();return true;
        }
        @Override public boolean onShowFileChooser(WebView view,ValueCallback<Uri[]> callback,FileChooserParams params){
            if(fileCallback!=null)fileCallback.onReceiveValue(null);fileCallback=callback;
            try {
                Intent intent=new Intent(Intent.ACTION_OPEN_DOCUMENT); intent.addCategory(Intent.CATEGORY_OPENABLE);
                String type="*/*";String[] accepted=params.getAcceptTypes();
                if(accepted!=null)for(String a:accepted)if(a!=null&&a.startsWith("image/")){type="image/*";break;}
                intent.setType(type);intent.addFlags(Intent.FLAG_GRANT_READ_URI_PERMISSION);
                startActivityForResult(intent,PICK_FILE);return true;
            } catch(Exception e){fileCallback=null;callback.onReceiveValue(null);Toast.makeText(MainActivity.this,"Pemilih file tidak tersedia",Toast.LENGTH_SHORT).show();return false;}
        }
    }
    @Override public void onRequestPermissionsResult(int requestCode,String[] permissions,int[] results){
        super.onRequestPermissionsResult(requestCode,permissions,results);
        if(requestCode==CAMERA_PERMISSION && cameraRequest!=null){PermissionRequest r=cameraRequest;cameraRequest=null;if(results.length>0&&results[0]==PackageManager.PERMISSION_GRANTED)r.grant(new String[]{PermissionRequest.RESOURCE_VIDEO_CAPTURE});else r.deny();}
    }
    @Override protected void onActivityResult(int request,int result,Intent data){
        super.onActivityResult(request,result,data);
        if(request==PICK_FILE && fileCallback!=null){Uri[] value=(result==RESULT_OK&&data!=null&&data.getData()!=null)?new Uri[]{data.getData()}:null;fileCallback.onReceiveValue(value);fileCallback=null;}
        else if(request==SAVE_FILE){
            byte[] bytes=pendingExport;pendingExport=null;
            if(result==RESULT_OK&&data!=null&&data.getData()!=null&&bytes!=null){
                try(OutputStream out=getContentResolver().openOutputStream(data.getData())){if(out==null)throw new IOException();out.write(bytes);Toast.makeText(this,"Berkas disimpan.",Toast.LENGTH_SHORT).show();}
                catch(Exception e){Toast.makeText(this,"Berkas gagal disimpan.",Toast.LENGTH_LONG).show();}
            }
        }
    }
    private final class NativeBridge {
        @JavascriptInterface public String getSystemTheme(){return systemTheme(getResources().getConfiguration());}
        @JavascriptInterface public String getAppVersion(){try{return getPackageManager().getPackageInfo(getPackageName(),0).versionName;}catch(Exception e){return "Tidak tersedia";}}
        @JavascriptInterface public void setSystemBars(String theme,String palette){runOnUiThread(()->applySystemBars(theme,palette));}
        @JavascriptInterface public void checkForUpdates(){if(updates!=null)updates.check();}
        @JavascriptInterface public void installUpdate(){if(updates!=null)updates.install();}
        @JavascriptInterface public void exitApp(){runOnUiThread(MainActivity.this::finish);}
        @JavascriptInterface public void printPage(){runOnUiThread(()->{try{PrintManager pm=(PrintManager)getSystemService(PRINT_SERVICE);pm.print("Laporan Saku Harian",webView.createPrintDocumentAdapter("Laporan Saku Harian"),null);}catch(Exception e){Toast.makeText(MainActivity.this,"Cetak tidak tersedia.",Toast.LENGTH_SHORT).show();}});}
        @JavascriptInterface public void saveFile(String filename,String text,String type){
            if(text==null){runOnUiThread(()->Toast.makeText(MainActivity.this,"Berkas kosong.",Toast.LENGTH_LONG).show());return;}
            byte[] bytes=text.getBytes(StandardCharsets.UTF_8);
            if(bytes.length>5_000_000){runOnUiThread(()->Toast.makeText(MainActivity.this,"Berkas melebihi 5 MB.",Toast.LENGTH_LONG).show());return;}
            final String name=ExportUtil.safeFilename(filename);
            final String mime=ExportUtil.safeMime(type);
            runOnUiThread(()->{try{pendingExport=bytes;Intent intent=new Intent(Intent.ACTION_CREATE_DOCUMENT);intent.addCategory(Intent.CATEGORY_OPENABLE);intent.setType(mime);intent.putExtra(Intent.EXTRA_TITLE,name);startActivityForResult(intent,SAVE_FILE);}catch(Exception e){pendingExport=null;Toast.makeText(MainActivity.this,"Penyimpanan tidak tersedia.",Toast.LENGTH_LONG).show();}});
        }
    }
}
