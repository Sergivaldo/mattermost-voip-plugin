import React, {useEffect, useRef, useState} from 'react';
import {ReplyIcon} from './IconButtons';
import {setPendingQuote, usePendingQuote} from '../quote/PendingQuote';
import {findComposer, getComposerRootId} from '../utils/ComposerContext';
import {formatTime} from '../utils/DateTimeUtils';
import {getMattermostState} from '../utils/MattermostStore';

/** Shows the quoted moment above the reply box of its thread. */
export default function VoiceQuoteBanner(): JSX.Element {
  const ref = useRef<HTMLDivElement>(null);
  const quote = usePendingQuote();
  const [rootId, setRootId] = useState<string | null>(null);

  useEffect(() => {
    const composer = findComposer(ref.current);
    setRootId(composer && getComposerRootId(composer, getMattermostState()));
  }, [quote]);

  const visible = quote !== null && quote.rootId === rootId;
  return <div ref={ref} hidden={!visible} className={visible ? 'MattermostVoiceMessages-quoteBanner' : undefined}>
    {visible && <>
      <span role="status"><ReplyIcon />Respondendo ao trecho <strong>{formatTime(quote.seconds)}</strong></span>
      <button type="button" aria-label="Não citar o trecho" title="Não citar o trecho" onClick={() => setPendingQuote(null)}>
        <i className="icon icon-close" aria-hidden="true" />
      </button>
    </>}
  </div>;
}
