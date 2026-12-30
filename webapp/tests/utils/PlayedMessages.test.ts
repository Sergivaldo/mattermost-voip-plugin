import {renderHook} from '@testing-library/react';
import {beforeEach, describe, expect, it, vi} from 'vitest';
import type {Post} from '@mattermost/types/posts';
import {configurePlayedMessages, markPlayed, usePlayed} from '../../src/utils/PlayedMessages';

const key = 'junior.sergivaldo.mattermost-voice-messages:played:me';

function isPlayed(id: string): boolean {
  return renderHook(() => usePlayed({id, user_id: 'other'} as Post)).result.current;
}

describe('PlayedMessages', () => {
  beforeEach(() => {
    localStorage.clear();
    configurePlayedMessages(() => 'me');
  });

  it('keeps played messages separate for each user of the device', () => {
    markPlayed('post-1');
    expect(isPlayed('post-1')).toBe(true);
    expect(JSON.parse(localStorage.getItem(key) as string)).toEqual(['post-1']);

    configurePlayedMessages(() => 'someone-else');
    expect(isPlayed('post-1')).toBe(false);
  });

  it('keeps only the latest 500 messages', () => {
    for (let index = 0; index <= 500; index++) markPlayed(`post-${index}`);

    expect(JSON.parse(localStorage.getItem(key) as string)).toHaveLength(500);
    expect(isPlayed('post-0')).toBe(false);
    expect(isPlayed('post-500')).toBe(true);
  });

  it.each(['not json', '{"a":1}', 'null', '[1,null]'])('ignores an invalid stored value: %s', (value) => {
    localStorage.setItem(key, value);
    expect(isPlayed('post-1')).toBe(false);
    markPlayed('post-1');
    expect(isPlayed('post-1')).toBe(true);
  });

  it('remembers played messages in memory when storage is unavailable', () => {
    const blocked = (): never => { throw new DOMException('Blocked', 'SecurityError'); };
    vi.spyOn(Storage.prototype, 'getItem').mockImplementation(blocked);
    vi.spyOn(Storage.prototype, 'setItem').mockImplementation(blocked);

    markPlayed('post-blocked');
    expect(isPlayed('post-blocked')).toBe(true);
  });
});
