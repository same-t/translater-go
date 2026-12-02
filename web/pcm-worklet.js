class PCMProcessor extends AudioWorkletProcessor {
  constructor() {
    super();
    this.size = 4096;
    this.buffer = new Float32Array(this.size);
    this.offset = 0;
    this.sum = 0;
  }

  process(inputs) {
    const input = inputs[0];
    if (!input || !input[0]) return true;
    const channel = input[0];

    for (let index = 0; index < channel.length; index += 1) {
      const sample = channel[index];
      this.buffer[this.offset] = sample;
      this.sum += sample * sample;
      this.offset += 1;

      if (this.offset === this.size) {
        const rms = Math.sqrt(this.sum / this.size);
        this.port.postMessage({ samples: this.buffer, rms }, [this.buffer.buffer]);
        this.buffer = new Float32Array(this.size);
        this.offset = 0;
        this.sum = 0;
      }
    }

    return true;
  }
}

registerProcessor('pcm-processor', PCMProcessor);
