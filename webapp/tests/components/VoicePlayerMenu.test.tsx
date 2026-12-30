import React from 'react';
import {cleanup, fireEvent, render, screen} from '@testing-library/react';
import {afterEach, describe, expect, it, vi} from 'vitest';
import VoicePlayerMenu from '../../src/components/VoicePlayerMenu';

const actions = {onPause: vi.fn(), onPlayFrom: vi.fn()};

function openMenu(): HTMLElement {
  const button = screen.getByRole('button', {name: 'Mais opções do áudio'});
  fireEvent.click(button);
  return button;
}

describe('VoicePlayerMenu', () => {
  afterEach(cleanup);

  it('is rendered outside of the message, which clips its content', () => {
    const {container} = render(<VoicePlayerMenu {...actions} src="/file" currentSeconds={42} onReply={vi.fn()} />);
    openMenu();
    expect(container.contains(screen.getByRole('menu'))).toBe(false);
  });

  it('replies to the current moment and closes', () => {
    const onReply = vi.fn();
    render(<VoicePlayerMenu {...actions} src="/file" currentSeconds={42} onReply={onReply} />);
    openMenu();
    fireEvent.click(screen.getByRole('menuitem', {name: /Responder trecho do áudio.*00:42/}));
    expect(onReply).toHaveBeenCalledOnce();
    expect(screen.queryByRole('menu')).toBeNull();
  });

  it('keeps the description before and after the audio has started', () => {
    const {rerender} = render(<VoicePlayerMenu {...actions} src="/file" currentSeconds={0} onReply={vi.fn()} />);
    openMenu();
    expect(screen.getByText('Pause no trecho que quer responder')).toBeTruthy();
    expect(screen.getByText('00:00').hidden).toBe(true);
    rerender(<VoicePlayerMenu {...actions} src="/file" currentSeconds={42} onReply={vi.fn()} />);
    expect(screen.getByText('Pause no trecho que quer responder')).toBeTruthy();
    expect(screen.getByText('00:42').hidden).toBe(false);
  });

  it('only downloads where the audio cannot be replied to', () => {
    render(<VoicePlayerMenu {...actions} src="/file" currentSeconds={42} />);
    openMenu();
    expect(screen.getAllByRole('menuitem')).toHaveLength(1);
    expect(screen.getByRole('menuitem', {name: 'Baixar áudio'}).hasAttribute('download')).toBe(true);
  });

  it('works with the keyboard and gives the focus back when closed', () => {
    render(<VoicePlayerMenu {...actions} src="/file" currentSeconds={42} onReply={vi.fn()} />);
    const button = openMenu();
    const [reply, download] = screen.getAllByRole('menuitem');
    expect(document.activeElement).toBe(reply);
    fireEvent.keyDown(reply, {key: 'ArrowDown'});
    expect(document.activeElement).toBe(download);
    fireEvent.keyDown(download, {key: 'ArrowDown'});
    expect(document.activeElement).toBe(reply);
    fireEvent.keyDown(reply, {key: 'Escape'});
    expect(screen.queryByRole('menu')).toBeNull();
    expect(document.activeElement).toBe(button);
  });

  it('closes when clicking outside and follows the message when it scrolls', () => {
    render(<VoicePlayerMenu {...actions} src="/file" currentSeconds={0} />);
    const button = openMenu();
    vi.spyOn(button, 'getBoundingClientRect').mockReturnValue({top: 80, bottom: 100, right: 300} as DOMRect);
    fireEvent.scroll(document.body);
    expect((document.querySelector('.MattermostVoiceMessages-popover') as HTMLElement).style.top).toBe('104px');

    fireEvent.pointerDown(document.body);
    expect(screen.queryByRole('menu')).toBeNull();
  });
});
