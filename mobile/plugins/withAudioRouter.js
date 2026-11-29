const { withDangerousMod, withMainApplication } = require('expo/config-plugins');
const fs = require('fs');
const path = require('path');

const AUDIO_ROUTER_MODULE_KT = `package com.dabcricauction.app

import android.content.Context
import android.media.AudioDeviceInfo
import android.media.AudioManager
import android.os.Build
import com.facebook.react.bridge.ReactApplicationContext
import com.facebook.react.bridge.ReactContextBaseJavaModule
import com.facebook.react.bridge.ReactMethod

class AudioRouterModule(reactContext: ReactApplicationContext) : ReactContextBaseJavaModule(reactContext) {
    override fun getName(): String = "AudioRouter"

    @ReactMethod
    fun setAudioRoute(route: String) {
        try {
            val audioManager = reactApplicationContext.getSystemService(Context.AUDIO_SERVICE) as? AudioManager ?: return
            audioManager.mode = AudioManager.MODE_IN_COMMUNICATION

            if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.S) {
                val devices = audioManager.availableCommunicationDevices
                val targetDevice = when (route) {
                    "speaker" -> devices.firstOrNull { it.type == AudioDeviceInfo.TYPE_BUILTIN_SPEAKER }
                    "earpiece" -> devices.firstOrNull { it.type == AudioDeviceInfo.TYPE_BUILTIN_EARPIECE }
                    else -> {
                        // "auto": Prefer Bluetooth -> Wired Audio Jack / USB -> Built-in Speaker
                        devices.firstOrNull {
                            it.type == AudioDeviceInfo.TYPE_BLUETOOTH_SCO ||
                            it.type == AudioDeviceInfo.TYPE_BLE_HEADSET ||
                            it.type == AudioDeviceInfo.TYPE_BLE_SPEAKER ||
                            it.type == AudioDeviceInfo.TYPE_BLUETOOTH_A2DP
                        } ?: devices.firstOrNull {
                            it.type == AudioDeviceInfo.TYPE_WIRED_HEADSET ||
                            it.type == AudioDeviceInfo.TYPE_WIRED_HEADPHONES ||
                            it.type == AudioDeviceInfo.TYPE_USB_HEADSET
                        } ?: devices.firstOrNull {
                            it.type == AudioDeviceInfo.TYPE_BUILTIN_SPEAKER
                        }
                    }
                }

                if (targetDevice != null) {
                    audioManager.setCommunicationDevice(targetDevice)
                } else {
                    audioManager.clearCommunicationDevice()
                }
            } else {
                @Suppress("DEPRECATION")
                when (route) {
                    "speaker" -> {
                        if (audioManager.isBluetoothScoOn) {
                            audioManager.stopBluetoothSco()
                            audioManager.isBluetoothScoOn = false
                        }
                        audioManager.isSpeakerphoneOn = true
                    }
                    "earpiece" -> {
                        if (audioManager.isBluetoothScoOn) {
                            audioManager.stopBluetoothSco()
                            audioManager.isBluetoothScoOn = false
                        }
                        audioManager.isSpeakerphoneOn = false
                    }
                    else -> {
                        // "auto": Prefer Bluetooth SCO -> Wired Audio Jack -> Built-in Speaker
                        val hasWired = audioManager.isWiredHeadsetOn
                        val canSco = audioManager.isBluetoothScoAvailableOffCall
                        if (canSco && !hasWired) {
                            try {
                                audioManager.startBluetoothSco()
                                audioManager.isBluetoothScoOn = true
                                audioManager.isSpeakerphoneOn = false
                            } catch (_: Exception) {
                                audioManager.isSpeakerphoneOn = true
                            }
                        } else if (hasWired) {
                            audioManager.isBluetoothScoOn = false
                            audioManager.isSpeakerphoneOn = false
                        } else {
                            audioManager.isBluetoothScoOn = false
                            audioManager.isSpeakerphoneOn = true
                        }
                    }
                }
            }
        } catch (_: Exception) {
        }
    }

    @ReactMethod
    fun setSpeakerphoneOn(enabled: Boolean) {
        setAudioRoute(if (enabled) "speaker" else "earpiece")
    }

    @ReactMethod
    fun reset() {
        try {
            val audioManager = reactApplicationContext.getSystemService(Context.AUDIO_SERVICE) as? AudioManager ?: return
            if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.S) {
                audioManager.clearCommunicationDevice()
            }
            @Suppress("DEPRECATION")
            if (audioManager.isBluetoothScoOn) {
                audioManager.stopBluetoothSco()
                audioManager.isBluetoothScoOn = false
            }
            @Suppress("DEPRECATION")
            audioManager.isSpeakerphoneOn = false
            audioManager.mode = AudioManager.MODE_NORMAL
        } catch (_: Exception) {
        }
    }
}
`;

const AUDIO_ROUTER_PACKAGE_KT = `package com.dabcricauction.app

import com.facebook.react.ReactPackage
import com.facebook.react.bridge.NativeModule
import com.facebook.react.bridge.ReactApplicationContext
import com.facebook.react.uimanager.ViewManager

class AudioRouterPackage : ReactPackage {
    override fun createNativeModules(reactContext: ReactApplicationContext): List<NativeModule> =
        listOf(AudioRouterModule(reactContext))

    override fun createViewManagers(reactContext: ReactApplicationContext): List<ViewManager<*, *>> =
        emptyList()
}
`;

module.exports = function withAudioRouter(config) {
    config = withDangerousMod(config, [
        'android',
        async (cfg) => {
            const pkgDir = path.join(
                cfg.modRequest.platformProjectRoot,
                'app',
                'src',
                'main',
                'java',
                'com',
                'dabcricauction',
                'app'
            );
            fs.mkdirSync(pkgDir, { recursive: true });
            fs.writeFileSync(path.join(pkgDir, 'AudioRouterModule.kt'), AUDIO_ROUTER_MODULE_KT, 'utf8');
            fs.writeFileSync(path.join(pkgDir, 'AudioRouterPackage.kt'), AUDIO_ROUTER_PACKAGE_KT, 'utf8');
            return cfg;
        }
    ]);

    config = withMainApplication(config, (cfg) => {
        let contents = cfg.modResults.contents;
        if (!contents.includes('AudioRouterPackage()')) {
            if (contents.includes('PackageList(this).packages.apply {')) {
                contents = contents.replace(
                    'PackageList(this).packages.apply {',
                    'PackageList(this).packages.apply {\n              add(AudioRouterPackage())'
                );
            } else if (contents.includes('packages.apply {')) {
                contents = contents.replace(
                    'packages.apply {',
                    'packages.apply {\n              add(AudioRouterPackage())'
                );
            }
        }
        cfg.modResults.contents = contents;
        return cfg;
    });

    return config;
};
