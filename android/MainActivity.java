package org.gdg.recapstudio;

import android.app.Activity;
import android.content.ActivityNotFoundException;
import android.content.ClipData;
import android.content.ClipboardManager;
import android.content.Intent;
import android.graphics.Color;
import android.net.Uri;
import android.os.Bundle;
import android.util.Base64;
import android.webkit.JavascriptInterface;
import android.webkit.ValueCallback;
import android.webkit.WebChromeClient;
import android.webkit.WebResourceRequest;
import android.webkit.WebResourceResponse;
import android.webkit.WebView;
import android.webkit.WebViewClient;
import android.widget.Toast;
import java.io.ByteArrayInputStream;
import java.io.IOException;
import java.io.OutputStream;
import java.nio.charset.StandardCharsets;
import java.util.Collections;

public final class MainActivity extends Activity {
    private static final String HOST = "appassets.androidplatform.net";
    private static final int PICK_PHOTOS = 1;
    private static final int SAVE_PNG = 2;
    private static final int MAX_EXPORT = 12_000_000;
    private WebView web;
    private ValueCallback<Uri[]> picker;
    private byte[] pendingPng;

    @Override
    protected void onCreate(Bundle state) {
        super.onCreate(state);
        getWindow().setStatusBarColor(Color.WHITE);
        getWindow().setNavigationBarColor(Color.WHITE);
        getWindow().getDecorView().setSystemUiVisibility(0x2000 | 0x10);
        web = new WebView(this);
        web.getSettings().setJavaScriptEnabled(true);
        web.getSettings().setDomStorageEnabled(true);
        web.getSettings().setAllowFileAccess(false);
        web.addJavascriptInterface(new StudioBridge(), "GDGAndroid");
        web.setWebViewClient(new WebViewClient() {
            @Override
            public boolean shouldOverrideUrlLoading(WebView view, WebResourceRequest request) {
                return !isStudio(request.getUrl()) || !request.isForMainFrame();
            }

            @Override
            public WebResourceResponse shouldInterceptRequest(WebView view, WebResourceRequest request) {
                return openAsset(request.getUrl());
            }
        });
        web.setWebChromeClient(new WebChromeClient() {
            @Override
            public boolean onShowFileChooser(WebView view, ValueCallback<Uri[]> callback, FileChooserParams params) {
                if (picker != null) picker.onReceiveValue(null);
                picker = callback;
                Intent intent = new Intent(Intent.ACTION_OPEN_DOCUMENT)
                    .addCategory(Intent.CATEGORY_OPENABLE)
                    .setType("image/*")
                    .putExtra(Intent.EXTRA_ALLOW_MULTIPLE, true);
                try {
                    startActivityForResult(intent, PICK_PHOTOS);
                } catch (ActivityNotFoundException error) {
                    picker.onReceiveValue(null);
                    picker = null;
                    notifyUser("Photo picker is unavailable.");
                }
                return true;
            }
        });
        setContentView(web);
        web.loadUrl("https://" + HOST + "/");
    }

    private static boolean isStudio(Uri uri) {
        return "https".equals(uri.getScheme()) && HOST.equals(uri.getAuthority());
    }

    private WebResourceResponse openAsset(Uri uri) {
        if (!isStudio(uri)) return notFound();
        String path = uri.getPath();
        if (path == null) return notFound();
        String filename;
        String type;
        switch (path) {
            case "/":
            case "/index.html": filename = "index.html"; type = "text/html"; break;
            case "/studio.css": filename = "studio.css"; type = "text/css"; break;
            case "/studio.mjs":
            case "/selection.mjs": filename = path.substring(1); type = "text/javascript"; break;
            case "/gdg-mark.png": filename = "gdg-mark.png"; type = "image/png"; break;
            case "/api/status":
                return new WebResourceResponse("application/json", "UTF-8",
                    new ByteArrayInputStream("{\"shared\":false,\"ai\":false}".getBytes(StandardCharsets.UTF_8)));
            default: return notFound();
        }
        try {
            WebResourceResponse response = new WebResourceResponse(type, "image/png".equals(type) ? null : "UTF-8",
                getAssets().open(filename));
            if ("text/html".equals(type)) response.setResponseHeaders(Collections.singletonMap(
                "Content-Security-Policy", "default-src 'self'; img-src 'self' blob: data:; style-src 'self' 'unsafe-inline'; frame-src 'none'; object-src 'none'; base-uri 'none'"));
            return response;
        } catch (IOException error) {
            return notFound();
        }
    }

    private static WebResourceResponse notFound() {
        return new WebResourceResponse("text/plain", "UTF-8", 404, "Not Found",
            Collections.emptyMap(), new ByteArrayInputStream(new byte[0]));
    }

    @Override
    protected void onActivityResult(int request, int result, Intent data) {
        super.onActivityResult(request, result, data);
        if (request == PICK_PHOTOS && picker != null) {
            ValueCallback<Uri[]> callback = picker;
            picker = null;
            if (result != RESULT_OK || data == null) {
                callback.onReceiveValue(null);
            } else if (data.getClipData() != null) {
                ClipData photos = data.getClipData();
                Uri[] uris = new Uri[photos.getItemCount()];
                for (int i = 0; i < uris.length; i++) uris[i] = photos.getItemAt(i).getUri();
                callback.onReceiveValue(uris);
            } else {
                callback.onReceiveValue(data.getData() == null ? null : new Uri[] {data.getData()});
            }
        } else if (request == SAVE_PNG) {
            byte[] image = pendingPng;
            pendingPng = null;
            if (result != RESULT_OK || data == null || data.getData() == null || image == null) return;
            Uri destination = data.getData();
            new Thread(() -> {
                try (OutputStream output = getContentResolver().openOutputStream(destination)) {
                    if (output == null) throw new IOException("Destination unavailable");
                    output.write(image);
                    runOnUiThread(() -> notifyUser("Recap saved."));
                } catch (IOException | SecurityException error) {
                    runOnUiThread(() -> notifyUser("Could not save the recap. Try a different folder."));
                }
            }).start();
        }
    }

    private void notifyUser(String message) {
        Toast.makeText(this, message, Toast.LENGTH_SHORT).show();
    }

    public final class StudioBridge {
        @JavascriptInterface
        public void copyText(String text) {
            if (text == null || text.length() > 100_000) return;
            runOnUiThread(() -> getSystemService(ClipboardManager.class)
                .setPrimaryClip(ClipData.newPlainText("GDG Recap Studio", text)));
        }

        @JavascriptInterface
        public void savePng(String filename, String encoded) {
            if (encoded == null || encoded.length() > MAX_EXPORT) return;
            final byte[] bytes;
            try { bytes = Base64.decode(encoded, Base64.DEFAULT); }
            catch (IllegalArgumentException error) { return; }
            if (bytes.length < 8 || bytes[0] != (byte) 137 || bytes[1] != 'P' || bytes[2] != 'N' || bytes[3] != 'G') return;
            runOnUiThread(() -> {
                if (pendingPng != null) return;
                pendingPng = bytes;
                String title = filename == null ? "GDG_Recap.png" : filename.replaceAll("[\\/\\\\]", "_");
                Intent intent = new Intent(Intent.ACTION_CREATE_DOCUMENT)
                    .addCategory(Intent.CATEGORY_OPENABLE)
                    .setType("image/png")
                    .putExtra(Intent.EXTRA_TITLE, title);
                try {
                    startActivityForResult(intent, SAVE_PNG);
                } catch (ActivityNotFoundException error) {
                    pendingPng = null;
                    notifyUser("File save dialog is unavailable.");
                }
            });
        }
    }
}
