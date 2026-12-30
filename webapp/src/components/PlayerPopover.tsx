import React, {RefObject, useEffect, useLayoutEffect, useRef} from 'react';
import {createPortal} from 'react-dom';

const gapPx = 4;

interface Props {
  anchor: RefObject<HTMLElement>;
  label: string;
  role: 'dialog' | 'menu';
  className: string;
  children: React.ReactNode;
  onClose: () => void;
  onKeyDown?: (event: React.KeyboardEvent<HTMLDivElement>) => void;
}

/**
 * Box attached to a button of the player. Mattermost clips what goes outside of a message,
 * so it is rendered out of the message and follows the button.
 */
export default function PlayerPopover({anchor, label, role, className, children, onClose, onKeyDown}: Props): JSX.Element {
  const box = useRef<HTMLDivElement>(null);
  const onCloseRef = useRef(onClose);
  onCloseRef.current = onClose;

  function place(): void {
    if (!anchor.current || !box.current) return;
    const button = anchor.current.getBoundingClientRect();
    const {style, offsetHeight} = box.current;
    const fitsBelow = button.bottom + gapPx + offsetHeight <= window.innerHeight;
    style.right = `${window.innerWidth - button.right}px`;
    style.top = `${fitsBelow ? button.bottom + gapPx : Math.max(gapPx, button.top - gapPx - offsetHeight)}px`;
  }

  // The content may change its height, such as when a mark is added.
  useLayoutEffect(place);

  useEffect(() => {
    const closeOutside = (event: Event): void => {
      const target = event.target as Node;
      if (!box.current?.contains(target) && !anchor.current?.contains(target)) onCloseRef.current();
    };
    document.addEventListener('pointerdown', closeOutside);
    document.addEventListener('scroll', place, true);
    window.addEventListener('resize', place);
    return () => {
      document.removeEventListener('pointerdown', closeOutside);
      document.removeEventListener('scroll', place, true);
      window.removeEventListener('resize', place);
    };
  }, []);

  function handleKeyDown(event: React.KeyboardEvent<HTMLDivElement>): void {
    // Mattermost has shortcuts of its own for the same keys.
    event.stopPropagation();
    onKeyDown?.(event);
    if (event.key === 'Escape' && !event.defaultPrevented) onClose();
  }

  return createPortal(
    <div ref={box} className={`MattermostVoiceMessages-popover ${className}`} role={role} aria-label={label} onKeyDown={handleKeyDown}>
      {children}
    </div>,
    document.body,
  );
}
