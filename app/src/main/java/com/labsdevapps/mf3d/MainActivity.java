package com.labsdevapps.mf3d;

import android.app.Activity;
import android.content.ClipData;
import android.content.ClipboardManager;
import android.content.Context;
import android.content.Intent;
import java.util.concurrent.Callable;
import java.util.concurrent.FutureTask;
import java.util.concurrent.TimeUnit;
import android.content.ContentResolver;
import android.content.ContentValues;
import android.net.Uri;
import android.os.Build;
import android.os.Environment;
import android.provider.MediaStore;
import android.util.Base64;
import android.webkit.JavascriptInterface;
import java.io.File;
import java.io.FileOutputStream;
import java.io.OutputStream;
import android.os.Bundle;
import android.graphics.Color;
import android.graphics.Insets;
import android.view.View;
import android.view.WindowInsets;
import android.widget.FrameLayout;
import android.window.OnBackInvokedCallback;
import android.window.OnBackInvokedDispatcher;
import android.webkit.WebResourceRequest;
import android.webkit.WebResourceResponse;
import android.webkit.WebSettings;
import android.webkit.WebView;
import android.webkit.WebViewClient;
import androidx.webkit.WebViewAssetLoader;

public class MainActivity extends Activity {
    private WebView web;

    @Override
    protected void onCreate(Bundle b) {
        super.onCreate(b);
        final WebViewAssetLoader loader = new WebViewAssetLoader.Builder()
                .addPathHandler("/assets/", new WebViewAssetLoader.AssetsPathHandler(this)).build();
        web = new WebView(this);
        FrameLayout root = new FrameLayout(this);
        root.setBackgroundColor(Color.parseColor("#1c2128"));
        root.addView(web);
        // Android 15+ uygulamayı kenardan kenara çizer: sistem çubukları, çentik ve klavye kadar boşluk bırakılır
        if (Build.VERSION.SDK_INT >= 35) {
            root.setOnApplyWindowInsetsListener(new View.OnApplyWindowInsetsListener() {
                @Override public WindowInsets onApplyWindowInsets(View v, WindowInsets in) {
                    Insets i = in.getInsets(WindowInsets.Type.systemBars() | WindowInsets.Type.displayCutout() | WindowInsets.Type.ime());
                    v.setPadding(i.left, i.top, i.right, i.bottom);
                    return WindowInsets.CONSUMED;
                }
            });
        }
        setContentView(root);
        // Android 13+ geri hareketi: hedef 36 ve üstünde onBackPressed çağrılmaz
        if (Build.VERSION.SDK_INT >= 33) {
            getOnBackInvokedDispatcher().registerOnBackInvokedCallback(OnBackInvokedDispatcher.PRIORITY_DEFAULT,
                new OnBackInvokedCallback() {
                    @Override public void onBackInvoked() { handleBack(); }
                });
        }
        WebSettings s = web.getSettings();
        s.setJavaScriptEnabled(true);
        s.setDomStorageEnabled(true);   // kaydedilen karakterler için localStorage
        s.setAllowFileAccess(false);
        s.setAllowContentAccess(false);
        web.setWebViewClient(new WebViewClient() {
            @Override
            public WebResourceResponse shouldInterceptRequest(WebView v, WebResourceRequest r) {
                return loader.shouldInterceptRequest(r.getUrl());
            }
        });
        web.addJavascriptInterface(new Bridge(), "AndroidBridge");
        web.loadUrl("https://appassets.androidplatform.net/assets/www/index.html");
    }

    @Override
    @SuppressWarnings("deprecation")
    public void onBackPressed() {
        handleBack();   // Android 12 ve altı
    }

    private void handleBack() {
        // Menü açıksa geri tuşu önce menüyü kapatır; kapalıysa uygulamadan çıkar
        web.evaluateJavascript("(function(){var b=document.getElementById('menuBtn');if(b&&b.getAttribute('aria-expanded')==='true'){document.getElementById('menuClose').click();return 'k';}return 'c';})()",
            new android.webkit.ValueCallback<String>() {
                @Override public void onReceiveValue(String r) { if (r == null || !r.contains("k")) finish(); }
            });
    }

    /** Sayfadan gelen dosyayı İndirilenler klasörüne yazar (yalnızca uygulamanın kendi sayfası erişir). */
    private class Bridge {
        private <T> T onUi(final Callable<T> c, T dflt) {
            try {
                final FutureTask<T> f = new FutureTask<T>(c);
                runOnUiThread(f);
                return f.get(3, TimeUnit.SECONDS);
            } catch (Exception e) { return dflt; }
        }

