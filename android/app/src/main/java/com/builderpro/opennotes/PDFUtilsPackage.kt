package com.builderpro.opennotes

import com.facebook.react.TurboReactPackage
import com.facebook.react.bridge.NativeModule
import com.facebook.react.bridge.ReactApplicationContext
import com.facebook.react.module.annotations.ReactModuleList
import com.facebook.react.module.model.ReactModuleInfo
import com.facebook.react.module.model.ReactModuleInfoProvider
import com.facebook.react.uimanager.ViewManager

@ReactModuleList(nativeModules = [PDFUtilsModule::class, InputDevicesModule::class, PortableFilesModule::class, StylusButtonModule::class])
class PDFUtilsPackage : TurboReactPackage() {
    override fun createNativeModules(reactContext: ReactApplicationContext): List<NativeModule> {
        return listOf(PDFUtilsModule(reactContext), InputDevicesModule(reactContext), PortableFilesModule(reactContext), StylusButtonModule(reactContext))
    }

    override fun getModule(name: String, reactContext: ReactApplicationContext): NativeModule? {
        return when (name) {
            PDFUtilsModule.NAME -> PDFUtilsModule(reactContext)
            InputDevicesModule.NAME -> InputDevicesModule(reactContext)
            PortableFilesModule.NAME -> PortableFilesModule(reactContext)
            StylusButtonModule.NAME -> StylusButtonModule(reactContext)
            else -> null
        }
    }

    override fun getReactModuleInfoProvider(): ReactModuleInfoProvider {
        return ReactModuleInfoProvider {
            mapOf(
                PDFUtilsModule.NAME to ReactModuleInfo(
                    PDFUtilsModule.NAME,
                    PDFUtilsModule::class.java.name,
                    false,
                    false,
                    false,
                    false,
                    false
                ),
                InputDevicesModule.NAME to ReactModuleInfo(
                    InputDevicesModule.NAME,
                    InputDevicesModule::class.java.name,
                    false,
                    false,
                    false,
                    false,
                    false
                ),
                PortableFilesModule.NAME to ReactModuleInfo(
                    PortableFilesModule.NAME,
                    PortableFilesModule::class.java.name,
                    false,
                    false,
                    false,
                    false,
                    false
                ),
                StylusButtonModule.NAME to ReactModuleInfo(
                    StylusButtonModule.NAME,
                    StylusButtonModule::class.java.name,
                    false,
                    // needsEagerInit: the module must be registered before the first pen event.
                    true,
                    false,
                    false,
                    false
                )
            )
        }
    }

    override fun createViewManagers(reactContext: ReactApplicationContext): List<ViewManager<*, *>> {
        return emptyList()
    }
}
