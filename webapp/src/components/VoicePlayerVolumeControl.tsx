import React, {useEffect, useRef, useState} from 'react';
import {VolumeIcon} from './IconButtons';

export interface VoicePlayerVolumeControlProps {
  volumePercent: number;
  /** Called only with values above zero. */
  onChange: (nextPercent: number) => void;
  onMutedChange: (muted: boolean) => void;
}

export default function VoicePlayerVolumeControl({volumePercent, onChange, onMutedChange}: VoicePlayerVolumeControlProps): JSX.Element {
  const [open, setOpen] = useState(false);
  const volumeBeforeDrag = useRef<number | null>(null);
  const containerRef = useRef<HTMLDivElement>(null);

  useEffect(() => {
    if (!open) return;

    function handlePointerDown(event: PointerEvent): void {
      if (containerRef.current && !containerRef.current.contains(event.target as Node)) {
        setOpen(false);
      }
    }

    function handleKeyDown(event: KeyboardEvent): void {
      if (event.key === 'Escape') {
        setOpen(false);
      }
    }

    document.addEventListener('pointerdown', handlePointerDown);
    document.addEventListener('keydown', handleKeyDown);
    return () => {
      document.removeEventListener('pointerdown', handlePointerDown);
      document.removeEventListener('keydown', handleKeyDown);
    };
  }, [open]);

  function slideTo(nextPercent: number): void {
    if (nextPercent > 0) {
      onChange(nextPercent);
      return;
    }
    // Dragging to zero mutes, so the low values crossed on the way must not become the volume.
    if (volumeBeforeDrag.current) onChange(volumeBeforeDrag.current);
    onMutedChange(true);
  }

  return (
    <div ref={containerRef} className="MattermostVoiceMessages-volumeControl">
      <button
        type="button"
        className={`MattermostVoiceMessages-volumeButton${volumePercent > 100 ? ' is-boosted' : ''}`}
        aria-label={`Volume ${volumePercent}%`}
        title={`Volume: ${volumePercent}%`}
        aria-expanded={open}
        aria-haspopup="dialog"
        onClick={() => setOpen((current) => !current)}
      >
        <VolumeIcon level={volumePercent} />
        {volumePercent !== 100 && <span className="MattermostVoiceMessages-volumeBadge">{volumePercent}%</span>}
      </button>
      {open && (
        <div className="MattermostVoiceMessages-volumePopover" role="dialog" aria-label="Controle de volume">
          <button
            type="button"
            className="MattermostVoiceMessages-volumeMuteButton"
            aria-label={volumePercent === 0 ? 'Ativar som' : 'Silenciar áudio'}
            title={volumePercent === 0 ? 'Ativar som' : 'Silenciar áudio'}
            onClick={() => onMutedChange(volumePercent > 0)}
          >
            <VolumeIcon level={volumePercent} />
          </button>
          <input
            type="range"
            className="MattermostVoiceMessages-volumeSlider"
            style={{'--volume-progress': `${volumePercent / 2}%`} as React.CSSProperties}
            min={0}
            max={200}
            step={10}
            value={volumePercent}
            aria-label="Volume do áudio"
            onPointerDown={() => { volumeBeforeDrag.current = volumePercent; }}
            onPointerUp={() => { volumeBeforeDrag.current = null; }}
            onChange={(event) => slideTo(Number(event.target.value))}
          />
          <button
            type="button"
            className="MattermostVoiceMessages-volumeValue"
            aria-label="Restaurar volume para 100%"
            title="Restaurar volume padrão (100%)"
            onClick={() => onChange(100)}
          >
            {volumePercent}%
          </button>
        </div>
      )}
    </div>
  );
}
