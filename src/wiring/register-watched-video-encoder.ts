/**
 * Registers the page's own video encoder with Mediabunny: `createWatchedVideoEncoder`, which
 * replaces a browser `VideoEncoder` that stops answering, behind Mediabunny's custom encoder
 * interface. Mediabunny takes a custom encoder only as a subclass of its `CustomVideoEncoder`,
 * which it makes itself and hands its configuration and callbacks as properties, so this one
 * class is a shell around the closure, with no logic of its own.
 *
 * Mediabunny asks every registered encoder whether it supports a configuration, the recorder's
 * probe of what the browser can encode included (`canEncodeVideo`). This one supports only the
 * configuration a recording claimed as Mediabunny chose it (`claimVideoEncoder`), so the probe
 * still asks the browser, and a recording's encoder borrows that recording's clock and Diagnostics.
 */
import {
  CustomVideoEncoder,
  type EncodedPacket,
  registerEncoder,
  type VideoCodec,
  type VideoSample,
} from 'mediabunny';
import {
  createWatchedVideoEncoder,
  type VideoEncoderClaim,
  type WatchedVideoEncoder,
} from '@/lib/video/create-watched-video-encoder';

export type ClaimVideoEncoder = (config: VideoEncoderConfig, claim: VideoEncoderClaim) => void;

export function registerWatchedVideoEncoder(win: Window & typeof globalThis): ClaimVideoEncoder {
  const claims = new WeakMap<VideoEncoderConfig, VideoEncoderClaim>();

  class WatchedEncoder extends CustomVideoEncoder {
    static override supports(_codec: VideoCodec, config: VideoEncoderConfig): boolean {
      return claims.has(config);
    }

    #encoder: WatchedVideoEncoder | null = null;

    init(): void {
      const claim = claims.get(this.config);
      if (!claim) throw new Error('the video encoder was given a configuration nobody claimed');
      this.#encoder = createWatchedVideoEncoder<VideoFrame>({
        ...claim,
        config: this.config,
        createEncoder: (callbacks) => new win.VideoEncoder(callbacks),
        toFrame: (sample) => sample.toVideoFrame(),
        onPacket: (packet: EncodedPacket, meta) => this.onPacket(packet, meta),
        onError: (error) => this.onError(error),
      });
    }

    async encode(sample: VideoSample, options: VideoEncoderEncodeOptions): Promise<void> {
      await this.#encoder?.encode(sample, options);
    }

    async flush(): Promise<void> {
      await this.#encoder?.flush();
    }

    close(): void {
      this.#encoder?.close();
    }
  }

  registerEncoder(WatchedEncoder);
  return (config, claim) => claims.set(config, claim);
}
