package app.omux.android;

import android.graphics.Typeface;
import android.text.SpannableString;
import android.text.Spanned;
import android.text.style.BackgroundColorSpan;
import android.text.style.ForegroundColorSpan;
import android.text.style.StrikethroughSpan;
import android.text.style.StyleSpan;
import android.text.style.UnderlineSpan;

import org.json.JSONArray;
import org.json.JSONException;
import org.json.JSONObject;

import java.util.ArrayList;
import java.util.List;

record TerminalFrame(String text, int foreground, int background, List<Run> runs, String approvalAttention) {
    record Run(int start, int length, int foreground, int background, int style) {}

    static TerminalFrame decode(JSONObject snapshot) throws JSONException {
        JSONObject session = snapshot.optJSONObject("session");
        String approvalAttention = session != null && session.optBoolean("canApproveCodexPermission")
                ? session.optString("attentionID", "") : "";
        StringBuilder history = new StringBuilder();
        JSONArray previous = snapshot.optJSONArray("scrollback");
        if (previous != null) {
            for (int index = Math.max(0, previous.length() - 400); index < previous.length(); index++) {
                history.append(previous.getString(index)).append('\n');
            }
        }
        JSONObject appearance = snapshot.optJSONObject("appearance");
        if (appearance != null && appearance.has("text")) {
            String text = appearance.getString("text");
            JSONArray source = appearance.optJSONArray("runs");
            List<Run> runs = new ArrayList<>();
            if (source != null) {
                for (int index = 0; index < source.length(); index++) {
                    JSONObject item = source.optJSONObject(index);
                    if (item == null) continue;
                    int start = item.optInt("offset", -1);
                    int length = item.optInt("length", 0);
                    if (start < 0 || start > text.length() || length <= 0 || length > text.length() - start) continue;
                    runs.add(new Run(history.length() + start, length, rgb(item, "foreground", 0), rgb(item, "background", 0),
                            item.optInt("style", 0)));
                }
            }
            return new TerminalFrame(history.append(text).toString(), rgb(appearance, "foreground", 0), rgb(appearance, "background", 0),
                    java.util.Collections.unmodifiableList(runs), approvalAttention);
        }
        JSONArray lines = snapshot.getJSONArray("lines");
        int end = lines.length();
        while (end > 0 && lines.getString(end - 1).isEmpty()) end--;
        StringBuilder text = history;
        for (int index = 0; index < end; index++) {
            if (index != 0) text.append('\n');
            text.append(lines.getString(index));
        }
        return new TerminalFrame(text.toString(), 0, 0, java.util.Collections.emptyList(), approvalAttention);
    }

    CharSequence styledText() {
        if (runs.isEmpty()) return text;
        SpannableString styled = new SpannableString(text);
        for (Run run : runs) {
            int start = run.start();
            int end = start + run.length();
            int flags = Spanned.SPAN_EXCLUSIVE_EXCLUSIVE;
            if (run.foreground() != 0) styled.setSpan(new ForegroundColorSpan(run.foreground()), start, end, flags);
            if (run.background() != 0) styled.setSpan(new BackgroundColorSpan(run.background()), start, end, flags);
            int face = ((run.style() & 1) != 0 ? Typeface.BOLD : 0) | ((run.style() & 64) != 0 ? Typeface.ITALIC : 0);
            if (face != 0) styled.setSpan(new StyleSpan(face), start, end, flags);
            if ((run.style() & 2) != 0) styled.setSpan(new UnderlineSpan(), start, end, flags);
            if ((run.style() & 128) != 0) styled.setSpan(new StrikethroughSpan(), start, end, flags);
        }
        return styled;
    }

    private static int rgb(JSONObject item, String key, int fallback) {
        int value = item.optInt(key, -1);
        return value >= 0 && value <= 0xffffff ? 0xff000000 | value : fallback;
    }
}
