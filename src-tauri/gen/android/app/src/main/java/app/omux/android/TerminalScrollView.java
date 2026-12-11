package app.omux.android;

import android.content.Context;
import android.view.MotionEvent;
import android.widget.ScrollView;

final class TerminalScrollView extends ScrollView {
    private boolean ownsTouchSequence;
    private boolean scrolling;
    private float previousCenter;

    TerminalScrollView(Context context) {
        super(context);
    }

    boolean isTwoFingerScrolling() {
        return scrolling;
    }

    @Override public boolean onInterceptTouchEvent(MotionEvent event) {
        // Leave single-finger selection and horizontal scrolling to the child.
        return false;
    }

    @Override public boolean onTouchEvent(MotionEvent event) {
        return true;
    }

    @Override public boolean dispatchTouchEvent(MotionEvent event) {
        int action = event.getActionMasked();
        if (action == MotionEvent.ACTION_DOWN) {
            ownsTouchSequence = false;
            scrolling = false;
        }
        if (action == MotionEvent.ACTION_POINTER_DOWN && event.getPointerCount() == 2) {
            if (!ownsTouchSequence) {
                MotionEvent cancel = MotionEvent.obtain(event);
                cancel.setAction(MotionEvent.ACTION_CANCEL);
                super.dispatchTouchEvent(cancel);
                cancel.recycle();
                ownsTouchSequence = true;
            }
            scrolling = true;
            previousCenter = verticalCenter(event);
        }
        if (!ownsTouchSequence) return super.dispatchTouchEvent(event);

        if (action == MotionEvent.ACTION_MOVE && scrolling && event.getPointerCount() == 2) {
            float center = verticalCenter(event);
            int delta = Math.round(previousCenter - center);
            if (delta != 0) {
                scrollBy(0, delta);
                previousCenter -= delta;
            }
        } else if (event.getPointerCount() > 2 || action == MotionEvent.ACTION_POINTER_UP
                || action == MotionEvent.ACTION_UP || action == MotionEvent.ACTION_CANCEL) {
            scrolling = false;
        }
        return true;
    }

    private static float verticalCenter(MotionEvent event) {
        return (event.getY(0) + event.getY(1)) / 2;
    }
}
