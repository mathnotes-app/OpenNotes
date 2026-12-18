package com.builderpro.opennotes

import android.view.InputDevice
import com.facebook.react.bridge.ReactApplicationContext
import com.facebook.react.bridge.ReactContextBaseJavaModule
import com.facebook.react.module.annotations.ReactModule

/**
 * Reports whether this device has a stylus digitizer (S Pen, USI or another
 * active pen). The editor uses it to choose stylus-only drawing by default
 * only where a stylus can actually be used.
 */
@ReactModule(name = InputDevicesModule.NAME)
class InputDevicesModule(reactContext: ReactApplicationContext) : ReactContextBaseJavaModule(reactContext) {
    companion object {
        const val NAME = "InputDevicesModule"
    }

    override fun getName() = NAME

    override fun getConstants(): Map<String, Any> = mapOf("hasStylus" to hasStylus())

    private fun hasStylus(): Boolean = InputDevice.getDeviceIds().any { id ->
        val device = InputDevice.getDevice(id) ?: return@any false
        device.supportsSource(InputDevice.SOURCE_STYLUS) ||
            device.supportsSource(InputDevice.SOURCE_BLUETOOTH_STYLUS)
    }
}
