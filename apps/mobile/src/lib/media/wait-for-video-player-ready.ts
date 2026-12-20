import type { VideoPlayer, VideoPlayerStatus } from 'expo-video';

/** Maximum time to wait for a thumbnail player to finish loading a local capture. */
export const VIDEO_THUMBNAIL_PLAYER_READY_TIMEOUT_MS = 15_000;

/**
 * Minimal {@link VideoPlayer} surface needed to wait for thumbnail extraction.
 */
export type VideoPlayerReadySource = Pick<
  VideoPlayer,
  'status' | 'addListener'
>;

/**
 * Waits until a {@link VideoPlayer} created for thumbnail extraction has loaded its asset.
 *
 * Subscribes to `statusChange` before re-reading {@link VideoPlayer.status} so a transition to
 * `readyToPlay` or `error` cannot be missed. Rejects on player error or timeout so callers can
 * still release the player in `finally`.
 *
 * @param player - Player created with `createVideoPlayer` for a local capture URI.
 * @param timeoutMs - Maximum wait in milliseconds. Defaults to
 *   {@link VIDEO_THUMBNAIL_PLAYER_READY_TIMEOUT_MS}.
 * @returns Resolves when the player is ready to generate thumbnails.
 */
export async function waitForVideoPlayerReady(
  player: VideoPlayerReadySource,
  timeoutMs: number = VIDEO_THUMBNAIL_PLAYER_READY_TIMEOUT_MS,
): Promise<void> {
  await new Promise<void>((resolve, reject) => {
    let settled = false;

    function settle(complete: () => void) {
      if (settled) {
        return;
      }
      settled = true;
      clearTimeout(timeoutId);
      subscription.remove();
      complete();
    }

    function handleStatus(status: VideoPlayerStatus) {
      if (status === 'readyToPlay') {
        settle(() => {
          resolve();
        });
        return;
      }
      if (status === 'error') {
        settle(() => {
          reject(
            new Error('Video player failed to load for thumbnail generation.'),
          );
        });
      }
    }

    const subscription = player.addListener('statusChange', ({ status }) => {
      handleStatus(status);
    });
    const timeoutId = setTimeout(() => {
      settle(() => {
        reject(
          new Error(
            'Video player timed out while loading for thumbnail generation.',
          ),
        );
      });
    }, timeoutMs);

    handleStatus(player.status);
  });
}
