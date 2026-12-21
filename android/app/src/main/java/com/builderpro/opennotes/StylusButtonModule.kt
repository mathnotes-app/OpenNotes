package com.builderpro.opennotes

import android.view.MotionEvent
import com.facebook.react.bridge.Arguments
import com.facebook.react.bridge.ReactApplicationContext
import com.facebook.react.bridge.ReactContextBaseJavaModule
import com.facebook.react.bridge.ReactMethod
import com.facebook.react.module.annotations.ReactModule
import com.facebook.react.modules.core.DeviceEventManagerModule
import java.lang.ref.WeakReference

/**
 * Reports presses of a stylus side button (the S Pen button and other pens
 * that report MotionEvent.BUTTON_STYLUS_PRIMARY) to JavaScript as
 * "stylusButton", so the button can run the same actions as Apple Pencil
 * gestures. MainActivity forwards every touch and hover event; a press is
 * reported once, when the button goes down, whether the pen is touching the
 * screen or hovering over it.
 */
@ReactModule(name = StylusButtonModule.NAME)
class StylusButtonModule(reactContext: ReactApplicationContext) : ReactContextBaseJavaModule(reactContext) {
    companion object {
        const val NAME = "StylusButtonModule"
        const val EVENT = "stylusButton"

        private var active: WeakReference<StylusButtonModule>? = null
        private var buttonDown = false

        /** Called from MainActivity for touch and generic (hover) motion events. */
        fun onMotionEvent(event: MotionEvent) {
            if (event.pointerCount < 1) return
            val tool = event.getToolType(0)
            if (tool != MotionEvent.TOOL_TYPE_STYLUS && tool != MotionEvent.TOOL_TYPE_ERASER) {
                buttonDown = false
                return
            }
            val down = event.buttonState and MotionEvent.BUTTON_STYLUS_PRIMARY != 0
            if (down && !buttonDown) active?.get()?.emitPress()
            buttonDown = down
        }
    }

    private var listeners = 0

    override fun getName() = NAME

    override fun initialize() {
        super.initialize()
        active = WeakReference(this)
    }

    override fun invalidate() {
        if (active?.get() === this) active = null
        super.invalidate()
    }

    @ReactMethod
    fun addListener(@Suppress("UNUSED_PARAMETER") eventName: String) {
        listeners += 1
    }

    @ReactMethod
    fun removeListeners(count: Double) {
        listeners = maxOf(0, listeners - count.toInt())
    }

    private fun emitPress() {
        if (listeners == 0 || !reactApplicationContext.hasActiveReactInstance()) return
        val body = Arguments.createMap()
        body.putString("preferredAction", "unknown")
        body.putDouble("timestamp", System.currentTimeMillis().toDouble())
        reactApplicationContext
            .getJSModule(DeviceEventManagerModule.RCTDeviceEventEmitter::class.java)
            .emit(EVENT, body)
    }
}
