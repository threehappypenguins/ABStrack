import type { VideoPlayerEvents, VideoPlayerStatus } from 'expo-video';

import {
  VIDEO_THUMBNAIL_PLAYER_READY_TIMEOUT_MS,
  waitForVideoPlayerReady,
  type VideoPlayerReadySource,
} from './wait-for-video-player-ready';

type StatusListener = (payload: { status: VideoPlayerStatus }) => void;

function createMockPlayer(initialStatus: VideoPlayerStatus): {
  player: VideoPlayerReadySource;
  setStatus: (status: VideoPlayerStatus) => void;
  emitStatusChange: (status: VideoPlayerStatus) => void;
  remove: jest.Mock;
} {
  let status = initialStatus;
  let listener: StatusListener | undefined;
  const remove = jest.fn(() => {
    listener = undefined;
  });

  const player: VideoPlayerReadySource = {
    get status() {
      return status;
    },
    addListener: jest.fn(
      (
        _event: keyof VideoPlayerEvents,
        next: VideoPlayerEvents[keyof VideoPlayerEvents],
      ) => {
        listener = next as StatusListener;
        return { remove };
      },
    ) as VideoPlayerReadySource['addListener'],
  };

  return {
    player,
    setStatus: (next) => {
      status = next;
    },
    emitStatusChange: (next) => {
      status = next;
      listener?.({ status: next });
    },
    remove,
  };
}

describe('waitForVideoPlayerReady', () => {
  beforeEach(() => {
    jest.useFakeTimers();
  });

  afterEach(() => {
    jest.useRealTimers();
  });

  test('resolves immediately when the player is already ready', async () => {
    const { player, remove } = createMockPlayer('readyToPlay');

    await expect(waitForVideoPlayerReady(player)).resolves.toBeUndefined();
    expect(remove).toHaveBeenCalledTimes(1);
  });

  test('rejects immediately when the player is already in error', async () => {
    const { player, remove } = createMockPlayer('error');

    await expect(waitForVideoPlayerReady(player)).rejects.toThrow(
      'Video player failed to load for thumbnail generation.',
    );
    expect(remove).toHaveBeenCalledTimes(1);
  });

  test('resolves when statusChange reports readyToPlay', async () => {
    const { player, emitStatusChange, remove } = createMockPlayer('loading');
    const ready = waitForVideoPlayerReady(player);

    emitStatusChange('readyToPlay');

    await expect(ready).resolves.toBeUndefined();
    expect(remove).toHaveBeenCalledTimes(1);
  });

  test('rejects when statusChange reports error', async () => {
    const { player, emitStatusChange, remove } = createMockPlayer('loading');
    const ready = waitForVideoPlayerReady(player);

    emitStatusChange('error');

    await expect(ready).rejects.toThrow(
      'Video player failed to load for thumbnail generation.',
    );
    expect(remove).toHaveBeenCalledTimes(1);
  });

  test('resolves when the player becomes ready before the listener is attached', async () => {
    const { player, setStatus, remove } = createMockPlayer('loading');
    jest.mocked(player.addListener).mockImplementation(() => {
      setStatus('readyToPlay');
      return { remove };
    });

    await expect(waitForVideoPlayerReady(player)).resolves.toBeUndefined();
    expect(remove).toHaveBeenCalledTimes(1);
  });

  test('rejects and removes the listener when loading times out', async () => {
    const { player, remove } = createMockPlayer('loading');
    const ready = waitForVideoPlayerReady(player);

    jest.advanceTimersByTime(VIDEO_THUMBNAIL_PLAYER_READY_TIMEOUT_MS);

    await expect(ready).rejects.toThrow(
      'Video player timed out while loading for thumbnail generation.',
    );
    expect(remove).toHaveBeenCalledTimes(1);
  });
});
