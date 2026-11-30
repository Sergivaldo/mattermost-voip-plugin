import React from 'react';

interface Props {label: string}

export default function ProgressIndicator({label}: Props): JSX.Element {
  return <span className="MattermostVoiceMessages-sending" role="status" aria-label={label}>
    <span className="MattermostVoiceMessages-progressIndicator" aria-hidden="true" />
  </span>;
}
