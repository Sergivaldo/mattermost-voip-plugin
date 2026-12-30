import React, {useLayoutEffect, useRef, useState} from 'react';
import {BookmarkIcon, DownloadIcon, MoreIcon, ReplyIcon} from './IconButtons';
import PlayerPopover from './PlayerPopover';
import VoiceMarksPanel from './VoiceMarksPanel';
import {useVoiceMarks} from '../marks/marksStore';
import {maxMarks} from '../marks/VoiceMark';
import {formatTime} from '../utils/DateTimeUtils';

interface Props {
  src: string;
  currentSeconds: number;
  /** Left out where the audio cannot be marked, such as in a quote. */
  postId?: string;
  /** Left out where the audio cannot be replied to. */
  onReply?: () => void;
  onPause: () => void;
  onPlayFrom: (seconds: number) => void;
}

export default function VoicePlayerMenu({src, currentSeconds, postId, onReply, onPause, onPlayFrom}: Props): JSX.Element {
  const [open, setOpen] = useState<'menu' | 'marks' | null>(null);
  const button = useRef<HTMLButtonElement>(null);
  const items = useRef<HTMLDivElement>(null);
  const marks = useVoiceMarks(postId);

  function getItems(): HTMLElement[] {
    return Array.from(items.current?.querySelectorAll<HTMLElement>('[role="menuitem"]:not(:disabled)') ?? []);
  }

  useLayoutEffect(() => {
    if (open === 'menu') getItems()[0]?.focus();
  }, [open]);

  function close(): void {
    setOpen(null);
    button.current?.focus();
  }

  function handleMenuKeyDown(event: React.KeyboardEvent): void {
    if (event.key === 'Tab') {
      event.preventDefault();
      close();
    } else if (event.key === 'ArrowDown' || event.key === 'ArrowUp') {
      event.preventDefault();
      const all = getItems();
      const step = event.key === 'ArrowDown' ? 1 : -1;
      all[(all.indexOf(document.activeElement as HTMLElement) + step + all.length) % all.length]?.focus();
    }
  }

  const canReply = currentSeconds > 0;
  return <>
    <button ref={button} type="button" className="MattermostVoiceMessages-menuButton" aria-label="Mais opções do áudio" title="Mais opções"
      aria-haspopup="menu" aria-expanded={open !== null} onClick={() => setOpen((current) => current ? null : 'menu')}>
      <MoreIcon />
    </button>
    {open === 'menu' && <PlayerPopover anchor={button} role="menu" label="Opções do áudio" className="MattermostVoiceMessages-menu" onClose={close} onKeyDown={handleMenuKeyDown}>
      <div ref={items}>
        {onReply && <button type="button" role="menuitem" disabled={!canReply} onClick={() => { setOpen(null); onReply(); }}>
          <ReplyIcon />
          <span>Responder trecho do áudio<small>Pause no trecho que quer responder</small></span>
          {/* Always takes its space, so that the menu keeps the same size. */}
          <time hidden={!canReply}>{formatTime(currentSeconds)}</time>
        </button>}
        {postId && <button type="button" role="menuitem" onClick={() => setOpen('marks')}>
          <BookmarkIcon />
          <span>Marcações</span>
          <small>{marks.length} de {maxMarks}</small>
        </button>}
        <a role="menuitem" href={src} download onClick={close}><DownloadIcon /><span>Baixar áudio</span></a>
      </div>
    </PlayerPopover>}
    {open === 'marks' && postId && <PlayerPopover anchor={button} role="dialog" label="Marcações do áudio" className="MattermostVoiceMessages-marks" onClose={close}>
      <VoiceMarksPanel postId={postId} marks={marks} currentSeconds={currentSeconds} onPause={onPause} onPlayFrom={onPlayFrom} />
    </PlayerPopover>}
  </>;
}
