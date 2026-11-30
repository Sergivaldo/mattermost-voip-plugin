import React, {ReactNode} from 'react';

export default function RecorderControls({children}: {children: ReactNode}): JSX.Element {
  return <div className="MattermostVoiceMessages-recorderControls">{children}</div>;
}
