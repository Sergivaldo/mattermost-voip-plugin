import React, {useEffect, useLayoutEffect, useRef, useState} from 'react';
import {createPortal} from 'react-dom';
import {DownloadIcon, MoreIcon, ReplyIcon} from './IconButtons';
import {formatTime} from '../utils/DateTimeUtils';

const gapPx = 4;

interface Props {
  src: string;
  currentSeconds: number;
  /** Left out where the audio cannot be replied to. */
  onReply?: () => void;
}

export default function VoicePlayerMenu({src, currentSeconds, onReply}: Props): JSX.Element {
  const [open, setOpen] = useState(false);
  const button = useRef<HTMLButtonElement>(null);
  const menu = useRef<HTMLDivElement>(null);

  function close(): void {
    setOpen(false);
    button.current?.focus();
  }

  useLayoutEffect(() => {
    if (!open || !button.current || !menu.current) return;
    const anchor = button.current.getBoundingClientRect();
    const {style, offsetHeight} = menu.current;
    const fitsBelow = anchor.bottom + gapPx + offsetHeight <= window.innerHeight;
    style.right = `${window.innerWidth - anchor.right}px`;
    style.top = `${fitsBelow ? anchor.bottom + gapPx : Math.max(gapPx, anchor.top - gapPx - offsetHeight)}px`;
    menu.current.querySelector<HTMLElement>('[role="menuitem"]:not(:disabled)')?.focus();
  }, [open]);

  useEffect(() => {
    if (!open) return;
    const closeOutside = (event: Event): void => {
      const target = event.target as Node;
      if (!menu.current?.contains(target) && !button.current?.contains(target)) setOpen(false);
    };
    const closeMenu = (): void => setOpen(false);
    document.addEventListener('pointerdown', closeOutside);
    // The menu does not follow the message, so it closes when the list scrolls.
    document.addEventListener('scroll', closeMenu, true);
    window.addEventListener('resize', closeMenu);
    return () => {
      document.removeEventListener('pointerdown', closeOutside);
      document.removeEventListener('scroll', closeMenu, true);
      window.removeEventListener('resize', closeMenu);
    };
  }, [open]);

  function handleKeyDown(event: React.KeyboardEvent): void {
    if (event.key === 'Escape' || event.key === 'Tab') {
      event.preventDefault();
      close();
    } else if (event.key === 'ArrowDown' || event.key === 'ArrowUp') {
      event.preventDefault();
      const items = Array.from(menu.current?.querySelectorAll<HTMLElement>('[role="menuitem"]:not(:disabled)') ?? []);
      const step = event.key === 'ArrowDown' ? 1 : -1;
      const current = items.indexOf(document.activeElement as HTMLElement);
      items[(current + step + items.length) % items.length]?.focus();
    }
    event.stopPropagation();
  }

  const canReply = currentSeconds > 0;
  return <>
    <button ref={button} type="button" className="MattermostVoiceMessages-menuButton" aria-label="Mais opções do áudio" title="Mais opções"
      aria-haspopup="menu" aria-expanded={open} onClick={() => setOpen((current) => !current)}>
      <MoreIcon />
    </button>
    {/* Mattermost clips what goes outside of the message, so the menu is rendered out of it. */}
    {open && createPortal(<div ref={menu} className="MattermostVoiceMessages-menu" role="menu" aria-label="Opções do áudio" onKeyDown={handleKeyDown}>
      {onReply && <button type="button" role="menuitem" disabled={!canReply} onClick={() => { setOpen(false); onReply(); }}>
        <ReplyIcon />
        <span>Responder trecho do áudio<small>Pause no trecho que quer responder</small></span>
        {/* Always takes its space, so that the menu keeps the same size. */}
        <time hidden={!canReply}>{formatTime(currentSeconds)}</time>
      </button>}
      <a role="menuitem" href={src} download onClick={close}><DownloadIcon /><span>Baixar áudio</span></a>
    </div>, document.body)}
  </>;
}