        /** Hazır metni panoya kopyalar. */
        @JavascriptInterface
        public boolean copyText(final String text) {
            return onUi(new Callable<Boolean>() {
                public Boolean call() {
                    ClipboardManager cm = (ClipboardManager) getSystemService(Context.CLIPBOARD_SERVICE);
                    cm.setPrimaryClip(ClipData.newPlainText("karakter", text));
                    return true;
                }
            }, false);
        }

        /** Panodaki metni döndürür (kullanıcı butona bastığında). */
        @JavascriptInterface
        public String pasteText() {
            return onUi(new Callable<String>() {
                public String call() {
                    ClipboardManager cm = (ClipboardManager) getSystemService(Context.CLIPBOARD_SERVICE);
                    ClipData d = cm.getPrimaryClip();
                    if (d == null || d.getItemCount() == 0) return "";
                    CharSequence t = d.getItemAt(0).coerceToText(MainActivity.this);
                    return t == null ? "" : t.toString();
                }
            }, "");
        }

        /** Yalnızca sabit üç yapay zekâ uygulamasını açar (yüklü değilse web sayfası). */
        @JavascriptInterface
        public String openAi(final String which) {
            String p = null, u = null;
            if ("claude".equals(which)) { p = "com.anthropic.claude"; u = "https://claude.ai/new"; }
            else if ("chatgpt".equals(which)) { p = "com.openai.chatgpt"; u = "https://chatgpt.com/"; }
            else if ("gemini".equals(which)) { p = "com.google.android.apps.bard"; u = "https://gemini.google.com/app"; }
            final String pkg = p, url = u;
            if (pkg == null) return "yok";
            return onUi(new Callable<String>() {
                public String call() {
                    Intent i = getPackageManager().getLaunchIntentForPackage(pkg);
                    String how = "app";
                    if (i == null) { i = new Intent(Intent.ACTION_VIEW, Uri.parse(url)); how = "web"; }
                    i.addFlags(Intent.FLAG_ACTIVITY_NEW_TASK);
                    startActivity(i);
                    return how;
                }
            }, "hata");
        }

        /** Metni paylaşım ile seçilen yapay zekâ uygulamasının mesaj kutusuna doldurur ("share"); olmazsa "hata". */
        @JavascriptInterface
        public String shareToAi(final String which, final String text) {
            String p = null;
            if ("claude".equals(which)) p = "com.anthropic.claude";
            else if ("chatgpt".equals(which)) p = "com.openai.chatgpt";
            else if ("gemini".equals(which)) p = "com.google.android.apps.bard";
            if (p == null || text == null || text.length() > 60000) return "yok";
            final String pkg = p;
            return onUi(new Callable<String>() {
                public String call() {
                    try {
                        Intent i = new Intent(Intent.ACTION_SEND);
                        i.setType("text/plain");
                        i.setPackage(pkg);
                        i.putExtra(Intent.EXTRA_TEXT, text);
                        i.addFlags(Intent.FLAG_ACTIVITY_NEW_TASK);
                        startActivity(i);
                        return "share";
                    } catch (Exception e) { return "hata"; }
                }
            }, "hata");
        }

        @JavascriptInterface
        public String saveFile(String name, String mime, String base64) {
            try {
                String safe = name.replaceAll("[^A-Za-z0-9._-]", "_");
                byte[] data = Base64.decode(base64, Base64.DEFAULT);
                if (Build.VERSION.SDK_INT >= 29) {
                    ContentValues v = new ContentValues();
                    v.put(MediaStore.Downloads.DISPLAY_NAME, safe);
                    v.put(MediaStore.Downloads.MIME_TYPE, mime);
                    v.put(MediaStore.Downloads.RELATIVE_PATH, Environment.DIRECTORY_DOWNLOADS);
                    ContentResolver cr = getContentResolver();
                    Uri u = cr.insert(MediaStore.Downloads.EXTERNAL_CONTENT_URI, v);
                    if (u == null) return "Kaydedilemedi";
                    try (OutputStream o = cr.openOutputStream(u)) { o.write(data); }
                    return "İndirilenler klasörüne kaydedildi: " + safe;
                }
                File dir = getExternalFilesDir(Environment.DIRECTORY_DOWNLOADS);
                File f = new File(dir, safe);
                try (FileOutputStream o = new FileOutputStream(f)) { o.write(data); }
                return "Kaydedildi: " + f.getAbsolutePath();
            } catch (Exception e) {
                return "Kaydedilemedi: " + e.getMessage();
            }
        }
    }
}
