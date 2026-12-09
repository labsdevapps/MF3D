package com.labsdevapps.human3d;

import android.app.Activity;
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
import android.widget.LinearLayout;
import com.google.android.gms.ads.AdError;
import com.google.android.gms.ads.FullScreenContentCallback;
import com.google.android.gms.ads.LoadAdError;
import com.google.android.gms.ads.interstitial.InterstitialAd;
import com.google.android.gms.ads.interstitial.InterstitialAdLoadCallback;
import com.google.android.gms.ads.rewarded.RewardedAd;
import com.google.android.gms.ads.rewarded.RewardedAdLoadCallback;
import com.google.android.gms.ads.rewardedinterstitial.RewardedInterstitialAd;
import com.google.android.gms.ads.rewardedinterstitial.RewardedInterstitialAdLoadCallback;
import com.google.android.gms.ads.appopen.AppOpenAd;
import com.google.android.gms.ads.AdError;
import com.google.android.gms.ads.FullScreenContentCallback;
import com.google.android.gms.ads.LoadAdError;
import com.google.android.gms.ads.interstitial.InterstitialAd;
import com.google.android.gms.ads.interstitial.InterstitialAdLoadCallback;
import com.google.android.gms.ads.rewarded.RewardedAd;
import com.google.android.gms.ads.rewarded.RewardedAdLoadCallback;
import com.google.android.gms.ads.rewardedinterstitial.RewardedInterstitialAd;
import com.google.android.gms.ads.rewardedinterstitial.RewardedInterstitialAdLoadCallback;
import com.google.android.gms.ads.appopen.AppOpenAd;
import android.view.Gravity;
import com.google.android.gms.ads.AdRequest;
import com.google.android.gms.ads.AdSize;
import com.google.android.gms.ads.AdView;
import com.google.android.gms.ads.MobileAds;
import com.google.android.gms.ads.RequestConfiguration;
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
        LinearLayout col = new LinearLayout(this);
        col.setOrientation(LinearLayout.VERTICAL);
        col.addView(web, new LinearLayout.LayoutParams(-1, 0, 1f));
        root.addView(col, new FrameLayout.LayoutParams(-1, -1));
        setupAds(col);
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

    private AdView adView;
    private static final String BANNER_ID = "ca-app-pub-6733215802936369/3336350907";

    private void setupAds(LinearLayout col) {
        sp = getSharedPreferences("ads", MODE_PRIVATE);
        sp = getSharedPreferences("ads", MODE_PRIVATE);
        MobileAds.setRequestConfiguration(new RequestConfiguration.Builder()
            .setMaxAdContentRating(RequestConfiguration.MAX_AD_CONTENT_RATING_PG).build());
        MobileAds.initialize(this, st -> runOnUiThread(() -> loadFull()));
        adView = new AdView(this);
        adView.setAdUnitId(BANNER_ID);
        float d = getResources().getDisplayMetrics().density;
        int w = (int) (getResources().getDisplayMetrics().widthPixels / d);
        adView.setAdSize(AdSize.getCurrentOrientationAnchoredAdaptiveBannerAdSize(this, w));
        LinearLayout.LayoutParams lp = new LinearLayout.LayoutParams(-2, -2);
        lp.gravity = Gravity.CENTER_HORIZONTAL;
        col.addView(adView, 0, lp);
        adView.loadAd(new AdRequest.Builder().build());
        updateBanner();
        updateBanner();
    }

    private android.content.SharedPreferences sp;
    private InterstitialAd interAd; private RewardedAd rewAd;
    private RewardedInterstitialAd rintAd; private AppOpenAd openAd;
    private boolean paused = false, showing = false;
    private static final String ID_INT = "ca-app-pub-6733215802936369/9710187565";
    private static final String ID_REW = "ca-app-pub-6733215802936369/8108944245";
    private static final String ID_RINT = "ca-app-pub-6733215802936369/8900823729";
    private static final String ID_OPEN = "ca-app-pub-6733215802936369/5822913449";

    private long now() { return System.currentTimeMillis(); }
    private boolean adFree() { return now() < sp.getLong("adfree", 0); }
    private boolean canFull() { return !showing && !adFree() && now() - sp.getLong("lastfull", 0) > 180000L; }
    private void js(final String c) { web.post(() -> web.evaluateJavascript(c, null)); }
    private void info(String m) { js("window.onAdInfo&&window.onAdInfo('" + m + "')"); }
    private void updateBanner() { if (adView != null) adView.setVisibility(adFree() ? View.GONE : View.VISIBLE); }

    private FullScreenContentCallback cb(final Runnable after) {
        return new FullScreenContentCallback() {
            @Override public void onAdShowedFullScreenContent() { showing = true; sp.edit().putLong("lastfull", now()).apply(); }
            @Override public void onAdDismissedFullScreenContent() { showing = false; sp.edit().putLong("lastfull", now()).apply(); after.run(); }
            @Override public void onAdFailedToShowFullScreenContent(AdError e) { showing = false; after.run(); }
        };
    }
    private void loadFull() { loadInter(); loadRew(); loadRint(); loadOpen(); }
    private void loadInter() { InterstitialAd.load(this, ID_INT, new AdRequest.Builder().build(), new InterstitialAdLoadCallback() {
        @Override public void onAdLoaded(InterstitialAd a) { interAd = a; }
        @Override public void onAdFailedToLoad(LoadAdError e) { interAd = null; } }); }
    private void loadRew() { RewardedAd.load(this, ID_REW, new AdRequest.Builder().build(), new RewardedAdLoadCallback() {
        @Override public void onAdLoaded(RewardedAd a) { rewAd = a; }
        @Override public void onAdFailedToLoad(LoadAdError e) { rewAd = null; } }); }
    private void loadRint() { RewardedInterstitialAd.load(this, ID_RINT, new AdRequest.Builder().build(), new RewardedInterstitialAdLoadCallback() {
        @Override public void onAdLoaded(RewardedInterstitialAd a) { rintAd = a; }
        @Override public void onAdFailedToLoad(LoadAdError e) { rintAd = null; } }); }
    private void loadOpen() { AppOpenAd.load(this, ID_OPEN, new AdRequest.Builder().build(), new AppOpenAd.AppOpenAdLoadCallback() {
        @Override public void onAdLoaded(AppOpenAd a) { openAd = a; }
        @Override public void onAdFailedToLoad(LoadAdError e) { openAd = null; } }); }
    private void showRewarded(final Runnable onEarn, final Runnable onNone) {
        if (rewAd == null) { loadRew(); onNone.run(); return; }
        RewardedAd a = rewAd; rewAd = null;
        a.setFullScreenContentCallback(cb(() -> loadRew()));
        a.show(this, it -> onEarn.run());
    }

    @Override protected void onResume() {
        super.onResume(); if (adView != null) adView.resume(); updateBanner();
        if (paused && canFull() && openAd != null && now() - sp.getLong("lastopen", 0) > 4 * 3600000L) {
            AppOpenAd a = openAd; openAd = null;
            sp.edit().putLong("lastopen", now()).apply();
            a.setFullScreenContentCallback(cb(() -> loadOpen()));
            a.show(this);
        }
        paused = false;
    }

    private android.content.SharedPreferences sp;
    private InterstitialAd interAd; private RewardedAd rewAd;
    private RewardedInterstitialAd rintAd; private AppOpenAd openAd;
    private boolean paused = false, showing = false;
    private static final String ID_INT = "ca-app-pub-6733215802936369/9710187565";
    private static final String ID_REW = "ca-app-pub-6733215802936369/8108944245";
    private static final String ID_RINT = "ca-app-pub-6733215802936369/8900823729";
    private static final String ID_OPEN = "ca-app-pub-6733215802936369/5822913449";

    private long now() { return System.currentTimeMillis(); }
    private boolean adFree() { return now() < sp.getLong("adfree", 0); }
    private boolean canFull() { return !showing && !adFree() && now() - sp.getLong("lastfull", 0) > 180000L; }
    private void js(final String c) { web.post(() -> web.evaluateJavascript(c, null)); }
    private void info(String m) { js("window.onAdInfo&&window.onAdInfo('" + m + "')"); }
    private void updateBanner() { if (adView != null) adView.setVisibility(adFree() ? View.GONE : View.VISIBLE); }

    private FullScreenContentCallback cb(final Runnable after) {
        return new FullScreenContentCallback() {
            @Override public void onAdShowedFullScreenContent() { showing = true; sp.edit().putLong("lastfull", now()).apply(); }
            @Override public void onAdDismissedFullScreenContent() { showing = false; sp.edit().putLong("lastfull", now()).apply(); after.run(); }
            @Override public void onAdFailedToShowFullScreenContent(AdError e) { showing = false; after.run(); }
        };
    }
    private void loadFull() { loadInter(); loadRew(); loadRint(); loadOpen(); }
    private void loadInter() { InterstitialAd.load(this, ID_INT, new AdRequest.Builder().build(), new InterstitialAdLoadCallback() {
        @Override public void onAdLoaded(InterstitialAd a) { interAd = a; }
        @Override public void onAdFailedToLoad(LoadAdError e) { interAd = null; } }); }
    private void loadRew() { RewardedAd.load(this, ID_REW, new AdRequest.Builder().build(), new RewardedAdLoadCallback() {
        @Override public void onAdLoaded(RewardedAd a) { rewAd = a; }
        @Override public void onAdFailedToLoad(LoadAdError e) { rewAd = null; } }); }
    private void loadRint() { RewardedInterstitialAd.load(this, ID_RINT, new AdRequest.Builder().build(), new RewardedInterstitialAdLoadCallback() {
        @Override public void onAdLoaded(RewardedInterstitialAd a) { rintAd = a; }
        @Override public void onAdFailedToLoad(LoadAdError e) { rintAd = null; } }); }
    private void loadOpen() { AppOpenAd.load(this, ID_OPEN, new AdRequest.Builder().build(), new AppOpenAd.AppOpenAdLoadCallback() {
        @Override public void onAdLoaded(AppOpenAd a) { openAd = a; }
        @Override public void onAdFailedToLoad(LoadAdError e) { openAd = null; } }); }
    private void showRewarded(final Runnable onEarn, final Runnable onNone) {
        if (rewAd == null) { loadRew(); onNone.run(); return; }
        RewardedAd a = rewAd; rewAd = null;
        a.setFullScreenContentCallback(cb(() -> loadRew()));
        a.show(this, it -> onEarn.run());
    }

    @Override protected void onPause() { paused = true; if (adView != null) adView.pause(); super.onPause(); }
    @Override protected void onResume() {
        super.onResume(); if (adView != null) adView.resume(); updateBanner();
        if (paused && canFull() && openAd != null && now() - sp.getLong("lastopen", 0) > 4 * 3600000L) {
            AppOpenAd a = openAd; openAd = null;
            sp.edit().putLong("lastopen", now()).apply();
            a.setFullScreenContentCallback(cb(() -> loadOpen()));
            a.show(this);
        }
        paused = false;
    }
    @Override protected void onDestroy() { if (adView != null) adView.destroy(); super.onDestroy(); }

    private void handleBack() {
        // Menü açıksa geri tuşu önce menüyü kapatır; kapalıysa uygulamadan çıkar
        web.evaluateJavascript("(function(){var b=document.getElementById('menuBtn');if(b&&b.getAttribute('aria-expanded')==='true'){document.getElementById('menuClose').click();return 'k';}return 'c';})()",
            new android.webkit.ValueCallback<String>() {
                @Override public void onReceiveValue(String r) { if (r == null || !r.contains("k")) finish(); }
            });
    }

    /** Sayfadan gelen dosyayı İndirilenler klasörüne yazar (yalnızca uygulamanın kendi sayfası erişir). */
    private class Bridge {
        @JavascriptInterface public void requestExport(final String kind) {
            runOnUiThread(() -> {
                final String g = "window.onExportGranted&&window.onExportGranted('" + kind.replaceAll("[^a-z]", "") + "')";
                if (adFree() || now() < sp.getLong("freeexp", 0)) { js(g); return; }
                showRewarded(() -> js(g), () -> js(g));
            });
        }
        @JavascriptInterface public void watchForAdFree() {
            runOnUiThread(() -> showRewarded(() -> {
                int c = sp.getInt("cnt", 0) + 1;
                if (c >= 3) {
                    sp.edit().putLong("adfree", now() + 3600000L).putInt("cnt", 0).apply();
                    updateBanner();
                    info("Reklamsız 60 dk başladı");
                } else { sp.edit().putInt("cnt", c).apply(); info("Reklam " + c + "/3 izlendi"); }
            }, () -> info("Reklam hazır değil, biraz sonra tekrar dene")));
        }
        @JavascriptInterface public void offerRewardedInterstitial() {
            runOnUiThread(() -> {
                if (rintAd == null) { info("Reklam hazır değil, biraz sonra tekrar dene"); loadRint(); return; }
                RewardedInterstitialAd a = rintAd; rintAd = null;
                a.setFullScreenContentCallback(cb(() -> loadRint()));
                a.show(MainActivity.this, it -> { sp.edit().putLong("freeexp", now() + 600000L).apply(); info("10 dk boyunca dışa aktarma serbest"); });
            });
        }
        @JavascriptInterface public void showInterstitial() {
            runOnUiThread(() -> {
                if (!canFull() || interAd == null) return;
                InterstitialAd a = interAd; interAd = null;
                a.setFullScreenContentCallback(cb(() -> loadInter()));
                a.show(MainActivity.this);
            });
        }
        @JavascriptInterface public String adInfo() {
            long left = Math.max(0, sp.getLong("adfree", 0) - now()) / 60000L;
            return "adfree=" + left + ";cnt=" + sp.getInt("cnt", 0);
        }
        @JavascriptInterface public void requestExport(final String kind) {
            runOnUiThread(() -> {
                final String g = "window.onExportGranted&&window.onExportGranted('" + kind.replaceAll("[^a-z]", "") + "')";
                if (adFree() || now() < sp.getLong("freeexp", 0)) { js(g); return; }
                showRewarded(() -> js(g), () -> js(g));
            });
        }
        @JavascriptInterface public void watchForAdFree() {
            runOnUiThread(() -> showRewarded(() -> {
                int c = sp.getInt("cnt", 0) + 1;
                if (c >= 3) {
                    sp.edit().putLong("adfree", now() + 3600000L).putInt("cnt", 0).apply();
                    updateBanner();
                    info("Reklamsız 60 dk başladı");
                } else { sp.edit().putInt("cnt", c).apply(); info("Reklam " + c + "/3 izlendi"); }
            }, () -> info("Reklam hazır değil, biraz sonra tekrar dene")));
        }
        @JavascriptInterface public void offerRewardedInterstitial() {
            runOnUiThread(() -> {
                if (rintAd == null) { info("Reklam hazır değil, biraz sonra tekrar dene"); loadRint(); return; }
                RewardedInterstitialAd a = rintAd; rintAd = null;
                a.setFullScreenContentCallback(cb(() -> loadRint()));
                a.show(MainActivity.this, it -> { sp.edit().putLong("freeexp", now() + 600000L).apply(); info("10 dk boyunca dışa aktarma serbest"); });
            });
        }
        @JavascriptInterface public void showInterstitial() {
            runOnUiThread(() -> {
                if (!canFull() || interAd == null) return;
                InterstitialAd a = interAd; interAd = null;
                a.setFullScreenContentCallback(cb(() -> loadInter()));
                a.show(MainActivity.this);
            });
        }
        @JavascriptInterface public String adInfo() {
            long left = Math.max(0, sp.getLong("adfree", 0) - now()) / 60000L;
            return "adfree=" + left + ";cnt=" + sp.getInt("cnt", 0);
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
