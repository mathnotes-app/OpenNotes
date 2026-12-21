package com.builderpro.opennotes.search

import ai.onnxruntime.OnnxTensor
import ai.onnxruntime.OrtEnvironment
import ai.onnxruntime.OrtSession
import java.nio.FloatBuffer

/** A model output: its shape and values. */
internal class ModelOutput(val shape: LongArray, val values: FloatArray)

/**
 * Runs a PP-OCR model on ARGB pixels. The models take BGR planes (1 x 3 x
 * height x width); `normalize(channel, value)` maps each 0...255 channel value,
 * with channel 0 blue, 1 green and 2 red.
 */
internal fun runOnPixels(
    env: OrtEnvironment, session: OrtSession, pixels: IntArray, width: Int, height: Int,
    normalize: (channel: Int, value: Int) -> Float,
): ModelOutput {
    val plane = width * height
    val input = FloatBuffer.allocate(3 * plane)
    for (index in 0 until plane) {
        val color = pixels[index]
        input.put(index, normalize(0, color and 0xff))
        input.put(plane + index, normalize(1, color shr 8 and 0xff))
        input.put(2 * plane + index, normalize(2, color shr 16 and 0xff))
    }
    return OnnxTensor.createTensor(env, input, longArrayOf(1, 3, height.toLong(), width.toLong())).use { tensor ->
        session.run(mapOf(session.inputNames.first() to tensor)).use { result ->
            val output = result[0] as OnnxTensor
            val buffer = output.floatBuffer
            ModelOutput(output.info.shape, FloatArray(buffer.remaining()).also { buffer.get(it) })
        }
    }
}
